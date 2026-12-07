import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import {
  backendAuthJsonError,
  getBackendRuntime,
  isBackendSessionValid,
  isSameOriginMutation,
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
  if (!isSameOriginMutation(request)) return backendAuthJsonError("請從後台頁面操作。", 403);
  return null;
}

type SessionRow = {
  id: string;
  name: string;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
  last_activated_at: string | null;
};

function toSessionJson(session: SessionRow) {
  return {
    id: session.id,
    name: session.name,
    starts_at: session.starts_at,
    ends_at: session.ends_at,
    isActive: session.is_active,
    lastActivatedAt: session.last_activated_at,
  };
}

// 開啟某一場（呼叫 set_active_livestream_session：同一個交易內先把其他
// 場次設 false 再把這場設 true，資料庫 partial unique index 是最後一道
// 防線）／關閉指定場次（deactivate_livestream_session）。回傳目前「所有
// 場次」的 is_active 狀態，讓後台畫面一次更新整張表，不用再多打一次
// GET /livestream-sessions。
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_community_livestream_sessions_active", 30);
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, error: "操作太頻繁，請稍後再試。" },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  const { id } = await context.params;

  let body: { active?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  if (typeof body.active !== "boolean") {
    return NextResponse.json({ ok: false, error: "請指定開啟或關閉。" }, { status: 400 });
  }

  const supabase = createSupabaseServiceClient();

  const { error: rpcError } = await supabase.rpc(
    body.active ? "set_active_livestream_session" : "deactivate_livestream_session",
    { p_session_id: id },
  );
  if (rpcError) {
    const message = /找不到這個連線場次/.test(rpcError.message || "")
      ? "找不到這個連線場次，請重新整理後再試。"
      : "操作失敗，請稍後再試。";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("community_livestream_sessions")
    .select("id, name, starts_at, ends_at, is_active, last_activated_at")
    .order("starts_at", { ascending: false });
  if (error) {
    return NextResponse.json({ ok: false, error: "操作已完成，但場次列表讀取失敗，請重新整理。" }, { status: 500 });
  }

  const sessions = ((data as SessionRow[] | null) || []).map(toSessionJson);
  return NextResponse.json({ ok: true, sessions });
}
