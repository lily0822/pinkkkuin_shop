import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { createLivestreamMagicLink, verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { buildLiveLiffUrl } from "@/lib/line/liff-url";
import { getLineUserBindingLabel, getLineUserBindingLabelsBatch } from "@/lib/line/live-bindings";
import { resolveCurrentOrUpcomingSession } from "@/lib/line/livestream-sessions";
import { getLivestreamKeywordSettings } from "@/lib/line/livestream-keywords";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_CONTENT_LENGTH = 20;
const MAX_ITEMS_PER_SUBMIT = 5;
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
  created_at: string;
};

// 許願現在一定要先綁定社群帳號才能送出（使用者這輪新規格），所以
// 「沒有綁定」只會發生在「當時綁定過、後來被解除綁定」這種情況，不是
// 「本來就沒綁定也能匿名許願」——顯示文字改成固定的「已解除綁定」，
// 不再是「匿名」。
function wisherDisplayName(binding: { type: "nickname" | "ig"; value: string } | undefined): string {
  return binding?.value?.trim() || "已解除綁定";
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

    // 標題列右邊要顯示這位客人目前的社群暱稱（沒有綁定顯示「未綁定」），
    // 而且「我要許願」按鈕點下去要先判斷有沒有綁定——沒有綁定的話前端
    // 要先顯示「請先綁定社群帳號」，所以這裡順便把「前往綁定」要用的
        // 連結算好回傳，不用前端另外呼叫一支 API 才能拿到。綁定頁 token
    // purpose 是 "bind"，跟許願頁自己的 "wish" token 是分開的兩個簽章連結
    // ——綁定完成後靠 next=wish + wishToken 參數導回許願頁（見
    // live-bind-form.tsx），不是重複使用同一個 token。
    const myBinding = await getLineUserBindingLabel(viewerId);
    const bindToken = createLivestreamMagicLink(viewerId, "bind");
    const bindUrl = buildLiveLiffUrl("bind", bindToken, { next: "wish", wishToken: token });

    // 客人端只看得到「這一場」的願望——當下連線中的場次，沒有連線中就是
    // 最近一個即將到來的場次；兩者都沒有就整個沒有場次可看，回傳空池子
    // 讓前端顯示「目前沒有開放許願的連線」，不是回錯誤（這不是失敗，是
    // 正常的業務狀態）。這支跟 POST 寫入願望用同一套 resolveCurrentOrUpcomingSession，
    // 不會兩邊各自判斷、結果對不起來。
    const session = await resolveCurrentOrUpcomingSession(supabase);
    if (!session) {
      return NextResponse.json({
        ok: true,
        session: null,
        wishes: [],
        hasMore: false,
        myBindingName: myBinding?.value?.trim() || null,
        bindUrl,
      });
    }

    const { data: rows, error } = await supabase
      .from("community_wishes")
      .select("id, line_user_id, content, image_url, image_public_id, status, created_at")
      .eq("session_id", session.id)
      .order("created_at", { ascending: false })
      .limit(FETCH_LIMIT);
    if (error) throw error;

    // 「隱藏」功能已經拿掉——客人端許願池全部願望都公開顯示，只有後台
    // 按刪除才會真正消失，這裡不再過濾任何東西。
    const visible = (rows as WishRow[] | null) || [];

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
      likeCount: likeCountByWish.get(row.id) || 0,
      likedByMe: likedByViewer.has(row.id),
      wisherName: wisherDisplayName(bindings.get(row.line_user_id)),
    }));

    return NextResponse.json({
      ok: true,
      session: { id: session.id, name: session.name },
      wishes,
      hasMore: start + PAGE_SIZE < sorted.length,
      myBindingName: myBinding?.value?.trim() || null,
      bindUrl,
    });
  } catch {
    return NextResponse.json({ ok: false, error: "許願池讀取失敗，請稍後再試。" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let body: { token?: unknown; items?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  const token = typeof body?.token === "string" ? body.token : "";
  const payload = verifyLivestreamMagicLink(token, "wish");
  if (!payload) {
    return NextResponse.json({ ok: false, error: "連結已過期，請回到 LINE 重新輸入「許願」。" }, { status: 401 });
  }

  // 伺服器端權威判斷許願關鍵字組有沒有被後台停用——不能只靠「LINE 卡片
  // 沒有入口」這種擋法，網址/token 直接打開頁面照樣要擋。wish 這組
  // 預設就是停用（見 DEFAULT_LIVESTREAM_KEYWORD_ENABLED），管理員要手動
  // 在後台開啟才會真的放行送出願望。
  const { enabled } = await getLivestreamKeywordSettings();
  if (!enabled.wish) {
    return NextResponse.json({ ok: false, error: "許願功能目前未開放。" }, { status: 403 });
  }

  const rate = await checkRateLimit("live_wish_submit", clientIpKey(request), 10, 600);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "許願太頻繁了，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  // 一次送出可以是多個願望（每一列最後是一則獨立的願望記錄），但一定
  // 要先綁定才能許願——前端已經會先擋，這裡是伺服器端權威判斷，不能只
  // 信任前端：未綁定一律拒絕，不寫入任何一筆。
  const myBinding = await getLineUserBindingLabel(payload.lineUserId);
  if (!myBinding) {
    return NextResponse.json({ ok: false, error: "請先綁定社群帳號才能許願。" }, { status: 403 });
  }

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (!rawItems.length) {
    return NextResponse.json({ ok: false, error: "請至少填寫一個願望或選擇一張圖片。" }, { status: 400 });
  }
  if (rawItems.length > MAX_ITEMS_PER_SUBMIT) {
    return NextResponse.json({ ok: false, error: `一次最多只能許 ${MAX_ITEMS_PER_SUBMIT} 個願望。` }, { status: 400 });
  }

  const items: { content: string; imageUrl: string | null; imagePublicId: string | null }[] = [];
  for (const raw of rawItems) {
    const item = raw as { content?: unknown; imageUrl?: unknown; imagePublicId?: unknown } | null;
    const content = typeof item?.content === "string" ? item.content.trim() : "";
    if (content.length > MAX_CONTENT_LENGTH) {
      return NextResponse.json({ ok: false, error: `每個願望請在 ${MAX_CONTENT_LENGTH} 字以內。` }, { status: 400 });
    }
    const imageUrl = typeof item?.imageUrl === "string" && item.imageUrl.startsWith("https://res.cloudinary.com/") ? item.imageUrl : null;
    if (!content && !imageUrl) {
      return NextResponse.json({ ok: false, error: "每個願望至少需要文字或圖片。" }, { status: 400 });
    }
    const imagePublicId = imageUrl && typeof item?.imagePublicId === "string" ? item.imagePublicId : null;
    items.push({ content, imageUrl, imagePublicId });
  }

  try {
    const supabase = createSupabaseServiceClient();

    // 伺服器端是權威判斷，不能只信任「頁面當初載入時有場次」——客人填
    // 願望內容這段時間，場次狀態可能已經變化（例如下一場也還沒排好）。
    // 使用者明確決定：沒有任何場次（既沒連線中也沒即將到來）時整個擋
    // 住，不接受任何 fallback。
    const session = await resolveCurrentOrUpcomingSession(supabase);
    if (!session) {
      return NextResponse.json({ ok: false, error: "目前沒有開放許願的連線。" }, { status: 409 });
    }

    const { data, error } = await supabase
      .from("community_wishes")
      .insert(
        items.map((item) => ({
          line_user_id: payload.lineUserId,
          session_id: session.id,
          content: item.content,
          image_url: item.imageUrl,
          image_public_id: item.imagePublicId,
        })),
      )
      .select("id, content, image_url");
    if (error) throw error;

    const createdRows = (data as { id: string; content: string; image_url: string | null }[] | null) || [];
    const wisherName = wisherDisplayName(myBinding);
    const wishes = createdRows.map((row) => ({
      id: row.id,
      content: row.content,
      imageUrl: row.image_url,
      isMine: true,
      likeCount: 0,
      likedByMe: false,
      wisherName,
    }));

    return NextResponse.json({ ok: true, wishes });
  } catch {
    return NextResponse.json({ ok: false, error: "送出失敗，請稍後再試。" }, { status: 500 });
  }
}
