import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { createSignedUrl } from "@/lib/supabase/storage";
import {
  backendAuthJsonError,
  getBackendRuntime,
  isBackendSessionValid,
  isSameOriginMutation,
  shouldRequireBackendAuth,
} from "@/lib/backend-auth";
import { backendRateLimit } from "@/lib/backend-security";
import { LIVESTREAM_BANK_ACCOUNT_KEYS, LIVESTREAM_BANK_ACCOUNT_LABELS } from "@/lib/line/livestream-bank-info";
import { isLivestreamBankNameAnomaly, LIVESTREAM_STANDARD_BANK_NAMES } from "@/lib/line/livestream-bank-aliases";
import { effectiveLivestreamUnitPrice, effectiveLivestreamQuantity } from "@/lib/line/livestream-pricing";
import { getLineUserBindingLabelsBatch } from "@/lib/line/live-bindings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PHOTO_BUCKET = "community-livestream-photos";
const SIGNED_URL_TTL_SECONDS = 60 * 10; // admin-view thumbnail only, short-lived
// 跟 customer-summary 那支一樣，沒有真正分頁，直接抓一個夠大的上限。
const FETCH_LIMIT = 5000;
// 賣貨便預留——跟預購共用的同一個固定金額。階段五
// （supabase/migrations/202612290001）起，有真實送出過申報的格子一律
// 改用 remittances.deduction_amount 真實值（submit_livestream_remittance
// 自己算好存進去的），這個常數只在「這格還沒有任何一筆沒被退回的匯款
// 申報」時當顯示用估算（預告：送出之後大概會扣多少），不影響任何一筆
// 已經送出之申報的實際金額計算。
const RESERVE_DEDUCTION = 20;

async function guardBackendRequest(request: NextRequest, mutation = false) {
  if (getBackendRuntime() === "unknown") {
    return new NextResponse("Not found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  if (!shouldRequireBackendAuth()) return null;
  if (!(await isBackendSessionValid(request))) return backendAuthJsonError();
  if (mutation && !isSameOriginMutation(request)) return backendAuthJsonError("請從後台頁面操作。", 403);
  return null;
}

type OrderRow = {
  id: string;
  line_user_id: string | null;
  line_display_name: string | null;
  product_name: string | null;
  unit_price: number | null;
  customer_unit_price: number | null;
  seller_unit_price: number | null;
  quantity: number | null;
  purchased_quantity: number | null;
  photo_storage_path: string | null;
  paid_amount: number | null;
  created_at: string | null;
  session_id: string | null;
};

type RemittanceRow = {
  id: string;
  line_user_id: string | null;
  nickname: string | null;
  bank_name: string | null;
  account_last5: string | null;
  amount: number | null;
  original_amount: number | null;
  amount_edit_note: string | null;
  amount_edited_at: string | null;
  expected_amount_at_submit: number | null;
  deduction_amount: number | null;
  order_ids: string[] | null;
  session_id: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  status: string | null;
  rejected_reason: string | null;
};

type OrderSummary = {
  id: string;
  productName: string;
  photoUrl: string | null;
  quantity: number;
  unitPrice: number | null;
  lineTotal: number | null;
  orderedQuantity: number;
  purchasedQuantity: number | null;
};

type RemittanceSummary = {
  id: string;
  seq: number;
  status: "pending" | "approved" | "rejected";
  bankName: string | null;
  isBankAnomaly: boolean;
  accountLast5: string;
  amount: number | null;
  originalAmount: number | null;
  amountEditNote: string | null;
  amountEditedAt: string | null;
  expectedAmountAtSubmit: number | null;
  systemCalculatedTotal: number;
  mismatch: boolean;
  rejectedReason: string | null;
  dedApplied: boolean;
  submittedAt: string;
  reviewedAt: string | null;
  orders: OrderSummary[];
};

type SessionCell = {
  sessionId: string | null;
  subtotal: number;
  dedAmount: number;
  payable: number;
  paidAmount: number;
  pendingAmount: number;
  owedAmount: number;
  refundAmount: number;
  // "exempt" 2026-12-29 新增（文案小修，不是新的算錢邏輯）：這個客人
  // 這一場「完全沒申報過匯款」而且商品小計 <= 賣貨便預留（RESERVE_
  // DEDUCTION），扣完應匯 <= 0——在這之前這種格子會因為 owedAmount 剛好
  // 算出 0 而被歸類成跟「真的已經核對/付清」一樣的 "paid"，老闆娘要求
  // 分開標成「不用匯款」（中性灰），不要讓人誤以為客人真的匯過款。跟
  // 既有的 "none"（商品小計本身就是 0，例如全部免費商品）語意不同，
  // 故意不合併成同一個狀態，文字也刻意不同（"不用付款" vs "不用匯款"）。
  // payable/owedAmount/dedAmount 這些實際金額欄位完全不受這個新狀態
  // 影響，純粹是這張表怎麼分類顯示。
  state: "none" | "exempt" | "review" | "unpaid" | "paid";
  remittances: RemittanceSummary[];
  unassignedOrders: OrderSummary[];
};

function sumOrdersAmount(relatedOrders: OrderRow[]): number {
  return relatedOrders.reduce((sum, order) => {
    const unitPrice = effectiveLivestreamUnitPrice(order.seller_unit_price, order.customer_unit_price, order.unit_price) ?? 0;
    const quantity = effectiveLivestreamQuantity(order.purchased_quantity, order.quantity);
    return sum + unitPrice * quantity;
  }, 0);
}

export async function GET(request: NextRequest) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_community_livestream_remittances_list", 60);
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, error: "操作太頻繁，請稍後再試。" },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  const incoming = new URL(request.url);
  const q = (incoming.searchParams.get("q") || "").trim().toLocaleLowerCase().slice(0, 120);
  // bank 是 LIVESTREAM_BANK_ACCOUNT_KEYS 其中一個 key（zhongxin/fubon/
  // cathay）或 'anomaly'；空字串＝不篩選。
  const bankFilter = (incoming.searchParams.get("bank") || "").trim();
  // 空字串＝不篩選／全部場次（這支路由的既有慣例，跟 CLM 共用下拉的
  // 'all' 不是同一套值，合併頁前端的 clmSyncRemitSession() 負責轉換）。
  // "unassigned" 對應沒有場次歸屬的舊資料（session_id is null）。
  const sessionIdFilter = (incoming.searchParams.get("sessionId") || "").trim();

  function sessionIdMatchesFilter(sessionId: string | null): boolean {
    if (!sessionIdFilter) return true;
    if (sessionIdFilter === "unassigned") return !sessionId;
    return sessionId === sessionIdFilter;
  }
  function orderMatchesSessionFilter(order: OrderRow): boolean {
    return sessionIdMatchesFilter(order.session_id ? String(order.session_id) : null);
  }

  try {
    const supabase = createSupabaseServiceClient();

    const [{ data: orderData, error: orderError }, { data: remittanceData, error: remittanceError }] = await Promise.all([
      supabase
        .from("community_livestream_orders")
        .select(
          "id, line_user_id, line_display_name, product_name, unit_price, customer_unit_price, seller_unit_price, quantity, purchased_quantity, photo_storage_path, paid_amount, created_at, session_id",
        )
        .eq("order_status", "submitted")
        .order("created_at", { ascending: false })
        .limit(FETCH_LIMIT),
      supabase
        .from("community_livestream_remittances")
        .select(
          "id, line_user_id, nickname, bank_name, account_last5, amount, original_amount, amount_edit_note, amount_edited_at, expected_amount_at_submit, deduction_amount, order_ids, session_id, submitted_at, reviewed_at, status, rejected_reason",
        )
        .order("submitted_at", { ascending: true })
        .limit(FETCH_LIMIT),
    ]);
    if (orderError) throw orderError;
    if (remittanceError) throw remittanceError;

    const orders = (Array.isArray(orderData) ? orderData : []) as OrderRow[];
    // 升冪（舊到新）抓回來，方便直接依場次分組後拿順位當「第 N 次匯款」；
    // 不是改回舊慣例，單純是這支路由自己內部排序方便，回傳給前端的
    // customers 陣列排序邏輯在下面另外處理。
    const remittances = (Array.isArray(remittanceData) ? remittanceData : []) as RemittanceRow[];

    const ordersById = new Map(orders.map((order) => [String(order.id), order]));

    const relevantOrderIds = new Set<string>(orders.map((order) => String(order.id)));

    const photoUrlEntries = await Promise.all(
      [...relevantOrderIds].map(async (id) => {
        const order = ordersById.get(id);
        const url = order?.photo_storage_path
          ? await createSignedUrl(PHOTO_BUCKET, String(order.photo_storage_path), SIGNED_URL_TTL_SECONDS)
          : null;
        return [id, url] as const;
      }),
    );
    const photoUrlById = new Map(photoUrlEntries);

    function buildOrderSummary(order: OrderRow): OrderSummary {
      const quantity = effectiveLivestreamQuantity(order.purchased_quantity, order.quantity);
      const unitPrice = effectiveLivestreamUnitPrice(order.seller_unit_price, order.customer_unit_price, order.unit_price);
      return {
        id: String(order.id),
        productName: order.product_name ? String(order.product_name) : "",
        photoUrl: photoUrlById.get(String(order.id)) || null,
        quantity,
        unitPrice,
        lineTotal: unitPrice === null ? null : unitPrice * quantity,
        orderedQuantity: Number(order.quantity || 1),
        purchasedQuantity:
          order.purchased_quantity === null || order.purchased_quantity === undefined ? null : Number(order.purchased_quantity),
      };
    }

    const ordersByUser = new Map<string, OrderRow[]>();
    orders.forEach((order) => {
      const userId = String(order.line_user_id || "");
      if (!userId) return;
      if (!ordersByUser.has(userId)) ordersByUser.set(userId, []);
      ordersByUser.get(userId)!.push(order);
    });

    const remittancesByUser = new Map<string, RemittanceRow[]>();
    remittances.forEach((remittance) => {
      const userId = String(remittance.line_user_id || "");
      if (!userId) return;
      if (!remittancesByUser.has(userId)) remittancesByUser.set(userId, []);
      remittancesByUser.get(userId)!.push(remittance);
    });

    // 客人清單＝兩張表 line_user_id 的聯集——只下過單、一次都沒匯款申報
    // 過的人也要出現（只有「尚未匯款」那一行）。
    const allUserIds = new Set<string>([...ordersByUser.keys(), ...remittancesByUser.keys()]);

    const bankLabelFilter =
      bankFilter && bankFilter !== "anomaly" && (LIVESTREAM_BANK_ACCOUNT_KEYS as string[]).includes(bankFilter)
        ? LIVESTREAM_BANK_ACCOUNT_LABELS[bankFilter as (typeof LIVESTREAM_BANK_ACCOUNT_KEYS)[number]]
        : null;

    const bindingsByUser = await getLineUserBindingLabelsBatch([...allUserIds]);

    // 樹狀表照模板的「客人 ／ 場次 ／ 明細」三層結構（cs(c,s) 的真實資料
    // 版）：每位客人底下，依「訂單所屬場次」跟「匯款所屬場次」的聯集分出
    // 幾個場次格子，每格算一次 subtotal/賣貨便預留/應匯/已收/核對中/
    // 未收/應退，格子底下才是這場實際的匯款列（第 N 次匯款，依送出時間
        // 排序，不論核對狀態都算進順位）跟還沒被任何匯款涵蓋的訂單
    // （「尚未匯款」那行）。
    function buildSessionCells(userOrders: OrderRow[], userRemittances: RemittanceRow[]): SessionCell[] {
      const ordersBySession = new Map<string, OrderRow[]>();
      userOrders.forEach((order) => {
        const key = order.session_id ? String(order.session_id) : "";
        if (!ordersBySession.has(key)) ordersBySession.set(key, []);
        ordersBySession.get(key)!.push(order);
      });
      const remittancesBySession = new Map<string, RemittanceRow[]>();
      userRemittances.forEach((remittance) => {
        const key = remittance.session_id ? String(remittance.session_id) : "";
        if (!remittancesBySession.has(key)) remittancesBySession.set(key, []);
        remittancesBySession.get(key)!.push(remittance);
      });

      const sessionKeys = new Set<string>([...ordersBySession.keys(), ...remittancesBySession.keys()]);

      const cells: SessionCell[] = [];
      sessionKeys.forEach((key) => {
        const sessionId = key || null;
        if (!sessionIdMatchesFilter(sessionId)) return;

        const sOrders = (ordersBySession.get(key) || []).slice();
        // 已經是 submitted_at asc（見上面查詢），這裡維持原順序即可。
        const sRemsRaw = (remittancesBySession.get(key) || []).slice();

        const bq = (order: OrderRow) => {
          const purchased = order.purchased_quantity;
          return purchased === null || purchased === undefined ? Number(order.quantity || 1) : Number(purchased);
        };
        const subtotal = sOrders.reduce((sum, order) => {
          const unitPrice = effectiveLivestreamUnitPrice(order.seller_unit_price, order.customer_unit_price, order.unit_price) ?? 0;
          return sum + unitPrice * bq(order);
        }, 0);

        const liveRems = sRemsRaw.filter((r) => r.status !== "rejected");

        const paidAmount = sRemsRaw
          .filter((r) => r.status === "approved")
          .reduce((sum, r) => sum + (r.amount === null || r.amount === undefined ? 0 : Number(r.amount)), 0);
        const pendingAmount = sRemsRaw
          .filter((r) => r.status === "pending")
          .reduce((sum, r) => sum + (r.amount === null || r.amount === undefined ? 0 : Number(r.amount)), 0);

        // 有真的送出過（沒被退回的）申報就用那幾筆的 deduction_amount
        // 真實值加總（RPC 保證同一場同時只會有一筆非 0，加總等於實際扣
        // 掉的總額）；完全沒有的話（這格只有還沒申報過的訂單）沒有真實
        // 值可用，退回舊版的顯示用估算。
        const realDedAmount = liveRems.reduce((sum, r) => sum + (r.deduction_amount === null || r.deduction_amount === undefined ? 0 : Number(r.deduction_amount)), 0);
        const dedAmount = liveRems.length > 0 ? realDedAmount : subtotal > 0 ? RESERVE_DEDUCTION : 0;
        const payable = Math.max(0, subtotal - dedAmount);
        const owedAmount = Math.max(0, payable - paidAmount - pendingAmount);
        const refundAmount = Math.max(0, paidAmount - payable);
        // 完全沒申報過（sRemsRaw 一筆都沒有，連被退回的都沒有）且扣完
        // 賣貨便預留後 payable<=0——這種格子不算「已匯款」，見上面
        // SessionCell["state"] 的註解。
        const neverDeclared = sRemsRaw.length === 0;
        const isLowSubtotalExempt = neverDeclared && subtotal > 0 && payable === 0 && paidAmount === 0 && pendingAmount === 0;
        const state: SessionCell["state"] =
          subtotal === 0 && paidAmount === 0 && pendingAmount === 0
            ? "none"
            : isLowSubtotalExempt
              ? "exempt"
              : pendingAmount > 0
                ? "review"
                : owedAmount > 0
                  ? "unpaid"
                  : "paid";

        const allocatedOrderIds = new Set<string>();
        liveRems.forEach((r) => (r.order_ids || []).forEach((id) => allocatedOrderIds.add(String(id))));
        const unassignedOrders = sOrders.filter((order) => !allocatedOrderIds.has(String(order.id))).map(buildOrderSummary);

        const remittancesOut: RemittanceSummary[] = sRemsRaw.map((r, index) => {
          const orderIds = r.order_ids || [];
          const relatedOrders = orderIds.map((id) => ordersById.get(String(id))).filter((o): o is OrderRow => Boolean(o));
          const systemCalculatedTotal = sumOrdersAmount(relatedOrders);
          const amount = r.amount === null || r.amount === undefined ? null : Number(r.amount);
          const expectedAmountAtSubmit =
            r.expected_amount_at_submit === null || r.expected_amount_at_submit === undefined ? null : Number(r.expected_amount_at_submit);
          const bankName = r.bank_name ? String(r.bank_name) : null;
          const status = (r.status === "approved" || r.status === "rejected" ? r.status : "pending") as RemittanceSummary["status"];
          return {
            id: String(r.id),
            seq: index + 1,
            status,
            bankName,
            isBankAnomaly: isLivestreamBankNameAnomaly(bankName),
            accountLast5: String(r.account_last5 || ""),
            amount,
            originalAmount: r.original_amount === null || r.original_amount === undefined ? null : Number(r.original_amount),
            amountEditNote: r.amount_edit_note ? String(r.amount_edit_note) : null,
            amountEditedAt: r.amount_edited_at ? String(r.amount_edited_at) : null,
            expectedAmountAtSubmit,
            systemCalculatedTotal,
            mismatch: amount !== null && expectedAmountAtSubmit !== null && amount !== expectedAmountAtSubmit,
            rejectedReason: r.rejected_reason ? String(r.rejected_reason) : null,
            dedApplied: Number(r.deduction_amount) > 0,
            submittedAt: String(r.submitted_at || ""),
            reviewedAt: r.reviewed_at ? String(r.reviewed_at) : null,
            orders: relatedOrders.map(buildOrderSummary),
          };
        });

        cells.push({
          sessionId,
          subtotal,
          dedAmount,
          payable,
          paidAmount,
          pendingAmount,
          owedAmount,
          refundAmount,
          state,
          remittances: remittancesOut,
          unassignedOrders,
        });
      });

      // 最新一筆活動（匯款或訂單）在前；完全沒有場次歸屬的放最後。
      cells.sort((a, b) => {
        if (a.sessionId === null && b.sessionId !== null) return 1;
        if (a.sessionId !== null && b.sessionId === null) return -1;
        const aTime = Math.max(
          ...(ordersBySession.get(a.sessionId || "") || []).map((o) => new Date(o.created_at || 0).getTime()),
          ...(remittancesBySession.get(a.sessionId || "") || []).map((r) => new Date(r.submitted_at || 0).getTime()),
          0,
        );
        const bTime = Math.max(
          ...(ordersBySession.get(b.sessionId || "") || []).map((o) => new Date(o.created_at || 0).getTime()),
          ...(remittancesBySession.get(b.sessionId || "") || []).map((r) => new Date(r.submitted_at || 0).getTime()),
          0,
        );
        return bTime - aTime;
      });

      return cells;
    }

    let customers = [...allUserIds].map((userId) => {
      const userOrders = ordersByUser.get(userId) || [];
      const userRemittances = remittancesByUser.get(userId) || [];

      const latestOrder = userOrders[0];
      const latestRemittance = userRemittances[userRemittances.length - 1]; // submitted_at asc，最後一筆是最新
      const lineDisplayName = String(latestOrder?.line_display_name || latestRemittance?.nickname || "LINE 使用者");
      const binding = bindingsByUser.get(userId) || null;

      const sessions = buildSessionCells(userOrders, userRemittances);

      return { lineUserId: userId, lineDisplayName, binding, sessions, latestRemittance };
    });

    // sessionIdFilter 已經在 buildSessionCells 裡套用過（sessions 本來
    // 就已經依場次篩過）；這裡只是把完全沒有任何格子符合的客人整個移掉
    // （不分有沒有篩場次，sessions 空陣列理論上都不該顯示——沒篩場次時
    // 完全沒有任何訂單/匯款的人理論上也不會出現在 allUserIds 裡，這行只
    // 是防呆）。這個 filter 刻意放在 q/bank 篩選「之前」，讓下面的 5 張
    // 統計卡／合計列只受場次篩選影響（照模板、也是老闆娘 2026-12-29 的
    // 明確指示：卡片永遠顯示「這個場次」全部客人的總數，不受搜尋框/
    // 銀行篩選影響——卡片數字跟畫面上實際顯示哪些客人是兩回事）。
    customers = customers.filter((customer) => customer.sessions.length > 0);

    function bankRank(bankName: string | null): number {
      const index = LIVESTREAM_BANK_ACCOUNT_KEYS.findIndex((key) => LIVESTREAM_BANK_ACCOUNT_LABELS[key] === bankName);
      return index === -1 ? LIVESTREAM_BANK_ACCOUNT_KEYS.length : index;
    }

    // 5 張統計卡＋最下面合計列：2026-12-29 老闆娘指示改回照模板——只跟著
    // 場次篩選變，不受搜尋框/銀行篩選影響（不管有沒有打字搜尋、選哪個
    // 銀行，卡片永遠顯示「這個場次」全部客人的總數）。所以這裡要用
    // 「只套用過 sessionId 篩選」的 customers 算，q/bank 篩選要放在這組
    // 加總「之後」才做，只影響下面樹狀表實際顯示哪些客人，不影響卡片
    // 數字本身。
    let payableTotal = 0;
    let paidTotal = 0;
    let pendingTotal = 0;
    let owedTotal = 0;
    let refundTotal = 0;
    let dedTotal = 0;
    // exempt 刻意不配任何一張統計卡（老闆娘指示：不要把「不用匯款」算進
    // 「已匯款」卡，如果以後要另外給它一張卡要先問過她），這裡只是讓
    // Record 型別完整、累加時不會漏算這個 key。
    const stateCounts: Record<SessionCell["state"], number> = { none: 0, exempt: 0, review: 0, unpaid: 0, paid: 0 };
    let cellCount = 0;
    let refundCellCount = 0;
    const sessionIdsSeen = new Set<string>();
    let pendingRemittanceCount = 0;

    customers.forEach((customer) => {
      customer.sessions.forEach((cell) => {
        cellCount += 1;
        payableTotal += cell.payable;
        paidTotal += cell.paidAmount;
        pendingTotal += cell.pendingAmount;
        owedTotal += cell.owedAmount;
        refundTotal += cell.refundAmount;
        dedTotal += cell.dedAmount;
        stateCounts[cell.state] += 1;
        if (cell.refundAmount > 0) refundCellCount += 1;
        if (cell.sessionId) sessionIdsSeen.add(cell.sessionId);
        cell.remittances.forEach((r) => {
          if (r.status === "pending") pendingRemittanceCount += 1;
        });
      });
    });

    const totals = {
      payableTotal,
      dedTotal,
      paidTotal,
      pendingTotal,
      owedTotal,
      refundTotal,
      cellCount,
      refundCellCount,
      stateCounts,
      pendingRemittanceCount,
      customerCount: customers.length,
      sessionCount: sessionIdsSeen.size,
    };

    // q/bank 篩選放在卡片加總「之後」——只影響下面樹狀表實際顯示哪些
    // 客人，不改變上面 5 張卡片/合計列的數字（見上面說明）。
    let detailCustomers = customers;
    if (q) {
      detailCustomers = detailCustomers.filter((customer) => {
        const haystack = `${customer.lineDisplayName} ${customer.binding?.value || ""}`.toLocaleLowerCase();
        return haystack.includes(q);
      });
    }
    if (bankFilter) {
      detailCustomers = detailCustomers.filter((customer) =>
        customer.sessions.some((session) =>
          session.remittances.some((remittance) =>
            bankFilter === "anomaly" ? remittance.isBankAnomaly : Boolean(bankLabelFilter) && remittance.bankName === bankLabelFilter,
          ),
        ),
      );
    }

    // 排序：先依「這個人最新一筆匯款」對應的標準銀行名稱排序，同銀行內
    // 再依匯款時間排序（新到舊）；完全沒有任何匯款紀錄的人排在整個
    // 列表最後，這些人之間依名字排序。
    detailCustomers = detailCustomers.slice().sort((a, b) => {
      const aHas = Boolean(a.latestRemittance);
      const bHas = Boolean(b.latestRemittance);
      if (aHas !== bHas) return aHas ? -1 : 1;
      if (!aHas) return a.lineDisplayName.localeCompare(b.lineDisplayName, "zh-Hant");

      const rankDiff = bankRank(a.latestRemittance!.bank_name) - bankRank(b.latestRemittance!.bank_name);
      if (rankDiff !== 0) return rankDiff;
      return new Date(b.latestRemittance!.submitted_at || 0).getTime() - new Date(a.latestRemittance!.submitted_at || 0).getTime();
    });

    const customersOut = detailCustomers.map(({ latestRemittance: _latestRemittance, ...customer }) => customer);

    return NextResponse.json({ ok: true, customers: customersOut, totals });
  } catch {
    return NextResponse.json({ ok: false, error: "匯款紀錄讀取失敗，請稍後再試。" }, { status: 500 });
  }
}

type ManualRemittanceBody = {
  lineUserId?: unknown;
  orderIds?: unknown;
  bankName?: unknown;
  accountLast5?: unknown;
  amount?: unknown;
};

// 後台手動新增匯款紀錄（登記匯款）——給客人一直沒辦法透過 LINE 自助完成
// 匯款流程的情況補登。核對狀態機（202612280002 migration）起，這支路由
// 呼叫 submit_livestream_remittance 建立 pending 申報後，立刻再呼叫
// review_livestream_remittance('approve') 核對通過——後台手動登記等於
// 賣家自己核對過，照模板 regModal 的行為（登記＝直接算已核對），不需要
// 再跑一次核對流程。兩支 RPC 各自是獨立交易；萬一兩次呼叫之間出意外，
// 會留下一筆 pending 申報，之後用「匯款核對」小視窗手動核對完成即可，
// 不會造成資料損毀，只是少一次自動化。
export async function POST(request: NextRequest) {
  const guard = await guardBackendRequest(request, true);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_community_livestream_remittances_create", 20);
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, error: "操作太頻繁，請稍後再試。" },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  let body: ManualRemittanceBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的新增資料。" }, { status: 400 });
  }

  const lineUserId = typeof body.lineUserId === "string" ? body.lineUserId.trim() : "";
  if (!lineUserId) return NextResponse.json({ ok: false, error: "請選擇客人。" }, { status: 400 });

  const orderIds = Array.isArray(body.orderIds)
    ? body.orderIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    : [];
  if (!orderIds.length) return NextResponse.json({ ok: false, error: "請至少勾選一筆訂單。" }, { status: 400 });

  const bankName = typeof body.bankName === "string" ? body.bankName.trim() : "";
  if (!LIVESTREAM_STANDARD_BANK_NAMES.includes(bankName)) {
    return NextResponse.json({ ok: false, error: "請選擇正確的銀行。" }, { status: 400 });
  }

  const accountLast5 = typeof body.accountLast5 === "string" ? body.accountLast5.trim() : "";
  if (!/^\d{5}$/.test(accountLast5)) {
    return NextResponse.json({ ok: false, error: "末五碼需為 5 碼數字。" }, { status: 400 });
  }

  let amount: number | null = null;
  if (body.amount !== null && body.amount !== undefined && body.amount !== "") {
    if (typeof body.amount !== "number" || !Number.isFinite(body.amount) || body.amount < 0) {
      return NextResponse.json({ ok: false, error: "金額請輸入正確的數字。" }, { status: 400 });
    }
    amount = body.amount;
  }

  try {
    const supabase = createSupabaseServiceClient();

    const { data: sampleOrder } = await supabase
      .from("community_livestream_orders")
      .select("line_display_name")
      .eq("line_user_id", lineUserId)
      .in("id", orderIds)
      .limit(1)
      .maybeSingle();
    const lineDisplayName = String(sampleOrder?.line_display_name || "客人");

    const { data: remittanceData, error: rpcError } = await supabase
      .rpc("submit_livestream_remittance", {
        p_line_user_id: lineUserId,
        p_nickname: lineDisplayName,
        p_order_ids: orderIds,
        p_bank_name: bankName,
        p_account_last5: accountLast5,
        p_reported_amount: amount,
      })
      .single();
    const remittance = remittanceData as { id: string } | null;

    if (rpcError || !remittance) {
      if (rpcError?.message?.includes("already_remitted")) {
        return NextResponse.json(
          { ok: false, error: "選取的訂單目前沒有欠款（可能已被處理），請重新整理後再試。" },
          { status: 409 },
        );
      }
      if (rpcError?.message?.includes("pending_review")) {
        return NextResponse.json(
          { ok: false, error: "選取的訂單已經有一筆核對中的匯款申報，請先處理那一筆。" },
          { status: 409 },
        );
      }
      // 階段五（supabase/migrations/202612290001）新增：選取的訂單橫跨
      // 不同場次（一次只能匯一場，這支 RPC 現在會真的擋下來，不是只靠
      // 畫面上分場次勾選的慣例），或扣掉賣貨便預留 $20 之後金額不足。
      if (rpcError?.message?.includes("multiple_sessions")) {
        return NextResponse.json(
          { ok: false, error: "選取的訂單橫跨不同場次，一次只能登記同一場的匯款，請分開登記。" },
          { status: 409 },
        );
      }
      if (rpcError?.message?.includes("non_positive_payable")) {
        return NextResponse.json(
          { ok: false, error: "這批訂單金額扣掉賣貨便預留 $20 之後不足，請等金額足夠或合併其他訂單一起登記。" },
          { status: 409 },
        );
      }
      throw rpcError || new Error("submit_livestream_remittance returned no row");
    }

    const { error: approveError } = await supabase.rpc("review_livestream_remittance", {
      p_remittance_id: remittance.id,
      p_action: "approve",
      p_reason: null,
    });
    if (approveError) throw approveError;

    return NextResponse.json({ ok: true, id: String(remittance.id) });
  } catch {
    return NextResponse.json({ ok: false, error: "新增匯款紀錄失敗，請稍後再試。" }, { status: 500 });
  }
}
