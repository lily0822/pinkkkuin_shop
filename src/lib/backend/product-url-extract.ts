import "server-only";

import { load } from "cheerio";
import { publicImportUrl, readPublicImportFile } from "./import-public-file";
import { IMPORT_LIMIT, type ProductImportLookup, type SourceProduct } from "@/app/ai-office/product-url-data";

type Fields = Record<string, unknown>;
function record(value: unknown): Fields {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Fields : {};
}
const array = (value: unknown): unknown[] => value == null ? [] : Array.isArray(value) ? value : [value];
const string = (value: unknown) => typeof value === "string" ? value.trim() : "";

export function canonicalProductUrl(input: string) {
  const url = publicImportUrl(input);
  if (url.hostname === "chiikawamarket.jp") {
    const handle = url.pathname.match(/(?:^|\/)products\/([a-z0-9_-]+)\/?$/i)?.[1];
    if (handle) return new URL(`/products/${handle}`, url.origin);
  }
  for (const key of Array.from(url.searchParams.keys())) {
    if (/^utm_/i.test(key) || ["fbclid", "gclid"].includes(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return url;
}

function imageUrl(value: unknown, base: URL) {
  const raw = string(value) || string(record(value).url) || string(record(value).contentUrl) || string(record(value).src);
  if (!raw) return "";
  try {
    const url = publicImportUrl(new URL(raw, base).href);
    if (/\.(svg|gif)(?:$|\?)/i.test(url.pathname) || /(?:^|[/_.-])(logo|banner|icon|advert)(?:[/_.-]|$)/i.test(url.pathname)) return "";
    // Shopify emits multiple width variants of the same file.
    if (url.hostname === "cdn.shopify.com" || url.pathname.startsWith("/cdn/shop/")) {
      ["width", "height", "crop", "format", "v"].forEach((param) => url.searchParams.delete(param));
    }
    return url.href;
  } catch {
    return "";
  }
}

function structuredNodes($: ReturnType<typeof load>) {
  const nodes: Fields[] = [];
  function visit(value: unknown, depth = 0) {
    if (depth > 5) return;
    for (const entry of array(value)) {
      const node = record(entry);
      nodes.push(node);
      for (const field of ["@graph", "mainEntity", "hasVariant"]) visit(node[field], depth + 1);
    }
  }
  $('script[type="application/ld+json"]').each((_, element) => {
    try { visit(JSON.parse($(element).text())); } catch { /* Other metadata can still be used. */ }
  });
  return nodes;
}

function yen(value: unknown) {
  const raw = String(value ?? "").replace(/,/g, "").trim();
  if (!/^\d+(?:\.0+)?$/.test(raw)) return null;
  const amount = Number(raw);
  return Number.isSafeInteger(amount) && amount > 0 && amount <= 100_000_000 ? amount : null;
}

function productPrice(offers: unknown) {
  for (const item of array(offers)) {
    const row = record(item);
    if (String(row.priceCurrency).toUpperCase() !== "JPY") continue;
    const amount = yen(row.price ?? row.highPrice ?? record(row.priceSpecification).price);
    // A range without a single price needs review.
    if (amount !== null && (row.lowPrice == null || yen(row.lowPrice) === amount)) return amount;
  }
  return null;
}

export function parseSourceProduct(html: string, base: URL): ProductImportLookup {
  const $ = load(html);
  const chiikawa = base.hostname === "chiikawamarket.jp";
  if (chiikawa && /^\/collections\/[^/]+\/?$/.test(base.pathname)) {
    const urls = new Map<string, string>();
    const collectionPath = base.pathname.replace(/\/$/, "");
    const collectionProducts = `${collectionPath}/products/`;
    $("main a[href], #product-grid a[href]").each((_, element) => {
      const href = $(element).attr("href");
      if (!href) return;
      let url: URL;
      try { url = new URL(href, base); } catch { return; }
      if (url.hostname !== base.hostname || !(
        (url.pathname.startsWith(collectionProducts) && /^[\w-]+\/?$/.test(url.pathname.slice(collectionProducts.length)))
        || ($(element).closest("#product-grid, .product-grid, [data-product-grid]").length && /^\/products\/[\w-]+\/?$/.test(url.pathname))
      )) return;
      urls.set(canonicalProductUrl(url.href).href, url.href);
    });
    if (!urls.size) throw new Error("集合頁沒有可辨識的商品連結，請貼個別商品網址。");
    if (urls.size > IMPORT_LIMIT) throw new Error(`這一頁有 ${urls.size} 筆商品，請分批貼商品詳情網址（每批最多 ${IMPORT_LIMIT} 筆）。`);
    const pages = new Set<string>();
    $("main a[href*='page=']").each((_, element) => {
      try {
        const page = new URL($(element).attr("href") || "", base);
        if (page.origin !== base.origin || page.pathname !== collectionPath || !/^[1-9]\d*$/.test(page.searchParams.get("page") || "")) return;
        pages.add(page.href);
      } catch { /* Ignore invalid pagination links. */ }
    });
    const matchedTotal = $("main").text().match(/(?:^|\s)([\d,]+)\s*商品(?:\s|$)/);
    return { kind: "collection", urls: [...urls.values()], pages: [...pages], total: matchedTotal ? Number(matchedTotal[1].replaceAll(",", "")) : pages.size ? null : urls.size };
  }

  const nodes = structuredNodes($);
  const candidates = nodes.filter((node) => array(node["@type"]).some((type) => /(?:^|[/#])Product(?:Group)?$/.test(String(type))));
  const sourceUrl = canonicalProductUrl(base.href).href;
  const matching = candidates.find((node) => {
    const candidateUrl = string(node.url) || string(node["@id"]);
    if (!candidateUrl) return false;
    try { return canonicalProductUrl(new URL(candidateUrl, base).href).href === sourceUrl; } catch { return false; }
  });
  const product = matching ?? (candidates.length === 1 ? candidates[0] : {});
  const meta = (key: string) => $(`meta[property="${key}"], meta[name="${key}"]`).first().attr("content")?.trim() || "";
  const legitimate = Boolean(Object.keys(product).length || meta("og:type") === "product"
    || meta("product:price:currency") || (chiikawa && /\/products\//.test(base.pathname)));
  if (!legitimate) throw new Error("頁面未提供可識別的商品資料，請手動補入。");

  const originalName = (string(product.name) || $("main h1").first().text().trim() || meta("og:title")).slice(0, 240);
  const jpy = productPrice(product.offers)
    ?? (meta("product:price:currency").toUpperCase() === "JPY" ? yen(meta("product:price:amount")) : null);
  const images = new Set(array(product.image).map((value) => imageUrl(value, base)).filter(Boolean));
  if (chiikawa) {
    $("main media-gallery img, main [id^='Slider-Gallery'] img, main [data-product-media] img").each((_, img) => {
      const href = imageUrl($(img).attr("data-src") || $(img).attr("src"), base);
      if (href) images.add(href);
    });
  }
  if (!images.size) {
    const primary = imageUrl(meta("og:image"), base);
    if (primary) images.add(primary);
  }
  const variants = array(product.hasVariant).flatMap((item) => {
    const row = record(item);
    const name = string(row.name);
    const image = imageUrl(array(row.image)[0], base);
    if (image) images.add(image);
    return name ? [{ name, image, jpy: productPrice(row.offers) }] : [];
  });
  return { kind: "product", product: {
    sourceUrl, originalName, jpy, images: [...images], variants: variants.slice(0, 30),
    incomplete: [
      !originalName && "日文品名", jpy === null && "日圓價格", !images.size && "商品圖片",
      !variants.length && "款式（若有）",
    ].filter((value): value is string => typeof value === "string"),
  } };
}

async function enrichChiikawa(product: SourceProduct): Promise<SourceProduct> {
  const url = new URL(product.sourceUrl);
  if (url.hostname !== "chiikawamarket.jp" || !/^\/products\/[\w-]+$/.test(url.pathname)) return product;
  try {
    const file = await readPublicImportFile(`${url.href}.js`, 1_000_000, "application/json");
    const shop = record(JSON.parse(file.bytes.toString("utf8")));
    if (!shop.id || !shop.title || !Array.isArray(shop.variants)) return product;
    const images = new Set([...array(shop.images).map((item) => imageUrl(item, url)), ...product.images].filter(Boolean));
    const variants = shop.variants.flatMap((item) => {
      const row = record(item);
      const name = string(row.public_title) || string(row.title);
      const image = imageUrl(row.featured_image, url);
      if (image) images.add(image);
      // Shopify Ajax returns minor units even when the storefront displays whole yen.
      const jpy = product.jpy === null ? null : yen(Number(row.compare_at_price || row.price) / 100);
      return name && name !== "Default Title" ? [{ name, image, jpy }] : [];
    });
    const jpy = product.jpy;
    return { ...product, jpy, images: [...images], variants: variants.slice(0, 30),
      incomplete: product.incomplete.filter((key) =>
        (key !== "款式（若有）") && (key !== "日圓價格" || jpy === null) && (key !== "商品圖片" || !images.size)),
    };
  } catch {
    return product;
  }
}

export async function extractProductUrl(input: string) {
  // Read the original path first, since collection product links can carry launch context.
  const file = await readPublicImportFile(input, 3_000_000, "text/html");
  if (!/^text\/html\b/i.test(file.type)) throw new Error("來源未回傳商品網頁。");
  const charset = file.type.match(/charset=([\w-]+)/i)?.[1] ?? "utf-8";
  const result = parseSourceProduct(new TextDecoder(charset).decode(file.bytes), file.url);
  if (result.kind === "product") result.product = await enrichChiikawa(result.product);
  return result;
}
