import type { createSupabaseServiceClient } from "@/lib/supabase/service";
import { formatJapanShipDisplay, formatPreorderDeadlineDisplay, isPreorderDeadlinePassed } from "@/lib/preorder-deadline";

// B 項：GET /api/live/preorder（開窗用，只回傳未截止系列）跟新的
// GET /api/live/preorder/closed（已截止系列分頁）需要同一套「系列有效
// 截止時間計算／商品撈取／限購已登記數量／商品欄位組裝」邏輯，抽成這支
// 共用檔案，不要兩邊各寫一份、之後改規則要記得改兩個地方。

type SupabaseClient = ReturnType<typeof createSupabaseServiceClient>;

export type PreorderSeriesRow = {
  id: string;
  name: string | null;
  cover_image_url: string | null;
  sort_order: number | null;
  deadline?: string | null;
  japan_ship_year?: number | null;
  japan_ship_month?: number | null;
  japan_ship_period?: string | null;
  is_active?: boolean | null;
};

// ⚠️ 絕對不要把 discount_rate、preorder_type 加進這個 select——前者是
// 後台專用欄位（客人端不能帶出去），後者是後台自己的近期/長期分類，
// 客人端不分（A 項決策）。
const SERIES_SELECT_WITH_NEW_FIELDS =
  "id,name,cover_image_url,sort_order,deadline,japan_ship_year,japan_ship_month,japan_ship_period";
// 202612150001（系列上架開關）新增的欄位，獨立一層 select——這支
// migration 比上面幾個欄位晚，環境有可能先套用到 deadline/japan_ship_*
// 卻還沒套到 is_active，不能假設兩者一定同時存在。
const SERIES_SELECT_WITH_ACTIVE = `${SERIES_SELECT_WITH_NEW_FIELDS},is_active`;
const SERIES_SELECT_LEGACY = "id,name,cover_image_url,sort_order";

export async function fetchAllPreorderSeriesRows(supabase: SupabaseClient): Promise<PreorderSeriesRow[]> {
  const withActive = await supabase
    .from("product_series")
    .select(SERIES_SELECT_WITH_ACTIVE)
    .order("sort_order", { ascending: true }).order("name").order("id");
  if (!withActive.error) {
    // is_active 欄位還沒套用 migration 的環境，這層 select 會直接
    // error 走下面的 fallback；查得到的話，只有明確 false 才濾掉，其餘
    // （true／legacy fallback 查不到這個欄位的 undefined）一律當作
    // 上架，等同 migration 套用前「全部系列都顯示」的行為。
    return ((withActive.data || []) as PreorderSeriesRow[]).filter((row) => row.is_active !== false);
  }

  const withNewFields = await supabase
    .from("product_series")
    .select(SERIES_SELECT_WITH_NEW_FIELDS)
    .order("sort_order", { ascending: true }).order("name").order("id");
  if (!withNewFields.error) return (withNewFields.data || []) as PreorderSeriesRow[];
  const legacy = await supabase.from("product_series").select(SERIES_SELECT_LEGACY).order("sort_order", { ascending: true }).order("name").order("id");
  return (legacy.data || []) as PreorderSeriesRow[];
}

export type PreorderProductRow = {
  id: string;
  legacy_id: string | null;
  name: string | null;
  image_url: string | null;
  base_price: number | null;
  preorder_quota: number | null;
  preorder_limit_quantity: number | null;
  deadline: string | null;
  series_id: string | null;
  product_variants: { id: string; spec: string | null; price: number | null; stock_quantity: number | null; status: string | null; is_visible?: boolean | null }[] | null;
};

// is_visible（規格顯示開關，202612160001）獨立一層 select——理由跟系列
// is_active 一樣：這支 migration 可能還沒套用到環境，查詢會直接 error，
// 要整層 select 退回沒有這個欄位的版本重試，不能讓「商品撈取」整個失敗。
const PRODUCT_SELECT_WITH_VARIANT_VISIBLE =
  "id,legacy_id,name,image_url,base_price,preorder_quota,preorder_limit_quantity,deadline,series_id,product_variants(id,spec,price,stock_quantity,status,is_visible)";
const PRODUCT_SELECT =
  "id,legacy_id,name,image_url,base_price,preorder_quota,preorder_limit_quantity,deadline,series_id,product_variants(id,spec,price,stock_quantity,status)";

// B 項：只查指定系列底下的 status=active 商品，不是撈全部上架預購商品
// （原本 GET /api/live/preorder 的作法）——未截止系列通常只是全部系列的
// 一小部分，撈全部商品沒必要。
export async function fetchActivePreorderProductsBySeriesIds(
  supabase: SupabaseClient,
  seriesIds: string[],
): Promise<PreorderProductRow[]> {
  if (!seriesIds.length) return [];
  const query = (select: typeof PRODUCT_SELECT_WITH_VARIANT_VISIBLE | typeof PRODUCT_SELECT) => supabase
    .from("products")
    .select(select)
    .eq("product_type", "preorder")
    .eq("status", "active")
    .in("series_id", seriesIds)
    .order("sort_order", { referencedTable: "product_variants" })
    .order("id", { referencedTable: "product_variants" });

  for (const select of [PRODUCT_SELECT_WITH_VARIANT_VISIBLE, PRODUCT_SELECT] as const) {
    const ordered = await query(select).order("preorder_sort_order", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false }).order("id");
    if (!ordered.error) return (ordered.data || []) as PreorderProductRow[];
    const { data, error } = await query(select).order("created_at", { ascending: false }).order("id");
    if (!error) return (data || []) as PreorderProductRow[];
  }
  return [];
}

// 每個系列的「有效截止時間」：系列自己的 deadline 優先，沒有才用底下
// 商品最早的截止時間（舊系列相容，跟 storefront-preorder.ts 既有邏輯
// 一致）。只有「自己沒有 deadline」的舊系列才需要查它底下商品的
// deadline，不是整批系列都查一次商品。
export async function computeSeriesEffectiveDeadlines(
  supabase: SupabaseClient,
  seriesRows: PreorderSeriesRow[],
): Promise<Map<string, string | null>> {
  const result = new Map<string, string | null>();
  const legacySeriesIds: string[] = [];
  seriesRows.forEach((row) => {
    if (row.deadline) {
      result.set(row.id, row.deadline);
    } else {
      legacySeriesIds.push(row.id);
    }
  });
  if (legacySeriesIds.length) {
    const { data } = await supabase
      .from("products")
      .select("series_id,deadline")
      .in("series_id", legacySeriesIds)
      .not("deadline", "is", null);
    const earliestBySeriesId = new Map<string, string>();
    ((data || []) as { series_id: string | null; deadline: string | null }[]).forEach((row) => {
      if (!row.series_id || !row.deadline) return;
      const current = earliestBySeriesId.get(row.series_id);
      if (!current || row.deadline < current) earliestBySeriesId.set(row.series_id, row.deadline);
    });
    legacySeriesIds.forEach((id) => result.set(id, earliestBySeriesId.get(id) || null));
  }
  return result;
}

export type PublicPreorderSeriesItem = {
  id: string;
  name: string;
  coverImageUrl: string;
  deadline: string | null;
  deadlineDisplay: string;
  closed: boolean;
  productCount: number;
  japanShipDisplay: string;
};

export function mapSeriesForCustomer(
  row: PreorderSeriesRow,
  effectiveDeadline: string | null,
  productCount: number,
  fallbackCoverImageUrl: string,
): PublicPreorderSeriesItem {
  return {
    id: row.id,
    name: row.name || "",
    coverImageUrl: row.cover_image_url || fallbackCoverImageUrl,
    deadline: effectiveDeadline,
    deadlineDisplay: effectiveDeadline ? formatPreorderDeadlineDisplay(effectiveDeadline) : "",
    closed: effectiveDeadline ? isPreorderDeadlinePassed(effectiveDeadline) : false,
    productCount,
    japanShipDisplay: formatJapanShipDisplay(row.japan_ship_year, row.japan_ship_month, row.japan_ship_period),
  };
}

type RegisteredRow = {
  product_id: string | null;
  quantity: number;
  preorder_item_fulfillments: { status: string } | { status: string }[] | null;
};

// 限購商品要知道「這個客人目前已經累計登記多少」才能正確顯示
// 「限購N已滿」——沿用原本 GET /api/live/preorder 的計算方式，只查有設
// 限購、而且這個客人已經有會員對照關係的商品。
export async function computeRegisteredQuantities(
  supabase: SupabaseClient,
  userId: string | null | undefined,
  limitedProductIds: string[],
): Promise<Map<string, number>> {
  const registeredByProductId = new Map<string, number>();
  if (!userId || !limitedProductIds.length) return registeredByProductId;
  const { data: registeredRows } = await supabase
    .from("order_items")
    .select("product_id,quantity,orders!inner(user_id,order_type,status),preorder_item_fulfillments(status)")
    .in("product_id", limitedProductIds)
    .eq("orders.user_id", userId)
    .eq("orders.order_type", "preorder")
    .neq("orders.status", "cancelled");
  ((registeredRows as unknown as RegisteredRow[] | null) || []).forEach((row) => {
    if (!row.product_id) return;
    const fulfillment = Array.isArray(row.preorder_item_fulfillments) ? row.preorder_item_fulfillments[0] : row.preorder_item_fulfillments;
    if ((fulfillment?.status || "pending") === "cancelled") return;
    registeredByProductId.set(row.product_id, (registeredByProductId.get(row.product_id) || 0) + Number(row.quantity || 0));
  });
  return registeredByProductId;
}

export type PublicPreorderProductItem = {
  id: string;
  seriesId: string;
  name: string;
  imageUrl: string;
  price: number | null;
  priceRange: string | null;
  quota: number | null;
  limitQuantity: number | null;
  myRegisteredQuantity: number;
  deadline: string | null;
  closed: boolean;
  variants: { id: string; spec: string; price: number; stock: number | null }[];
};

export function mapProductForCustomer(
  product: PreorderProductRow,
  seriesEffectiveDeadline: string | null,
  registeredQty: number,
): PublicPreorderProductItem {
  // Part F2：規格顯示開關關掉的規格，LINE 預購視窗一律當作不存在——不能
  // 選、也不能下單，跟商店前台（storefront-preorder.ts）同一套規則。
  const variants = (product.product_variants || []).filter((v) => v.status === "active" && v.is_visible !== false);
  const hasVariants = variants.length > 0;
  const unavailableVariants = !hasVariants && (product.product_variants || []).some((variant) =>
    variant.status !== "draft" && (variant.stock_quantity === null || (variant.spec && variant.spec !== "預設款")),
  );
  return {
    id: product.id,
    seriesId: product.series_id as string,
    name: product.name || "",
    imageUrl: product.image_url || "",
    price: hasVariants ? null : Number(product.base_price || 0),
    priceRange: hasVariants
      ? (() => {
          const prices = variants.map((v) => Number(v.price || 0));
          const min = Math.min(...prices);
          const max = Math.max(...prices);
          return min === max ? String(min) : `${min}~${max}`;
        })()
      : null,
    // preorder_quota 是 null 代表「不限名額」，不能用 Number(x || 0) 轉成
    // 0（見 GET /api/live/preorder 既有註解）。
    quota: unavailableVariants ? 0 : hasVariants ? null : product.preorder_quota,
    limitQuantity: product.preorder_limit_quantity != null ? Number(product.preorder_limit_quantity) : null,
    myRegisteredQuantity: registeredQty,
    deadline: seriesEffectiveDeadline || product.deadline,
    closed: isPreorderDeadlinePassed(seriesEffectiveDeadline || product.deadline),
    variants: variants.map((v) => ({
      id: v.id,
      spec: v.spec || "預設款",
      price: Number(v.price || 0),
      stock: v.stock_quantity === null ? null : Number(v.stock_quantity || 0),
    })),
  };
}
