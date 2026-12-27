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

async function guardBackendRequest(request: NextRequest) {
  if (getBackendRuntime() === "unknown") {
    return new NextResponse("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  if (!shouldRequireBackendAuth()) return null;
  if (!(await isBackendSessionValid(request))) return backendAuthJsonError();
  if (!isSameOriginMutation(request)) return backendAuthJsonError("請從後台頁面操作。", 403);
  return null;
}

// 「清空舊單」真的執行——伺服器端也要求 body 帶 confirm:'清空'，不是只
// 靠前端畫面上的輸入驗證擋（前端已經有「請輸入『清空』」的欄位驗證，
// 這裡是第二道防線，直接呼叫 API 不帶這個欄位要被拒絕）。實際刪除邏輯
// 全部在 clear_preorder_legacy_data() 這支 RPC 裡一個交易完成。
export async function POST(request: NextRequest) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_legacy_clear_confirm", 5);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  let body: { confirm?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的確認資料。" }, { status: 400 });
  }

  if (body.confirm !== "清空") {
    return NextResponse.json({ ok: false, error: "請輸入「清空」確認。" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase.rpc("clear_preorder_legacy_data");
    if (error) throw error;
    const result = (data || {}) as {
      ordersDeleted?: number;
      orderItemsDeleted?: number;
      productsDeleted?: number;
      seriesDeleted?: number;
    };
    return NextResponse.json({
      ok: true,
      ordersDeleted: result.ordersDeleted || 0,
      orderItemsDeleted: result.orderItemsDeleted || 0,
      productsDeleted: result.productsDeleted || 0,
      seriesDeleted: result.seriesDeleted || 0,
    });
  } catch (error) {
    console.error("backend preorder-legacy clear confirm failed", error);
    return NextResponse.json({ ok: false, error: "清空失敗，請稍後再試。" }, { status: 500 });
  }
}
