import { NextRequest, NextResponse } from "next/server";
import {
  backendAuthJsonError,
  getBackendRuntime,
  isBackendSessionValid,
  isSameOriginMutation,
  shouldRequireBackendAuth,
} from "@/lib/backend-auth";
import { backendRateLimit } from "@/lib/backend-security";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

async function guardBackendRequest(request: NextRequest) {
  if (getBackendRuntime() === "unknown") {
    return new NextResponse("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  if (!shouldRequireBackendAuth()) return null;
  if (!(await isBackendSessionValid(request))) return backendAuthJsonError();
  if (!isSameOriginMutation(request)) return backendAuthJsonError("請從後台頁面操作。", 403);
  return null;
}

// 舊單畫面「登記匯款」：跟一般預購訂單的「手動登記匯款」是兩支不同的
// RPC——record_manual_preorder_remittance 要求訂單已經綁定會員
// （user_id not null），舊單客人在綁定LINE之前完全沒有 user_id，所以
// 這裡改呼叫舊單專用的 record_legacy_preorder_remittance（只認
// source='legacy_import' 的訂單，直接把已買到/已到貨的品項標記付清、
// 在 orders 記 legacy_remit_status='paid'，效果等同「已核對」）。
export async function POST(request: NextRequest) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_legacy_remittance", 30);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  let body: { orderId?: unknown; amount?: unknown; note?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  const orderId = typeof body.orderId === "string" ? body.orderId : "";
  const amount = Number(body.amount);
  const note = typeof body.note === "string" ? body.note.trim() : "";
  if (!orderId || !UUID.test(orderId)) {
    return NextResponse.json({ ok: false, error: "訂單編號不正確。" }, { status: 400 });
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ ok: false, error: "匯款金額為必填。" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase.rpc("record_legacy_preorder_remittance", {
      p_order_id: orderId,
      p_amount: amount,
      p_admin_note: note || null,
    });
    if (error) {
      const message = error.message || "";
      if (message.includes("order_not_found")) return NextResponse.json({ ok: false, error: "找不到這筆舊單，請重新整理頁面確認。" }, { status: 404 });
      if (message.includes("already_paid")) return NextResponse.json({ ok: false, error: "這筆舊單已經登記過匯款了。" }, { status: 409 });
      if (message.includes("cancelled_group")) return NextResponse.json({ ok: false, error: "這筆舊單已經取消，不能登記匯款。" }, { status: 409 });
      throw error;
    }
    return NextResponse.json({ ok: true, ...(data as Record<string, unknown>) });
  } catch (error) {
    console.error("backend preorder-legacy remittance failed", error);
    return NextResponse.json({ ok: false, error: "登記失敗，請稍後再試。" }, { status: 500 });
  }
}
