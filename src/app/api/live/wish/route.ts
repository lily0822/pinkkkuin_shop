import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { getLineUserBindingLabelsBatch } from "@/lib/line/live-bindings";
import { resolveWishSession } from "@/lib/line/livestream-sessions";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_CONTENT_LENGTH = 200;
const PAGE_SIZE = 12;
// 這個功能預期規模不大（社群許願，不是公開留言板），比照
// livestream-remittances route.ts 的做法：抓一批夠大的上限回來，排序/
// 分頁在 Node 這層做，不是真正的資料庫游標分頁——不開新的排序/分頁
// SQL，跟這個 feature 的其他部分（直接表格存取，不開 RPC）一致。
const FETCH_LIMIT = 1000;

type WishRow = {
  id: string;
  line_user_id: string;
  content: string;
  image_url: string | null;
  image_public_id: string | null;
  status: string;
  hidden: boolean;
  created_at: string;
};

// 公開 API 的硬性資安要求（使用者規格明確要求）：絕對不能回傳
// line_user_id／LINE 顯示名稱／IG 這些欄位本身，只能回傳算好的暱稱
// 字串或「匿名」——這支函式是唯一把 line_user_id 轉成公開顯示名稱的
// 地方，呼叫端（下面的 GET）組 response 時不會再帶出 lineUserId 本身。
function wisherDisplayName(binding: { type: "nickname" | "ig"; value: string } | undefined): string {
  return binding?.value?.trim() || "匿名";
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") || "";
  const payload = verifyLivestreamMagicLink(token, "wish");
  if (!payload) {
    return NextResponse.json({ ok: false, error: "連結已過期，請回到 LINE 重新輸入「許願」。" }, { status: 401 });
  }
  const viewerId = payload.lineUserId;

  const rate = await checkRateLimit("live_wish_pool_ip", clientIpKey(request), 120, 300);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "請求太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  const sort = url.searchParams.get("sort") === "likes" ? "likes" : "new";
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1);

  try {
    const supabase = createSupabaseServiceClient();

    // 客人端只看得到「這一場」的願望——當下連線中的場次，沒有連線中就是
    // 最近一個即將到來的場次；兩者都沒有就整個沒有場次可看，回傳空池子
    // 讓前端顯示「目前沒有開放許願的連線」，不是回錯誤（這不是失敗，是
    // 正常的業務狀態）。這支跟 POST 寫入願望用同一套 resolveWishSession，
        // 不會兩邊各自判斷、結果對不起來。
    const session = await resolveWishSession(supabase);
    if (!session) {
      return NextResponse.json({ ok: true, session: null, wishes: [], hasMore: false, myDisplayName: "" });
    }

    const { data: rows, error } = await supabase
      .from("community_wishes")
      .select("id, line_user_id, content, image_url, image_public_id, status, hidden, created_at")
      .eq("session_id", session.id)
      .order("created_at", { ascending: false })
      .limit(FETCH_LIMIT);
    if (error) throw error;

    // 隱藏邏輯：後台隱藏的願望只有本人自己看得到，其他人完全看不到
    // （連「存在過」都不能從 API 回應推測出來）。
    const visible = ((rows as WishRow[] | null) || []).filter((row) => !row.hidden || row.line_user_id === viewerId);

    const { data: likeRows } = await supabase
      .from("community_wish_likes")
      .select("wish_id, line_user_id")
      .in("wish_id", visible.map((row) => row.id));
    const likeCountByWish = new Map<string, number>();
    const likedByViewer = new Set<string>();
    ((likeRows as { wish_id: string; line_user_id: string }[] | null) || []).forEach((row) => {
      likeCountByWish.set(row.wish_id, (likeCountByWish.get(row.wish_id) || 0) + 1);
      if (row.line_user_id === viewerId) likedByViewer.add(row.wish_id);
    });

    const bindings = await getLineUserBindingLabelsBatch(visible.map((row) => row.line_user_id));

    const sorted = [...visible].sort((a, b) => {
      if (sort === "likes") {
        const diff = (likeCountByWish.get(b.id) || 0) - (likeCountByWish.get(a.id) || 0);
        if (diff !== 0) return diff;
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

    const start = (page - 1) * PAGE_SIZE;
    const pageRows = sorted.slice(start, start + PAGE_SIZE);

    const wishes = pageRows.map((row) => ({
      id: row.id,
      content: row.content,
      imageUrl: row.image_url,
      isMine: row.line_user_id === viewerId,
      isHidden: row.hidden,
      likeCount: likeCountByWish.get(row.id) || 0,
      likedByMe: likedByViewer.has(row.id),
      wisherName: wisherDisplayName(bindings.get(row.line_user_id)),
    }));

    return NextResponse.json({
      ok: true,
      session: { id: session.id, name: session.name },
      wishes,
      hasMore: start + PAGE_SIZE < sorted.length,
      myDisplayName: wisherDisplayName(bindings.get(viewerId)),
    });
  } catch {
    return NextResponse.json({ ok: false, error: "許願池讀取失敗，請稍後再試。" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let body: { token?: unknown; content?: unknown; imageUrl?: unknown; imagePublicId?: unknown };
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

  const rate = await checkRateLimit("live_wish_submit", clientIpKey(request), 10, 600);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "許願太頻繁了，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  const content = typeof body.content === "string" ? body.content.trim() : "";
  if (!content) return NextResponse.json({ ok: false, error: "請輸入願望內容。" }, { status: 400 });
  if (content.length > MAX_CONTENT_LENGTH) {
    return NextResponse.json({ ok: false, error: `願望內容請在 ${MAX_CONTENT_LENGTH} 字以內。` }, { status: 400 });
  }
  const imageUrl = typeof body.imageUrl === "string" && body.imageUrl.startsWith("https://res.cloudinary.com/") ? body.imageUrl : null;
  const imagePublicId = imageUrl && typeof body.imagePublicId === "string" ? body.imagePublicId : null;

  try {
    const supabase = createSupabaseServiceClient();

    // 伺服器端是權威判斷，不能只信任「頁面當初載入時有場次」——客人填
    // 願望內容這段時間，場次狀態可能已經變化（例如下一場也還沒排好）。
    // 使用者明確決定：沒有任何場次（既沒連線中也沒即將到來）時整個擋
    // 住，不接受任何 fallback。
    const session = await resolveWishSession(supabase);
    if (!session) {
      return NextResponse.json({ ok: false, error: "目前沒有開放許願的連線。" }, { status: 409 });
    }

    const { data, error } = await supabase
      .from("community_wishes")
      .insert({
        line_user_id: payload.lineUserId,
        session_id: session.id,
        content,
        image_url: imageUrl,
        image_public_id: imagePublicId,
      })
      .select("id, created_at")
      .single();
    if (error) throw error;

    const binding = await getLineUserBindingLabelsBatch([payload.lineUserId]);
    return NextResponse.json({
      ok: true,
      wish: {
        id: (data as { id: string }).id,
        content,
        imageUrl,
        isMine: true,
        isHidden: false,
        likeCount: 0,
        likedByMe: false,
        wisherName: wisherDisplayName(binding.get(payload.lineUserId)),
      },
    });
  } catch {
    return NextResponse.json({ ok: false, error: "送出失敗，請稍後再試。" }, { status: 500 });
  }
}
