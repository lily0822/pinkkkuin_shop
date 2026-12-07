import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { createLivestreamMagicLink, verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { buildLiveLiffUrl } from "@/lib/line/liff-url";
import { getLineUserBindingLabel } from "@/lib/line/live-bindings";
import { getCurrentSession, resolveCurrentOrUpcomingSession } from "@/lib/line/livestream-sessions";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// 連線下單視窗的開窗資料——標題要顯示的場次（見 resolveCurrentOrUpcomingSession
// 的說明：現在等同 getActiveSession，只看後台有沒有手動開啟一場；這支
// 只決定「視窗要不要開、顯示哪一場名稱」，不代表可以送出訂單）、綁定
// 狀態、「我的訂單」分頁旗標用的商品數量。沒有任何場次開啟時，整個
// 視窗要擋住（比照許願視窗），所以這裡不分別查「我的訂單」「匯款」的
// 資料，那些各自的分頁有自己的 API，這支只負責「這個視窗現在能不能
// 打開」。
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") || "";
  const payload = verifyLivestreamMagicLink(token, "order-window");
  if (!payload) {
    return NextResponse.json({ ok: false, error: "連結已過期，請回到 LINE 重新輸入「我要下單」。" }, { status: 401 });
  }
  const viewerId = payload.lineUserId;

  const rate = await checkRateLimit("live_order_window_bootstrap", clientIpKey(request), 120, 300);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "請求太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  try {
    const supabase = createSupabaseServiceClient();

    const myBinding = await getLineUserBindingLabel(viewerId);
    const bindToken = createLivestreamMagicLink(viewerId, "bind");
    const bindUrl = buildLiveLiffUrl("bind", bindToken, { next: "order-window", orderToken: token });

    const displaySession = await resolveCurrentOrUpcomingSession(supabase);
    if (!displaySession) {
      return NextResponse.json({
        ok: true,
        session: null,
        isLive: false,
        myBindingName: myBinding?.value?.trim() || null,
        bindUrl,
        myItemCount: 0,
      });
    }

    // isLive 保留給前端相容：resolveCurrentOrUpcomingSession 跟
    // getCurrentSession 現在都等同 getActiveSession，所以只要
    // displaySession 不是 null，這裡算出來的值必定是 true——判斷本身不
    // 再比上面的顯示用場次更嚴格，純粹是回應格式不變。真正能不能送出
    // 訂單一律在送出當下（/api/live/order/submit）重新查一次權威判斷，
    // 不能信任這裡的結果。
    const liveSession = await getCurrentSession(supabase);

    const { count } = await supabase
      .from("community_livestream_orders")
      .select("id", { count: "exact", head: true })
      .eq("line_user_id", viewerId)
      .eq("order_status", "submitted");

    return NextResponse.json({
      ok: true,
      session: { id: displaySession.id, name: displaySession.name },
      isLive: Boolean(liveSession && liveSession.id === displaySession.id),
      myBindingName: myBinding?.value?.trim() || null,
      bindUrl,
      myItemCount: count || 0,
    });
  } catch {
    return NextResponse.json({ ok: false, error: "視窗讀取失敗，請稍後再試。" }, { status: 500 });
  }
}
