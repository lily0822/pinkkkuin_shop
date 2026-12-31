// 後台「數據總覽」的統計口徑（純函式，不碰 Supabase，方便用假資料測試）。
//
// 口徑：
//   - 訂單金額看訂單成立月份，用「應匯金額」＝扣掉取消、缺貨、折扣，也扣掉
//     賣貨便預留（客人匯款時本來就不用付這一筆；不扣的話每張付清的訂單
//     都會永遠留下 $20 待收）。
//   - 實收看「確認入帳」時間：連線／預購＝匯款核對完成，現貨＝綠界付款
//     成功（orders.paid_at），金額＝那筆匯款實際核對的金額，照各訂單應匯
//     金額分攤。
//   - 待收＝所選月份月底還沒入帳的部分（前端用 pays 的月份算）。
//   - 月份一律用台灣時間。

import {
  effectiveLivestreamQuantity,
  effectiveLivestreamUnitPrice,
} from "../line/livestream-pricing";
import { resolvePrivateAwareSeriesKey, UNASSIGNED_SERIES_ID } from "../line/preorder-remittance-core";

export type DashboardSource = "live" | "pre" | "stock";
export type DashboardPay = { m: string; day: number; amount: number };
export type DashboardOrder = {
  id: string;
  src: DashboardSource;
  ev: string;
  sid?: string; // 連線場次 id（跳到社群連線訂單時帶入場次用）
  m: string; // YYYY-MM；舊單沒有真正的成立日期，固定用 OLD_MONTH
  day: number;
  date: string;
  buyer: string;
  total: number | null; // null＝價格未定
  pays: DashboardPay[];
};
export type DashboardReceipt = {
  id: string;
  src: DashboardSource;
  m: string;
  day: number;
  buyer: string;
  amount: number;
  alloc: { o: string; amount: number }[];
};
export type DashboardTaskKey = "remit" | "buy" | "refund" | "notify" | "ship" | "meet";
export type DashboardTaskRow = {
  ref: string;
  who: string;
  src: DashboardSource;
  at: string; // 進入狀態的時間（排序用）
  since: string;
  days: number;
  st: string;
  qty: number;
  notebooks: string[] | null;
};
export type DashboardOverview = {
  today: string;
  updatedAt: string;
  orders: DashboardOrder[];
  receipts: DashboardReceipt[];
  tasks: Record<DashboardTaskKey, DashboardTaskRow[]>;
  gaps: {
    // 已付款但資料庫沒有留下確認時間：不算進任何月份的實收，也不算待收。
    paidWithoutTime: { src: DashboardSource; count: number; amount: number }[];
    // 價格未定的連線訂單筆數（金額顯示「—」、不列入合計）。
    unpricedOrders: number;
    // 預購到貨後有沒有通知過客人，系統沒有紀錄。
    preorderArrivedUntracked: boolean;
  };
};

// 舊單（試算表匯入）沒有真正的成立日期，created_at 是匯入那天。
export const OLD_MONTH = "0000-00";

type Num = number | string | null | undefined;
const num = (value: Num) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};
const cents = (value: number) => Math.round(value * 100) / 100;
const short = (id: string) => id.replace(/-/g, "").slice(0, 8);
const first = <T,>(value: T | T[] | null | undefined): T | null =>
  Array.isArray(value) ? value[0] ?? null : value ?? null;
const push = <K, T>(map: Map<K, T[]>, key: K, value: T) => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;
export function taipeiParts(iso: string | null | undefined) {
  const time = iso ? new Date(iso).getTime() : NaN;
  if (Number.isNaN(time)) return null;
  const local = new Date(time + TAIPEI_OFFSET_MS).toISOString();
  return { m: local.slice(0, 7), day: Number(local.slice(8, 10)), date: local.slice(0, 10).replace(/-/g, "/") };
}
const DAY_MS = 24 * 60 * 60 * 1000;
export function waitingDays(since: string, now: string) {
  const from = taipeiParts(since);
  const to = taipeiParts(now);
  if (!from || !to) return 0;
  const utc = (date: string) => Date.parse(`${date.replace(/\//g, "-")}T00:00:00Z`);
  return Math.max(0, Math.round((utc(to.date) - utc(from.date)) / DAY_MS));
}

// ── 分攤 ──────────────────────────────────────────────────────────────
// 一條「應付項目」：連線＝一筆連線訂單；記事本＝一位客人在一本記事本；
// 預購＝一個品項（再加總成訂單）。
type Line = {
  key: string;
  orderNo: string; // 顯示用的訂單編號
  gross: number; // 目前應付（已扣取消、缺貨），還沒扣賣貨便預留
  target: number; // 已經核對完成、應該分到這條的錢
  deduction: number;
};
type Cash = { id: string; at: string; amount: number | null; expected: number; lineKeys: string[] };

// 賣貨便預留放在哪幾條上：先放已經匯過款的那幾條，再依序往後放。
function placeDeduction(lines: Line[], amount: number, preferred: Set<string>) {
  let left = amount;
  for (const line of [...lines.filter((l) => preferred.has(l.key)), ...lines.filter((l) => !preferred.has(l.key))]) {
    const take = Math.min(left, line.gross);
    line.deduction = cents(take);
    left = cents(left - take);
    if (left <= 0) break;
  }
}

// 把每一筆核對完成的匯款分到它涵蓋的訂單。照核對時間先後處理；「之後不會
// 再收款」的那幾條優先補滿，多匯的部分記在第一條（待退款）。
function allocateCash(cashList: Cash[], lines: Map<string, Line>) {
  const sorted = cashList.slice().sort((a, b) => a.at.localeCompare(b.at));
  const lastCash = new Map<string, string>();
  sorted.forEach((cash) => cash.lineKeys.forEach((key) => lastCash.set(key, cash.id)));
  const allocated = new Map<string, number>();
  return sorted.map((cash) => {
    const own = cash.lineKeys.map((key) => lines.get(key)).filter((line): line is Line => Boolean(line));
    const ordered = [
      ...own.filter((line) => lastCash.get(line.key) === cash.id),
      ...own.filter((line) => lastCash.get(line.key) !== cash.id),
    ];
    const amount = cash.amount ?? cash.expected;
    let left = amount;
    const alloc = new Map<string, number>();
    for (const line of ordered) {
      const need = Math.max(0, line.target - (allocated.get(line.key) || 0));
      const take = cents(Math.min(left, need));
      if (take <= 0) continue;
      alloc.set(line.key, take);
      allocated.set(line.key, cents((allocated.get(line.key) || 0) + take));
      left = cents(left - take);
    }
    if (left > 0 && own.length) alloc.set(own[0].key, cents((alloc.get(own[0].key) || 0) + left));
    return { cash, amount, alloc };
  });
}

function receiptAlloc(alloc: Map<string, number>, lines: Map<string, Line>, amount: number) {
  const byOrder = new Map<string, number>();
  alloc.forEach((amount, key) => {
    const orderNo = lines.get(key)!.orderNo;
    byOrder.set(orderNo, cents((byOrder.get(orderNo) || 0) + amount));
  });
  return byOrder.size
    ? [...byOrder].map(([o, amount]) => ({ o, amount }))
    : [{ o: "訂單已刪除", amount }];
}

// ── 資料列型別（對應 dashboard-overview.ts 的 select）──────────────────
export type LiveOrderRow = {
  id: string; line_user_id: string | null; line_display_name: string | null; nickname: string | null;
  session_id: string | null; order_status: string; unit_price: Num; customer_unit_price: Num; seller_unit_price: Num;
  quantity: Num; purchased_quantity: Num; paid_amount: Num; refunded_amount: Num; refunded_at: string | null;
  created_at: string; updated_at: string; purchase_state_at?: string | null; refund_due_at?: string | null;
};
export type LiveRemittanceRow = {
  id: string; line_user_id: string | null; nickname: string | null; session_id: string | null; order_ids: string[] | null;
  amount: Num; expected_amount_at_submit: Num; deduction_amount: Num; status: string; submitted_at: string; reviewed_at: string | null;
};
export type LiveSessionRow = { id: string; name: string; starts_at: string };
export type NotebookOrderRow = {
  id: string; notebook_name: string; nickname: string; payment_status: string; created_at: string; updated_at: string;
  payment_status_at?: string | null;
};
export type NotebookItemRow = {
  id: string; order_id: string; quantity: Num; subtotal: Num; purchase_status: string; arrival_status: string;
  updated_at: string; arrival_status_at?: string | null;
};
export type NotebookRemittanceRow = {
  id: string; batch_key: string; nickname: string; order_ids: string[]; amount: Num; expected_amount: Num; status: string;
  submitted_at: string; reviewed_at: string | null; meetup_request_id: string | null;
};
export type NotebookRemittanceOrderRow = { submission_id: string; order_id: string; discount_amount: Num; payable_amount: Num };
export type NotebookRefundRow = { submission_id: string; order_id: string; amount: Num; completed_at: string };
export type NotebookNotificationRow = { kind: string; target_id: string; status: string };
export type ShipmentRow = {
  id: string; nickname: string; order_ids: string[]; status: string; submitted_at: string; accepted_at: string | null;
  updated_at: string; status_at?: string | null;
};
export type MeetupRow = {
  id: string; nickname: string; order_ids: string[]; status: string; payment_method: string; submitted_at: string;
  confirmed_at: string | null; updated_at: string; status_at?: string | null;
};
type SeriesJoin = { id: string; name: string; is_private_bucket: boolean; shipping_status: string | null };
type FulfillmentJoin = {
  status: string; paid_amount: Num; remittance_id: string | null; confirmed_at: string | null; arrived_at: string | null;
  cancelled_at: string | null; created_at: string; status_at?: string | null;
  catalog_snapshot: { seriesId?: string | null; seriesName?: string | null } | null;
};
type ProductJoin = { id: string; series_id: string | null; product_series: SeriesJoin | SeriesJoin[] | null };
export type StoreOrderItemRow = {
  id: string; product_name: string; quantity: Num; unit_price: Num; product_type: string | null; created_at: string;
  products: ProductJoin | ProductJoin[] | null;
  preorder_item_fulfillments: FulfillmentJoin | FulfillmentJoin[] | null;
};
export type StoreOrderRow = {
  id: string; order_no: string; order_type: string | null; customer_name: string | null; unbound_customer_name: string | null;
  user_id: string | null; status: string; source: string; payment_status: string; shipping_status: string; total: Num;
  created_at: string; updated_at: string; paid_at: string | null; cancelled_at: string | null; preorder_deleted_at: string | null;
  legacy_remit_status: string | null; legacy_payable: Num; payment_status_at?: string | null; legacy_paid_at?: string | null;
  order_items: StoreOrderItemRow[];
};
export type PreorderRemittanceRow = {
  id: string; user_id: string; order_item_ids: string[]; reported_amount: Num; expected_amount_at_submit: Num;
  deduction_amount: Num; series_breakdown: { id?: string; deduction?: Num }[] | null; status: string;
  created_at: string; reviewed_at: string | null;
};

export type DashboardInput = {
  now: string;
  deductionAmount: number;
  liveOrders: LiveOrderRow[];
  liveRemittances: LiveRemittanceRow[];
  liveSessions: LiveSessionRow[];
  lineNames: Map<string, string>; // line_user_id → 綁定名稱
  notebookOrders: NotebookOrderRow[];
  notebookItems: NotebookItemRow[];
  notebookDates: Map<string, string | null>; // 記事本名稱 → 訂購日期 YYYY-MM-DD
  notebookRemittances: NotebookRemittanceRow[];
  notebookRemittanceOrders: NotebookRemittanceOrderRow[];
  notebookRefunds: NotebookRefundRow[];
  notebookNotifications: NotebookNotificationRow[];
  shipments: ShipmentRow[];
  meetups: MeetupRow[];
  storeOrders: StoreOrderRow[];
  preorderRemittances: PreorderRemittanceRow[];
  memberNames: Map<string, string>; // user_id → 綁定名稱
};

const LIVE_DEDUCTION = 20; // 跟 submit_livestream_remittance 寫死的金額一致
const NOTEBOOK_ACCEPTED = new Set(["approved", "topup_required", "overpaid_pending_refund", "refund_completed"]);
const PREORDER_VOID = new Set(["cancelled", "unavailable"]);

export function buildDashboardOverview(input: DashboardInput): DashboardOverview {
  const { now } = input;
  const orders: DashboardOrder[] = [];
  const receipts: DashboardReceipt[] = [];
  const tasks: DashboardOverview["tasks"] = { remit: [], buy: [], refund: [], notify: [], ship: [], meet: [] };
  const unknownPaid = new Map<DashboardSource, { count: number; amount: number }>();
  let unpricedOrders = 0;

  const addTask = (
    key: DashboardTaskKey,
    row: { ref: string; who: string; src: DashboardSource; at: string; st: string; qty?: number; notebooks?: string[] | null },
  ) =>
    tasks[key].push({
      ref: row.ref, who: row.who, src: row.src, st: row.st,
      at: row.at,
      since: taipeiParts(row.at)?.date || "—",
      days: waitingDays(row.at, now),
      qty: row.qty ?? 1,
      notebooks: row.notebooks ?? null,
    });
  const addReceipt = (id: string, src: DashboardSource, at: string, buyer: string, amount: number, alloc: { o: string; amount: number }[]) => {
    const time = taipeiParts(at);
    if (time) receipts.push({ id, src, m: time.m, day: time.day, buyer, amount: cents(amount), alloc });
  };
  const noteUnknownPaid = (src: DashboardSource, amount: number) => {
    const entry = unknownPaid.get(src) || { count: 0, amount: 0 };
    entry.count += 1;
    entry.amount = cents(entry.amount + amount);
    unknownPaid.set(src, entry);
  };
  // 有付款、但沒有確認時間：當成在成立當月就已付清，讓它不會變成待收。
  const settledWithoutTime = (src: DashboardSource, m: string, day: number, total: number): DashboardPay[] => {
    noteUnknownPaid(src, total);
    return [{ m, day, amount: total }];
  };
  const payFrom = (at: string, amount: number): DashboardPay[] => {
    const time = taipeiParts(at);
    return time ? [{ m: time.m, day: time.day, amount: cents(amount) }] : [];
  };

  // ── 社群連線訂單 ────────────────────────────────────────────────────
  const sessionById = new Map(input.liveSessions.map((s) => [s.id, s]));
  const liveName = (userId: string | null, fallback: string | null) =>
    (userId && input.lineNames.get(userId)) || (fallback || "").trim() || "LINE 使用者";
  const sessionLabel = (sessionId: string | null) => {
    if (!sessionId) return "未分場次（舊資料）";
    const session = sessionById.get(sessionId);
    if (!session) return "（場次已刪除）";
    const time = taipeiParts(session.starts_at);
    return /^\d{1,2}\//.test(session.name) || !time ? session.name : `${Number(time.date.slice(5, 7))}/${time.date.slice(8)} ${session.name}`;
  };
  const liveNo = (id: string) => `L-${short(id)}`;
  const liveLines = new Map<string, Line>();
  const liveGroups = new Map<string, Line[]>();
  const liveGroupKey = (userId: string | null, sessionId: string | null) => `${userId || ""}::${sessionId || ""}`;
  const livePrice = (row: LiveOrderRow) =>
    effectiveLivestreamUnitPrice(
      row.seller_unit_price as number | null, row.customer_unit_price as number | null, row.unit_price as number | null,
    );
  for (const row of input.liveOrders) {
    const quantity = effectiveLivestreamQuantity(row.purchased_quantity as number | null, row.quantity as number | null);
    const line: Line = {
      key: row.id,
      orderNo: liveNo(row.id),
      gross: row.order_status === "submitted" ? cents((livePrice(row) ?? 0) * quantity) : 0,
      target: 0,
      deduction: 0,
    };
    liveLines.set(row.id, line);
    push(liveGroups, liveGroupKey(row.line_user_id, row.session_id), line);
  }
  const liveRemitGroups = new Map<string, LiveRemittanceRow[]>();
  input.liveRemittances.forEach((r) => {
    if (r.status !== "rejected") push(liveRemitGroups, liveGroupKey(r.line_user_id, r.session_id), r);
  });
  liveGroups.forEach((lines, key) => {
    const remittances = liveRemitGroups.get(key) || [];
    const amount = remittances.length ? remittances.reduce((sum, r) => sum + num(r.deduction_amount), 0) : LIVE_DEDUCTION;
    const deducted = remittances.filter((r) => num(r.deduction_amount) > 0).flatMap((r) => r.order_ids || []);
    placeDeduction(lines, amount, new Set(deducted));
  });
  input.liveOrders.forEach((row) => {
    const line = liveLines.get(row.id)!;
    line.target = Math.max(0, cents(num(row.paid_amount) + num(row.refunded_amount) - line.deduction));
  });
  const livePays = new Map<string, DashboardPay[]>();
  allocateCash(
    input.liveRemittances
      .filter((r) => r.status === "approved" && r.reviewed_at)
      .map((r) => ({
        id: r.id, at: r.reviewed_at!, lineKeys: r.order_ids || [],
        amount: r.amount === null || r.amount === undefined ? null : num(r.amount),
        expected: num(r.expected_amount_at_submit),
      })),
    liveLines,
  ).forEach(({ cash, amount, alloc }) => {
    const source = input.liveRemittances.find((r) => r.id === cash.id)!;
    alloc.forEach((part, key) => payFrom(cash.at, part).forEach((pay) => push(livePays, key, pay)));
    addReceipt(cash.id, "live", cash.at, liveName(source.line_user_id, source.nickname), amount, receiptAlloc(alloc, liveLines, amount));
  });
  const liveRefunds = new Map<string, { row: LiveOrderRow; at: string }>();
  for (const row of input.liveOrders) {
    if (row.order_status !== "submitted") continue;
    const line = liveLines.get(row.id)!;
    const time = taipeiParts(row.created_at);
    if (!time) continue;
    const price = livePrice(row);
    const buyer = liveName(row.line_user_id, row.line_display_name || row.nickname);
    const bought = row.purchased_quantity === null || row.purchased_quantity === undefined ? null : num(row.purchased_quantity);
    const ordered = num(row.quantity) || 1;
    if (bought !== 0) {
      if (price === null) unpricedOrders += 1;
      const pays = (livePays.get(row.id) || []).slice();
      if (num(row.refunded_amount) > 0 && row.refunded_at) pays.push(...payFrom(row.refunded_at, -num(row.refunded_amount)));
      orders.push({
        id: line.orderNo, src: "live", ev: sessionLabel(row.session_id), sid: row.session_id || "unassigned",
        m: time.m, day: time.day, date: time.date, buyer,
        total: price === null ? null : cents(line.gross - line.deduction), pays,
      });
    }
    if (bought === null || (bought > 0 && bought < ordered)) {
      addTask("buy", {
        ref: line.orderNo, who: buyer, src: "live", qty: ordered - (bought || 0),
        st: bought === null ? "待採購" : "部分買到", at: row.purchase_state_at || row.updated_at || row.created_at,
      });
    }
    // 應退款跟「標記已退款」同一套公式、同一個單位（客人×場次算一筆）。
    if (price !== null && num(row.paid_amount) > line.gross) {
      const key = liveGroupKey(row.line_user_id, row.session_id);
      const at = row.refund_due_at || row.updated_at;
      const known = liveRefunds.get(key);
      if (!known || at < known.at) liveRefunds.set(key, { row, at });
    }
  }
  liveRefunds.forEach(({ row, at }) =>
    addTask("refund", { ref: liveNo(row.id), who: liveName(row.line_user_id, row.line_display_name || row.nickname), src: "live", st: "待退款", at }));
  input.liveRemittances.filter((r) => r.status === "pending").forEach((r) =>
    addTask("remit", { ref: `RM-${short(r.id)}`, who: liveName(r.line_user_id, r.nickname), src: "live", st: "核對中", at: r.submitted_at }));

  // ── 社群記事本訂單 ──────────────────────────────────────────────────
  const notebookById = new Map(input.notebookOrders.map((o) => [o.id, o]));
  const itemsByOrder = new Map<string, NotebookItemRow[]>();
  input.notebookItems.forEach((item) => push(itemsByOrder, item.order_id, item));
  const detailsBySubmission = new Map<string, NotebookRemittanceOrderRow[]>();
  input.notebookRemittanceOrders.forEach((d) => push(detailsBySubmission, d.submission_id, d));
  const submissions = input.notebookRemittances.slice().sort((a, b) => a.submitted_at.localeCompare(b.submitted_at));
  const discountByOrder = new Map<string, number>();
  const notebookLines = new Map<string, Line>();
  input.notebookOrders.forEach((order) => {
    const gross = cents((itemsByOrder.get(order.id) || [])
      .filter((item) => item.purchase_status === "bought")
      .reduce((sum, item) => sum + num(item.subtotal), 0));
    discountByOrder.set(order.id, LIVE_DEDUCTION);
    notebookLines.set(order.id, { key: order.id, orderNo: `N-${short(order.id)}`, gross, target: 0, deduction: 0 });
  });
  submissions.filter((s) => s.status !== "rejected").forEach((s) => {
    (detailsBySubmission.get(s.id) || []).forEach((d) => {
      discountByOrder.set(d.order_id, num(d.discount_amount));
      const line = notebookLines.get(d.order_id);
      if (line) line.target = num(d.payable_amount);
    });
    // 面交現場付款：後台完成面交時照原價全額收，沒有賣貨便預留。
    if (s.meetup_request_id) s.order_ids.forEach((id) => {
      discountByOrder.set(id, 0);
      const line = notebookLines.get(id);
      if (line) line.target = num(s.expected_amount);
    });
  });
  input.meetups.filter((m) => m.payment_method === "pay_at_meetup" && ["pending", "confirmed"].includes(m.status))
    .forEach((m) => m.order_ids.forEach((id) => discountByOrder.set(id, 0)));
  notebookLines.forEach((line) => { line.deduction = Math.min(line.gross, discountByOrder.get(line.key) || 0); });
  const notebookPays = new Map<string, DashboardPay[]>();
  const submissionById = new Map(submissions.map((s) => [s.id, s]));
  allocateCash(
    submissions.filter((s) => NOTEBOOK_ACCEPTED.has(s.status) && s.reviewed_at)
      .map((s) => ({ id: s.id, at: s.reviewed_at!, amount: num(s.amount), expected: num(s.expected_amount), lineKeys: s.order_ids })),
    notebookLines,
  ).forEach(({ cash, amount, alloc }) => {
    alloc.forEach((part, key) => payFrom(cash.at, part).forEach((pay) => push(notebookPays, key, pay)));
    addReceipt(cash.id, "live", cash.at, submissionById.get(cash.id)!.nickname, amount, receiptAlloc(alloc, notebookLines, amount));
  });
  input.notebookRefunds.forEach((r) => payFrom(r.completed_at, -num(r.amount)).forEach((pay) => push(notebookPays, r.order_id, pay)));
  const notified = new Set(input.notebookNotifications.filter((n) => n.kind === "arrived" && n.status === "sent").map((n) => n.target_id));
  for (const order of input.notebookOrders) {
    const line = notebookLines.get(order.id)!;
    const items = (itemsByOrder.get(order.id) || []).filter((item) => item.purchase_status === "bought");
    if (!items.length) continue;
    const orderedDate = input.notebookDates.get(order.notebook_name);
    const time = taipeiParts(orderedDate ? `${orderedDate}T00:00:00+08:00` : order.created_at);
    if (!time) continue;
    const total = cents(line.gross - line.deduction);
    let pays = notebookPays.get(order.id) || [];
    if (!pays.length && order.payment_status === "paid") {
      if (order.payment_status_at) {
        pays = payFrom(order.payment_status_at, total);
        addReceipt(`paid-${order.id}`, "live", order.payment_status_at, order.nickname, total, [{ o: line.orderNo, amount: total }]);
      } else pays = settledWithoutTime("live", time.m, time.day, total);
    }
    orders.push({
      id: line.orderNo, src: "live", ev: order.notebook_name, m: time.m, day: time.day, date: time.date,
      buyer: order.nickname, total, pays,
    });
    const arrived = items.filter((item) => item.arrival_status === "arrived");
    if (arrived.length && !notified.has(order.id)) {
      const at = arrived.map((item) => item.arrival_status_at || item.updated_at).sort()[0];
      addTask("notify", { ref: line.orderNo, who: order.nickname, src: "live", st: "待通知", at, notebooks: null });
    }
  }
  submissions.forEach((s) => {
    if (s.status === "pending") addTask("remit", { ref: `RM-${short(s.id)}`, who: s.nickname, src: "live", st: "核對中", at: s.submitted_at });
    if (s.status === "overpaid_pending_refund") addTask("refund", { ref: `RM-${short(s.id)}`, who: s.nickname, src: "live", st: "待退款", at: s.reviewed_at || s.submitted_at });
  });
  const notebookNames = (ids: string[]) => {
    const names = [...new Set(ids.map((id) => notebookById.get(id)?.notebook_name || "").filter(Boolean))];
    return names.length > 1 ? names : null;
  };
  input.shipments.filter((s) => s.status === "pending" || s.status === "accepted").forEach((s) =>
    addTask("ship", {
      ref: `PK-${short(s.id)}`, who: s.nickname, src: "live", notebooks: notebookNames(s.order_ids),
      st: s.status === "pending" ? "待開賣貨便" : "待寄出",
      at: s.status_at || (s.status === "pending" ? s.submitted_at : s.accepted_at) || s.updated_at,
    }));
  input.meetups.filter((m) => m.status === "pending" || m.status === "confirmed").forEach((m) =>
    addTask("meet", {
      ref: `MT-${short(m.id)}`, who: m.nickname, src: "live", st: m.status === "pending" ? "待面交確認" : "待面交",
      at: m.status_at || (m.status === "pending" ? m.submitted_at : m.confirmed_at) || m.updated_at,
    }));

  // ── 預購訂單 ────────────────────────────────────────────────────────
  const typeOf = (o: StoreOrderRow) =>
    o.order_type || (o.order_items.some((item) => item.product_type === "preorder") ? "preorder" : "stock");
  const preorders = input.storeOrders.filter((o) => typeOf(o) === "preorder" && !o.preorder_deleted_at);
  const customerOf = (o: StoreOrderRow) =>
    (o.user_id && input.memberNames.get(o.user_id)) || o.customer_name || o.unbound_customer_name || "（尚未綁定）";
  const preLines = new Map<string, Line>();
  const preGroups = new Map<string, { userId: string | null; seriesId: string; lines: Line[] }>();
  let preorderArrivedUntracked = false;
  const seriesNames = new Map<string, string[]>();
  for (const order of preorders) {
    for (const item of order.order_items) {
      const fulfillment = first(item.preorder_item_fulfillments);
      const product = first(item.products);
      const series = first(product?.product_series);
      const snapshot = fulfillment?.catalog_snapshot;
      const status = order.status === "cancelled" ? "cancelled" : fulfillment?.status || "pending";
      const { seriesId, seriesName } = resolvePrivateAwareSeriesKey({
        productId: product?.id || null,
        seriesId: snapshot?.seriesId || product?.series_id || null,
        seriesName: snapshot?.seriesName || series?.name || "",
        productName: item.product_name,
        isPrivateBucket: Boolean(series?.is_private_bucket),
      });
      const line: Line = {
        key: item.id, orderNo: order.order_no, target: 0, deduction: 0,
        gross: PREORDER_VOID.has(status) ? 0 : cents(num(item.unit_price) * num(item.quantity)),
      };
      preLines.set(item.id, line);
      const names = seriesNames.get(order.id) || [];
      const name = seriesName || "補單（待歸類）";
      if (!names.includes(name)) names.push(name);
      seriesNames.set(order.id, names);
      const customer = order.user_id || `unbound:${order.unbound_customer_name || order.customer_name || order.order_no}`;
      const groupKey = `${customer}::${seriesId || UNASSIGNED_SERIES_ID}`;
      const group = preGroups.get(groupKey) || { userId: order.user_id, seriesId: seriesId || UNASSIGNED_SERIES_ID, lines: [] };
      group.lines.push(line);
      preGroups.set(groupKey, group);

      if (!fulfillment || status === "cancelled" || status === "unavailable") {
        if (fulfillment && num(fulfillment.paid_amount) > 0) {
          addTask("refund", {
            ref: order.order_no, who: customerOf(order), src: "pre", st: "待退款",
            at: fulfillment.status_at || fulfillment.cancelled_at || order.updated_at,
          });
        }
        continue;
      }
      if (status === "pending") {
        addTask("buy", {
          ref: order.order_no, who: customerOf(order), src: "pre", st: "待採購", qty: num(item.quantity),
          at: fulfillment.status_at || fulfillment.created_at || order.created_at,
        });
      } else if (status === "arrived" || ["arrived_taiwan", "arrived"].includes(series?.shipping_status || "")) {
        preorderArrivedUntracked = true;
      }
    }
  }
  const livePreRemittances = input.preorderRemittances.filter((r) => r.status !== "rejected");
  const remittancesByUser = new Map<string, PreorderRemittanceRow[]>();
  livePreRemittances.forEach((r) => push(remittancesByUser, r.user_id, r));
  preGroups.forEach((group) => {
    const itemKeys = new Set(group.lines.map((line) => line.key));
    const related = (group.userId ? remittancesByUser.get(group.userId) || [] : [])
      .filter((r) => r.order_item_ids.some((id) => itemKeys.has(id)));
    const deductionOf = (r: PreorderRemittanceRow) =>
      num((r.series_breakdown || []).find((entry) => entry.id === group.seriesId)?.deduction);
    const amount = related.length ? related.reduce((sum, r) => sum + deductionOf(r), 0) : input.deductionAmount;
    placeDeduction(group.lines, amount, new Set(related.filter((r) => deductionOf(r) > 0).flatMap((r) => r.order_item_ids)));
  });
  preorders.forEach((order) => order.order_items.forEach((item) => {
    const line = preLines.get(item.id)!;
    line.target = Math.max(0, cents(num(first(item.preorder_item_fulfillments)?.paid_amount) - line.deduction));
  }));
  const prePays = new Map<string, DashboardPay[]>();
  const preNameByUser = new Map<string, string>();
  preorders.forEach((order) => { if (order.user_id) preNameByUser.set(order.user_id, customerOf(order)); });
  const remitterName = (userId: string) => preNameByUser.get(userId) || input.memberNames.get(userId) || "（尚未綁定）";
  allocateCash(
    input.preorderRemittances.filter((r) => r.status === "approved" && r.reviewed_at).map((r) => ({
      id: r.id, at: r.reviewed_at!, amount: num(r.reported_amount), expected: num(r.expected_amount_at_submit), lineKeys: r.order_item_ids,
    })),
    preLines,
  ).forEach(({ cash, amount, alloc }) => {
    const source = input.preorderRemittances.find((r) => r.id === cash.id)!;
    const parts = receiptAlloc(alloc, preLines, amount);
    parts.forEach((part) => payFrom(cash.at, part.amount).forEach((pay) => push(prePays, part.o, pay)));
    addReceipt(cash.id, "pre", cash.at, remitterName(source.user_id), amount, parts);
  });
  input.preorderRemittances.filter((r) => r.status === "pending").forEach((r) =>
    addTask("remit", { ref: `RM-${short(r.id)}`, who: remitterName(r.user_id), src: "pre", st: "核對中", at: r.created_at }));
  for (const order of preorders) {
    if (order.status === "cancelled") continue;
    const lines = order.order_items.map((item) => preLines.get(item.id)!);
    if (!lines.some((line) => line.gross > 0)) continue;
    const time = taipeiParts(order.created_at);
    if (!time) continue;
    const isLegacy = order.source === "legacy_import";
    const managed = order.order_items.some((item) => first(item.preorder_item_fulfillments));
    let total = cents(lines.reduce((sum, line) => sum + line.gross - line.deduction, 0));
    let pays = prePays.get(order.order_no) || [];
    if (isLegacy) {
      // 舊單：成立日期只有匯入日，不列入任何月份的訂單金額；還沒匯款的
      // 才列進「以前月份」待收。取貨付款、已取消、已匯款但沒有時間的不列。
      if (!pays.length) {
        if (order.legacy_payable !== null && order.legacy_payable !== undefined) total = num(order.legacy_payable);
        if (order.legacy_remit_status === "paid") {
          if (!order.legacy_paid_at) { noteUnknownPaid("pre", total); continue; }
          pays = payFrom(order.legacy_paid_at, total);
          addReceipt(`legacy-${order.id}`, "pre", order.legacy_paid_at, customerOf(order), total, [{ o: order.order_no, amount: total }]);
        } else if (order.legacy_remit_status !== "unpaid") continue;
      }
    } else if (!managed) {
      // 早期官網預購（沒有逐件採購紀錄）：整張訂單走官網付款。
      total = num(order.total);
      if (order.payment_status === "paid") {
        const at = order.paid_at || order.payment_status_at;
        if (at) {
          pays = payFrom(at, total);
          addReceipt(`order-${order.id}`, "pre", at, customerOf(order), total, [{ o: order.order_no, amount: total }]);
        } else pays = settledWithoutTime("pre", time.m, time.day, total);
      }
    }
    orders.push({
      id: order.order_no, src: "pre", ev: (seriesNames.get(order.id) || ["官網預購"]).join("、"),
      m: isLegacy ? OLD_MONTH : time.m, day: time.day, date: time.date, buyer: customerOf(order), total, pays,
    });
  }

  // ── 官網現貨 ────────────────────────────────────────────────────────
  for (const order of input.storeOrders) {
    if (typeOf(order) !== "stock") continue;
    const time = taipeiParts(order.created_at);
    if (!time) continue;
    const total = num(order.total);
    const buyer = order.customer_name || "（未填姓名）";
    const paidLike = order.payment_status === "paid" || order.payment_status === "refunded";
    const paidAt = paidLike ? order.paid_at || (order.payment_status === "paid" ? order.payment_status_at || null : null) : null;
    if (paidAt) addReceipt(`order-${order.id}`, "stock", paidAt, buyer, total, [{ o: order.order_no, amount: total }]);
    if (order.status === "cancelled") {
      if (order.payment_status === "paid") {
        addTask("refund", { ref: order.order_no, who: buyer, src: "stock", st: "待退款", at: order.cancelled_at || order.updated_at });
      }
      continue;
    }
    if (order.payment_status === "refunded") continue;
    const pays = paidAt ? payFrom(paidAt, total) : order.payment_status === "paid" ? settledWithoutTime("stock", time.m, time.day, total) : [];
    orders.push({ id: order.order_no, src: "stock", ev: "官網現貨", m: time.m, day: time.day, date: time.date, buyer, total, pays });
    if (order.payment_status === "paid" && order.status !== "completed" && ["pending", "preparing"].includes(order.shipping_status)) {
      addTask("ship", { ref: order.order_no, who: buyer, src: "stock", st: "待寄出", at: paidAt || order.updated_at });
    }
  }

  (Object.keys(tasks) as DashboardTaskKey[]).forEach((key) =>
    tasks[key].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.ref.localeCompare(b.ref)));
  orders.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  return {
    today: taipeiParts(now)!.date,
    updatedAt: now,
    orders,
    receipts,
    tasks,
    gaps: {
      paidWithoutTime: [...unknownPaid].map(([src, entry]) => ({ src, ...entry })),
      unpricedOrders,
      preorderArrivedUntracked,
    },
  };
}
