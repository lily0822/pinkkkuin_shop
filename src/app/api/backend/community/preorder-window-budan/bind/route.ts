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

async function guardBackendRequest(request: NextRequest, mutation = false) {
  if (getBackendRuntime() === "unknown") {
    return new NextResponse("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  if (!shouldRequireBackendAuth()) return null;
  if (!(await isBackendSessionValid(request))) return backendAuthJsonError();
  if (mutation && !isSameOriginMutation(request)) return backendAuthJsonError("請從後台頁面操作。", 403);
  return null;
}

// 「匯款」頁「沒連LINE」客人卡片上的「綁定LINE」：把這個補單時打的客人
// 名字，底下所有還沒綁 user_id 的預購訂單，一次接到挑選的會員身上——
// 綁定後這個客人在自己的 LINE 預購視窗就看得到、也能匯款這些訂單了。
export async function POST(request: NextRequest) {
  const guard = await guardBackendRequest(request, true);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_window_budan_bind", 30);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  let body: { customerName?: unknown; userId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  const customerName = typeof body.customerName === "string" ? body.customerName.trim() : "";
  const userId = typeof body.userId === "string" ? body.userId : "";
  if (!customerName || !userId) {
    return NextResponse.json({ ok: false, error: "請從下拉選單點一個會員。" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase.rpc("bind_preorder_budan_customer", { p_customer_name: customerName, p_user_id: userId });
    if (error) {
      console.error("bind_preorder_budan_customer RPC failed:", error.code, error.message);
      if (error.message?.includes("no_matching_orders")) {
        return NextResponse.json({ ok: false, error: "找不到這個客人還沒綁定的訂單，請重新整理頁面確認。" }, { status: 409 });
      }
      return NextResponse.json({ ok: false, error: "綁定失敗，請重新整理頁面後再試。" }, { status: 400 });
    }
    return NextResponse.json({ ok: true, count: (data as { count?: number } | null)?.count || 0 });
  } catch (error) {
    console.error("backend preorder-window-budan bind failed", error);
    return NextResponse.json({ ok: false, error: "綁定失敗，請稍後再試。" }, { status: 500 });
  }
}
