import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { getCurrentOrMostRecentSession } from "@/lib/line/livestream-sessions";
import { effectiveLivestreamUnitPrice, computeLivestreamSettlement } from "@/lib/line/livestream-pricing";
import { LIVESTREAM_BANK_ACCOUNT_KEYS, LIVESTREAM_BANK_ACCOUNT_LABELS, type LivestreamBankAccountKey } from "@/lib/line/livestream-bank-info";
import { getLineUserProfile } from "@/lib/line/client";
import { notifyAdminCommunityRemittanceSubmitted } from "@/lib/line/livestream-admin-push";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type EligibleRow = {
  id: string;
  quantity: number;
  purchased_quantity: number | null;
  customer_unit_price: number | null;
  seller_unit_price: number | null;
  unit_price: number | null;
  paid_amount: number;
  refunded_at: string | null;
  refunded_amount: number | null;
};

// 連線下單視窗「送出匯款資料」——一頁填完，取代舊流程的逐步問答，但
// 送出沿用既有的 submit_livestream_remittance RPC（不修改這支
// RPC），一樣是「整批一起匯，不能挑選」：伺服器端重新查一次目前
// （本次連線）owed>0 的訂單 id，跟聊天室舊流程 handleRemitStartLive
// 同一套「目前這一波連線」場次範圍＋資格判斷，不信任前端傳來的任何
// 訂單清單。
export async function POST(request: NextRequest) {
  let body: { token?: unknown; bankKey?: unknown; amount?: unknown; last5?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  const token = typeof body.token === "string" ? body.token : "";
  const payload = verifyLivestreamMagicLink(token, "order-window");
  if (!payload) {
    return NextResponse.json({ ok: false, error: "連結已過期，請回到 LINE 重新輸入「我要下單」。" }, { status: 401 });
  }

  const rate = await checkRateLimit("live_order_remittance_submit", clientIpKey(request), 10, 600);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  const bankKey = typeof body.bankKey === "string" ? body.bankKey : "";
  if (!(LIVESTREAM_BANK_ACCOUNT_KEYS as string[]).includes(bankKey)) {
    return NextResponse.json({ ok: false, error: "請選擇匯款銀行。" }, { status: 400 });
  }
  const last5 = typeof body.last5 === "string" ? body.last5.trim() : "";
  if (!/^\d{5}$/.test(last5)) {
    return NextResponse.json({ ok: false, error: "轉帳帳號末五碼要是 5 位數字。" }, { status: 400 });
  }
  const amount = Math.floor(Number(body.amount));
  if (!Number.isFinite(amount) || amount <= 0 || !/^\d+$/.test(String(body.amount).trim())) {
    return NextResponse.json({ ok: false, error: "請輸入你實際匯款的正整數金額。" }, { status: 400 });
  }
  if (amount > 1_000_000) {
    return NextResponse.json({ ok: false, error: "金額超出範圍，請確認後再輸入一次。" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const session = await getCurrentOrMostRecentSession(supabase);

    let query = supabase
      .from("community_livestream_orders")
      .select("id, quantity, purchased_quantity, customer_unit_price, seller_unit_price, unit_price, paid_amount, refunded_at, refunded_amount")
      .eq("line_user_id", payload.lineUserId)
      .eq("order_status", "submitted");
    if (session) query = query.eq("session_id", session.id);

    const { data, error } = await query;
    if (error) throw error;
    const rows = (data as EligibleRow[] | null) || [];

    const eligibleIds = rows
      .filter((row) => {
        const effectiveUnitPrice = effectiveLivestreamUnitPrice(row.seller_unit_price, row.customer_unit_price, row.unit_price);
        const settlement = computeLivestreamSettlement({
          effectiveUnitPrice,
          quantity: row.quantity,
          purchasedQuantity: row.purchased_quantity,
          paidAmount: row.paid_amount,
          refundedAt: row.refunded_at,
          refundedAmount: row.refunded_amount,
        });
        return settlement.owed > 0;
      })
      .map((row) => row.id);

    if (!eligibleIds.length) {
      return NextResponse.json({ ok: false, error: "目前沒有待匯款的訂單。" }, { status: 409 });
    }

    const profile = await getLineUserProfile(payload.lineUserId);
    const displayName = profile?.displayName || "客人";

    const { data: remittanceData, error: rpcError } = await supabase
      .rpc("submit_livestream_remittance", {
        p_line_user_id: payload.lineUserId,
        p_nickname: displayName,
        p_order_ids: eligibleIds,
        p_bank_name: LIVESTREAM_BANK_ACCOUNT_LABELS[bankKey as LivestreamBankAccountKey],
        p_account_last5: last5,
        p_reported_amount: amount,
      })
      .single();

    if (rpcError || !remittanceData) {
      if (rpcError?.message?.includes("already_remitted")) {
        return NextResponse.json({ ok: false, error: "這批商品已經申報過匯款了，請重新整理看看最新狀態。" }, { status: 409 });
      }
      if (rpcError?.message?.includes("pending_review")) {
        return NextResponse.json({ ok: false, error: "這批商品已經申報過匯款、正在核對中，請耐心等候賣家核對。" }, { status: 409 });
      }
      // 階段五（supabase/migrations/202612290001）新增的兩個錯誤：
      // multiple_sessions 理論上不會發生（這裡查詢本來就是
      // getCurrentOrMostRecentSession 單一場次範圍），non_positive_payable
      // 則是扣完 $20 賣貨便預留後金額不足，兩者都回明確訊息而不是
      // 「匯款申報失敗」這種看不出原因的提示。
      if (rpcError?.message?.includes("multiple_sessions")) {
        return NextResponse.json({ ok: false, error: "這批訂單橫跨不同場次，請重新整理頁面後再試一次。" }, { status: 409 });
      }
      if (rpcError?.message?.includes("non_positive_payable")) {
        return NextResponse.json(
          { ok: false, error: "目前應匯金額還不足以扣除賣貨便預留款，請等之後有更多商品一起匯款，或直接聯繫賣家協助處理。" },
          { status: 409 },
        );
      }
      return NextResponse.json({ ok: false, error: "匯款申報失敗，請稍後再試一次。" }, { status: 500 });
    }

    await notifyAdminCommunityRemittanceSubmitted(supabase, payload.lineUserId, session?.name || "連線");

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "匯款申報失敗，請稍後再試一次。" }, { status: 500 });
  }
}
