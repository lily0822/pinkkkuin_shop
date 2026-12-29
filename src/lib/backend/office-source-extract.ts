import "server-only";

// 莓莓的採集程式：6 個網站各一套讀法，全部用程式解析，不用 AI。
//
//   shopdisney.disney.co.jp        商品頁 JSON-LD／頁面欄位（官網常擋自動讀取，擋住時請使用者另存 HTML）
//   chiikawamarket.jp              Shopify：/products/{handle}.json（指定日本／日圓）
//   nagano-market.jp（含 /zh-hant） Shopify：去掉語系路徑讀 /products/{handle}.json，拿日文原名
//   chiikawamogumogu.shop          Shopify：/products/{handle}.json
//   chiikawa-pocket-goods-store.com 自架前台（Shopify 後端），商品頁有 JSON-LD
//   www.sanrio.co.jp               新聞頁一頁多商品拆多筆；商品列表頁用官網公開的 wp-json 取得新聞頁網址
//
// 回傳 kind=products（抓到的商品）或 kind=links（清單頁，回傳要再讀的網址）。
//
// 款式怎麼分（使用者定案）：
//   不同角色／圖案（款式）→ 各自一筆商品
//   同一個商品的尺寸、盲盒單抽／整盒 → 一筆商品＋多個規格
// Shopify 系網站看商品 JSON 的選項名稱（options）判斷；認不得的一律照舊拆開，
// 使用者在糯糯可以自己合併。三麗鷗、迪士尼照舊拆開。

import { load, type CheerioAPI } from "cheerio";
import { publicImportUrl, readPublicImportFile } from "./import-public-file";
import { canonicalProductUrl, parseSourceProduct } from "./product-url-extract";
import { OFFICE_BATCH_PRODUCT_LIMIT } from "@/app/ai-office/office-batch-types";
import { LIST_RENDER_FAILED, renderProductList } from "@/lib/office/render-list";

export type ExtractedProduct = {
  sourceKey: string;
  sourceUrl: string;
  originalName: string;
  jpy: number | null;
  images: string[];
  coverImage?: string;
  description: string;
  variantLabel?: string;
  // 來源頁面上的系列名（三麗鷗新聞頁標題），糯糯問系列名稱時 AI 不能用就拿這個
  seriesName?: string;
  // 價格有疑慮（例如網站回的不是日圓），畫面上標黃色
  priceNote?: string;
  // 同一個商品的尺寸、盲盒單抽／整盒：上架成一個商品＋多個規格
  variants?: ExtractedVariant[];
};

export type ExtractedVariant = { key: string; name: string; jpy: number | null; image?: string; box?: boolean };

// note／more：分類頁一次讀進來時的說明（共幾件、超過一批上限還剩幾件）
export type ExtractResult =
  | { kind: "products"; products: ExtractedProduct[]; note?: string; more?: { count: number; nextUrl: string; atLeast?: boolean } }
  // more：分類頁超過一批上限時，剩下幾件、下一批要用的網址
  | { kind: "links"; urls: string[]; note: string; total?: number; more?: { count: number; nextUrl: string; atLeast?: boolean } };

export class SourceBlockedError extends Error {}

type Fields = Record<string, unknown>;
const record = (value: unknown): Fields => value && typeof value === "object" && !Array.isArray(value) ? value as Fields : {};
const array = (value: unknown): unknown[] => value == null ? [] : Array.isArray(value) ? value : [value];
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const squash = (value: string) => value.replace(/[\s　]+/g, " ").trim();

const SHOPIFY_HOSTS = new Set(["chiikawamarket.jp", "nagano-market.jp", "chiikawamogumogu.shop"]);
const SUPPORTED_HOSTS = [
  "shopdisney.disney.co.jp", "chiikawamarket.jp", "nagano-market.jp", "chiikawamogumogu.shop",
  "chiikawa-pocket-goods-store.com", "www.sanrio.co.jp",
];

export function isSupportedOfficeHost(url: URL) {
  return SUPPORTED_HOSTS.includes(url.hostname);
}

function yen(value: unknown) {
  const raw = String(value ?? "").replace(/[,，\s]/g, "").replace(/\.0+$/, "");
  if (!/^\d+$/.test(raw)) return null;
  const amount = Number(raw);
  return Number.isSafeInteger(amount) && amount > 0 && amount <= 10_000_000 ? amount : null;
}

function cleanImage(raw: string, base: URL) {
  if (!raw) return "";
  try {
    const url = publicImportUrl(new URL(raw.trim(), base).href);
    if (/\.(svg|gif)(?:$|\?)/i.test(url.pathname)) return "";
    if (url.hostname === "cdn.shopify.com" || url.pathname.startsWith("/cdn/shop/")) {
      ["width", "height", "crop", "format", "v"].forEach((param) => url.searchParams.delete(param));
    }
    return url.href;
  } catch {
    return "";
  }
}

function htmlToText(html: string) {
  if (!html) return "";
  const $ = load(`<div id="x">${html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|li|h\d|div)>/gi, "\n")}</div>`);
  return $("#x").text().split("\n").map((line) => squash(line)).filter(Boolean).join("\n").slice(0, 1500);
}

async function readHtml(url: string) {
  try {
    const file = await readPublicImportFile(url, 3_000_000, "text/html,application/xhtml+xml");
    if (!/^text\/html\b/i.test(file.type)) throw new Error("來源沒有回傳網頁。");
    const charset = file.type.match(/charset=([\w-]+)/i)?.[1] ?? "utf-8";
    return { html: new TextDecoder(charset).decode(file.bytes), url: file.url };
  } catch (error) {
    throw blockedOr(error);
  }
}

async function readJson(url: string) {
  try {
    const file = await readPublicImportFile(url, 3_000_000, "application/json");
    return JSON.parse(file.bytes.toString("utf8")) as unknown;
  } catch (error) {
    throw blockedOr(error);
  }
}

function blockedOr(error: unknown) {
  const message = error instanceof Error ? error.message : "讀取失敗。";
  if (/HTTP (?:401|403|429|503)|暫時限制讀取/.test(message)) {
    return new SourceBlockedError(`網站擋住自動讀取（${message.replace(/。$/, "")}）。請用瀏覽器打開這個網址，另存網頁（HTML）後上傳。`);
  }
  if (/\b(?:ENOTFOUND|ENODATA)\b/.test(message)) return new Error("找不到這個網站，請確認網址。");
  if (/aborted|timeout/i.test(message)) return new SourceBlockedError("網站太久沒回應。可以稍後重試，或另存網頁 HTML 後上傳。");
  return error instanceof Error ? error : new Error(message);
}

// 款式拆成各自一筆商品（規格書：每一款各建一筆，不要合併成多規格）
function splitVariants(base: Omit<ExtractedProduct, "sourceKey">, variants: { name: string; jpy: number | null; image: string }[]): ExtractedProduct[] {
  const named = variants.filter((variant) => variant.name && !/^default title$/i.test(variant.name));
  if (named.length <= 1) {
    const only = named[0];
    return [{ ...base, sourceKey: base.sourceUrl, jpy: base.jpy ?? only?.jpy ?? null }];
  }
  return named.slice(0, 30).map((variant) => {
    const images = variant.image ? [variant.image, ...base.images.filter((image) => image !== variant.image)] : base.images;
    return {
      ...base,
      sourceKey: `${base.sourceUrl}#${variant.name}`,
      originalName: `${base.originalName}（${variant.name}）`,
      variantLabel: variant.name,
      jpy: variant.jpy ?? base.jpy,
      images,
      coverImage: variant.image || images[0],
    };
  });
}

// ---------- 規格判斷（尺寸、盲盒單抽／整盒）----------

type OptionKind = "size" | "box" | "style";
type OptionRow = { name: string; values: string[]; jpy: number | null; image: string };

const SIZE_OPTION = /サイズ|size/i;
const BOX_OPTION = /BOX|ボックス|単品|1個|1BOX/i;
// 選項名稱是「種類」但選項值是「単品」「BOX(10個入)」：也是盲盒單抽／整盒
const BOX_VALUE = /単品|BOX|ボックス|\d+\s*個入|^1個/i;
const SIZE_VALUE = /^(?:X{0,3}S|M|X{0,3}L|\d?XL|FREE|フリー|F|ONE ?SIZE|\d+(?:\.\d+)?\s*(?:cm|mm|号|インチ))$/i;

function optionKind(name: string, values: string[]): OptionKind {
  if (SIZE_OPTION.test(name)) return "size";
  if (BOX_OPTION.test(name)) return "box";
  if (values.length > 1 && values.every((value) => BOX_VALUE.test(value))) return "box";
  if (values.length > 1 && values.every((value) => SIZE_VALUE.test(value.trim()))) return "size";
  return "style";
}

const isBoxValue = (value: string) => /BOX|ボックス|個入/i.test(value) && !/単品/.test(value);

function variantName(value: string, kind: OptionKind) {
  if (kind !== "box") return value;
  if (isBoxValue(value)) {
    const count = value.match(/(\d+)\s*個入/)?.[1];
    return count ? `整盒（${count} 入）` : "整盒";
  }
  return /単品|1個/.test(value) ? "單抽" : value;
}

/**
 * 依選項分：尺寸／單抽整盒的選項變成規格，其他選項（角色、圖案）照舊拆成各自一筆。
 * 角色 × 尺寸 → 每個角色一筆，各自有尺寸規格。
 */
function groupVariants(base: Omit<ExtractedProduct, "sourceKey">, rows: OptionRow[], kinds: OptionKind[]): ExtractedProduct[] {
  const named = rows.filter((row) => row.name && !/^default title$/i.test(row.name));
  const variantAt = kinds.flatMap((kind, index) => kind === "style" ? [] : [index]);
  if (named.length <= 1 || !variantAt.length) return splitVariants(base, named);
  const styleAt = kinds.flatMap((kind, index) => kind === "style" ? [index] : []);
  const groups = new Map<string, OptionRow[]>();
  for (const row of named) {
    const label = styleAt.map((index) => row.values[index]).filter(Boolean).join(" / ");
    groups.set(label, [...(groups.get(label) ?? []), row]);
  }
  return [...groups.entries()].slice(0, 30).flatMap(([label, group]): ExtractedProduct[] => {
    const variants: ExtractedVariant[] = group.map((row) => ({
      key: row.name,
      name: variantAt.map((index) => variantName(row.values[index] ?? "", kinds[index])).filter(Boolean).join(" / ") || row.name,
      jpy: row.jpy,
      ...(row.image ? { image: row.image } : {}),
      ...(variantAt.some((index) => kinds[index] === "box" && isBoxValue(row.values[index] ?? "")) ? { box: true } : {}),
    }));
    const own = [...new Set(group.map((row) => row.image).filter(Boolean))];
    const images = [...own, ...base.images.filter((image) => !own.includes(image))];
    if (variants.length === 1) {
      const [row] = group;
      return [{
        ...base, sourceKey: `${base.sourceUrl}#${row.name}`, originalName: `${base.originalName}（${row.name}）`, variantLabel: row.name,
        jpy: row.jpy ?? base.jpy, images, coverImage: row.image || images[0],
      }];
    }
    return [{
      ...base,
      sourceKey: label ? `${base.sourceUrl}#${label}` : base.sourceUrl,
      originalName: label ? `${base.originalName}（${label}）` : base.originalName,
      ...(label ? { variantLabel: label } : {}),
      jpy: variants[0].jpy ?? base.jpy,
      images, coverImage: own[0] || images[0], variants,
    }];
  });
}

/** 只有款式名稱（另存的 Shopify 網頁、ちいかわぽけっと的 JSON-LD）：全部是尺寸或單抽／整盒才當規格。 */
function groupByNames(base: Omit<ExtractedProduct, "sourceKey">, variants: { name: string; jpy: number | null; image: string }[]) {
  const values = variants.map((variant) => variant.name).filter((name) => name && !/^default title$/i.test(name));
  const kind = optionKind("", values);
  return groupVariants(base, variants.map((variant) => ({ ...variant, values: [variant.name] })), [kind]);
}

// ---------- Shopify（吉伊卡哇市場、Nagano Market、もぐもぐ本舗）----------

function shopifyHandle(url: URL) {
  return url.pathname.match(/^(?:\/[a-z]{2}(?:-[a-z]+)?)?(?:\/collections\/[^/]+)?\/products\/([^/?#]+)\/?$/i)?.[1] ?? null;
}

function shopifyCollection(url: URL) {
  return url.pathname.match(/^(?:\/[a-z]{2}(?:-[a-z]+)?)?\/collections\/([^/?#]+)\/?$/i)?.[1] ?? null;
}

// Shopify 會依連線地區換幣別（Vercel 在美國就回美元）。一律帶 country=JP＆currency=JPY，
// 並讀 .json（不是 .js）：.json 的每個款式都附 price_currency，可以確認真的是日圓。
const SHOPIFY_JAPAN = "country=JP&currency=JPY";

function notYen(currency: string) {
  return `網站回傳的價格是 ${currency}，不是日圓，沒有存價格，請到官網確認日圓價格後手動填。`;
}

function shopifyFromJson(data: unknown, sourceUrl: string, base: URL): ExtractedProduct[] {
  const shop = record(record(data).product);
  const title = text(shop.title);
  if (!title || !Array.isArray(shop.variants)) throw new Error("商品資料格式不符。");
  const imageRows = array(shop.images).map((image) => record(image));
  const images = [...new Set(imageRows.map((image) => cleanImage(text(image.src), base)).filter(Boolean))];
  const imageById = new Map(imageRows.map((image) => [String(image.id), cleanImage(text(image.src), base)]));
  // 款式沒有 image_id 時，看圖片的 variant_ids 有沒有指到這個款式
  const imageByVariant = new Map(imageRows.flatMap((image) => array(image.variant_ids).map((id) => [String(id), cleanImage(text(image.src), base)] as const)));
  const options = array(shop.options).map((option) => record(option));
  const kinds = options.map((option) => optionKind(text(option.name), array(option.values).map((value) => text(value))));
  // .json 的價格是一般單位的字串（"3080.00"），幣別在 price_currency
  const currencies = new Set<string>();
  const variants = shop.variants.map((item) => {
    const row = record(item);
    const currency = text(row.price_currency).toUpperCase();
    if (currency) currencies.add(currency);
    const image = imageById.get(String(row.image_id)) || imageByVariant.get(String(row.id)) || "";
    const values = [row.option1, row.option2, row.option3].map((value) => text(value)).slice(0, Math.max(1, options.length));
    return { name: text(row.title), values, jpy: currency === "JPY" ? yen(row.price) : null, image };
  });
  const other = [...currencies].find((currency) => currency !== "JPY");
  return groupVariants({
    sourceUrl, originalName: title.slice(0, 240), jpy: other ? null : variants[0]?.jpy ?? null,
    images, description: htmlToText(text(shop.body_html)),
    ...(other ? { priceNote: notYen(other) } : currencies.size ? {} : { priceNote: "網站沒有標示幣別，請確認價格是日圓。" }),
  }, other ? variants.map((variant) => ({ ...variant, jpy: null })) : variants, kinds.length ? kinds : ["style"]);
}

// 另存的 Shopify 商品頁：名稱／圖片讀 JSON-LD，款式和價格讀頁面裡的
// `var meta = {"product":{...}}`（ShopifyAnalytics，價格也是日圓 ×100）。
function shopifyFromHtml(html: string, base: URL): ExtractResult {
  const generic = genericProducts(html, base);
  if (generic.kind === "links") return generic;
  let first = generic.products[0];
  if (!first) return generic;
  // 商品圖庫（Dawn 系佈景的 media-gallery／.product__media），不含推薦商品的圖
  const $ = load(html);
  const gallery = $("media-gallery img, [id^='MainProduct'] .product__media img, .product__media-wrapper img").toArray()
    .map((img) => cleanImage($(img).attr("data-src") || ($(img).attr("srcset") || "").split(",").pop()?.trim().split(" ")[0] || $(img).attr("src") || "", base))
    .filter(Boolean);
  if (gallery.length) first = { ...first, images: [...new Set([...first.images, ...gallery])].slice(0, 20) };
  // 另存網頁時的幣別（在美國等地另存會是美元）
  const currency = (html.match(/Shopify\.currency\s*=\s*\{\s*"active"\s*:\s*"(\w+)"/)?.[1] || "").toUpperCase();
  if (currency && currency !== "JPY") {
    return { kind: "products", products: generic.products.map((product, index) => ({
      ...(index === 0 ? first : product), jpy: null, priceNote: notYen(currency),
    })) };
  }
  const metaText = html.match(/var meta = (\{"product":[\s\S]*?\});\s*\n/)?.[1];
  if (!metaText) return { kind: "products", products: [first, ...generic.products.slice(1)] };
  try {
    const product = record(record(JSON.parse(metaText)).product);
    const variants = array(product.variants).map((item) => {
      const row = record(item);
      const amount = Number(row.price);
      return { name: text(row.public_title), jpy: Number.isFinite(amount) && amount > 0 ? yen(Math.round(amount / 100)) : null, image: "" };
    });
    const base0 = { ...first, sourceUrl: first.sourceUrl.replace(/\/(?:[a-z]{2}(?:-[a-z]+)?)\/products\//i, "/products/") };
    return { kind: "products", products: groupByNames({ ...base0, jpy: first.jpy ?? variants[0]?.jpy ?? null }, variants) };
  } catch {
    return generic;
  }
}

// 分類頁一頁讀 50 件（一次讀太多 JSON 會太大），最多讀 10 頁＝500 件（夠算總數）
const COLLECTION_PAGE_SIZE = 50;
const COLLECTION_MAX_PAGES = 10;
// 網址加上 pk_from=81 代表從第 81 件開始（分類頁超過一批上限時，下一批用）
const COLLECTION_FROM = "pk_from";

/**
 * Shopify 分類頁的全部商品（自動讀下一頁，直到沒有商品）。分類頁的 JSON 已經有
 * 品名、價格、圖片、款式，不用再一個一個打開商品頁（一次打 70 頁會被網站限流）。
 */
async function shopifyCollectionItems(url: URL, collection: string) {
  const items: { url: string; data: Fields }[] = [];
  let capped = false;
  for (let page = 1; page <= COLLECTION_MAX_PAGES; page += 1) {
    const data = record(await readJson(`${url.origin}/collections/${collection}/products.json?limit=${COLLECTION_PAGE_SIZE}&page=${page}&${SHOPIFY_JAPAN}`));
    const rows = array(data.products).map((item) => record(item));
    for (const row of rows) {
      const handle = text(row.handle);
      const link = handle ? `${url.origin}/products/${handle}` : "";
      if (link && !items.some((item) => item.url === link)) items.push({ url: link, data: row });
    }
    if (rows.length < COLLECTION_PAGE_SIZE) break;
    // 讀到上限頁數還是滿的：實際件數比算到的多
    if (page === COLLECTION_MAX_PAGES) capped = true;
  }
  return Object.assign(items, { capped });
}


/** 分類頁 JSON 的一件商品 → 跟商品頁 .json 一樣的格式。這幾家都是日本店，價格是日圓。 */
function collectionProduct(row: Fields) {
  return {
    product: {
      ...row,
      variants: array(row.variants).map((item) => {
        const variant = record(item);
        return { ...variant, price_currency: text(variant.price_currency) || "JPY", image_id: variant.image_id ?? record(variant.featured_image).id };
      }),
    },
  };
}

function collectionStart(url: URL) {
  return Math.max(1, Math.floor(Number(url.searchParams.get(COLLECTION_FROM)) || 1));
}

/** 採集前先數一下：分類頁共幾件、這批會抓幾件（給確認卡顯示）。不是分類頁回 null。 */
export async function previewOfficeSource(input: string): Promise<{ total: number; take: number; from: number; capped: boolean } | null> {
  const url = publicImportUrl(input);
  const collection = SHOPIFY_HOSTS.has(url.hostname) ? shopifyCollection(url) : null;
  if (!collection) return null;
  const items = await shopifyCollectionItems(url, collection);
  const from = collectionStart(url);
  return { total: items.length, capped: items.capped, from, take: Math.max(0, Math.min(OFFICE_BATCH_PRODUCT_LIMIT, items.length - from + 1)) };
}

async function extractShopify(url: URL): Promise<ExtractResult> {
  const collection = shopifyCollection(url);
  if (collection) {
    const all = await shopifyCollectionItems(url, collection);
    if (!all.length) throw new Error("這個分類頁沒有商品。");
    const from = collectionStart(url);
    const picked = all.slice(from - 1, from - 1 + OFFICE_BATCH_PRODUCT_LIMIT);
    if (!picked.length) throw new Error(`這個分類頁只有 ${all.length} 件，沒有第 ${from} 件以後的商品。`);
    const rest = all.length - (from - 1) - picked.length;
    const next = new URL(url.href);
    next.searchParams.set(COLLECTION_FROM, String(from + picked.length));
    const products = picked.flatMap((item) => {
      try {
        return shopifyFromJson(collectionProduct(item.data), item.url, url);
      } catch {
        return [];
      }
    });
    if (!products.length) throw new Error("分類頁的商品資料讀不出來。");
    return {
      kind: "products", products,
      note: from > 1 ? `分類頁共 ${all.length} 件${all.capped ? "以上" : ""}，這批抓第 ${from}～${from + picked.length - 1} 件` : `分類頁共 ${all.length} 件${all.capped ? "以上" : ""}`,
      ...(rest > 0 ? { more: { count: rest, nextUrl: next.href, ...(all.capped ? { atLeast: true } : {}) } } : {}),
    };
  }
  const handle = shopifyHandle(url);
  if (!handle) throw new Error("請貼商品頁網址（網址裡有 /products/）。");
  // nagano-market.jp/zh-hant/... 也一律讀日文原站的資料，拿日文原名。
  const sourceUrl = `${url.origin}/products/${handle}`;
  return { kind: "products", products: shopifyFromJson(await readJson(`${sourceUrl}.json?${SHOPIFY_JAPAN}`), sourceUrl, url) };
}

// ---------- 三麗鷗 ----------

const SANRIO_PRICE = /^(?:\d+[.．、]\s*)?(.+?)[\s　]*(?:価格[\s　:：]*)?(?:各)?[\s　]*([\d,，]+)\s*円/;

function sanrioTitle($: CheerioAPI) {
  return squash($("h1").first().text() || $('meta[property="og:title"]').attr("content")?.split("｜")[0] || "")
    .replace(/^【[^】]*】\s*/, "");
}

function parseSanrioNews(html: string, base: URL): ExtractedProduct[] {
  const $ = load(html);
  const sourceUrl = canonicalProductUrl(base.href).href;
  const series = sanrioTitle($);
  const content = $(".c-editor-content").length ? $(".c-editor-content") : $("main");
  const allImages = [...new Set(content.find("img").toArray()
    .map((img) => cleanImage($(img).attr("data-src") || $(img).attr("src") || "", base))
    .filter((src) => src && /\/wp-content\/uploads\//.test(src)))];
  const products: ExtractedProduct[] = [];
  const add = (name: string, price: string, description: string, image: string) => {
    const label = squash(name).replace(/[\s　]+$/, "");
    if (!label || products.some((item) => item.variantLabel === label)) return;
    const images = image ? [image, ...allImages.filter((src) => src !== image)] : allImages;
    products.push({
      sourceKey: `${sourceUrl}#${products.length + 1}-${label}`,
      sourceUrl, variantLabel: label, seriesName: series || undefined,
      originalName: (series && !label.includes(series) ? `${series} ${label}` : label).slice(0, 240),
      jpy: yen(price), images, coverImage: image || images[0], description: description.slice(0, 1500),
    });
  };

  // 版型一：每個商品一個 .c-detail-figure（圖＋「1.名稱　　各2,497円」說明）
  content.find(".c-detail-figure").each((_, figure) => {
    const caption = $(figure).find("figcaption");
    const lines = caption.html()?.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n") ?? "";
    const rows = load(`<div id="x">${lines}</div>`)("#x").text().split("\n").map(squash).filter(Boolean);
    const head = rows.findIndex((row) => SANRIO_PRICE.test(row));
    if (head < 0) return;
    const [, name, price] = rows[head].match(SANRIO_PRICE)!;
    const image = cleanImage($(figure).find("img").first().attr("data-src") || $(figure).find("img").first().attr("src") || "", base);
    add(name, price, rows.slice(head + 1).join("\n"), image);
  });

  // 版型二：清單文字「ぬいぐるみ（全4種）<br>価格　各3,960円」
  if (!products.length) {
    content.find("li, p, td").each((_, element) => {
      if ($(element).find("li, p").length) return;
      const rows = ($(element).html() ?? "").replace(/<br\s*\/?>/gi, "\n").split("\n")
        .map((row) => squash(load(`<div id="x">${row}</div>`)("#x").text())).filter(Boolean);
      const joined = rows.join(" ");
      const match = joined.match(SANRIO_PRICE);
      if (match && match[1].length <= 80) add(match[1], match[2], "", "");
    });
  }
  return products.slice(0, 40);
}

async function extractSanrio(url: URL, html?: string): Promise<ExtractResult> {
  if (/^\/goods\/?$/.test(url.pathname)) {
    if (html) throw new Error("商品列表頁請直接貼網址，不用上傳 HTML。");
    const api = new URL("https://www.sanrio.co.jp/wp-json/wp/v2/news");
    for (const key of ["categories", "chara", "tags"]) {
      const value = url.searchParams.get(key);
      if (value && /^[\d,]+$/.test(value)) api.searchParams.set(key, value);
    }
    api.searchParams.set("page", String(Math.max(1, Number(url.searchParams.get("pg")) || 1)));
    api.searchParams.set("per_page", "12");
    api.searchParams.set("_fields", "link");
    const urls = array(await readJson(api.href)).flatMap((item) => {
      const link = text(record(item).link);
      return /^https:\/\/www\.sanrio\.co\.jp\/news\//.test(link) ? [link] : [];
    });
    if (!urls.length) throw new Error("這一頁沒有商品新聞。");
    return { kind: "links", urls, note: `商品列表第 ${api.searchParams.get("page")} 頁，找到 ${urls.length} 則商品新聞` };
  }
  const page = html ? { html, url } : await readHtml(url.href);
  const products = parseSanrioNews(page.html, page.url);
  if (!products.length) throw new Error("這一頁沒有找到「名稱＋價格（円）」的商品。");
  return { kind: "products", products };
}

// ---------- Disney ----------

function parseDisney(html: string, base: URL): ExtractedProduct[] {
  const $ = load(html);
  const sourceUrl = canonicalProductUrl(base.href).href;
  const code = base.pathname.match(/\/goods\/([\w-]+)\.html/)?.[1] ?? "";
  const generic = (() => {
    try {
      const result = parseSourceProduct(html, base);
      return result.kind === "product" ? result.product : null;
    } catch {
      return null;
    }
  })();
  const name = squash(generic?.originalName || $("h1.product-name, h1").first().text() || $('meta[property="og:title"]').attr("content") || "")
    .replace(/\s*[|｜].*$/, "");
  const priceText = $('[itemprop="price"]').attr("content")
    || $(".price .value").first().attr("content")
    || $(".price .sales .value, .product-detail .price").first().text()
    || "";
  const jpy = generic?.jpy ?? yen(priceText.match(/[\d,]+/)?.[0]) ?? yen($("body").text().match(/[¥￥]\s*([\d,]+)|([\d,]+)\s*円\s*[（(]税込/)?.slice(1).find(Boolean));
  const images = new Set<string>(generic?.images ?? []);
  $("img, source").each((_, element) => {
    for (const raw of [$(element).attr("data-src"), $(element).attr("src"), ...(($(element).attr("srcset") || "").split(",").map((part) => part.trim().split(" ")[0]))]) {
      if (!raw || !/\/is\/image\/ShopDisneyJPPI\//.test(raw)) continue;
      const src = cleanImage(raw, base);
      if (!src) continue;
      const image = new URL(src);
      if (code && !image.pathname.includes(code)) continue;
      image.search = "?fmt=jpeg&qlt=90&wid=1200&hei=1200&fit=fit,1";
      images.add(image.href);
    }
  });
  const variants: { name: string; jpy: number | null; image: string }[] = [];
  $("[data-attr-value]").each((_, element) => {
    const label = squash($(element).attr("data-attr-display-value") || $(element).attr("aria-label") || $(element).text());
    if (label && !variants.some((item) => item.name === label)) variants.push({ name: label, jpy: null, image: "" });
  });
  if (!name) throw new Error("這個頁面沒有找到商品名稱。請確認另存的是商品頁。");
  return splitVariants({
    sourceUrl, originalName: name.slice(0, 240), jpy, images: [...images],
    description: squash($('meta[name="description"]').attr("content") || generic?.originalName || "").slice(0, 1500),
  }, variants);
}

async function extractDisney(url: URL, html?: string): Promise<ExtractResult> {
  if (!/\/goods\/[\w-]+\.html$/.test(url.pathname)) throw new Error("請貼 Disney 商品頁網址（/goods/○○○.html）。");
  const page = html ? { html, url } : await readHtml(url.href);
  return { kind: "products", products: parseDisney(page.html, page.url) };
}

// ---------- 通用（ちいかわぽけっと等有 JSON-LD 的商品頁）----------

function genericProducts(html: string, base: URL, grouping = false): ExtractResult {
  const result = parseSourceProduct(html, base);
  if (result.kind === "collection") return { kind: "links", urls: result.urls, note: `清單頁找到 ${result.urls.length} 個商品` };
  const $ = load(html);
  const product = result.product;
  // JSON-LD 只收日圓的價格；頁面標的是別的幣別就說明原因
  const currency = (html.match(/"priceCurrency"\s*:\s*"(\w+)"/)?.[1] || "").toUpperCase();
  const priceNote = product.jpy === null && currency && currency !== "JPY" ? notYen(currency) : undefined;
  return {
    kind: "products",
    products: (grouping ? groupByNames : splitVariants)({
      sourceUrl: product.sourceUrl, originalName: product.originalName, jpy: product.jpy, images: product.images, priceNote,
      description: squash($('meta[property="og:description"]').attr("content") || $('meta[name="description"]').attr("content") || "").slice(0, 1500),
    }, product.variants.map((variant) => ({ name: variant.name, jpy: variant.jpy ?? null, image: variant.image }))),
  };
}

export async function extractOfficeSource(input: string, html?: string): Promise<ExtractResult> {
  const url = publicImportUrl(input);
  if (url.hostname === "www.sanrio.co.jp") return extractSanrio(url, html);
  if (url.hostname === "shopdisney.disney.co.jp") return extractDisney(url, html);
  if (SHOPIFY_HOSTS.has(url.hostname)) {
    if (html) return shopifyFromHtml(html, url);
    return extractShopify(url);
  }
  // 吉伊卡哇 pocket 的列表頁（網址沒有 /products/{handle}）：商品是瀏覽器端才畫出來的，要用無頭瀏覽器渲染
  if (!html && url.hostname === "chiikawa-pocket-goods-store.com" && !/^\/products\/[^/]+/.test(url.pathname)) {
    let rendered;
    try { rendered = await renderProductList(url.href, OFFICE_BATCH_PRODUCT_LIMIT); } catch (error) {
      console.error("[office-list-render] extract failed", url.href, error instanceof Error ? error.message : String(error));
      throw new Error(LIST_RENDER_FAILED);
    }
    if (!rendered.urls.length) throw new Error(LIST_RENDER_FAILED);
    return {
      kind: "links", urls: rendered.urls, note: `列表頁找到 ${rendered.urls.length} 個商品`,
      ...(rendered.nextUrl ? { more: { count: rendered.leftover ?? rendered.urls.length, nextUrl: rendered.nextUrl, atLeast: true } } : {}),
    };
  }
  const page = html ? { html, url } : await readHtml(url.href);
  return genericProducts(page.html, page.url, url.hostname === "chiikawa-pocket-goods-store.com");
}
