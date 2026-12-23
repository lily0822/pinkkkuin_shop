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
  source: "customer" | "admin";
  adminNote: string | null;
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
  liveItemIds: string[]; // 搶購成功（confirmed/arrived）商品 id——整組一起付清，沒有「付一半」
  pendingCount: number;
  statusCounts: Partial<Record<FulfillmentStatus, number>>;
  subtotal: number; // 搶購成功商品的原始總額（跟模板一樣是毛額，不會因為已核對就打折/歸零）
  deduction: number;
  payable: number; // = subtotal - deduction，已核對/核對中也照樣顯示這個數字（模板本身就是這樣算 已收／核對中 的，不是另外記一筆歷史金額）
  state: CellState;
  activeRemittance: RemittanceRecordInput | null; // pending 優先於 approved
  hadRejected: boolean;
  remittances: RemittanceRecordInput[]; // 這個 (客人,系列) 牽涉到的所有申報
};

// 一個系列只要還有一筆 pending（核對中）或 approved（已核對）的申報涵蓋
// 過它（series_breakdown 裡找得到這個系列），就代表賣貨便預留已經扣過
// 一次了，顯示用的 deduction 就直接沿用那筆申報當初記錄的金額，不再用
// 「現在的設定」重算（業務規則 6：改設定不影響舊申報）。被拒絕退回的
// 申報不算「在途」，等於沒扣過，下一次送出要用目前的設定重新計算。
//
// 這裡只負責「顯示／下一次要扣多少」，不是回頭去改歷史申報已經寫進
// preorder_remittances.series_breakdown 的扣款數字。
function resolveDeduction(liveItemCount: number, activeRemittance: RemittanceRecordInput | null, seriesId: string, currentDeductionAmount: number): number {
  if (liveItemCount <= 0) return 0;
  if (activeRemittance) return activeRemittance.seriesDeduction[seriesId] ?? currentDeductionAmount;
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

  // 跟模板一樣：商品金額是搶購成功商品的毛額，不因為已經核對/已匯款就
  // 打折或歸零——已核對的系列「應匯」「已收」顯示的是同一個數字，不是
  // 另外記一筆「已經付清多少」。
  const subtotal = liveItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  const relevantRemittances = remittances.filter((r) => r.seriesIds.includes(seriesKey.id));
  const activeRemittance =
    relevantRemittances.find((r) => r.status === "pending") || relevantRemittances.find((r) => r.status === "approved") || null;
  const hadRejected = relevantRemittances.some((r) => r.status === "rejected");

  // 狀態判斷順序跟模板一致：有待採購一律先判「還不能匯款」；再來看這個
  // 系列有沒有被任何一筆申報涵蓋過——有核准的就是「已匯款」，有核對中的
  // 就是「核對中」，都沒有才是「尚未匯款」。這是刻意跟著模板的簡化模型
  // （一旦核准過，這個系列就「黏住」顯示已匯款），不會因為核准後系列裡
  // 又多了新的搶購成功商品而自動回到尚未匯款——這份規格的 8 條業務規則
  // 跟驗收案例都沒有涵蓋「核准後系列又新增商品」這個情境，模板本身的假
  // 資料也沒有這個案例，所以不在這支函式裡額外處理；如果之後要補，必須
  // 先跟使用者確認要怎麼定義「這種情況下系列該不該再匯一次」。
  let state: CellState;
  if (pendingCount > 0) state = "wait";
  else if (!liveItems.length) state = "none";
  else if (activeRemittance && activeRemittance.status === "approved") state = "paid";
  else if (activeRemittance && activeRemittance.status === "pending") state = "review";
  else state = "unpaid";

  const deduction = resolveDeduction(liveItems.length, activeRemittance, seriesKey.id, currentDeductionAmount);
  const payable = subtotal - deduction;

  return {
    seriesId: seriesKey.id,
    seriesName: seriesKey.name,
    items: cellItems,
    liveItemIds: liveItems.map((item) => item.id),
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
