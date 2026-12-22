// 「匯款改成勾系列」共用的純邏輯層——客人端（我的匯款分頁）跟後台
// （預購訂單→匯款頁，按訂購者／按系列）都是「同一個客人在同一個系列
// 底下的商品＝一格」這個模型的呈現方式不同而已，核心的分組/狀態/扣款
// 判斷邏輯只寫一份，兩邊一起用，不要各自重算一次容易兜不起來。
//
// 這裡刻意不碰 Supabase——只吃「已經查回來的陣列」，純函式，方便在沒有
// 真的資料庫連線的情況下，用假資料對著六條業務規則各自組測試案例
// （見 scripts/test-preorder-remittance-core.mjs）。

export const UNASSIGNED_SERIES_ID = "__unassigned__";
export const UNASSIGNED_SERIES_NAME = "未分類系列";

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
};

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
};

export type CellState = "wait" | "unpaid" | "review" | "paid" | "none";

export type SeriesCell = {
  seriesId: string;
  seriesName: string;
  items: CellItem[];
  liveItemIds: string[]; // 目前還欠款（owed>0）的搶購成功商品 id
  settledLiveCount: number; // 已經付清的搶購成功商品數（不再計入 subtotal）
  pendingCount: number;
  statusCounts: Partial<Record<FulfillmentStatus, number>>;
  subtotal: number; // 目前還欠款的商品總額（扣款前）
  deduction: number;
  payable: number;
  state: CellState;
  activeRemittance: RemittanceRecordInput | null; // pending 優先於 approved
  hadRejected: boolean;
  remittances: RemittanceRecordInput[]; // 這個 (客人,系列) 牽涉到的所有申報
};

// 一個系列只要還有一筆 pending（核對中）或 approved（已核對）的申報涵蓋
// 過它（series_breakdown 裡找得到這個系列），「這一次」就不再扣賣貨便
// 預留——就算後來這個系列又多確認了新商品、需要再匯款一次，那筆新的
// 申報也不會再扣第二次（業務規則 4 的驗收案例）。被拒絕退回的申報不算
// 「在途」，扣款要重新計算（業務規則 6）。
//
// 注意：這裡算的是「下一次／現在這次」送出要扣多少，不是回頭去改歷史
// 申報已經記錄的扣款數字——已經寫進 preorder_remittances 的舊申報永遠
// 顯示它自己 series_breakdown 裡記錄的值，不受後台改設定影響（業務規則
// 6 的「改設定成30，新申報扣30，舊申報還是20」），那是單純讀資料庫既有
// 欄位，不經過這支函式。
function resolveDeduction(liveUnsettledCount: number, activeRemittance: RemittanceRecordInput | null, currentDeductionAmount: number): number {
  if (liveUnsettledCount <= 0) return 0;
  if (activeRemittance) return 0;
  return currentDeductionAmount;
}

export function buildSeriesCell(
  seriesKey: { id: string; name: string },
  items: RemittanceItemInput[],
  remittances: RemittanceRecordInput[],
  currentDeductionAmount: number,
): SeriesCell | null {
  if (!items.length) return null;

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
  }));

  const statusCounts: Partial<Record<FulfillmentStatus, number>> = {};
  items.forEach((item) => {
    statusCounts[item.status] = (statusCounts[item.status] || 0) + 1;
  });

  const liveItems = items.filter((item) => LIVE_STATUSES.includes(item.status));
  const pendingCount = items.filter((item) => item.status === "pending").length;

  // owed（還欠多少）＝單價×數量－已付款；既有的核准 RPC 永遠補到全額，
  // 不會有「付一半」的商品，owed 只會是 0 或全額，但還是用減法算，不假設。
  const unsettled = liveItems.filter((item) => item.unitPrice * item.quantity - item.paidAmount > 0);
  const subtotal = unsettled.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  const relevantRemittances = remittances.filter((r) => r.seriesIds.includes(seriesKey.id));
  const activeRemittance =
    relevantRemittances.find((r) => r.status === "pending") || relevantRemittances.find((r) => r.status === "approved") || null;
  const hadRejected = relevantRemittances.some((r) => r.status === "rejected");

  // 這個系列目前是否有任何欠款商品的 remittance_id 指到一筆還是 pending
  // 的申報——用來判斷「正在核對中」，不是只看系列層級有沒有 active
  // remittance（同一個系列可能先核准一批，後面又有新商品還沒申報）。
  const anyUnsettledPending = unsettled.some((item) => item.remittanceId && item.remittanceId === activeRemittance?.id && activeRemittance.status === "pending");

  let state: CellState;
  if (pendingCount > 0) state = "wait";
  else if (!liveItems.length) state = "none";
  else if (anyUnsettledPending) state = "review";
  else if (!unsettled.length) state = "paid";
  else state = "unpaid";

  const deduction = resolveDeduction(unsettled.length, activeRemittance, currentDeductionAmount);
  const payable = subtotal - deduction;

  return {
    seriesId: seriesKey.id,
    seriesName: seriesKey.name,
    items: cellItems,
    liveItemIds: unsettled.map((item) => item.id),
    settledLiveCount: liveItems.length - unsettled.length,
    pendingCount,
    statusCounts,
    subtotal,
    deduction,
    payable,
    state,
    activeRemittance,
    hadRejected,
    remittances: relevantRemittances,
  };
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
