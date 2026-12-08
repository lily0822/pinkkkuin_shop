import { NextRequest, NextResponse } from "next/server";
import { PREORDER_EXPIRED_MESSAGE } from "@/lib/line/preorder-expired-message";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// 客人自助取消預購項目——呼叫 cancel_preorder_item() RPC（migration
// 202612040001），只能取消「預購中」且系列未截止的項目，RPC 內部會
// 還庫存/限購額度，這支路由只負責身分驗證跟把 RPC 的錯誤訊息轉成客人
// 看得懂的文字。
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(request.url);
  const token = url.searchParams.get("token") || "";
  const payload = verifyLivestreamMagicLink(token, "preorder-window");
  if (!payload) {
    return NextResponse.json({ ok: false, error: PREORDER_EXPIRED_MESSAGE }, { status: 401 });
  }
  if (!id) {
    return NextResponse.json({ ok: false, error: "缺少項目編號。" }, { status: 400 });
  }

  const rate = await checkRateLimit("live_preorder_cancel", clientIpKey(request), 20, 600);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { data: memberLink } = await supabase
      .from("member_line_accounts")
      .select("user_id")
      .eq("line_user_id", payload.lineUserId)
      .maybeSingle();
    if (!memberLink?.user_id) {
      return NextResponse.json({ ok: false, error: "找不到這筆預購項目。" }, { status: 404 });
    }

    const { error } = await supabase.rpc("cancel_preorder_item", { p_user_id: memberLink.user_id, p_order_item_id: id });
    if (error) {
      const message = (error as { code?: string; message?: string }).code === "P0001" ? error.message : "取消失敗，請稍後再試。";
      return NextResponse.json({ ok: false, error: message || "取消失敗，請稍後再試。" }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "取消失敗，請稍後再試。" }, { status: 500 });
  }
}
