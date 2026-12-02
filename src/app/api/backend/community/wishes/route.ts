import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import {
  backendAuthJsonError,
  getBackendRuntime,
  isBackendSessionValid,
  shouldRequireBackendAuth,
} from "@/lib/backend-auth";
import { backendRateLimit } from "@/lib/backend-security";
import { getLineUserBindingLabelsBatch } from "@/lib/line/live-bindings";
import { getLineUserProfile } from "@/lib/line/client";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const FETCH_LIMIT = 2000;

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

type WishRow = {
  id: string;
  line_user_id: string;
  session_id: string | null;
  content: string;
  image_url: string | null;
  image_public_id: string | null;
  status: string;
  hidden: boolean;
  admin_note: string | null;
  created_at: string;
  updated_at: string;
};

// 後台列表跟公開 API 完全相反：這裡就是要給管理員看真實身分（LINE
// 顯示名稱／社群暱稱／IG），所以直接回傳 line_user_id 本身＋查好的
// 顯示名稱，不受公開 API 那支「不能回傳這些欄位」的限制——兩支 API
// 服務的對象不同，刻意分開維護。
export async function GET(request: NextRequest) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_community_wishes_list", 60);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") || "").trim().toLocaleLowerCase();
  const status = url.searchParams.get("status") || "";
  // 空字串＝全部場次（不篩選）；"unassigned" 比對 session_id 為 null
  // 的舊資料（場次被刪除後 on delete set null 留下的）——跟匯款紀錄頁
  // 的場次篩選是同一套慣例（sessionIdFilter 空字串＝不篩選）。
  const sessionIdFilter = (url.searchParams.get("sessionId") || "").trim();

  try {
    const supabase = createSupabaseServiceClient();
    const { data: rows, error } = await supabase
      .from("community_wishes")
      .select("id, line_user_id, session_id, content, image_url, image_public_id, status, hidden, admin_note, created_at, updated_at")
      .order("created_at", { ascending: false })
      .limit(FETCH_LIMIT);
    if (error) throw error;

    const wishRows = (rows as WishRow[] | null) || [];
    const userIds = [...new Set(wishRows.map((row) => row.line_user_id))];
    const [bindings, likeRows] = await Promise.all([
      getLineUserBindingLabelsBatch(userIds),
      supabase.from("community_wish_likes").select("wish_id").in("wish_id", wishRows.map((row) => row.id)),
    ]);
    const likeCountByWish = new Map<string, number>();
    ((likeRows.data as { wish_id: string }[] | null) || []).forEach((row) => {
      likeCountByWish.set(row.wish_id, (likeCountByWish.get(row.wish_id) || 0) + 1);
    });

    // LINE 顯示名稱即時查太慢（N 個客人就要 N 次 Profile API）——後台列表
    // 這裡退回跟 live-customer-identity.ts 類似的 fallback 概念，但不用
    // 它那支（那支是單一客人、給客人自己的頁面用，這裡是整批列表），
    // 直接用社群綁定/訂單上存的名稱；真的都沒有才顯示「LINE 使用者」。
    const lineNameCache = new Map<string, string>();
    await Promise.all(
      userIds.map(async (id) => {
        try {
          const profile = await getLineUserProfile(id);
          lineNameCache.set(id, profile?.displayName?.trim() || "LINE 使用者");
        } catch {
          lineNameCache.set(id, "LINE 使用者");
        }
      }),
    );

    let wishes = wishRows.map((row) => {
      const binding = bindings.get(row.line_user_id);
      return {
        id: row.id,
        lineUserId: row.line_user_id,
        sessionId: row.session_id,
        lineDisplayName: lineNameCache.get(row.line_user_id) || "LINE 使用者",
        binding: binding ? { type: binding.type, value: binding.value } : null,
        content: row.content,
        imageUrl: row.image_url,
        status: row.status,
        hidden: row.hidden,
        adminNote: row.admin_note,
        likeCount: likeCountByWish.get(row.id) || 0,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    });

    if (status) wishes = wishes.filter((wish) => wish.status === status);
    if (sessionIdFilter) {
      wishes = wishes.filter((wish) =>
        sessionIdFilter === "unassigned" ? !wish.sessionId : wish.sessionId === sessionIdFilter,
      );
    }
    if (q) {
      wishes = wishes.filter((wish) => {
        const haystack = `${wish.lineDisplayName} ${wish.binding?.value || ""} ${wish.content}`.toLocaleLowerCase();
        return haystack.includes(q);
      });
    }

    return NextResponse.json({ ok: true, wishes });
  } catch {
    return NextResponse.json({ ok: false, error: "許願清單讀取失敗，請稍後再試。" }, { status: 500 });
  }
}
