import { createHash, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { backendRateLimit } from "@/lib/backend-security";
import { officeGuard } from "@/lib/office/guard";
import { gatewayToken, translateBatch } from "@/lib/office/ai";
import { BatchStateError, createBatch, deleteBatch, getBatch, lastPreorderRate, listBatches, updateBatch } from "@/lib/office/batches";
import { notifyOffice } from "@/lib/office/notify";
import { extractOfficeSource, isSupportedOfficeHost, previewOfficeSource, SourceBlockedError } from "@/lib/backend/office-source-extract";
import { publicImportUrl, readPublicImportFile } from "@/lib/backend/import-public-file";
import { normalizeUrl } from "@/lib/office/urls";
import { configureCloudinary, destroyImagePrefix, destroyImages, uploadBuffer } from "@/lib/backend/cloudinary-upload";
import { BackendProductSaveError, saveBackendProduct, type BackendProductPayload } from "@/lib/backend/product-sync";
import { listBackendSeries, saveBackendSeries } from "@/lib/backend/product-series-sync";
import { listBackendCategories } from "@/lib/backend/category-sync";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { CUSTOM_VARIANT_KEY } from "@/app/ai-office/office-publish-form";
import { containsCardNumber } from "@/app/ai-office/chat-input";
import {
  emptySeriesPlan, nameNotes, nameWithoutNotes, OFFICE_BATCH_PRODUCT_LIMIT, OFFICE_BATCH_URL_LIMIT, priceWarning, productSourceKeys,
  SERIES_PLAN_STEPS, splitProduct, twdFromYen, variantTwd,
  type OfficeBatch, type OfficePublishVariant, type OfficeVariant, type OfficeSeriesCover, type OfficeSeriesPlan, type OfficeProduct, type OfficePublishItem, type OfficePublishState, type OfficeSeriesDraft, type OfficeSource,
} from "@/app/ai-office/office-batch-types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const IMAGE_LIMIT = 8 * 1024 * 1024;
const IMAGE_MIME = "image/jpeg,image/png,image/webp";
const MAX_IMAGES_PER_PRODUCT = 12;
const MAX_VARIANTS_PER_PRODUCT = 100;
// 使用者在「多規格設定」丟進來的規格圖，暫存在這個資料夾（後面接批次單 id）
const VARIANT_FOLDER = "products/office-variants";
const digest = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const clean = (value: unknown, limit: number) => typeof value === "string" ? value.trim().slice(0, limit) : "";

function fail(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

function ok(batch: OfficeBatch, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ ok: true, batch, ...extra });
}

function integer(value: unknown, min: number, max: number) {
  if (value === null || value === undefined || value === "") return null;
  const amount = Number(String(value).replace(/,/g, ""));
  return Number.isInteger(amount) && amount >= min && amount <= max ? amount : NaN;
}

function legacyIdFor(sourceKey: string) {
  return `office-${digest(sourceKey).slice(0, 24)}`;
}

function raster(bytes: Buffer) {
  return bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
    || bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    || (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP");
}

// ---------- 重複提醒：這個來源已經上架過 ----------

/** 一筆商品對應到的來源：有規格時，每個規格（官網款式或合併前那一列）也各算一個來源。 */
function sourcesOf(product: OfficeProduct): { sourceKey: string; sourceUrl: string }[] {
  const list = [{ sourceKey: product.sourceKey, sourceUrl: product.sourceUrl }];
  if (product.parentKey) list.push({ sourceKey: product.parentKey, sourceUrl: product.sourceUrl });
  for (const variant of product.variants ?? []) {
    if (variant.origin) list.push(...sourcesOf(variant.origin));
    else list.push({ sourceKey: `${product.sourceUrl}#${variant.key}`, sourceUrl: product.sourceUrl });
  }
  return list;
}

async function findDuplicates(batchProducts: OfficeProduct[]) {
  if (!batchProducts.length) return [];
  const supabase = createSupabaseServiceClient();
  // 規格也要查：同一筆商品的每個來源都拿來比對，任何一個上架過就提醒
  const products = batchProducts.flatMap((product) => sourcesOf(product).map((source) => ({ ...source, id: product.id })));
  const byLegacy = new Map<string, string[]>();
  for (const product of products) {
    for (const id of [legacyIdFor(product.sourceKey), `url-import-${digest(product.sourceUrl).slice(0, 32)}`]) {
      byLegacy.set(id, [...(byLegacy.get(id) ?? []), product.id]);
    }
  }
  const duplicates = new Set<string>();
  const legacyIds = [...byLegacy.keys()];
  for (let start = 0; start < legacyIds.length; start += 100) {
    const { data, error } = await supabase.from("products").select("legacy_id").in("legacy_id", legacyIds.slice(start, start + 100));
    if (error) throw error;
    for (const row of data ?? []) (byLegacy.get(String(row.legacy_id)) ?? []).forEach((id) => duplicates.add(id));
    // 允許重複上架時用的是 office-xxx-時間 這種 id，前綴也要算
  }
  const prefixes = products.map((product) => ({ id: product.id, prefix: `${legacyIdFor(product.sourceKey)}-` }));
  for (const { id, prefix } of prefixes) {
    if (duplicates.has(id)) continue;
    const { data } = await supabase.from("products").select("id").like("legacy_id", `${prefix}%`).limit(1);
    if (data?.length) duplicates.add(id);
  }
  // 只有「一個網址＝一個商品」的才用規格連結比對（三麗鷗新聞頁一頁多商品，不能用網址判斷）
  const single = products.filter((product) => product.sourceKey === product.sourceUrl);
  if (single.length) {
    const { data } = await supabase.from("product_variants").select("product_url").in("product_url", [...new Set(single.map((product) => product.sourceUrl))]);
    const urls = new Set((data ?? []).map((row) => String(row.product_url)));
    single.forEach((product) => { if (urls.has(product.sourceUrl)) duplicates.add(product.id); });
  }
  return [...duplicates];
}

// ---------- 莓莓：採集 ----------

function parseUrls(value: unknown) {
  const list = Array.isArray(value) ? value : [];
  const urls: string[] = [];
  for (const item of list) {
    const raw = clean(item, 2048);
    if (!raw) continue;
    let url: URL;
    try { url = publicImportUrl(normalizeUrl(raw) ?? raw); } catch { throw new BatchStateError(`這不是可以讀取的公開網址：${raw}`); }
    if (!urls.includes(url.href)) urls.push(url.href);
  }
  return urls;
}

async function translateMissing(request: NextRequest, products: OfficeProduct[], withSeries = false) {
  const pending = products.filter((product) => !product.translated && !product.name);
  if (!pending.length) return { products, failed: 0, seriesName: "" };
  const { names, seriesName } = await translateBatch(gatewayToken(request), pending.map((product) => nameWithoutNotes(product.originalName)), withSeries);
  const translated = new Map(pending.map((product, index) => [product.id, names[index]]));
  let failed = 0;
  const next = products.map((product) => {
    if (!translated.has(product.id)) return product;
    const name = translated.get(product.id);
    if (!name) failed += 1;
    return name ? { ...product, name, translated: true } : product;
  });
  return { products: next, failed, seriesName };
}

async function extract(request: NextRequest, batch: OfficeBatch, sourceUrl: string, html?: string) {
  const index = batch.sources.findIndex((source) => source.url === sourceUrl);
  if (index < 0) throw new BatchStateError("這個網址不在批次單裡。");
  const sources = [...batch.sources];
  let products = [...batch.products];
  const url = new URL(sourceUrl);
  try {
    const result = await extractOfficeSource(sourceUrl, html);
    if (result.kind === "links") {
      // 從分類頁展開的商品網址，一批最多跟商品上限一樣（80 個）
      const room = OFFICE_BATCH_PRODUCT_LIMIT - sources.filter((source) => source.from).length;
      const unseen = result.urls.filter((link) => !sources.some((source) => source.url === link));
      const fresh = unseen.slice(0, Math.max(0, room));
      sources.push(...fresh.map((link): OfficeSource => ({ url: link, status: "pending", from: sourceUrl })));
      const skipped = unseen.length - fresh.length;
      const more = result.more;
      sources[index] = {
        url: sourceUrl, status: "done", count: 0,
        reason: [
          result.note,
          more ? `一批最多 ${OFFICE_BATCH_PRODUCT_LIMIT} 件，還有 ${more.count} 件沒抓，可以再開一批` : "",
          skipped > 0 ? `一批最多 ${OFFICE_BATCH_PRODUCT_LIMIT} 個商品網址，${skipped} 個沒放進來` : "",
        ].filter(Boolean).join("；"),
        ...(more ? { more } : {}),
      };
    } else {
      const known = new Set(products.flatMap((product) => [product.sourceKey, ...productSourceKeys(product)]));
      const room = OFFICE_BATCH_PRODUCT_LIMIT - products.length;
      const added: OfficeProduct[] = result.products.filter((item) => !known.has(item.sourceKey)).slice(0, Math.max(0, room)).map((item) => ({
        id: randomUUID().slice(0, 12),
        sourceKey: item.sourceKey,
        sourceUrl: item.sourceUrl,
        originalName: item.originalName,
        name: "",
        translated: false,
        jpy: item.jpy,
        twd: twdFromYen(item.jpy),
        images: item.images.slice(0, 20),
        coverImage: item.coverImage,
        // 品名裡的【…】說明搬到描述最前面
        description: [...nameNotes(item.originalName), item.description].filter(Boolean).join("\n").slice(0, 2000),
        variantLabel: item.variantLabel,
        seriesName: item.seriesName,
        ...(item.priceNote ? { priceNote: item.priceNote } : {}),
        ...(item.variants?.length ? { variants: item.variants.map((variant): OfficeVariant => ({ ...variant })) } : {}),
      }));
      products = [...products, ...added];
      const missing = added.filter((item) => item.jpy === null).length;
      const doubtful = added.filter((item) => priceWarning(item, item.jpy)).length;
      sources[index] = {
        url: sourceUrl, status: "done", count: added.length,
        ...(result.more ? { more: result.more } : {}),
        reason: [
          result.note ?? "",
          result.more ? `一批最多 ${OFFICE_BATCH_PRODUCT_LIMIT} 件，還有 ${result.more.count} 件${result.more.atLeast ? "以上" : ""}沒抓，可以再開一批` : "",
          missing ? `${missing} 筆沒有抓到價格` : "",
          doubtful ? `${doubtful} 筆價格要確認` : "",
          added.some((item) => !item.images.length) ? "有商品沒有圖片" : "",
          result.products.length > added.length && room < result.products.length ? `一批最多 ${OFFICE_BATCH_PRODUCT_LIMIT} 筆商品` : "",
        ].filter(Boolean).join("；") || undefined,
      };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "讀取失敗。";
    const reason = isSupportedOfficeHost(url) ? message : `這個網站不在莓莓會讀的 6 個網站裡，用通用讀法也失敗：${message}`;
    sources[index] = { url: sourceUrl, status: "failed", reason, needsHtml: error instanceof SourceBlockedError || !html, from: batch.sources[index].from };
  }
  return { sources, products };
}

async function finishCollect(request: NextRequest, batch: OfficeBatch) {
  // 翻譯品名時順便請 AI 想一個系列名稱，存在批次單裡給糯糯問答用
  const { products, failed, seriesName } = await translateMissing(request, batch.products, true);
  const failedSources = batch.sources.filter((source) => source.status === "failed").length;
  const status = products.length ? "ready" : "failed";
  const saved = await updateBatch(batch.id, {
    status, products, error: products.length ? "" : "這批網址都沒有抓到商品。",
    ...(seriesName && !batch.publish ? { publish: planHolder({ suggestedSeriesName: seriesName }) } : {}),
  }, ["collecting"]);
  if (status === "ready") {
    await notifyOffice({
      penguin: "strawberry", batchNo: saved.batchNo, kind: "collected",
      title: failedSources ? "採集完成，有網址要補資料" : "採集完成，已交給糯糯",
      body: `${products.length} 件商品${failedSources ? `｜${failedSources} 個網址失敗` : ""}${failed ? `｜${failed} 個品名待翻譯` : ""}`,
    });
  } else {
    await notifyOffice({ penguin: "strawberry", batchNo: saved.batchNo, kind: "stuck", title: "卡住了，需要你補資料", body: `0 件商品｜${failedSources} 個網址失敗` });
  }
  return saved;
}

// ---------- 糯糯：上架 ----------

/** 還沒開始上架、只存問答內容時的 publish 欄位（items 是空的）。 */
function planHolder(extra: Partial<OfficePublishState>): OfficePublishState {
  return { productType: "preorder", exchangeRate: null, items: [], results: {}, ...extra };
}

/** 批次單是不是已經按過「確認上架」（有上架項目）。 */
function publishStarted(batch: OfficeBatch) {
  return Boolean(batch.publish?.items.length);
}

const SERIES_COVER_FOLDER = "products/series-new";

function allBatchImages(batch: OfficeBatch) {
  return new Set(batch.products.flatMap((product) => product.images));
}

function parsePlan(value: unknown, batch: OfficeBatch): OfficeSeriesPlan {
  const input = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const pick = <T extends string>(raw: unknown, allowed: readonly T[], fallback: T) => allowed.includes(raw as T) ? raw as T : fallback;
  const number = (raw: unknown, min: number, max: number) => {
    const amount = integer(raw, min, max);
    return amount === null || Number.isNaN(amount) ? null : amount;
  };
  const deadline = clean(input.deadline, 24);
  // 主圖：自己上傳的只能沿用伺服器記錄的那張；抓到的圖要真的在這張批次單裡
  const previous = batch.publish?.plan?.cover;
  const rawCover = (input.cover && typeof input.cover === "object" ? input.cover : {}) as Record<string, unknown>;
  const coverUrl = clean(rawCover.url, 2048);
  let cover: OfficeSeriesCover = { source: "auto", url: "" };
  if (rawCover.source === "upload" && previous?.source === "upload" && previous.url === coverUrl) cover = previous;
  else if (rawCover.source === "scraped" && allBatchImages(batch).has(coverUrl)) cover = { source: "scraped", url: coverUrl };
  return {
    // 舊版一題一題問的步驟（name、ip…summary）一律回到系列設定卡
    step: pick(input.step, SERIES_PLAN_STEPS, typeof input.step === "string" && input.step ? "card" : "type"),
    productType: pick(input.productType, ["", "preorder", "stock"] as const, ""),
    mode: pick(input.mode, ["", "existing", "new"] as const, ""),
    existingId: clean(input.existingId, 100),
    name: clean(input.name, 100),
    ipTagIds: tagIds(input.ipTagIds),
    deadline: /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(deadline) ? deadline : "",
    deadlineInput: clean(input.deadlineInput, 40),
    shipYear: number(input.shipYear, 2020, 2100),
    shipMonth: number(input.shipMonth, 1, 12),
    shipUnknown: input.shipUnknown === true,
    preorderType: input.preorderType === "long_term" ? "long_term" : "short_term",
    cover,
  };
}

/** 使用者自己上傳、但最後沒用在系列上的主圖，要清掉。 */
async function dropUnusedCover(batch: OfficeBatch, keepPublicId?: string) {
  const cover = batch.publish?.plan?.cover;
  if (cover?.source === "upload" && cover.publicId && cover.publicId !== keepPublicId && !batch.publish?.seriesId) {
    await destroyImages([cover.publicId]);
  }
}

async function savePlan(batch: OfficeBatch, value: unknown) {
  if (batch.status !== "ready" && batch.status !== "failed") throw new BatchStateError("這張批次單目前不能修改系列設定。");
  if (publishStarted(batch) && batch.publish?.seriesId) throw new BatchStateError("這批的系列已經建立了，不能再改系列設定。");
  const plan = parsePlan(value, batch);
  const publish = batch.publish ?? planHolder({});
  const saved = await updateBatch(batch.id, { publish: { ...publish, plan } }, ["ready", "failed"]);
  await dropUnusedCover(batch, plan.cover.publicId);
  return saved;
}

/** 使用者在系列設定卡上傳自己的系列主圖：照後台「新增系列」的做法存到 products/series-new/。 */
async function uploadSeriesCover(batch: OfficeBatch, body: Record<string, unknown>) {
  if (batch.status !== "ready" && batch.status !== "failed") throw new BatchStateError("這張批次單目前不能修改系列設定。");
  if (batch.publish?.seriesId) throw new BatchStateError("這批的系列已經建立了，不能再換主圖。");
  const data = typeof body.data === "string" ? body.data : "";
  const bytes = Buffer.from(data, "base64");
  if (!bytes.length || bytes.length > 2_800_000) throw new BatchStateError("系列主圖請小於 2.8 MB。");
  if (!raster(bytes)) throw new BatchStateError("系列主圖請用 JPG、PNG 或 WebP。");
  configureCloudinary();
  const upload = await uploadBuffer(bytes, SERIES_COVER_FOLDER);
  try {
    const fresh = await getBatch(batch.id);
    const publish = fresh.publish ?? planHolder({});
    const plan = { ...emptySeriesPlan, ...(publish.plan ?? {}), cover: { source: "upload" as const, url: upload.secure_url, publicId: upload.public_id } };
    const saved = await updateBatch(batch.id, { publish: { ...publish, plan } }, ["ready", "failed"]);
    await dropUnusedCover(fresh, upload.public_id);
    return saved;
  } catch (error) {
    await destroyImages([upload.public_id]);
    throw error;
  }
}

/** 建立新系列時要用的主圖：自己上傳的直接用；抓到的圖（或預設第一個商品主圖）這時才上傳。 */
async function prepareSeriesCover(batch: OfficeBatch, items: OfficePublishItem[]) {
  const cover = batch.publish?.plan?.cover;
  if (cover?.source === "upload" && cover.url) return { url: cover.url, uploadedId: "" };
  const source = cover?.source === "scraped" && cover.url ? cover.url : items[0]?.images[0];
  if (!source) return { url: "", uploadedId: "" };
  let bytes: Buffer;
  try {
    bytes = (await readPublicImportFile(source, IMAGE_LIMIT, IMAGE_MIME)).bytes;
  } catch (error) {
    throw new BatchStateError(`系列主圖讀不到（${error instanceof Error ? error.message : "連線失敗"}），請在系列設定換一張。`);
  }
  if (!raster(bytes)) throw new BatchStateError("系列主圖不是 JPG、PNG 或 WebP，請在系列設定換一張。");
  configureCloudinary();
  const upload = await uploadBuffer(bytes, SERIES_COVER_FOLDER);
  return { url: upload.secure_url, uploadedId: upload.public_id };
}

// ---------- 糯糯：合併成規格／拆開 ----------

function assertEditable(batch: OfficeBatch) {
  if (batch.status !== "ready" && batch.status !== "failed") throw new BatchStateError("這張批次單目前不能修改商品。");
  if (publishStarted(batch)) throw new BatchStateError("這張批次單已經開始上架，不能再合併或拆開規格。");
}

/** 糯糯「品名批次整理」她按確認後：把新品名寫進批次單的商品（和已存在的上架設定）。只改品名，不動規格。 */
async function renameProducts(batch: OfficeBatch, body: Record<string, unknown>) {
  if (batch.status !== "ready" && batch.status !== "failed") throw new BatchStateError("這張批次單目前不能改品名，已上架的要到後台改。");
  if (publishStarted(batch)) throw new BatchStateError("這張批次單已經開始上架，已上架的要到後台改。");
  const raw = Array.isArray(body.renames) ? body.renames.slice(0, 200) : [];
  const names = new Map<string, string>();
  for (const entry of raw) {
    const productId = clean((entry as { productId?: unknown })?.productId, 40);
    const name = clean((entry as { name?: unknown })?.name, 200);
    if (!productId || !name) throw new BatchStateError("新品名不能是空的。");
    if (!batch.products.some((product) => product.id === productId)) throw new BatchStateError("有商品已經不在這張批次單裡，請重新整理後再試。");
    names.set(productId, name);
  }
  if (!names.size) throw new BatchStateError("沒有要改的品名。");
  const products = batch.products.map((product) => names.has(product.id) ? { ...product, name: names.get(product.id) as string, translated: true } : product);
  const publish = batch.publish ? { ...batch.publish, items: batch.publish.items.map((item) => names.has(item.productId) ? { ...item, name: names.get(item.productId) as string } : item) } : batch.publish;
  return updateBatch(batch.id, { products, publish }, ["ready", "failed"]);
}

/** 勾選的幾列合併成一個商品，每一列變成一個規格（合併前的那一列原樣留著，拆開時還原）。 */
async function mergeProducts(batch: OfficeBatch, body: Record<string, unknown>) {
  assertEditable(batch);
  const ids = Array.isArray(body.productIds) ? [...new Set(body.productIds.map((item) => clean(item, 40)))] : [];
  const picked = batch.products.filter((product) => ids.includes(product.id));
  if (picked.length < 2 || picked.length !== ids.length) throw new BatchStateError("請勾選至少兩列要合併的商品。");
  // 已經有規格的列先拆開，再一起合併
  const origins = picked.flatMap((product) => product.variants?.length ? splitProduct(product) : [product]);
  if (origins.length > 30) throw new BatchStateError("一個商品最多 30 個規格。");
  const names = Array.isArray(body.variantNames) ? body.variantNames.map((item) => clean(item, 100)) : [];
  const variants: OfficeVariant[] = origins.map((origin, index) => ({
    key: origin.sourceKey,
    name: names[index] || origin.name || nameWithoutNotes(origin.originalName),
    jpy: origin.jpy,
    ...(origin.coverImage || origin.images[0] ? { image: origin.coverImage || origin.images[0] } : {}),
    origin,
  }));
  const [first] = origins;
  const name = clean(body.name, 200);
  const merged: OfficeProduct = {
    id: randomUUID().slice(0, 12),
    sourceKey: `merge:${digest(origins.map((origin) => origin.sourceKey).join("\n")).slice(0, 24)}`,
    sourceUrl: first.sourceUrl,
    originalName: first.originalName,
    name: name || first.name,
    translated: Boolean(name) || first.translated,
    jpy: first.jpy,
    twd: variantTwd(variants[0]),
    images: [...new Set(origins.flatMap((origin) => origin.coverImage ? [origin.coverImage, ...origin.images] : origin.images))].slice(0, 40),
    coverImage: variants[0].image,
    description: first.description,
    ...(first.seriesName ? { seriesName: first.seriesName } : {}),
    ...(origins.find((origin) => origin.priceNote) ? { priceNote: origins.find((origin) => origin.priceNote)?.priceNote } : {}),
    variants,
  };
  const position = batch.products.findIndex((product) => ids.includes(product.id));
  const rest = batch.products.filter((product) => !ids.includes(product.id));
  const products = [...rest.slice(0, position), merged, ...rest.slice(position)];
  return updateBatch(batch.id, { products }, ["ready", "failed"]);
}

/** 有規格的商品拆回每個規格各一筆。 */
async function splitVariantsOf(batch: OfficeBatch, productId: string) {
  assertEditable(batch);
  const position = batch.products.findIndex((product) => product.id === productId);
  const product = batch.products[position];
  if (!product?.variants?.length) throw new BatchStateError("這個商品沒有規格可以拆開。");
  const parts = splitProduct(product);
  const products = [...batch.products.slice(0, position), ...parts, ...batch.products.slice(position + 1)];
  return updateBatch(batch.id, { products }, ["ready", "failed"]);
}

type VariantInput = { key?: unknown; name?: unknown; jpy?: unknown; cost?: unknown; twd?: unknown; quantity?: unknown; image?: unknown };

type ItemInput = {
  productId?: unknown; name?: unknown; jpy?: unknown; cost?: unknown; twd?: unknown; limit?: unknown; quantity?: unknown;
  ipTagIds?: unknown; categoryTagIds?: unknown; description?: unknown; images?: unknown; allowDuplicate?: unknown;
  variants?: unknown;
};

/** 有規格的商品：每個規格的名稱、價格、庫存檢查。 */
function parseVariants(batch: OfficeBatch, product: OfficeProduct, raw: unknown, name: string, productType: "stock" | "preorder"): OfficePublishVariant[] {
  const list = Array.isArray(raw) ? raw as VariantInput[] : [];
  if (!list.length) throw new BatchStateError(`「${name}」至少要有一個規格。`);
  if (list.length > MAX_VARIANTS_PER_PRODUCT) throw new BatchStateError(`「${name}」一個商品最多 ${MAX_VARIANTS_PER_PRODUCT} 個規格。`);
  const seen = new Set<string>();
  const seenKeys = new Set<string>();
  return list.map((input) => {
    const key = clean(input.key, 2048);
    if (seenKeys.has(key)) throw new BatchStateError(`「${name}」的規格重複了，請重新整理。`);
    seenKeys.add(key);
    const variant = product.variants?.find((item) => item.key === key);
    // 使用者在「多規格設定」自己新增的規格：key 是 u＋英數字，連結用商品來源
    if (!variant && !CUSTOM_VARIANT_KEY.test(key)) throw new BatchStateError(`「${name}」的規格和批次單對不上，請重新整理。`);
    const spec = clean(input.name, 100);
    if (!spec) throw new BatchStateError(`「${name}」有規格沒有填名稱。`);
    if (seen.has(spec)) throw new BatchStateError(`「${name}」有兩個規格都叫「${spec}」。`);
    seen.add(spec);
    if (containsCardNumber(spec)) throw new BatchStateError("內容不可以包含信用卡號。");
    const twd = integer(input.twd, 1, 99_999_999);
    const jpy = integer(input.jpy, 1, 100_000_000);
    const cost = integer(input.cost, 0, 99_999_999);
    const quantity = integer(input.quantity, 0, 1_000_000);
    if (twd === null || Number.isNaN(twd)) throw new BatchStateError(`「${name}」的規格「${spec}」請填正確的定價（台幣）。`);
    if ([jpy, cost, quantity].some((value) => Number.isNaN(value))) throw new BatchStateError(`「${name}」的規格「${spec}」數字欄位格式不對。`);
    if (productType === "stock" && quantity === null) throw new BatchStateError(`「${name}」的規格「${spec}」請填庫存。`);
    const image = clean(input.image, 2048);
    if (image && !product.images.includes(image) && !stagedVariantImage(batch, image)) throw new BatchStateError(`「${name}」的規格圖片不在莓莓抓到的清單裡。`);
    // 預購規格的數量＝數量上限（空白＝不限）；現貨＝庫存
    return { key, name: spec, jpy, cost, twd, quantity, image, link: variant?.origin?.sourceUrl ?? product.sourceUrl };
  });
}

/** 是不是這張批次單自己上傳的規格圖（網址要在這張批次單的暫存資料夾裡）。 */
function stagedVariantImage(batch: OfficeBatch, url: string) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "res.cloudinary.com" && parsed.pathname.includes(`/${VARIANT_FOLDER}/${batch.id}/`);
  } catch {
    return false;
  }
}

/** 使用者在「多規格設定」丟進來的規格圖：存到 Cloudinary 暫存資料夾（products/ 底下），只回網址和 public_id，不存 Base64。 */
async function uploadVariantImage(batch: OfficeBatch, body: Record<string, unknown>) {
  if (batch.status !== "ready" && batch.status !== "failed") throw new BatchStateError("這張批次單目前不能新增規格圖。");
  const data = typeof body.data === "string" ? body.data : "";
  const bytes = Buffer.from(data, "base64");
  if (!bytes.length || bytes.length > 3_300_000) throw new BatchStateError("規格圖請小於 3 MB。");
  if (!raster(bytes)) throw new BatchStateError("規格圖請用 JPG、PNG 或 WebP。");
  configureCloudinary();
  const upload = await uploadBuffer(bytes, `${VARIANT_FOLDER}/${batch.id}`);
  return { url: upload.secure_url, publicId: upload.public_id };
}

/** 規格刪掉、或換掉圖片時，清掉已經上傳但沒用到的暫存圖。 */
async function dropVariantImage(batch: OfficeBatch, publicId: string) {
  if (!publicId.startsWith(`${VARIANT_FOLDER}/${batch.id}/`) || publicId.includes("..")) throw new BatchStateError("不是這張批次單的規格圖。");
  configureCloudinary();
  await destroyImages([publicId]);
}

/** 暫存的規格圖整個資料夾清掉（刪除批次單、上架完成時）。 */
async function cleanVariantImages(batch: OfficeBatch) {
  try {
    configureCloudinary();
    await destroyImagePrefix(`${VARIANT_FOLDER}/${batch.id}/`);
  } catch { /* 沒設 Cloudinary 就沒東西可清 */ }
}

function tagIds(value: unknown) {
  return Array.isArray(value) ? [...new Set(value.map((item) => clean(item, 80)).filter(Boolean))].slice(0, 30) : [];
}

function parseSeries(value: unknown, existingIds: Set<string>): OfficeSeriesDraft {
  const input = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  if (input.mode === "existing") {
    const id = clean(input.id, 100);
    if (!existingIds.has(id)) throw new BatchStateError("請選擇既有系列，或改成新開系列。");
    return { mode: "existing", id };
  }
  if (input.mode !== "new") throw new BatchStateError("預購商品請選擇系列。");
  const name = clean(input.name, 100);
  if (!name) throw new BatchStateError("請填新系列的名稱。");
  if (name.includes("｜")) throw new BatchStateError("系列名稱不能包含「｜」符號。");
  const deadline = clean(input.deadline, 24);
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(deadline)) throw new BatchStateError("請填新系列的收單時間（台北時間）。");
  if (input.preorderType !== "short_term" && input.preorderType !== "long_term") throw new BatchStateError("請選新系列的預購類型。");
  const year = integer(input.japanShipYear, 2020, 2100);
  const month = integer(input.japanShipMonth, 1, 12);
  const discount = integer(input.discountRate, 1, 100);
  const sortOrder = integer(input.sortOrder, 0, 1_000_000);
  if ([year, month, discount, sortOrder].some((item) => Number.isNaN(item))) throw new BatchStateError("請確認系列的日本出貨年月、折數或排序。");
  if (month !== null && year === null) throw new BatchStateError("日本出貨時間填了月份，也請填年份。");
  return {
    mode: "new", name, deadline, preorderType: input.preorderType, ipTagIds: tagIds(input.ipTagIds),
    japanShipYear: year, japanShipMonth: month, discountRate: discount, sortOrder,
    isActive: input.isActive === true,
  };
}

async function startPublish(batch: OfficeBatch, body: Record<string, unknown>) {
  if (batch.status !== "ready" && batch.status !== "failed") throw new BatchStateError("這張批次單目前不能上架。");
  if (!batch.products.length) throw new BatchStateError("這張批次單沒有商品。");
  const productType = body.productType === "preorder" ? "preorder" : body.productType === "stock" ? "stock" : null;
  if (!productType) throw new BatchStateError("請先選「預購」或「現貨」。");
  const previous = batch.publish;
  if (previous && publishStarted(batch) && previous.productType !== productType && Object.values(previous.results).some((result) => result.ok)) {
    throw new BatchStateError("這張批次單已經有商品以其他類型上架，不能改類型。");
  }
  const rawItems = Array.isArray(body.items) ? body.items as ItemInput[] : [];
  if (!rawItems.length) throw new BatchStateError("請至少勾選一筆要上架的商品。");
  const duplicates = new Set(await findDuplicates(batch.products));
  const items: OfficePublishItem[] = [];
  for (const raw of rawItems) {
    const productId = clean(raw.productId, 40);
    const product = batch.products.find((item) => item.id === productId);
    if (!product) throw new BatchStateError("批次單裡找不到這筆商品，請重新整理。");
    const label = product.name || product.originalName;
    const name = clean(raw.name, 200);
    const description = clean(raw.description, 4000);
    if (!name) throw new BatchStateError(`「${label}」請填商品名稱。`);
    if (containsCardNumber(`${name} ${description}`)) throw new BatchStateError("內容不可以包含信用卡號。");
    const variants = product.variants?.length || (Array.isArray(raw.variants) && raw.variants.length) ? parseVariants(batch, product, raw.variants, name, productType) : undefined;
    // 有規格時，商品層級的價格是最便宜那個規格的（跟後台存檔的代表值一樣）；庫存是全部規格加總
    const cheapest = variants?.reduce((low, variant) => variant.twd < low.twd ? variant : low, variants[0]);
    const twd = cheapest ? cheapest.twd : integer(raw.twd, 1, 99_999_999);
    const jpy = cheapest ? cheapest.jpy : integer(raw.jpy, 1, 100_000_000);
    const cost = cheapest ? cheapest.cost : integer(raw.cost, 0, 99_999_999);
    const limit = integer(raw.limit, 1, 9999);
    const quantity = variants ? (productType === "stock" ? variants.reduce((sum, variant) => sum + (variant.quantity ?? 0), 0) : null) : integer(raw.quantity, 0, 1_000_000);
    if (twd === null || Number.isNaN(twd)) throw new BatchStateError(`「${name}」請填正確的定價（台幣）。`);
    if ([jpy, cost, limit, quantity].some((value) => Number.isNaN(value))) throw new BatchStateError(`「${name}」的數字欄位格式不對。`);
    if (productType === "stock" && quantity === null) throw new BatchStateError(`「${name}」請填庫存。`);
    const images = Array.isArray(raw.images) ? [...new Set(raw.images.map((image) => clean(image, 2048)))] : [];
    if (!images.length) throw new BatchStateError(`「${name}」請至少勾一張圖片。`);
    if (images.length > MAX_IMAGES_PER_PRODUCT) throw new BatchStateError(`「${name}」一筆最多 ${MAX_IMAGES_PER_PRODUCT} 張圖。`);
    if (images.some((image) => !product.images.includes(image))) throw new BatchStateError(`「${name}」的圖片不在莓莓抓到的清單裡。`);
    const prior = previous?.items.find((item) => item.productId === productId);
    if (!prior && duplicates.has(productId) && raw.allowDuplicate !== true) {
      throw new BatchStateError(`「${name}」這個來源已經上架過，請取消勾選，或勾「仍要上架」。`);
    }
    const legacyId = prior?.legacyId ?? (duplicates.has(productId)
      ? `${legacyIdFor(product.sourceKey)}-${Date.now().toString(36)}${items.length}`
      : legacyIdFor(product.sourceKey));
    items.push({
      productId, legacyId, name, description, twd, jpy, cost, images,
      limit: productType === "preorder" ? limit : null,
      quantity: productType === "stock" ? quantity : null,
      ipTagIds: productType === "stock" ? tagIds(raw.ipTagIds) : [],
      categoryTagIds: productType === "stock" ? tagIds(raw.categoryTagIds) : [],
      ...(variants ? { variants } : {}),
    });
  }

  let seriesId = previous?.productType === productType ? previous.seriesId : undefined;
  let seriesName = previous?.productType === productType ? previous.seriesName : undefined;
  let series: OfficeSeriesDraft | undefined;
  let exchangeRate: number | null = null;
  if (productType === "preorder") {
    const rate = Number(body.exchangeRate);
    if (!Number.isFinite(rate) || rate <= 0 || rate > 10) throw new BatchStateError("請填正確的匯率（例如 0.215）。");
    exchangeRate = rate;
    const list = await listBackendSeries();
    const parsed = parseSeries(body.series, new Set(list.map((item) => item.id)));
    series = parsed;
    if (parsed.mode === "existing") {
      seriesId = parsed.id;
      seriesName = list.find((item) => item.id === parsed.id)?.name;
    } else if (!seriesId) {
      const newSeries = parsed;
      if (list.some((item) => item.name === newSeries.name)) throw new BatchStateError("這個系列名稱已經存在，請改選「既有系列」。");
      const cover = await prepareSeriesCover(batch, items);
      try {
        const saved = await saveBackendSeries({
          name: newSeries.name, ipTagIds: newSeries.ipTagIds, deadline: newSeries.deadline, coverImageUrl: cover.url,
          japanShipYear: newSeries.japanShipYear, japanShipMonth: newSeries.japanShipMonth,
          preorderType: newSeries.preorderType, discountRate: newSeries.discountRate,
          // 沒打開「啟用」就不送，讓資料庫預設的不啟用生效
          ...(newSeries.isActive ? { isActive: true } : {}),
          ...(newSeries.sortOrder !== null ? { sortOrder: newSeries.sortOrder } : {}),
        });
        seriesId = saved.id;
        seriesName = saved.name;
      } catch (error) {
        // 系列沒建立成功：這次才上傳的主圖清掉（使用者自己上傳的留著，重試還要用）
        if (cover.uploadedId) await destroyImages([cover.uploadedId]);
        throw error;
      }
    }
  }
  // 重試時保留已經成功的結果，只重跑失敗或還沒跑的
  const results = Object.fromEntries(Object.entries(previous?.results ?? {}).filter(([, result]) => result.ok));
  const keptItems = (previous?.items ?? []).filter((item) => results[item.productId]);
  const newItems = items.filter((item) => !results[item.productId]);
  if (!newItems.length) throw new BatchStateError("勾選的商品都已經上架成功了。");
  const publish: OfficePublishState = {
    productType, series, seriesId, seriesName, exchangeRate, items: [...keptItems, ...newItems], results,
    plan: previous?.plan ?? { ...emptySeriesPlan, productType, step: "done" }, suggestedSeriesName: previous?.suggestedSeriesName,
  };
  return updateBatch(batch.id, { status: "publishing", productType, publish, error: "" }, ["ready", "failed"]);
}

async function publishItem(batch: OfficeBatch, productId: string) {
  if (batch.status !== "publishing" || !batch.publish) throw new BatchStateError("這張批次單不在上架中。");
  const publish = batch.publish;
  const item = publish.items.find((entry) => entry.productId === productId);
  if (!item) throw new BatchStateError("找不到這筆上架資料。");
  if (publish.results[productId]?.ok) return batch;
  const product = batch.products.find((entry) => entry.id === productId);
  const uploaded: string[] = [];
  let result: { ok: boolean; error?: string; savedId?: string; images?: number };
  try {
    configureCloudinary();
    const folder = `products/${item.legacyId}`;
    const images: Exclude<NonNullable<BackendProductPayload["images"]>, string> = [];
    // 同一張圖（內容相同）只上傳一次；記下每個來源網址對到第幾張
    const byHash = new Map<string, number>();
    const byUrl = new Map<string, number>();
    async function addImage(url: string, label: string) {
      if (byUrl.has(url)) return byUrl.get(url) as number;
      let bytes: Buffer;
      try {
        bytes = (await readPublicImportFile(url, IMAGE_LIMIT, IMAGE_MIME)).bytes;
      } catch (error) {
        throw new Error(`${label}讀不到（${error instanceof Error ? error.message : "連線失敗"}）`);
      }
      if (!raster(bytes)) throw new Error(`${label}不是 JPG、PNG 或 WebP。`);
      const hash = digest(bytes);
      let index = byHash.get(hash);
      if (index === undefined) {
        const upload = await uploadBuffer(bytes, folder, hash.slice(0, 40));
        uploaded.push(upload.public_id);
        index = images.length;
        images.push({ url: upload.secure_url, publicId: upload.public_id, isPrimary: index === 0, sortOrder: index });
        byHash.set(hash, index);
      }
      byUrl.set(url, index);
      return index;
    }
    for (const url of item.images) await addImage(url, `第 ${images.length + 1} 張圖片`);
    // 規格縮圖：跟後台規格表的「規格代表圖」一樣，圖片的 variantId 寫規格的 id
    const variantIds = (item.variants ?? []).map((_, index) => `${item.legacyId}-v${index + 1}`);
    for (const [index, variant] of (item.variants ?? []).entries()) {
      if (!variant.image) continue;
      const at = await addImage(variant.image, `規格「${variant.name}」的縮圖`);
      // 一張圖只能代表一個規格（後台也是這樣）
      if (!images[at].variantId) images[at] = { ...images[at], variantId: variantIds[index] };
    }
    const imageFields = { images, image: images[0]?.url };
    // 照後台商品編輯的規格表（collectProductEditVariants）的格式
    const variants = item.variants?.map((variant, index) => ({
      id: variantIds[index], spec: variant.name, price: variant.twd, costPrice: variant.cost ?? 0,
      // 預購規格不限名額＝null（unlimitedQuota），跟後台「不限名額」一樣
      // 預購：有填數字＝這個規格的數量上限，空白＝不限（null）
      quantity: publish.productType === "preorder" ? variant.quantity ?? null : variant.quantity ?? 0,
      link: variant.link, visible: true,
      // 每個規格自己的日圓（202612170005；資料庫還沒有這個欄位時 product-sync 會自動略過）
      originalPriceJpy: variant.jpy,
    }));
    const payload: BackendProductPayload = publish.productType === "preorder" ? {
      // 照後台「批量新增預購商品」(savePreorderBatchRows) 的寫法
      id: item.legacyId, name: item.name, description: item.description,
      costPrice: item.cost ?? 0, listPrice: item.twd, quota: 0, active: true, tagIds: [],
      seriesId: publish.seriesId, originalPriceJpy: item.jpy ?? undefined,
      exchangeRateAtSave: publish.exchangeRate ?? undefined,
      preorderLimitQuantity: item.limit ?? undefined, unlimitedQuota: true, ...imageFields, variants: variants ?? [],
    } : {
      // 照後台「批量新增商品」(saveProductBatchRows) 的寫法：一個「預設款」規格
      id: item.legacyId, name: item.name, description: item.description,
      costPrice: item.cost ?? 0, listPrice: item.twd, quantity: item.quantity ?? 0, active: true,
      tagIds: [...item.ipTagIds, ...item.categoryTagIds], ...imageFields,
      variants: variants ?? [{ id: `${item.legacyId}-1`, spec: "預設款", price: item.twd, costPrice: item.cost ?? 0,
        quantity: item.quantity ?? 0, link: product?.sourceUrl ?? "" }],
    };
    const saved = await saveBackendProduct(publish.productType, payload);
    result = { ok: true, savedId: saved.savedId, images: images.length };
  } catch (error) {
    if (uploaded.length && !(error instanceof BackendProductSaveError)) await destroyImages(uploaded);
    result = { ok: false, error: error instanceof Error ? error.message.slice(0, 300) : "寫入失敗。" };
  }
  // 重新讀一次再寫，避免蓋掉同時間其他筆的結果
  const fresh = await getBatch(batch.id);
  if (!fresh.publish) throw new BatchStateError("批次單上架資料不見了，請重新整理。");
  return updateBatch(batch.id, { publish: { ...fresh.publish, results: { ...fresh.publish.results, [productId]: result } } }, ["publishing"]);
}

async function finishPublish(batch: OfficeBatch) {
  if (batch.status !== "publishing" || !batch.publish) throw new BatchStateError("這張批次單不在上架中。");
  const { items, results } = batch.publish;
  const succeeded = items.filter((item) => results[item.productId]?.ok).length;
  const failed = items.length - succeeded;
  const saved = await updateBatch(batch.id, {
    status: failed ? "failed" : "done",
    error: failed ? `${failed} 筆上架失敗，可以修改後重試。` : "",
    completedAt: new Date().toISOString(),
  }, ["publishing"]);
  // 全部上架成功：規格圖已經複製到各商品的資料夾，暫存的整個清掉；有失敗的先留著，重試還要用
  if (!failed) await cleanVariantImages(batch);
  await notifyOffice({
    penguin: "glasses", batchNo: saved.batchNo, kind: failed ? "publish-failed" : "published",
    title: failed ? "上架有失敗，需要處理" : "上架完成",
    body: `成功 ${succeeded} 件｜失敗 ${failed} 件`,
  });
  return saved;
}

/**
 * 上架停下來後按「不做了」：還沒做的商品（沒有任何結果）從上架清單拿掉。
 * 有做過的（成功或失敗）照常整理結果；一件都沒做就回到「待上架」，已經建好的系列留著沿用。
 */
async function dropRestPublish(batch: OfficeBatch) {
  if (batch.status !== "publishing" || !batch.publish) throw new BatchStateError("這張批次單不在上架中。");
  const { items, results } = batch.publish;
  const tried = items.filter((item) => results[item.productId]);
  if (!tried.length) {
    return updateBatch(batch.id, { status: "ready", publish: { ...batch.publish, items: [], results: {} }, error: "" }, ["publishing"]);
  }
  const trimmed = await updateBatch(batch.id, { publish: { ...batch.publish, items: tried } }, ["publishing"]);
  return finishPublish(trimmed);
}

// ---------- 路由 ----------

export async function GET(request: NextRequest) {
  const blocked = await officeGuard(request, { mutation: false });
  if (blocked) return blocked;
  try {
    return NextResponse.json({ ok: true, batches: await listBatches() });
  } catch {
    return fail("批次單暫時讀不到。請確認這個環境的資料庫已套用 office_import_batches migration。", 502);
  }
}

export async function POST(request: NextRequest) {
  const blocked = await officeGuard(request);
  if (blocked) return blocked;
  if (Number(request.headers.get("content-length") || 0) > 4_000_000) return fail("上傳的網頁檔太大（上限 3 MB）。", 413);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") return fail("請提供操作。");
  const rate = await backendRateLimit(request, `office_batches_${body.action === "publish-item" || body.action === "extract" ? "work" : "action"}`, 240);
  if (!rate.ok) return fail("操作太頻繁，請稍後再試。", 429);
  try {
    const id = clean(body.id, 40);
    switch (body.action) {
      case "create": {
        const urls = parseUrls(body.urls);
        if (!urls.length) return fail("請貼至少一個商品網址。");
        if (urls.length > OFFICE_BATCH_URL_LIMIT) return fail(`一批最多 ${OFFICE_BATCH_URL_LIMIT} 個網址。`);
        return ok(await createBatch(urls));
      }
      case "preview": {
        // 採集前先數件數（只讀分類頁的 JSON，不開批次單）：給「開始採集」確認卡顯示
        const urls = parseUrls(body.urls).slice(0, OFFICE_BATCH_URL_LIMIT);
        const previews = await Promise.all(urls.map(async (url) => {
          try {
            return { url, ...(await previewOfficeSource(url)) };
          } catch {
            return { url };
          }
        }));
        return NextResponse.json({ ok: true, previews });
      }
      case "extract": {
        const batch = await getBatch(id);
        if (!["collecting", "ready", "failed"].includes(batch.status) || publishStarted(batch)) return fail("這張批次單已經在上架流程，不能再補抓。", 409);
        const html = typeof body.html === "string" ? body.html : undefined;
        if (html && html.length > 3_000_000) return fail("網頁檔不能超過 3 MB。", 413);
        const { sources, products } = await extract(request, batch, clean(body.url, 2048), html);
        if (batch.status === "collecting") {
          return ok(await updateBatch(batch.id, { sources, products }, ["collecting"]));
        }
        // 批次已經交給糯糯後才補上傳 HTML：新抓到的品名馬上翻譯，批次回到「待上架」
        const translated = await translateMissing(request, products);
        const saved = await updateBatch(batch.id, {
          sources, products: translated.products, status: translated.products.length ? "ready" : "failed",
          error: translated.products.length ? "" : batch.error,
        }, ["ready", "failed"]);
        return ok(saved);
      }
      case "finish":
        return ok(await finishCollect(request, await getBatch(id)));
      case "collect-skip": {
        // 採集停下來後按「不做了」：還沒抓的網址標成「沒抓」，已抓到的商品照常整理、交給糯糯
        const batch = await getBatch(id);
        if (batch.status !== "collecting") return fail("這張批次單已經不在採集中。", 409);
        const sources = batch.sources.map((source): OfficeSource => source.status === "pending"
          ? { ...source, status: "skipped", reason: "停止採集，沒有抓" } : source);
        const skipped = await updateBatch(batch.id, { sources }, ["collecting"]);
        return ok(await finishCollect(request, skipped));
      }
      case "translate": {
        const batch = await getBatch(id);
        const { products, failed } = await translateMissing(request, batch.products);
        return ok(await updateBatch(batch.id, { products }, ["ready", "failed"]), { failed });
      }
      case "meta": {
        const batch = id ? await getBatch(id) : null;
        const [series, categories, duplicates, lastRate] = await Promise.all([
          listBackendSeries(),
          listBackendCategories(),
          batch ? findDuplicates(batch.products) : Promise.resolve([] as string[]),
          lastPreorderRate().catch(() => null),
        ]);
        return NextResponse.json({
          ok: true, duplicates, lastRate,
          series: series.map(({ id: seriesId, name, sortOrder, deadline, discountRate, japanShipDisplay, preorderType, ipTagIds }) =>
            ({ id: seriesId, name, sortOrder, deadline, discountRate, japanShipDisplay, preorderType, ipTagIds })),
          categories: categories.filter((tag) => tag.enabled).map(({ id: tagId, name, type }) => ({ id: tagId, name, type })),
        });
      }
      case "plan":
        return ok(await savePlan(await getBatch(id), body.plan));
      case "series-cover":
        return ok(await uploadSeriesCover(await getBatch(id), body));
      case "variant-image": {
        const batch = await getBatch(id);
        return ok(batch, { upload: await uploadVariantImage(batch, body) });
      }
      case "variant-image-drop": {
        const batch = await getBatch(id);
        await dropVariantImage(batch, clean(body.publicId, 300));
        return ok(batch);
      }
      case "rename-products":
        return ok(await renameProducts(await getBatch(id), body));
      case "merge":
        return ok(await mergeProducts(await getBatch(id), body));
      case "split":
        return ok(await splitVariantsOf(await getBatch(id), clean(body.productId, 40)));
      case "publish-start":
        return ok(await startPublish(await getBatch(id), body));
      case "publish-item":
        return ok(await publishItem(await getBatch(id), clean(body.productId, 40)));
      case "publish-finish":
        return ok(await finishPublish(await getBatch(id)));
      case "publish-drop":
        return ok(await dropRestPublish(await getBatch(id)));
      case "discard": {
        const batch = await getBatch(id);
        await deleteBatch(id);
        await dropUnusedCover(batch).catch(() => undefined);
        await cleanVariantImages(batch);
        return NextResponse.json({ ok: true });
      }
      default:
        return fail("不支援的操作。");
    }
  } catch (error) {
    if (error instanceof BatchStateError || error instanceof BackendProductSaveError) return fail(error.message, 409);
    if (error instanceof Error && /系列名稱|系列儲存/.test(error.message)) return fail(error.message, 409);
    console.error("office batches failed", error instanceof Error ? error.message : "unknown");
    return fail("操作失敗，請稍後再試。", 502);
  }
}
