import "server-only";

import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { toTaipeiTimestamptz, toTaipeiSlashDisplayValue, formatJapanShipDisplay } from "@/lib/preorder-deadline";

// 預購系列管理：取代上一輪 preorder-link-batches.ts 的 batchName ->
// categoryId KV 對照表——這是一張真正的表，id 就是真的 Supabase uuid，
// 不像 categories 那樣需要 legacy_id 轉換（這張表是這次新建的，沒有舊的
// Apps Script/Google Sheet 系統在同步它）。
//
// IP 標籤改掛在系列身上（這輪新增）：ipTagIds 存的是後台畫面上看到的
// 標籤 id，也就是 categories.legacy_id（比照 category-sync.ts 的
// mapCategoryRow 慣例——後台畫面上的標籤 id 一律是 legacy_id || id，
// 不是真正的 Supabase uuid），存進 series_categories 前要先解析回真正
// 的 categories.id，跟 product-sync.ts 的 resolveCategoryIds 是同一套
// 邏輯，這裡沒有共用那支函式，單純因為兩邊模組目前沒有互相依賴、各自
// 一份比共用一個小工具函式更不容易在其中一邊改動時誤傷另一邊。

export type PreorderSeriesType = "short_term" | "long_term";
export type JapanShipPeriod = "early" | "mid" | "late";
export type SeriesOrderStatus = "not_ordered" | "ordered" | "cancelled_out_of_stock";
export type SeriesShippingStatus = "not_shipped" | "shipped_from_japan" | "arrived_taiwan" | "arrived";

export type BackendSeriesPayload = {
  id?: string;
  name: string;
  coverImageUrl?: string;
  sortOrder?: number;
  ipTagIds?: (string | number)[];
  // 收單時間：datetime-local 字串（"YYYY-MM-DDTHH:mm"，台北本地時間），
  // 留空／undefined 代表不填（null）。
  deadline?: string;
  japanShipYear?: number | null;
  japanShipMonth?: number | null;
  japanShipPeriod?: JapanShipPeriod | null;
  preorderType?: PreorderSeriesType;
  // 折數：只有後台看得到，85 代表 ×0.85，留空＝null（見 202612050001，
  // 這欄原本叫 discount_percent/折扣百分比，改名＋改語意，不是新欄位）。
  discountRate?: number | null;
  orderStatus?: SeriesOrderStatus;
  shippingStatus?: SeriesShippingStatus;
  // 系列上架開關（202612150001）。只有 payload 明確帶這個欄位才會寫
  // 進資料庫，跟 orderStatus/shippingStatus 同一套「沒帶就不覆寫」規則
  // ——理由一樣：一般編輯視窗/批量新增系列的存檔 payload 不會帶這個
  // 欄位，無條件塞預設值會把後台已經手動切換好的開關狀態洗回去。
  isActive?: boolean;
};

export type BackendSeries = {
  id: string;
  name: string;
  coverImageUrl: string;
  sortOrder: number;
  productCount: number;
  ipTagIds: string[];
  createdAt: string;
  // 收單時間：datetime-local 相容字串（給後台編輯表單的 <input
  // type="datetime-local"> 直接當 value 用）＋格式化後的顯示字串。
  deadline: string;
  japanShipYear: number | null;
  japanShipMonth: number | null;
  japanShipPeriod: JapanShipPeriod | null;
  japanShipDisplay: string;
  preorderType: PreorderSeriesType;
  // 折數只有這個型別（後台專用）才有這個欄位——客人端用的型別/查詢
  // 完全不會引用到 BackendSeries，見 src/app/api/live/preorder/route.ts
  // 跟 storefront-preorder.ts 各自獨立的欄位清單。
  discountRate: number | null;
  orderStatus: SeriesOrderStatus;
  shippingStatus: SeriesShippingStatus;
  // migration 還沒套用、或退回 legacy select 時沒有這個欄位——預設當
  // 上架，跟前台 fetchAllPreorderSeriesRows/fetchSeriesRows 的 fallback
  // 行為一致（is_active 查不到就當全部上架）。
  isActive: boolean;
  // 私人訂購固定 bucket（202612240001，全站只有一筆）。後台「預購系列
  // 與商品管理」要把這筆從一般系列清單裡拿掉、改成固定放在頁面最下面
  // 的「私人訂購」區塊，不跟其他系列一起排序/顯示上下架開關。
  isPrivateBucket?: boolean;
  // 舊單匯入的系列（202612260001，is_active 一律 false、不可在這裡管理）
  // ——listBackendSeries() 預設就會把這些濾掉，正常呼叫端看不到這個欄位
  // 是 true 的列，這裡保留只是讓型別完整、方便之後萬一要排查。
  isLegacy?: boolean;
};

type RawSeriesRow = {
  id: string;
  name: string | null;
  cover_image_url: string | null;
  sort_order: number | null;
  created_at: string | null;
  deadline?: string | null;
  japan_ship_year?: number | null;
  japan_ship_month?: number | null;
  japan_ship_period?: JapanShipPeriod | null;
  preorder_type?: PreorderSeriesType | null;
  discount_rate?: number | null;
  order_status?: SeriesOrderStatus | null;
  shipping_status?: SeriesShippingStatus | null;
  is_active?: boolean | null;
  is_private_bucket?: boolean | null;
  is_legacy?: boolean | null;
  products?: Array<{ count: number }> | null;
  series_categories?: Array<{ categories?: { id?: string | null; legacy_id?: string | null } | null }> | null;
};

function mapSeriesRow(row: RawSeriesRow): BackendSeries {
  const ipTagIds = (row.series_categories || [])
    .map((link) => link.categories)
    .filter((category): category is NonNullable<typeof category> => !!category)
    .map((category) => String(category.legacy_id || category.id));
  return {
    id: row.id,
    name: row.name || "",
    coverImageUrl: row.cover_image_url || "",
    sortOrder: Number(row.sort_order ?? 0),
    productCount: Number(row.products?.[0]?.count ?? 0),
    ipTagIds,
    createdAt: row.created_at || "",
    deadline: toTaipeiSlashDisplayValue(row.deadline),
    japanShipYear: row.japan_ship_year ?? null,
    japanShipMonth: row.japan_ship_month ?? null,
    japanShipPeriod: row.japan_ship_period ?? null,
    japanShipDisplay: formatJapanShipDisplay(row.japan_ship_year, row.japan_ship_month, row.japan_ship_period),
    preorderType: row.preorder_type === "long_term" ? "long_term" : "short_term",
    discountRate: row.discount_rate != null ? Number(row.discount_rate) : null,
    orderStatus: row.order_status || "not_ordered",
    shippingStatus: row.shipping_status || "not_shipped",
    isActive: row.is_active !== false,
    isPrivateBucket: row.is_private_bucket === true,
    isLegacy: row.is_legacy === true,
  };
}

const SERIES_SELECT_WITH_NEW_FIELDS =
  "id,name,cover_image_url,sort_order,created_at,deadline,japan_ship_year,japan_ship_month,japan_ship_period,preorder_type,discount_rate,order_status,shipping_status,products(count),series_categories(categories(id,legacy_id))";
// 202612150001（系列上架開關）比上面這批欄位晚，獨立一層——環境可能
// 先套了 202612040002 卻還沒套這支。
const SERIES_SELECT_WITH_ACTIVE = `${SERIES_SELECT_WITH_NEW_FIELDS},is_active`;
// is_private_bucket（202612240001，補單私人訂購固定 bucket）比上面這批
// 欄位更新，獨立再加一層——環境可能先套了 is_active 那輪卻還沒套這支。
const SERIES_SELECT_WITH_PRIVATE_BUCKET = `${SERIES_SELECT_WITH_ACTIVE},is_private_bucket`;
// is_legacy（202612260001，預購舊單匯入）比上面這批欄位更晚——環境可能
// 先套了 is_private_bucket 那輪卻還沒套這支。舊系列只在後台「舊單」畫面
// 顯示，「預購系列與商品管理」整頁都是透過 listBackendSeries() 讀系列
// 清單，這裡濾掉就一次涵蓋，不用在呼叫端各自記得排除。
const SERIES_SELECT_WITH_LEGACY = `${SERIES_SELECT_WITH_PRIVATE_BUCKET},is_legacy`;
// 202612040002（收單時間/日本出貨/預購類型/折扣）還沒套用到這個環境時
// 退回這一層——沒有這幾個新欄位，其他（含 IP 關聯）照常。
const SERIES_SELECT = "id,name,cover_image_url,sort_order,created_at,products(count),series_categories(categories(id,legacy_id))";
// series_categories（202610190001）還沒套用到這個環境時，上面這層帶
// embed 的 select 會整個查詢失敗（PostgREST 連這個關聯都找不到，不是
// 回空陣列）——退回沒有這個 embed 的版本，讓「預購系列管理」列表這個
// 既有功能不會被這次新增的 IP 關聯拖垮，只是 ipTagIds 暫時都是空陣列。
const SERIES_SELECT_LEGACY = "id,name,cover_image_url,sort_order,created_at,products(count)";

function isMissingRelationError(error: { code?: string } | null): boolean {
  return error?.code === "PGRST200" || error?.code === "42P01";
}

function isMissingColumnError(error: { code?: string } | null): boolean {
  return error?.code === "42703" || error?.code === "PGRST204";
}

export async function listBackendSeries(seriesIds?: string[]): Promise<BackendSeries[]> {
  if (seriesIds?.length === 0) return [];
  const supabase = createSupabaseServiceClient();
  for (const select of [SERIES_SELECT_WITH_LEGACY, SERIES_SELECT_WITH_PRIVATE_BUCKET, SERIES_SELECT_WITH_ACTIVE, SERIES_SELECT_WITH_NEW_FIELDS, SERIES_SELECT, SERIES_SELECT_LEGACY]) {
    const query = supabase.from("product_series").select(select);
    if (seriesIds) query.in("id", seriesIds);
    const { data, error } = await query
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true })
      .order("id", { ascending: true })
      .returns<RawSeriesRow[]>();
    // is_legacy 還沒套用到這個環境（查不到欄位）時，row.is_legacy 全部是
    // undefined，mapSeriesRow 算出 isLegacy=false，不會誤濾掉任何系列。
    if (!error) return (data || []).map(mapSeriesRow).filter((row) => !row.isLegacy);
    if (!isMissingRelationError(error) && !isMissingColumnError(error)) throw error;
  }
  return [];
}

type SupabaseServiceClient = ReturnType<typeof createSupabaseServiceClient>;

// 給 product-sync.ts 存商品時查「這個系列目前的收單時間」用——商品的
// 截止時間這輪開始一律跟著系列走（單一來源），不再採信前端表單自己送
// 的商品層級截止時間。查不到欄位（migration 還沒套用）或查不到系列
// 都回 null，呼叫端會把商品的 deadline 存成 null，不會因為這裡失敗就
// 連帶讓整個商品存檔失敗。
export async function getSeriesDeadline(supabase: SupabaseServiceClient, seriesId: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.from("product_series").select("deadline").eq("id", seriesId).maybeSingle();
    if (error || !data) return null;
    return (data as { deadline: string | null }).deadline || null;
  } catch {
    return null;
  }
}

async function resolveIpCategoryIds(supabase: SupabaseServiceClient, tagIds: (string | number)[]): Promise<string[]> {
  if (!tagIds.length) return [];
  const legacyIds = tagIds.map((tagId) => String(tagId));
  const { data } = await supabase.from("categories").select("id,legacy_id").eq("type", "ip").in("legacy_id", legacyIds);
  return (data || []).map((row) => row.id);
}

// series_categories（202610190001）還沒套用到這個環境時，這整段會因為
// 表不存在而失敗——吞掉這個情況（只記 log），不要讓「系列基本資料
// （名稱/主圖/排序）存檔」這個既有功能被這次新增的 IP 關聯拖垮，使用者
// 這次選的 IP 會暫時存不進去，但其他欄位照常正常儲存。
async function syncSeriesCategories(supabase: SupabaseServiceClient, seriesId: string, tagIds: (string | number)[]) {
  const { error: deleteError } = await supabase.from("series_categories").delete().eq("series_id", seriesId);
  if (deleteError) {
    if (isMissingRelationError(deleteError) || deleteError.code === "42703") {
      console.warn("series_categories table not available yet, skipping IP tag sync for series", seriesId);
      return;
    }
    throw deleteError;
  }
  const categoryIds = await resolveIpCategoryIds(supabase, tagIds || []);
  if (!categoryIds.length) return;
  const { error: insertError } = await supabase
    .from("series_categories")
    .insert(categoryIds.map((categoryId) => ({ series_id: seriesId, category_id: categoryId })));
  if (insertError) throw insertError;
}

// 新增／編輯：有 id 就 update，沒有就 insert。name 在資料庫層級是
// unique（記事本連結的批次識別依據，不能重複），這裡先把 Postgres 的
// unique violation（23505）轉成中文訊息，不要讓使用者看到原始錯誤碼。
export async function saveBackendSeries(payload: BackendSeriesPayload): Promise<BackendSeries> {
  const name = String(payload.name || "").trim();
  if (!name) throw new Error("系列名稱不可為空。");
  if (name.includes("｜")) throw new Error("系列名稱不能包含「｜」符號（這個符號是 LINE 訊息格式的分隔符）。");

  const supabase = createSupabaseServiceClient();
  const deadline = toTaipeiTimestamptz(payload.deadline);
  const rowWithNewFields = {
    name,
    cover_image_url: payload.coverImageUrl || "",
    sort_order: Number(payload.sortOrder || 0),
    deadline,
    japan_ship_year: payload.japanShipYear || null,
    japan_ship_month: payload.japanShipMonth || null,
    japan_ship_period: payload.japanShipPeriod || null,
    preorder_type: payload.preorderType === "long_term" ? "long_term" : "short_term",
    discount_rate: payload.discountRate != null && payload.discountRate !== undefined ? Number(payload.discountRate) : null,
    // 下單狀態／貨運狀態故意不在這裡用 payload.orderStatus || "not_ordered"
    // 這種「沒帶就塞預設值」的寫法：這兩個欄位唯一的修改入口是後台系列
    // 列表點 pill 快速切換（updateSeriesStatus()／POST /api/backend/
    // preorder-series/status），系列編輯視窗跟批量新增系列的存檔payload
    // 完全不會帶這兩個欄位——如果這裡無條件塞預設值，每次編輯既有系列
    // 存檔都會把已經切換好的狀態洗回預設值。新增系列（沒有 id）時沒帶
    // 就不寫，讓資料庫的 column default 生效；編輯既有系列（有 id）時
    // 沒帶也不寫，保留資料庫現有值——見下面 for 迴圈裡針對 payload.id
    // 存在與否分別組 row 物件。
  };
  const rowLegacy = {
    name: rowWithNewFields.name,
    cover_image_url: rowWithNewFields.cover_image_url,
    sort_order: rowWithNewFields.sort_order,
  };

  // 只有 payload 真的帶了 orderStatus/shippingStatus/isActive 才加進要
  // 存檔的 row（insert 跟 update 共用同一條邏輯：沒帶就不送這個欄位，
  // insert 時讓資料庫 column default 生效——新系列因此會落在
  // 202612150001 設定的 is_active 預設 false；update 時保留資料庫現有
  // 值，不會把後台已經手動切換好的開關狀態洗回去）。
  const rowWithStatus: Record<string, unknown> = { ...rowWithNewFields };
  if (payload.orderStatus) rowWithStatus.order_status = payload.orderStatus;
  if (payload.shippingStatus) rowWithStatus.shipping_status = payload.shippingStatus;
  const rowWithActive: Record<string, unknown> = { ...rowWithStatus };
  if (payload.isActive !== undefined) rowWithActive.is_active = payload.isActive;

  // is_active 是比 order_status/shipping_status 更晚的欄位，獨立一層
  // candidate——沒帶 isActive 時 rowWithActive 跟 rowWithStatus 結構
  // 完全一樣，沒必要多打一次，只在真的帶了這個欄位時才多一層 fallback。
  const candidateRows = payload.isActive !== undefined ? [rowWithActive, rowWithStatus, rowLegacy] : [rowWithStatus, rowLegacy];

  let savedId = "";
  let usedNewFields = false;
  for (const row of candidateRows) {
    const query = payload.id ? supabase.from("product_series").update(row).eq("id", payload.id) : supabase.from("product_series").insert(row);
    const { data, error } = await query.select("id").limit(1);
    if (!error) {
      if (!data?.[0]) throw new Error("系列儲存未回傳資料。");
      savedId = data[0].id as string;
      usedNewFields = row !== rowLegacy;
      break;
    }
    if (error.code === "23505") throw new Error("這個系列名稱已經存在，請換一個名稱。");
    if (!isMissingColumnError(error)) throw error;
    // 新欄位 migration（202612040002/202612150001）還沒套用到這個
    // 環境——退回少一層欄位的版本，讓「系列基本資料存檔」這個既有功能
    // 不會被這次新增的欄位拖垮，缺的欄位這次會暫時存不進去，其他照常。
  }
  if (!savedId) throw new Error("系列儲存未回傳資料。");

  const ipTagIds = Array.isArray(payload.ipTagIds) ? payload.ipTagIds : [];
  await syncSeriesCategories(supabase, savedId, ipTagIds);

  // 單一來源 cascade：系列存檔成功後，把這個系列底下全部商品的
  // deadline 同步成系列剛存的這個值——不管商品原本的截止時間是什麼，
  // 一律覆蓋成跟系列一致（這是「避免系列與商品兩個時間不一致」的明確
  // 要求，不是副作用）。deadline 欄位本身存不進去（上面退回 legacy 版本
  // 的情況）就不會執行這段，底下商品維持原狀。
  if (usedNewFields && (deadline !== null || payload.deadline === "")) {
    await supabase.from("products").update({ deadline }).eq("series_id", savedId);
  }

  for (const select of [SERIES_SELECT_WITH_ACTIVE, SERIES_SELECT_WITH_NEW_FIELDS, SERIES_SELECT, SERIES_SELECT_LEGACY]) {
    const { data: refreshed, error: refreshError } = await supabase
      .from("product_series")
      .select(select)
      .eq("id", savedId)
      .returns<RawSeriesRow[]>()
      .limit(1);
    if (!refreshError) {
      if (!refreshed?.[0]) throw new Error("系列儲存未回傳資料。");
      return mapSeriesRow(refreshed[0]);
    }
    if (!isMissingRelationError(refreshError) && !isMissingColumnError(refreshError)) throw refreshError;
  }
  throw new Error("系列儲存未回傳資料。");
}

// 後台系列列表「點 pill 快速切換」用——只改這兩個狀態欄位，不動其他
// 系列資料，也不用跑上面 saveBackendSeries() 整包欄位的 legacy 退回邏輯
// （這兩個欄位是這輪才新增，沒有舊環境需要相容）。
export async function updateSeriesStatus(
  seriesId: string,
  fields: { orderStatus?: SeriesOrderStatus; shippingStatus?: SeriesShippingStatus; isActive?: boolean },
): Promise<void> {
  const supabase = createSupabaseServiceClient();
  const row: Record<string, unknown> = {};
  if (fields.orderStatus) row.order_status = fields.orderStatus;
  if (fields.shippingStatus) row.shipping_status = fields.shippingStatus;
  if (fields.isActive !== undefined) row.is_active = fields.isActive;
  if (!Object.keys(row).length) return;
  const { error } = await supabase.from("product_series").update(row).eq("id", seriesId);
  if (error) throw error;
}

export class SeriesInUseError extends Error {}

export async function deleteBackendSeries(id: string): Promise<void> {
  const supabase = createSupabaseServiceClient();
  const { count, error: countError } = await supabase
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("series_id", id);
  if (countError) throw countError;
  if (count && count > 0) {
    throw new SeriesInUseError(`這個系列底下還有 ${count} 件商品，請先把商品改到其他系列或刪除，才能刪除這個系列。`);
  }

  // series_categories 的 series_id 是 on delete cascade，不需要先手動
  // 清——刪除系列本身會自動帶走底下的 IP 關聯列。
  const { error } = await supabase.from("product_series").delete().eq("id", id);
  if (error) throw error;
}
