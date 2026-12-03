import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import {
  backendAuthJsonError,
  getBackendRuntime,
  isBackendSessionValid,
  shouldRequireBackendAuth,
} from "@/lib/backend-auth";
import { backendRateLimit } from "@/lib/backend-security";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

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

type IdentityRow = { line_user_id: string; binding_value: string | null; line_display_name: string | null };

// 這份「許願名單」只給後台用——跟公開 API（/api/live/wish）徹底分開
// 維護，絕對不能讓客人端拿到任何人的 line_user_id/暱稱以外個資的規則
// 不受影響：這支路由本身就要求後台登入驗證，客人端完全碰不到。
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_community_wishes_likers", 60);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  const { id } = await params;

  try {
    const supabase = createSupabaseServiceClient();

    // 理論上客人不能對自己的願望按「我也要」（/api/live/wish/[id]/like
    // 已經擋過），這裡後端保險再濾一次，不信任 community_wish_likes
    // 裡一定沒有混進許願者本人。
    const { data: wishRow, error: wishError } = await supabase
      .from("community_wishes")
      .select("line_user_id")
      .eq("id", id)
      .maybeSingle();
    if (wishError) throw wishError;
    const wisherId = (wishRow as { line_user_id: string } | null)?.line_user_id || null;

    const { data: likeRows, error: likeError } = await supabase
      .from("community_wish_likes")
      .select("line_user_id, created_at")
      .eq("wish_id", id)
      .order("created_at", { ascending: true });
    if (likeError) throw likeError;

    const likers = ((likeRows as { line_user_id: string; created_at: string }[] | null) || []).filter(
      (row) => row.line_user_id !== wisherId,
    );

    const userIds = [...new Set(likers.map((row) => row.line_user_id))];
    let identityById = new Map<string, IdentityRow>();
    if (userIds.length) {
      const { data: identities, error: identityError } = await supabase
        .from("community_line_identities")
        .select("line_user_id, binding_value, line_display_name")
        .in("line_user_id", userIds);
      if (identityError) throw identityError;
      identityById = new Map(((identities as IdentityRow[] | null) || []).map((row) => [row.line_user_id, row]));
    }

    const result = likers.map((row) => {
      const identity = identityById.get(row.line_user_id);
      return {
        nickname: identity?.binding_value?.trim() || "已解除綁定",
        lineName: identity?.line_display_name?.trim() || "未知",
      };
    });

    return NextResponse.json({ ok: true, likers: result });
  } catch {
    return NextResponse.json({ ok: false, error: "名單讀取失敗，請稍後再試。" }, { status: 500 });
  }
}
