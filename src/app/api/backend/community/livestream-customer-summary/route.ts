import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import {
  backendAuthJsonError,
  getBackendRuntime,
  isBackendSessionValid,
  shouldRequireBackendAuth,
} from "@/lib/backend-auth";
import { backendRateLimit } from "@/lib/backend-security";
import { effectiveLivestreamUnitPrice, computeLivestreamSettlement } from "@/lib/line/livestream-pricing";
import { getLineUserBindingLabelsBatch } from "@/lib/line/live-bindings";
import { getCurrentOrMostRecentSession } from "@/lib/line/livestream-sessions";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// 跟 /api/backend/community/livestream-orders 的 500 筆 cap 不同——這支是
// 「依客人統計」要用的全量彙總，沒有分頁，直接抓一個夠大的上限，不是
// 真正的無限分頁（這個社群規模的量級下實務上足夠）。
const FETCH_LIMIT = 5000;

async function guardBackendRequest(request: NextRequest) {
  if (getBackendRuntime() === "unknown") {
    return new NextResponse("Not found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  if (!shouldRequireBackendAuth()) return null;
  if (!(await isBackendSessionValid(request))) return backendAuthJsonError();
  return null;
}

export async function GET(request: NextRequest) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_community_livestream_customer_summary", 60);
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, error: "操作太頻繁，請稍後再試。" },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  // 社群連線訂單／匯款紀錄合併頁「按客人」分頁：標頭金額要跟著篩選列的
  // 場次選單變化（跟 /livestream-orders 同一套三態語意——沒帶參數＝當下
  // 連線／最近一場、"all"＝全部場次、"unassigned"＝沒有場次歸屬的舊
  // 資料、其餘＝明確場次 id），訂單跟涵蓋的匯款都用同一個場次篩選，
  // 這樣「按客人」標頭的數字才會跟「照時間」分頁顯示的同一批訂單對得
  // 起來。這支 API 原本（依客人統計舊功能）沒有場次概念，這次補上。
  const incoming = new URL(request.url);
  const sessionIdParam = (incoming.searchParams.get("sessionId") || "").trim();

  try {
    const supabase = createSupabaseServiceClient();

    let appliedSessionId: string | null = null;
    const isUnassigned = sessionIdParam === "unassigned";
    const isAllSessions = sessionIdParam === "all";
    if (isUnassigned || isAllSessions) {
      appliedSessionId = null;
    } else if (sessionIdParam) {
      appliedSessionId = sessionIdParam;
    } else {
      const defaultSession = await getCurrentOrMostRecentSession(supabase);
      appliedSessionId = defaultSession?.id || null;
    }

    let orderQuery = supabase
      .from("community_livestream_orders")
      .select(
        "line_user_id, line_display_name, unit_price, customer_unit_price, seller_unit_price, quantity, purchased_quantity, paid_amount, refunded_at, refunded_amount, created_at",
      )
      // 連線代購下單改版 第二階段：排除 staged（客人還沒送出的暫存
      // 照片）跟 cancelled（客人自助取消的軟刪除訂單），這兩種都不該
      // 算進「訂單總額」。
      .eq("order_status", "submitted")
      .order("created_at", { ascending: false })
      .limit(FETCH_LIMIT);
    if (isUnassigned) orderQuery = orderQuery.is("session_id", null);
    else if (!isAllSessions && appliedSessionId) orderQuery = orderQuery.eq("session_id", appliedSessionId);

    let remittanceQuery = supabase
      .from("community_livestream_remittances")
      .select("line_user_id, amount, reviewed_at")
      .limit(FETCH_LIMIT);
    if (isUnassigned) remittanceQuery = remittanceQuery.is("session_id", null);
    else if (!isAllSessions && appliedSessionId) remittanceQuery = remittanceQuery.eq("session_id", appliedSessionId);

    const [{ data: orderRows, error: orderError }, { data: remittanceRows, error: remittanceError }] = await Promise.all([
      orderQuery,
      remittanceQuery,
    ]);
    if (orderError) throw orderError;
    if (remittanceError) throw remittanceError;

    const orders = Array.isArray(orderRows) ? orderRows : [];
    const remittances = Array.isArray(remittanceRows) ? remittanceRows : [];

    type CustomerAccumulator = {
      lineUserId: string;
      lineDisplayName: string;
      totalAmount: number;
      confirmedRemittanceAmount: number;
      pendingRemittanceAmount: number;
      owedTotal: number;
      refundDueTotal: number;
    };
    const byUserId = new Map<string, CustomerAccumulator>();

    function getAccumulator(userId: string): CustomerAccumulator {
      let accumulator = byUserId.get(userId);
      if (!accumulator) {
        accumulator = {
          lineUserId: userId,
          lineDisplayName: "",
          totalAmount: 0,
          confirmedRemittanceAmount: 0,
          pendingRemittanceAmount: 0,
          owedTotal: 0,
          refundDueTotal: 0,
        };
        byUserId.set(userId, accumulator);
      }
      return accumulator;
    }

    // orders 已經依 created_at desc 排序——同一個客人第一次出現的那一筆
    // 就是他最新一筆訂單，lineDisplayName 只在還沒設過時才寫入一次。
    orders.forEach((row) => {
      const userId = String(row.line_user_id || "");
      if (!userId) return;
      const accumulator = getAccumulator(userId);
      if (!accumulator.lineDisplayName) accumulator.lineDisplayName = String(row.line_display_name || "LINE 使用者");
      // 有效單價＝賣家單價 ?? 客人單價 ?? 舊欄位——跟後台訂單列表/會員
      // 連線下單紀錄/匯款流程同一套算法。
      const unitPrice = effectiveLivestreamUnitPrice(row.seller_unit_price, row.customer_unit_price, row.unit_price);
      accumulator.totalAmount += (unitPrice ?? 0) * Number(row.quantity || 1);
      // 階段二（結算模型）：「待收」「應退」兩個新統計，跟上面三個既有
      // 統計（訂單總額/已核對/未確認，依客人回報金額加總）是兩套獨立的
      // 數字——這兩個是用 paid_amount/purchased_quantity 算出來的「目前
      // 實際欠多少／該退多少」，不是看匯款紀錄的回報金額。
      const settlement = computeLivestreamSettlement({
        effectiveUnitPrice: unitPrice,
        quantity: Number(row.quantity || 1),
        purchasedQuantity: row.purchased_quantity,
        paidAmount: Number(row.paid_amount || 0),
        refundedAt: row.refunded_at,
        refundedAmount: row.refunded_amount,
      });
      accumulator.owedTotal += settlement.owed;
      accumulator.refundDueTotal += settlement.refundDue;
    });

    remittances.forEach((row) => {
      const userId = String(row.line_user_id || "");
      if (!userId) return;
      const accumulator = getAccumulator(userId);
      const amount = row.amount === null || row.amount === undefined ? 0 : Number(row.amount);
      if (row.reviewed_at) accumulator.confirmedRemittanceAmount += amount;
      else accumulator.pendingRemittanceAmount += amount;
    });

    const bindingsByUser = await getLineUserBindingLabelsBatch([...byUserId.keys()]);

    return NextResponse.json({
      ok: true,
      customers: [...byUserId.values()].map((c) => ({
        lineUserId: c.lineUserId,
        lineDisplayName: c.lineDisplayName || "LINE 使用者",
        binding: bindingsByUser.get(c.lineUserId) || null,
        totalAmount: c.totalAmount,
        confirmedRemittanceAmount: c.confirmedRemittanceAmount,
        pendingRemittanceAmount: c.pendingRemittanceAmount,
        diffAmount: c.totalAmount - c.confirmedRemittanceAmount,
        owedTotal: c.owedTotal,
        refundDueTotal: c.refundDueTotal,
      })),
    });
  } catch {
    return NextResponse.json({ ok: false, error: "依客人統計讀取失敗，請稍後再試。" }, { status: 500 });
  }
}
