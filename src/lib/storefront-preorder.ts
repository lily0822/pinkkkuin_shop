import "server-only";

import { pickDisplayVariant } from "@/lib/products";

// /category/preorder 系列管理改版專用的資料讀取——跟 storefront-
// products.ts 共用同一套「raw REST + service role key + 欄位 42703 時
// 退一層」慣例，但這次回傳的形狀完全是給新版預購頁面用的，不是共用的
// Product 型別（那個型別沒有 seriesId/estimatedArrivalDate/deadline
// 這些這次才需要的欄位，硬塞進去只會讓其他現有頁面也要處理一堆它們
// 不需要的欄位）。

export type PreorderIp = {
  name: string;
  sortOrder: number;
};

export type PreorderSeries = {
  id: string;
  name: string;
  coverImageUrl: string;
  sortOrder: number;
  // IP 標籤改掛在系列身上（series_categories 關聯表），不是從底下商品
  // 的標籤反查——一個系列可以直接被標成多個 IP，跟商品本身有沒有填
  // IP 標籤無關（預購商品編輯表單這輪也已經拿掉 IP 選擇欄位）。
  ipNames: string[];
  // 系列的倒數徽章取底下商品裡「最早」的截止時間（最急迫的那個），
  // 不是最晚——越早要結單的系列越該被優先注意到。
  deadline: string | null;
};

export type PreorderProduct = {
  // 給前台連結用（/products/{id}，legacy_id 或 uuid 都接受，跟全站其他
  // 商品卡連結慣例一致）。
  id: string;
  // 真正的 Supabase uuid，「加入預購清單」API 需要真的 uuid，不能是
  // legacy_id——這裡分開存，不是每個呼叫端都要自己重新解析一次。
  supabaseId: string;
  name: string;
  image: string;
  priceMin: number;
  priceMax: number;
  // 商品卡實際顯示的代表價格/原價——比照現貨商品卡（product-card.tsx）
  // 的 pickDisplayVariant 邏輯挑出來的那個規格，不是 priceMin（兩者
  // 可能不一樣：priceMin 單純取最低價，就算那個規格已經沒貨；
  // pickDisplayVariant 優先選「上架中且有庫存」的最便宜款）。priceMin/
  // priceMax 繼續保留給排序（「價格低到高/高到低」)用，跟卡片顯示的
  // 代表價格是兩件事。
  displayPrice: number;
  displayOriginalPrice?: number;
  deadline: string | null;
  estimatedArrivalDate: string | null;
  seriesId: string | null;
  createdAt: string;
  // 多規格商品這一輪的「加入」按鈕行為跟既有 ProductCard 一致：導去
  // 商品詳情頁選規格，不在卡片上做規格選擇 UI（範例頁面也沒有）。
  hasMultipleVariants: boolean;
  // 單規格（或沒有規格資料）時，加入清單要帶的 variant uuid；
  // 多規格時是 null（由詳情頁決定選哪個規格）。
  singleVariantId: string | null;
  // 上面那個規格自己的專屬圖片，沒有就是 null（不 fallback 成 image，
  // fallback 邏輯交給呼叫端決定——跟 ProductVariant.imageUrl 同一個
  // 設計原則）。
  singleVariantImageUrl: string | null;
};

type SupabaseProductRow = {
  id: string;
  legacy_id: string | null;
  name: string;
  image_url: string | null;
  deadline: string | null;
  estimated_arrival_date?: string | null;
  series_id?: string | null;
  created_at: string;
  product_images?: Array<{ secure_url: string; sort_order: number | null; is_primary: boolean | null; variant_id?: string | null }> | null;
  product_variants?: Array<{
    id: string;
    price: number | null;
    original_price?: number | null;
    stock_quantity: number | null;
    status: "active" | "sold_out" | "draft" | null;
    is_visible?: boolean | null;
  }> | null;
};

type SupabaseSeriesRow = {
  id: string;
  name: string | null;
  cover_image_url: string | null;
  sort_order: number | null;
  deadline?: string | null;
  is_active?: boolean | null;
};

type SupabaseSeriesCategoryRow = {
  series_id: string;
  categories?: { name?: string | null; type?: string | null; enabled?: boolean | null } | null;
};

function supabaseHeaders() {
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || "").trim();
  if (!process.env.SUPABASE_URL?.trim() || !key) return null;
  return { apikey: key, Authorization: `Bearer ${key}` };
}

async function supabaseFetch<T>(path: string): Promise<T | null> {
  const headers = supabaseHeaders();
  const baseUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  if (!headers || !baseUrl) return null;

  const response = await fetch(`${baseUrl}/rest/v1/${path}`, { headers, cache: "no-store" });
  if (!response.ok) {
    console.warn(`Supabase preorder catalog fetch failed (${response.status})`);
    return null;
  }
  return (await response.json()) as T;
}

// product_variants.is_visible（Part F，規格顯示開關）是目前最新加的
// 欄位，排最外層——拿不到就退回下一層（沒有顯示開關，等同這個環境還沒
// 套用 migration 前的既有行為：全部規格都當作顯示中）。
const PRODUCT_SELECT_WITH_VARIANT_VISIBLE = [
  "id",
  "legacy_id",
  "name",
  "image_url",
  "deadline",
  "estimated_arrival_date",
  "series_id",
  "created_at",
  "product_images(secure_url,sort_order,is_primary,variant_id)",
  "product_variants(id,price,original_price,stock_quantity,status,is_visible)",
].join(",");

// product_images.variant_id（202610140001）是比 series_id/
// estimated_arrival_date（202610180001）更早的 migration，理論上環境
// 不會只有其中一個卻缺另一個，但還是照專案既有慣例獨立開一層，不要
// 直接假設兩個 migration 一定同時套用。
const PRODUCT_SELECT_WITH_SERIES_AND_IMAGE_VARIANT = [
  "id",
  "legacy_id",
  "name",
  "image_url",
  "deadline",
  "estimated_arrival_date",
  "series_id",
  "created_at",
  "product_images(secure_url,sort_order,is_primary,variant_id)",
  "product_variants(id,price,original_price,stock_quantity,status)",
].join(",");

const PRODUCT_SELECT_WITH_SERIES = [
  "id",
  "legacy_id",
  "name",
  "image_url",
  "deadline",
  "estimated_arrival_date",
  "series_id",
  "created_at",
  "product_images(secure_url,sort_order,is_primary)",
  "product_variants(id,price,original_price,stock_quantity,status)",
].join(",");

// products.series_id/estimated_arrival_date（202610180001）還沒套用到
// 這個環境時退回這一層——沒有這兩個欄位，其他照常。
const PRODUCT_SELECT_LEGACY = [
  "id",
  "legacy_id",
  "name",
  "image_url",
  "deadline",
  "created_at",
  "product_images(secure_url,sort_order,is_primary)",
  "product_variants(id,price,original_price,stock_quantity,status)",
].join(",");

function imageFromRow(row: SupabaseProductRow): string {
  const rows = (row.product_images || []).filter((image) => image.secure_url);
  if (!rows.length) return row.image_url || "";
  const sorted = rows.slice().sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0));
  return sorted.find((image) => image.is_primary)?.secure_url || sorted[0].secure_url;
}

// Part F2：規格顯示開關關掉的規格，前台一律當它不存在——跟既有的
// 「draft 規格也不算」是同一層過濾，三個用到 product_variants 的函式
// 共用同一個 helper，不要各自分別加一次 is_visible 判斷。is_visible
// 還沒套用 migration 的環境查不到這個欄位，一律當 undefined，跟既有
// 行為一致（全部規格都當作顯示中）。
function visibleVariantsFromRow(row: SupabaseProductRow) {
  return (row.product_variants || []).filter((variant) => variant.status !== "draft" && variant.is_visible !== false);
}

function priceRangeFromRow(row: SupabaseProductRow): { min: number; max: number } {
  const prices = visibleVariantsFromRow(row)
    .map((variant) => Number(variant.price ?? 0))
    .filter((price) => Number.isFinite(price) && price > 0);
  if (!prices.length) return { min: 0, max: 0 };
  return { min: Math.min(...prices), max: Math.max(...prices) };
}

// 規格專屬圖片：跟 storefront-products.ts 的 variantImageFromRow 同一套
// 邏輯（標記 is_primary 優先，否則 sort_order 最小），沒有專屬圖片就是
// undefined，不 fallback 成商品主圖。
function variantImageFromRow(row: SupabaseProductRow, variantId: string): string | undefined {
  const rows = (row.product_images || []).filter((image) => image.secure_url && image.variant_id === variantId);
  if (!rows.length) return undefined;
  const sorted = rows.slice().sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0));
  return sorted.find((image) => image.is_primary)?.secure_url || sorted[0].secure_url;
}

// 代表價格/原價：直接重用 pickDisplayVariant（跟現貨商品卡同一個
// 「優先選上架中且有庫存的最便宜款」演算法），不要自己另外寫一套
// 挑選邏輯——這正是這次要求「比照現貨」的重點，兩邊規格挑選的結果
// 要能一致。這裡組出來的 variant 物件也補上 imageUrl，跟其他兩處資料層
// （storefront-products.ts/product-detail.ts）保持同一個 ProductVariant
// 型別欄位一致，即使 pickDisplayVariant 本身不會用到這個欄位。
function displayPriceFromRow(row: SupabaseProductRow): { price: number; originalPrice?: number } {
  const variants = visibleVariantsFromRow(row)
    .map((variant) => ({
      id: variant.id,
      spec: "",
      price: variant.price,
      originalPrice: variant.original_price,
      stockQuantity: variant.stock_quantity,
      imageUrl: variantImageFromRow(row, variant.id),
      status: (variant.status || "active") as "active" | "sold_out" | "draft",
      sortOrder: 0,
    }));
  const displayVariant = pickDisplayVariant(variants);
  return {
    price: Number(displayVariant?.price ?? 0),
    originalPrice: displayVariant?.originalPrice != null ? Number(displayVariant.originalPrice) : undefined,
  };
}

// 加入清單用的規格：單規格（或沒有規格資料）直接挑那一個；多規格一律
// 回傳 null，交給商品詳情頁處理——跟 pickDisplayVariant 的「現在有庫存
// 的最便宜那個」邏輯不是同一回事，這裡只在乎「唯一的那一個是誰」。
function singleVariantIdFromRow(row: SupabaseProductRow): { hasMultiple: boolean; singleId: string | null } {
  const variants = visibleVariantsFromRow(row);
  if (variants.length !== 1) return { hasMultiple: variants.length > 1, singleId: null };
  return { hasMultiple: false, singleId: variants[0].id };
}

// Part F2：一個商品底下的規格全部被關掉顯示時，整個商品要等同商品
// 本身也被關掉——即使 products.status 還是 active。
function hasAnyVisibleVariant(row: SupabaseProductRow): boolean {
  return visibleVariantsFromRow(row).length > 0;
}

function mapProductRow(row: SupabaseProductRow): PreorderProduct {
  const { min, max } = priceRangeFromRow(row);
  const { hasMultiple, singleId } = singleVariantIdFromRow(row);
  const { price: displayPrice, originalPrice: displayOriginalPrice } = displayPriceFromRow(row);
  return {
    id: row.legacy_id || row.id,
    supabaseId: row.id,
    name: row.name,
    image: imageFromRow(row),
    priceMin: min,
    priceMax: max,
    displayPrice,
    displayOriginalPrice,
    deadline: row.deadline || null,
    estimatedArrivalDate: row.estimated_arrival_date || null,
    seriesId: row.series_id || null,
    createdAt: row.created_at,
    hasMultipleVariants: hasMultiple,
    singleVariantId: singleId,
    singleVariantImageUrl: singleId ? variantImageFromRow(row, singleId) || null : null,
  };
}

async function fetchPreorderProductRows(): Promise<SupabaseProductRow[]> {
  for (const select of [PRODUCT_SELECT_WITH_VARIANT_VISIBLE, PRODUCT_SELECT_WITH_SERIES_AND_IMAGE_VARIANT]) {
    const ordered = await supabaseFetch<SupabaseProductRow[]>(
      `products?select=${encodeURIComponent(select)}&product_type=eq.preorder&status=eq.active&order=preorder_sort_order.asc.nullslast,created_at.desc,id.asc`,
    );
    if (ordered) return ordered;
  }
  for (const select of [PRODUCT_SELECT_WITH_VARIANT_VISIBLE, PRODUCT_SELECT_WITH_SERIES_AND_IMAGE_VARIANT, PRODUCT_SELECT_WITH_SERIES, PRODUCT_SELECT_LEGACY]) {
    const rows = await supabaseFetch<SupabaseProductRow[]>(
      `products?select=${encodeURIComponent(select)}&product_type=eq.preorder&status=eq.active&order=created_at.desc`,
    );
    if (rows) return rows;
  }
  return [];
}

// ⚠️ 絕對不要把 discount_rate（原 discount_percent，202612050001 改名/
// 改語意為「折數」）加進這個 select——那是後台專用欄位，
// 前台/客人端完全不能帶出去。deadline 這輪新增（系列層級收單時間，
// 單一來源，取代原本純靠底下商品推算的做法），migration 還沒套用時
// PostgREST 會回 400（未知欄位，不是空陣列）——退回沒有這個欄位的
// 版本，不要讓「預購系列列表」這個既有功能被拖垮。
// is_active（202612150001，系列上架開關）獨立一層，比 deadline 晚，
// 環境可能只套了 deadline 還沒套這支——沒有這個欄位時 PostgREST 一樣
// 回 400，退回沒有它的版本，等同「全部系列都當作上架」（migration 套用
// 前的既有行為）。
async function fetchSeriesRows(): Promise<SupabaseSeriesRow[]> {
  const withActive = await supabaseFetch<SupabaseSeriesRow[]>(
    "product_series?select=id,name,cover_image_url,sort_order,deadline,is_active&order=sort_order.asc,name.asc,id.asc",
  );
  if (withActive) return withActive.filter((row) => row.is_active !== false);
  const withDeadline = await supabaseFetch<SupabaseSeriesRow[]>(
    "product_series?select=id,name,cover_image_url,sort_order,deadline&order=sort_order.asc,name.asc,id.asc",
  );
  if (withDeadline) return withDeadline;
  const legacy = await supabaseFetch<SupabaseSeriesRow[]>(
    "product_series?select=id,name,cover_image_url,sort_order&order=sort_order.asc,name.asc,id.asc",
  );
  return legacy || [];
}

// series_categories（202610190001）還沒套用到這個環境時 supabaseFetch
// 會因為 404 回傳 null——退回空陣列，系列就暫時沒有 IP 分組（不是整頁
// 噴錯），跟其他新欄位/新表的既有 fallback 慣例一致。
async function fetchSeriesCategoryRows(): Promise<SupabaseSeriesCategoryRow[]> {
  const rows = await supabaseFetch<SupabaseSeriesCategoryRow[]>(
    "series_categories?select=series_id,categories(name,type,enabled)",
  );
  return rows || [];
}

function seriesIpNamesMap(rows: SupabaseSeriesCategoryRow[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  rows
    .filter((row) => row.categories?.type === "ip" && row.categories?.enabled !== false && row.categories?.name)
    .forEach((row) => {
      const current = map.get(row.series_id) || [];
      const name = String(row.categories!.name);
      if (!current.includes(name)) current.push(name);
      map.set(row.series_id, current);
    });
  return map;
}

export type PreorderCatalogData = {
  products: PreorderProduct[];
  series: PreorderSeries[];
  ips: PreorderIp[];
};

function earliestDeadline(deadlines: Array<string | null>): string | null {
  const valid = deadlines.filter((value): value is string => Boolean(value));
  if (!valid.length) return null;
  return valid.reduce((earliest, current) => (new Date(current).getTime() < new Date(earliest).getTime() ? current : earliest));
}

export async function getPreorderCatalogData(): Promise<PreorderCatalogData> {
  const [productRows, seriesRows, seriesCategoryRows] = await Promise.all([
    fetchPreorderProductRows(),
    fetchSeriesRows(),
    fetchSeriesCategoryRows(),
  ]);
  // fetchSeriesRows() 已經濾掉 is_active=false 的系列，但 products 是
  // 另一條獨立查詢（fetchPreorderProductRows 只看 product_type/status，
  // 不知道系列開不開）——這個頁面「全部」檢視（PreorderCatalog 預設
  // 不選系列/IP 時）直接用 products 整包，不會再另外用 series 篩一次，
  // 所以系列下架時底下商品要在這裡就濾掉，不能只靠系列列表不顯示。
  // 沒有系列（seriesId 是 null）的商品不受這個規則影響，維持顯示。
  const activeSeriesIds = new Set(seriesRows.map((row) => row.id));
  const products = productRows
    // Part F2：規格全部被關掉顯示的商品，等同商品本身也被關掉，整包
    // 直接濾掉，不只是變成「沒有可選規格」。
    .filter((row) => (!row.series_id || activeSeriesIds.has(row.series_id)) && hasAnyVisibleVariant(row))
    .map(mapProductRow);
  const ipNamesBySeriesId = seriesIpNamesMap(seriesCategoryRows);

  const series: PreorderSeries[] = seriesRows.map((row) => {
    const seriesProducts = products.filter((product) => product.seriesId === row.id);
    // 單一來源：系列截止時間以 product_series.deadline 為準；舊系列
    // 這欄是 null（或 migration 還沒套用）時沿用原本「底下商品最早
    // 截止時間」的推算，不要讓舊系列突然變成「截止時間未定」。
    return {
      id: row.id,
      name: row.name || "",
      coverImageUrl: row.cover_image_url || "",
      sortOrder: Number(row.sort_order ?? 0),
      ipNames: ipNamesBySeriesId.get(row.id) || [],
      deadline: row.deadline || earliestDeadline(seriesProducts.map((product) => product.deadline)),
    };
  });

  const ipSortOrder = new Map<string, number>();
  series.forEach((item, seriesIndex) => {
    item.ipNames.forEach((name) => {
      if (!ipSortOrder.has(name)) ipSortOrder.set(name, seriesIndex);
    });
  });
  const ips: PreorderIp[] = Array.from(new Set(series.flatMap((item) => item.ipNames)))
    .map((name) => ({ name, sortOrder: ipSortOrder.get(name) ?? 9999 }))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "zh-Hant"));

  return { products, series, ips };
}
