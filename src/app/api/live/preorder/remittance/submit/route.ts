import { NextRequest, NextResponse } from "next/server";
import { PREORDER_EXPIRED_MESSAGE } from "@/lib/line/preorder-expired-message";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { LIVESTREAM_BANK_ACCOUNT_KEYS, LIVESTREAM_BANK_ACCOUNT_LABELS, getLivestreamBankAccounts, type LivestreamBankAccountKey } from "@/lib/line/livestream-bank-info";
import { notifyAdminCommunityPreorderRemittanceSubmitted } from "@/lib/line/preorder-admin-push";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function isBankKey(value: unknown): value is LivestreamBankAccountKey {
  return typeof value === "string" && (LIVESTREAM_BANK_ACCOUNT_KEYS as string[]).includes(value);
}

// 匯款申報——伺服器端重新查一次這個客人「已確認購買/已到貨且還沒
// 匯款」的項目 id 當白名單，不信任前端傳來的 orderItemIds 本身（防止
// 夾帶別人的項目 id 或已經付清的 id），呼叫 submit_preorder_remittance()
// RPC（migration 202612040001，照抄 submit_livestream_remittance 的鎖定
// /結算模式）。
export async function POST(request: NextRequest) {
  let body: { token?: unknown; orderItemIds?: unknown; bankKey?: unknown; amount?: unknown; last5?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  const token = typeof body.token === "string" ? body.token : "";
  const payload = verifyLivestreamMagicLink(token, "preorder-window");
  if (!payload) {
    return NextResponse.json({ ok: false, error: PREORDER_EXPIRED_MESSAGE }, { status: 401 });
  }

  const rate = await checkRateLimit("live_preorder_remittance_submit", clientIpKey(request), 10, 600);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  const requestedIds = Array.isArray(body.orderItemIds)
    ? body.orderItemIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    : [];
  if (!requestedIds.length) {
    return NextResponse.json({ ok: false, error: "請至少勾選一項商品。" }, { status: 400 });
  }
  if (!isBankKey(body.bankKey)) {
    return NextResponse.json({ ok: false, error: "請選擇匯款銀行。" }, { status: 400 });
  }
  const last5 = typeof body.last5 === "string" ? body.last5.trim() : "";
  if (!/^\d{5}$/.test(last5)) {
    return NextResponse.json({ ok: false, error: "轉帳帳號末五碼要是 5 位數字。" }, { status: 400 });
  }
  const amount = Math.floor(Number(body.amount));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
    return NextResponse.json({ ok: false, error: "請輸入你實際匯款的正整數金額。" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { data: memberLink } = await supabase
      .from("member_line_accounts")
      .select("user_id")
      .eq("line_user_id", payload.lineUserId)
      .maybeSingle();
    if (!memberLink?.user_id) {
      return NextResponse.json({ ok: false, error: "找不到可以匯款的商品。" }, { status: 404 });
    }

    // 白名單：這個客人「已確認購買/已到貨且還欠款」的項目 id，跟前端
    // 傳來的 orderItemIds 取交集，不是整批信任。核對中（remittance_id
    // 指向一筆還是 pending 的申報）的商品也要排除，不然客人可以在
    // RPC 擋下來之前就把同一批商品重複送出好幾次申報。
    const { data: eligibleRows } = await supabase
      .from("order_items")
      .select("id,unit_price,quantity,orders!inner(user_id,order_type),preorder_item_fulfillments!inner(status,paid_amount,remittance_id,preorder_remittances(status))")
      .eq("orders.user_id", memberLink.user_id)
      .eq("orders.order_type", "preorder")
      .is("orders.preorder_deleted_at", null)
      .in("preorder_item_fulfillments.status", ["confirmed", "arrived"]);

    type EligibleRow = {
      id: string;
      unit_price: number;
      quantity: number;
      preorder_item_fulfillments:
        | { paid_amount: number; remittance_id: string | null; preorder_remittances: { status: string } | { status: string }[] | null }
        | { paid_amount: number; remittance_id: string | null; preorder_remittances: { status: string } | { status: string }[] | null }[]
        | null;
    };
    const eligibleIds = ((eligibleRows as unknown as EligibleRow[] | null) || [])
      .filter((row) => {
        const fulfillment = Array.isArray(row.preorder_item_fulfillments) ? row.preorder_item_fulfillments[0] : row.preorder_item_fulfillments;
        const remittance = fulfillment
          ? (Array.isArray(fulfillment.preorder_remittances) ? fulfillment.preorder_remittances[0] : fulfillment.preorder_remittances)
          : null;
        if (fulfillment?.remittance_id && remittance?.status === "pending") return false;
        const owed = Number(row.unit_price || 0) * Number(row.quantity || 0) - Number(fulfillment?.paid_amount || 0);
        return owed > 0;
      })
      .map((row) => row.id)
      .filter((id) => requestedIds.includes(id));

    if (!eligibleIds.length) {
      return NextResponse.json({ ok: false, error: "找不到可以匯款的商品，請重新整理頁面後再試。" }, { status: 400 });
    }

    const banks = await getLivestreamBankAccounts();
    const bankKey = body.bankKey as LivestreamBankAccountKey;
    const bankLabel = `${LIVESTREAM_BANK_ACCOUNT_LABELS[bankKey]}（${banks[bankKey] || ""}）`;

    const { error } = await supabase.rpc("submit_preorder_remittance", {
      p_user_id: memberLink.user_id,
      p_order_item_ids: eligibleIds,
      p_bank_name: bankLabel,
      p_account_last5: last5,
      p_reported_amount: amount,
    });

    if (error) {
      // 只記錯誤代碼/訊息，不記客人資料（line_user_id、金額等）。
      console.error("submit_preorder_remittance RPC failed:", error.code, error.message);
      if (error.message?.includes("already_remitted")) {
        return NextResponse.json({ ok: false, error: "這些商品已經完成匯款了，請重新整理頁面確認。" }, { status: 409 });
      }
      if (error.message?.includes("pending_review")) {
        return NextResponse.json({ ok: false, error: "這些商品已經申報過，正在核對中。" }, { status: 409 });
      }
      return NextResponse.json({ ok: false, error: "匯款申報失敗，請稍後再試一次。" }, { status: 500 });
    }

    await notifyAdminCommunityPreorderRemittanceSubmitted(payload.lineUserId, amount);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("preorder remittance submit failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: "匯款申報失敗，請稍後再試一次。" }, { status: 500 });
  }
}
