import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// 取消「我的訂單」分頁裡的一項——跟既有 /api/live/orders/update 的取消
// 鎖定條件完全一致（order_status='submitted' 且 purchased_quantity 為
// 空且 paid_amount=0 才能取消），只是這支改走新的 "order-window" token
// purpose，而且只做取消，不像舊路由那樣同時支援改數量（新規格這個分頁
// 不能改數量）。按「確定取消」立即呼叫，沒有「儲存修改」這一步。
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(request.url);
  const token = url.searchParams.get("token") || "";
  const payload = verifyLivestreamMagicLink(token, "order-window");
  if (!payload) {
    return NextResponse.json({ ok: false, error: "連結已過期，請回到 LINE 重新輸入「我要下單」。" }, { status: 401 });
  }

  const rate = await checkRateLimit("live_order_cancel", clientIpKey(request), 30, 600);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { data } = await supabase
      .from("community_livestream_orders")
      .update({ order_status: "cancelled" })
      .eq("id", id)
      .eq("line_user_id", payload.lineUserId)
      .eq("order_status", "submitted")
      .is("purchased_quantity", null)
      .eq("paid_amount", 0)
      .select("id");

    if (!data || !data.length) {
      return NextResponse.json({ ok: false, error: "這個商品已經鎖定，無法取消。" }, { status: 409 });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "取消失敗，請稍後再試。" }, { status: 500 });
  }
}
