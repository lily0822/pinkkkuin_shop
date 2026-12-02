import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// 「我也要」——每人對每個願望最多一筆（community_wish_likes 的
// (wish_id, line_user_id) 是 primary key），這裡用「先查有沒有」再
// insert/delete 的寫法，不是 upsert：因為這是「按一下加入、再按一下
// 取消」的 toggle 語意，不是「覆蓋成某個值」。身分一律用簽章連結 token
// 解出來的 line_user_id，不信任前端傳來的任何使用者 id 參數——否則客人
// 可以冒充別人按讚。
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let body: { token?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }
  const token = typeof body.token === "string" ? body.token : "";
  const payload = verifyLivestreamMagicLink(token, "wish");
  if (!payload) {
    return NextResponse.json({ ok: false, error: "連結已過期，請回到 LINE 重新輸入「許願」。" }, { status: 401 });
  }

  const rate = await checkRateLimit("live_wish_like", clientIpKey(request), 60, 300);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  try {
    const supabase = createSupabaseServiceClient();

    const { data: wish, error: wishError } = await supabase
      .from("community_wishes")
      .select("id, line_user_id, hidden")
      .eq("id", id)
      .maybeSingle();
    if (wishError) throw wishError;
    if (!wish || ((wish as { hidden: boolean }).hidden && (wish as { line_user_id: string }).line_user_id !== payload.lineUserId)) {
      return NextResponse.json({ ok: false, error: "找不到這個願望。" }, { status: 404 });
    }
    // 自己發的願望不能按自己的「我也要」。
    if ((wish as { line_user_id: string }).line_user_id === payload.lineUserId) {
      return NextResponse.json({ ok: false, error: "不能替自己的願望按「我也要」。" }, { status: 400 });
    }

    const { data: existing } = await supabase
      .from("community_wish_likes")
      .select("wish_id")
      .eq("wish_id", id)
      .eq("line_user_id", payload.lineUserId)
      .maybeSingle();

    if (existing) {
      const { error } = await supabase
        .from("community_wish_likes")
        .delete()
        .eq("wish_id", id)
        .eq("line_user_id", payload.lineUserId);
      if (error) throw error;
    } else {
      const { error } = await supabase
        .from("community_wish_likes")
        .insert({ wish_id: id, line_user_id: payload.lineUserId });
      // 唯一鍵衝突（極少見的重複點擊競態）當成「已經是喜歡狀態」處理，不報錯。
      if (error && error.code !== "23505") throw error;
    }

    const { count } = await supabase
      .from("community_wish_likes")
      .select("wish_id", { count: "exact", head: true })
      .eq("wish_id", id);

    return NextResponse.json({ ok: true, likedByMe: !existing, likeCount: count || 0 });
  } catch {
    return NextResponse.json({ ok: false, error: "操作失敗，請稍後再試。" }, { status: 500 });
  }
}
