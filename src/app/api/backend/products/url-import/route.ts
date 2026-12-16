import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getBackendRuntime } from "@/lib/backend-auth";
import { officeGuard } from "@/lib/office/guard";
import { backendRateLimit } from "@/lib/backend-security";
import { configureCloudinary, uploadBuffer } from "@/lib/backend/cloudinary-upload";
import { readPublicImportFile } from "@/lib/backend/import-public-file";
import { canonicalProductUrl, extractProductUrl, parseSourceProduct } from "@/lib/backend/product-url-extract";
import { MAX_IMPORT_IMAGES } from "@/app/ai-office/product-url-data";
import { BackendProductSaveError, listBackendProducts, saveBackendProduct, type BackendProductType } from "@/lib/backend/product-sync";
import { listBackendSeries, saveBackendSeries } from "@/lib/backend/product-series-sync";
import { chiikawaCharmRoles, chiikawaCollection, chiikawaSeriesName } from "@/app/ai-office/chiikawa-preorder";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const imageLimit = 8 * 1024 * 1024;
const jobs = new Set<string>();
const digest = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const imageMime = "image/jpeg,image/png,image/webp";
const clean = (value: unknown, limit: number) => typeof value === "string" ? value.trim().slice(0, limit) : "";
function fail(error: string, status = 400) { return NextResponse.json({ ok: false, error }, { status }); }

function positiveInteger(value: unknown, max: number, allowZero = false) {
  const text = String(value ?? "").trim().replace(/,/g, "");
  if (!/^\d+$/.test(text)) return null;
  const amount = Number(text);
  return Number.isInteger(amount) && amount >= (allowZero ? 0 : 1) && amount <= max ? amount : null;
}

async function guard(request: NextRequest, mutation = true) {
  // 一定要登入後台帳號（不再因為有 Vercel 登入保護就略過），見 src/lib/office/guard.ts。
  return officeGuard(request, { mutation, message: "請先登入 Pinkkkuin 商品後台。" });
}

type DraftRequest = {
  sourceUrl?: unknown; name?: unknown; originalName?: unknown; jpy?: unknown; twd?: unknown;
  description?: unknown; productType?: unknown; seriesId?: unknown; newSeries?: unknown; deadline?: unknown; group?: unknown;
  environment?: unknown; confirmed?: unknown;
  variants?: { name?: unknown; quantity?: unknown; price?: unknown; sourceUrl?: unknown }[];
  images?: { url?: unknown; fileIndex?: unknown; primary?: unknown; variant?: unknown }[];
};

function raster(bytes: Buffer) {
  return bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
    || bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    || (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP");
}

export async function GET(request: NextRequest) {
  const blocked = await guard(request, false);
  if (blocked) return blocked;
  const rate = await backendRateLimit(request, "office_product_import_image", 180);
  if (!rate.ok) return fail("圖片讀取太頻繁。", 429);
  const input = request.nextUrl.searchParams.get("image");
  if (!input) return fail("請提供圖片網址。");
  try {
    const file = await readPublicImportFile(input, imageLimit, imageMime);
    const type = file.type.split(";")[0].toLowerCase().trim();
    if (!raster(file.bytes) || !imageMime.split(",").includes(type)) return fail("來源不是可預覽的商品圖片。", 415);
    return new Response(new Uint8Array(file.bytes), { headers: {
      "content-type": type, "cache-control": "private, max-age=180", "x-content-type-options": "nosniff",
    } });
  } catch {
    return fail("圖片無法讀取，請手動補圖。", 422);
  }
}

async function saveDraft(data: DraftRequest, files: File[]) {
  if (data.confirmed !== true || data.environment !== getBackendRuntime()) return fail("請確認寫入的後台環境與草稿內容。", 409);
  const url = canonicalProductUrl(clean(data.sourceUrl, 2048));
  const grouped = data.group === "chiikawa-20261218-charm";
  if (grouped && (url.href !== chiikawaCollection || data.productType !== "preorder")) return fail("吊飾合併草稿的來源或商品類型不符。");
  if (!grouped && url.hostname === "chiikawamarket.jp" && !/^\/products\/[\w-]+$/.test(url.pathname)) return fail("請以吉伊卡哇的個別商品網址建立草稿。");
  const sourceUrl = url.href;
  const legacyId = `url-import-${digest(grouped ? `${sourceUrl}#chiikawa-20261218-charm` : sourceUrl).slice(0, 32)}`;
  const productType: BackendProductType = data.productType === "preorder" ? "preorder" : "stock";
  let seriesId = clean(data.seriesId, 100);
  const newSeries = clean(data.newSeries, 100);
  const deadline = clean(data.deadline, 24);
  if (newSeries && (!grouped || seriesId || newSeries !== chiikawaSeriesName)) return fail("新系列設定不符。");
  if (deadline && !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(deadline)) return fail("請填寫正確的預購截止時間。");
  if (productType === "preorder" && !seriesId && !newSeries) return fail("預購商品請選擇所屬系列。");
  const name = clean(data.name, 200);
  const originalName = clean(data.originalName, 240);
  if (!name) return fail("請填寫中文商品名稱。");
  const price = clean(data.twd, 24) ? positiveInteger(data.twd, 99_999_999) : 0;
  const jpy = clean(data.jpy, 24) ? positiveInteger(data.jpy, 100_000_000) : undefined;
  if (price === null || jpy === null) return fail("請輸入正確的台幣或日圓整數金額。");
  const variants = Array.isArray(data.variants) ? data.variants : [];
  if (!variants.length || variants.length > 30) return fail("每筆商品須確認 1 至 30 個款式。");
  if (grouped && (variants.length !== chiikawaCharmRoles.length || new Set(variants.map((v) => v.sourceUrl)).size !== variants.length
    || variants.some((v) => !chiikawaCharmRoles.some((role) => role.url === v.sourceUrl)))) return fail("請保留官方 8 款角色來源。");
  const normalized = variants.map((variant, index) => ({
    id: `${legacyId}-${index + 1}`,
    spec: clean(variant.name, 120),
    quantity: productType === "preorder" && variant.quantity === null ? null : (positiveInteger(variant.quantity, 1_000_000, true) ?? NaN),
    price: clean(variant.price, 24) ? (positiveInteger(variant.price, 99_999_999) ?? NaN) : price,
    link: grouped ? String(variant.sourceUrl) : sourceUrl,
  }));
  if (normalized.some((variant) => !variant.spec || Number.isNaN(variant.quantity) || Number.isNaN(variant.price))) return fail("請確認規格的售價、庫存或預購名額。");
  if (new Set(normalized.map((variant) => variant.spec)).size !== normalized.length) return fail("款式名稱不可重複。");
  const selections = Array.isArray(data.images) ? data.images : [];
  const maxImages = grouped ? chiikawaCharmRoles.reduce((total, role) => total + role.images.length, 0) : MAX_IMPORT_IMAGES;
  if (!selections.length || selections.length > maxImages || selections.filter((image) => image.primary === true).length !== 1) {
    return fail(`請選 1 至 ${maxImages} 張圖，並指定一張主圖。`);
  }

  if (jobs.has(legacyId)) return fail("這筆商品正在存檔，請稍候再確認。", 409);
  jobs.add(legacyId);
  try {
    const supabase = createSupabaseServiceClient();
    const { data: existing, error } = await supabase.from("products").select("id,status,product_type,product_images(id),product_variants(id)")
      .eq("legacy_id", legacyId).maybeSingle();
    if (error) throw error;
    if (existing) {
      if (existing.product_type !== productType) return fail("這個來源已用其他商品類型存檔，請到商品後台確認。", 409);
      if (existing.status !== "draft" || (existing.product_images?.length && existing.product_variants?.length)) {
        return NextResponse.json({ ok: true, legacyId, savedId: existing.id, productType, existing: true, published: existing.status !== "draft" });
      }
    }

    configureCloudinary();
    const folder = `products/${getBackendRuntime() === "staging" ? "staging-" : ""}${legacyId}`;
    const images: { url: string; publicId: string; isPrimary: boolean; sortOrder: number; variantId?: string }[] = [];
    const hashes = new Map<string, typeof images[number]>();
    for (const selection of selections) {
      const variantIndex = selection.variant === null || selection.variant === "" ? null : positiveInteger(selection.variant, normalized.length - 1, true);
      if (selection.variant !== null && selection.variant !== "" && variantIndex === null) return fail("圖片對應的款式無效。");
      const fileIndex = positiveInteger(selection.fileIndex, files.length - 1, true);
      const local = fileIndex === null ? undefined : files[fileIndex];
      if (local && local.size > imageLimit) return fail("單張圖片不得超過 8 MB。");
      const bytes = local
        ? Buffer.from(await local.arrayBuffer())
        : (await readPublicImportFile(clean(selection.url, 2048), imageLimit, imageMime)).bytes;
      if (!raster(bytes)) return fail("選中的圖片不是 JPG、PNG 或 WebP。");
      const hash = digest(bytes);
      const association = `${hash}:${variantIndex ?? "common"}`;
      const repeated = hashes.get(association);
      if (repeated) {
        if (selection.primary === true) repeated.isPrimary = true;
        continue;
      }
      const result = await uploadBuffer(bytes, folder, hash.slice(0, 40));
      const image = {
        url: result.secure_url, publicId: result.public_id, isPrimary: selection.primary === true,
        sortOrder: images.length, variantId: variantIndex === null ? undefined : normalized[variantIndex].id,
      };
      images.push(image);
      hashes.set(association, image);
    }
    if (newSeries) {
      const findSeries = async () => (await listBackendSeries()).find((item) => item.name === newSeries);
      const prior = await findSeries();
      if (prior) seriesId = prior.id;
      else {
        try { seriesId = (await saveBackendSeries({ name: newSeries, deadline, isActive: false })).id; }
        catch (error) {
          const concurrent = await findSeries();
          if (!concurrent) throw error;
          seriesId = concurrent.id;
        }
      }
    }
    const saved = await saveBackendProduct(productType, {
      id: legacyId, active: false, name, seriesId, originalPriceJpy: jpy ?? undefined,
      unlimitedQuota: normalized.some((variant) => variant.quantity === null),
      description: [clean(data.description, 4000), originalName ? `原文品名：${originalName}` : ""].filter(Boolean).join("\n\n"),
      image: images.find((image) => image.isPrimary)?.url, images, variants: normalized,
    }, { existingId: existing?.id || null });
    return NextResponse.json(saved);
  } finally {
    jobs.delete(legacyId);
  }
}

async function publishDraft(legacyId: string, productType: unknown) {
  if (!/^url-import-[0-9a-f]{32}$/.test(legacyId) || (productType !== "stock" && productType !== "preorder")) return fail("找不到此匯入草稿。");
  const [product] = await listBackendProducts(productType, [legacyId]);
  if (!product || product.active) return fail("找不到待發布的匯入草稿。", 409);
  if (!product.images.some((image) => image.isPrimary && image.publicId)
    || !product.variants.length || product.variants.some((variant) => variant.price <= 0 || (variant.quantity === null && productType !== "preorder"))
    || !product.variants.some((variant) => variant.quantity === null || variant.quantity > 0)) {
    return fail("請先確認主圖與每款售價，並保留至少一款可接單的規格。");
  }
  const saved = await saveBackendProduct(productType, { ...product, id: legacyId, active: true }, { existingId: product.catalogId });
  return NextResponse.json({ ...saved, published: true });
}

export async function POST(request: NextRequest) {
  const blocked = await guard(request);
  if (blocked) return blocked;
  const rate = await backendRateLimit(request, "office_product_url_import", 120);
  if (!rate.ok) return fail("操作太頻繁，請稍後再試。", 429);
  try {
    if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
      if (Number(request.headers.get("content-length") || 0) > 20 * 1024 * 1024) return fail("上傳圖片總量超過 20 MB。", 413);
      const form = await request.formData();
      const data = JSON.parse(String(form.get("draft") || "{}")) as DraftRequest;
      const files = form.getAll("files").filter((item): item is File => item instanceof File);
      if (files.reduce((size, file) => size + file.size, 0) > 20 * 1024 * 1024) return fail("上傳圖片總量超過 20 MB。", 413);
      return await saveDraft(data, files);
    }
    const body = await request.json();
    if (body.action === "series") {
      if (body.environment !== getBackendRuntime()) return fail("商品後台環境不符。", 409);
      const series = (await listBackendSeries()).map(({ id, name }) => ({ id, name }));
      return NextResponse.json({ ok: true, series });
    }
    if (body.action === "inspect") {
      const url = clean(body.url, 2048);
      try {
        const result = typeof body.html === "string" && body.html.length <= 3_000_000
          ? parseSourceProduct(body.html, new URL(url))
          : await extractProductUrl(url);
        return NextResponse.json({ ok: true, ...result });
      } catch (error) {
        return fail(error instanceof Error ? error.message : "來源讀取失敗。", 422);
      }
    }
    if (body.action === "publish" && body.confirmed === true && body.environment === getBackendRuntime()) return await publishDraft(clean(body.legacyId, 100), body.productType);
    return fail("請提供匯入操作。");
  } catch (error) {
    if (error instanceof BackendProductSaveError) return fail(error.message, 409);
    return fail("操作失敗。請確認商品後台與圖片儲存設定後，再試這一筆。", 502);
  }
}
