// 「匯款改成勾系列」共用的純邏輯層——客人端（我的匯款分頁）跟後台
// （預購訂單→匯款頁，按訂購者／按系列）都是「同一個客人在同一個系列
// 底下的商品＝一格」這個模型的呈現方式不同而已，核心的分組/狀態/扣款
// 判斷邏輯只寫一份，兩邊一起用，不要各自重算一次容易兜不起來。
//
// 這裡刻意不碰 Supabase——只吃「已經查回來的陣列」，純函式，方便在沒有
// 真的資料庫連線的情況下，用假資料對著六條業務規則各自組測試案例
// （見 scripts/test-preorder-remittance-core.mjs）。

export const UNASSIGNED_SERIES_ID = "__unassigned__";
// 預購商品一定要選系列（schema 規定），唯一會落到「沒有系列」這個
// 分組的，是客人補單還沒被老闆娘歸類之前的商品（這時候還沒有
// product_id，自然也沒有 series_id）——所以這個分組現在固定就是「補單
// （待歸類）」，不是真的「未分類系列」。
export const UNASSIGNED_SERIES_NAME = "補單（待歸類）";

export type FulfillmentStatus = "pending" | "confirmed" | "arrived" | "cancelled" | "unavailable";

const LIVE_STATUSES: FulfillmentStatus[] = ["confirmed", "arrived"];

export type RemittanceItemInput = {
  id: string;
  seriesId: string | null; // null/"" 都當作未分類
  seriesName: string;
  orderNo: string;
  productName: string;
  variantSpec: string | null;
  imageUrl: string;
  unitPrice: number;
  quantity: number;
  status: FulfillmentStatus;
  paidAmount: number;
  remittanceId: string | null;
  // 這個商品是不是客人補單上傳照片建立的——不管後來被歸到真的系列還是
  // 私人訂購，這個旗標會一直留著，前端照模板一律顯示一個「補單」小
  // 標籤（跟分類狀態無關，不是只有待歸類才顯示）。
  isBudan: boolean;
};

export type RemittanceRecordInput = {
  id: string;
  status: "pending" | "approved" | "rejected";
  // 這筆申報涵蓋的系列（跟 series_breakdown 的 id 對應，不是 order_item）。
  seriesIds: string[];
  deductionAmount: number; // 這筆申報「送出當下」實際扣的賣貨便預留總額
  // 每個系列各自扣了多少——改設定後舊申報要照樣顯示舊的扣款數字，不能
  // 用目前的設定值回推，所以申報本身要記每個系列扣了多少。
  seriesDeduction: Record<string, number>;
  reportedAmount: number;
  bankLabel: string;
  accountLast5: string;
  createdAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
  source: "customer" | "admin";
  adminNote: string | null;
  // 後台「改申報金額」用——只有查申報來源（preorder-window-remittances
  // GET）才會真的填這三個欄位；客人端（live/preorder/remittance 系列
  // route）沒有改金額功能，建構 RemittanceRecordInput 時本來就不會填，
  // optional 不會逼那邊的程式也要處理。originalReportedAmount 是
  // 「被改之前」客人原本填的數字，null 代表沒被改過。
  originalReportedAmount?: number | null;
  amountEditNote?: string | null;
  amountEditedAt?: string | null;
};

// 單一商品現在的付款狀態——跟 remittance_id 是否指到一筆 pending／
// approved 的申報一一對應（被退回的申報，review_preorder_remittance 已經
// 把涵蓋的 fulfillment.remittance_id 清回 null，所以不會有商品指向一筆
// rejected 的申報）。這是「這個商品到底有沒有被扣過一次賣貨便預留」的
// 唯一權威判斷依據，不是看系列整體狀態。
export type ItemPayStatus = "unpaid" | "review" | "paid";

export type CellItem = {
  id: string;
  orderNo: string;
  name: string;
  spec: string | null;
  imageUrl: string;
  unitPrice: number;
  quantity: number;
  status: FulfillmentStatus;
  dim: boolean; // cancelled/unavailable
  payStatus: ItemPayStatus;
  isBudan: boolean;
};

export type CellState = "wait" | "unpaid" | "review" | "paid" | "none";

export type SeriesCell = {
  seriesId: string;
  seriesName: string;
  items: CellItem[];
  // 這一批「可以送出下一筆匯款」的商品 id——只有還沒被任何申報涵蓋過
  // （payStatus === 'unpaid'）的搶購成功商品，不包含已經核准/核對中的舊
  // 商品，避免補單把舊商品的 remittance_id 覆蓋掉（業務規則：同一個系列
  // 之前匯款過的部分不會被下一筆申報動到）。
  liveItemIds: string[];
  pendingCount: number;
  statusCounts: Partial<Record<FulfillmentStatus, number>>;
  // 系列裡只要還有尚未匯款的新商品，就只算那一批（跟模板一致：下一筆
  // 申報只收新商品的錢）；如果整個系列早就全部核准/全部核對中、沒有新
  // 商品，就照舊顯示全系列的毛額——跟改版前行為一致。
  subtotal: number;
  deduction: number;
  payable: number; // = subtotal - deduction
  state: CellState;
  activeRemittance: RemittanceRecordInput | null; // pending 優先於 approved，涵蓋這個系列任何商品的申報裡最新的一筆
  hadRejected: boolean;
  remittances: RemittanceRecordInput[]; // 這個 (客人,系列) 牽涉到的所有申報
  // 這個系列「之前已經匯款過」的淨額（毛額扣掉當初扣過的那次賣貨便
  // 預留，只扣一次），給外層算「已匯款／核對中」加總用——跟模板
  // customer-line.html 的 paidPart() 公式一致。系列狀態已經變成
  // 'unpaid'（又有新商品尚未匯款）的時候，這筆錢不會算在 payable 裡，
  // 只能靠這個欄位另外加回「已匯款」的加總。
  paidPortion: number;
  // 這一格是「補單（待歸類）」那個固定分組（seriesId===UNASSIGNED_SERIES_ID）
  // ——一定全部都是還沒被老闆娘歸類的補單商品，前端要顯示「老闆娘確認
  // 補單後，才能匯款」而不是一般的「還有 X 件搶購中」提示。
  isBudanPending: boolean;
};

// 一個系列只要還有商品被一筆 pending（核對中）或 approved（已核對）的
// 申報涵蓋過，就代表賣貨便預留已經扣過一次了——之後這個系列新加進來的
// 商品（例如補單）要匯款，deduction 就是 0，不會再扣一次（業務規則：
// 之前匯款已扣過）。顯示用的「扣過多少」沿用那筆申報當初記錄的金額，
// 不用「現在的設定」重算（業務規則：改設定不影響舊申報）。被拒絕退回
// 的申報不算「在途」，等於沒扣過，下一次送出要用目前的設定重新計算。
//
// 這裡只負責「顯示／下一次要扣多少」，不是回頭去改歷史申報已經寫進
// preorder_remittances.series_breakdown 的扣款數字。
//
// forceFreeDeduction：只有在「這批算的是新補進來、尚未匯款的商品」而且
// 系列之前已經扣過一次的情況下才傳 true，代表這一批不用再扣一次；系列
// 已經全部核准/全部核對中（沒有新商品）要顯示歷史上實際扣了多少，不能
// 直接歸零。
function resolveDeduction(countedLiveCount: number, forceFreeDeduction: boolean, activeRemittance: RemittanceRecordInput | null, seriesId: string, currentDeductionAmount: number): number {
  if (countedLiveCount <= 0) return 0;
  if (forceFreeDeduction) return 0;
  if (activeRemittance) return activeRemittance.seriesDeduction[seriesId] ?? currentDeductionAmount;
  return currentDeductionAmount;
}

function resolveItemPayStatus(item: RemittanceItemInput, remittanceById: Map<string, RemittanceRecordInput>): ItemPayStatus {
  if (!item.remittanceId) return "unpaid";
  const remittance = remittanceById.get(item.remittanceId);
  if (remittance?.status === "approved") return "paid";
  if (remittance?.status === "pending") return "review";
  return "unpaid";
}

export function buildSeriesCell(
  seriesKey: { id: string; name: string },
  items: RemittanceItemInput[],
  remittances: RemittanceRecordInput[],
  currentDeductionAmount: number,
): SeriesCell | null {
  if (!items.length) return null;

  const remittanceById = new Map(remittances.map((r) => [r.id, r]));
  const payStatusByItemId = new Map(items.map((item) => [item.id, resolveItemPayStatus(item, remittanceById)]));

  const cellItems: CellItem[] = items.map((item) => ({
    id: item.id,
    orderNo: item.orderNo,
    name: item.productName,
    spec: item.variantSpec && item.variantSpec !== "預設款" ? item.variantSpec : null,
    imageUrl: item.imageUrl,
    unitPrice: item.unitPrice,
    quantity: item.quantity,
    status: item.status,
    dim: item.status === "cancelled" || item.status === "unavailable",
    payStatus: payStatusByItemId.get(item.id) || "unpaid",
    isBudan: item.isBudan,
  }));

  const statusCounts: Partial<Record<FulfillmentStatus, number>> = {};
  items.forEach((item) => {
    statusCounts[item.status] = (statusCounts[item.status] || 0) + 1;
  });

  const liveItems = items.filter((item) => LIVE_STATUSES.includes(item.status));
  const pendingCount = items.filter((item) => item.status === "pending").length;

  // 搶購成功商品依照「有沒有被某一筆申報涵蓋過」分三種：尚未匯款／
  // 核對中／已核准。同一個系列可以同時存在「舊的已核准」跟「新補進來
  // 還沒匯款」的商品（例如補單加商品進一個已經匯過款的系列）——這正是
  // 補單功能需要的情境。
  const unpaidLive = liveItems.filter((item) => payStatusByItemId.get(item.id) === "unpaid");
  const paidLive = liveItems.filter((item) => payStatusByItemId.get(item.id) === "paid");
  const reviewLive = liveItems.filter((item) => payStatusByItemId.get(item.id) === "review");
  const deductedBefore = paidLive.length > 0 || reviewLive.length > 0;

  const relevantRemittances = remittances.filter((r) => r.seriesIds.includes(seriesKey.id));
  const activeRemittance =
    relevantRemittances.find((r) => r.status === "pending") || relevantRemittances.find((r) => r.status === "approved") || null;
  const hadRejected = relevantRemittances.some((r) => r.status === "rejected");

  // 狀態判斷順序跟模板一致：有待採購一律先判「還不能匯款」；再來只要
  // 還有任何一件尚未匯款的搶購成功商品，就是「尚未匯款」（可以勾選送出
  // 下一筆申報）——即使系列裡其他商品早就核准/核對中也一樣；都沒有尚未
  // 匯款的商品，才回頭看剩下的是核對中還是已核准。
  let state: CellState;
  if (pendingCount > 0) state = "wait";
  else if (!liveItems.length) state = "none";
  else if (unpaidLive.length > 0) state = "unpaid";
  else if (reviewLive.length > 0) state = "review";
  else state = "paid";

  // 這一格「現在要顯示的金額」跟模板一致：系列裡只要還有尚未匯款的新
  // 商品，金額只算那一批（下一筆申報只會收這批的錢，舊的已核准/核對中
  // 商品不會被重複收費）；如果整個系列早就全部核准或全部核對中（沒有
  // 新商品），才照舊顯示全系列的毛額——這時候跟改版之前的行為完全一樣。
  const isNewUnpaidDelta = unpaidLive.length > 0;
  const countedLive = isNewUnpaidDelta ? unpaidLive : liveItems;
  const subtotal = countedLive.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const deduction = resolveDeduction(countedLive.length, isNewUnpaidDelta && deductedBefore, activeRemittance, seriesKey.id, currentDeductionAmount);
  const payable = subtotal - deduction;

  // paidPortion：只有在「系列裡同時有新補的尚未匯款商品＋舊的已核准
  // 商品」這種混合情況才需要——這時 subtotal/payable 只代表新商品那
  // 一批，舊的已核准金額（毛額扣掉當初扣過的那次賣貨便預留，只扣一次）
  // 要靠這個欄位另外浮出來，給外層組「已匯款」加總用，跟模板
  // customer-line.html 的 paidPart() 算法一致。系列沒有新商品混在一起
  // 的時候（state 本身就是 paid/review），金額已經完整反映在 payable
  // 裡了，這裡要回傳 0，不然會被重複加兩次。
  let paidPortion = 0;
  if (isNewUnpaidDelta && paidLive.length) {
    const paidGross = paidLive.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    const paidDeduction =
      relevantRemittances.find((r) => r.status === "approved" && (r.seriesDeduction[seriesKey.id] ?? 0) > 0)?.seriesDeduction[seriesKey.id] ??
      currentDeductionAmount;
    paidPortion = Math.max(0, paidGross - paidDeduction);
  }

  return {
    seriesId: seriesKey.id,
    seriesName: seriesKey.name,
    items: cellItems,
    liveItemIds: unpaidLive.map((item) => item.id),
    pendingCount,
    statusCounts,
    subtotal,
    deduction,
    payable,
    state,
    activeRemittance,
    hadRejected,
    remittances: relevantRemittances,
    paidPortion,
    isBudanPending: seriesKey.id === UNASSIGNED_SERIES_ID,
  };
}

// 私人訂購（沒有系列的補單）要「每個商品各自付、各扣一次賣貨便
// 預留」——不能用私人訂購 bucket 這個共用的 product_series.id 分組（那樣
// 同一個客人兩件私人訂購商品會被誤併成一張卡、只扣一次）。私人訂購
// bucket 底下每個商品本來就是各自獨立 insert 出來的一個 hidden
// product（見 resolve_preorder_budan_target 的 'private' 分支），商品
// 本身的 id 一定是唯一的，拿它當這張卡專屬的分組 key 剛好跟模板
// seriesList() 的 `key:'p'+id` 邏輯一致（只是改用 product id 不是
// order_item id，一樣是穩定且唯一的 key）。
export function resolvePrivateAwareSeriesKey(params: {
  productId: string | null;
  seriesId: string | null;
  seriesName: string;
  productName: string;
  isPrivateBucket: boolean;
}): { seriesId: string | null; seriesName: string } {
  if (params.isPrivateBucket && params.productId) {
    return { seriesId: params.productId, seriesName: `私人訂購：${params.productName}` };
  }
  return { seriesId: params.seriesId, seriesName: params.seriesName };
}

export function groupItemsBySeries(items: RemittanceItemInput[]): Map<string, { id: string; name: string; items: RemittanceItemInput[] }> {
  const map = new Map<string, { id: string; name: string; items: RemittanceItemInput[] }>();
  for (const item of items) {
    const id = item.seriesId || UNASSIGNED_SERIES_ID;
    const name = item.seriesId ? item.seriesName || "" : UNASSIGNED_SERIES_NAME;
    let group = map.get(id);
    if (!group) {
      group = { id, name, items: [] };
      map.set(id, group);
    }
    group.items.push(item);
  }
  return map;
}

export function buildSeriesCellsForCustomer(
  items: RemittanceItemInput[],
  remittances: RemittanceRecordInput[],
  currentDeductionAmount: number,
): SeriesCell[] {
  const grouped = groupItemsBySeries(items);
  const cells: SeriesCell[] = [];
  for (const group of grouped.values()) {
    const cell = buildSeriesCell({ id: group.id, name: group.name }, group.items, remittances, currentDeductionAmount);
    // 系列裡只要沒有任何「搶購中」也沒有任何「搶購成功」的商品（全部都
    // 是失敗/取消），客人端整張系列卡隱藏——業務規則 5。
    if (cell && (cell.state !== "none")) cells.push(cell);
  }
  return cells;
}
