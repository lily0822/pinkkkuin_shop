import { NextRequest, NextResponse } from "next/server";
import {
  backendAuthJsonError,
  getBackendRuntime,
  isBackendSessionValid,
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
  return null;
}

// 「清空舊單」確認視窗打開當下即時算的筆數——故意不是從前端已經載入的
// preorderLegacyData 數組算，資料庫才是當下真正的筆數依據。純讀取，
// 不會動到任何資料。
export async function GET(request: NextRequest) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_legacy_clear_preview", 60);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase.rpc("preorder_legacy_clear_preview");
    if (error) throw error;
    const result = (data || {}) as { customerCount?: number; orderCount?: number; seriesCount?: number };
    return NextResponse.json({
      ok: true,
      customerCount: result.customerCount || 0,
      orderCount: result.orderCount || 0,
      seriesCount: result.seriesCount || 0,
    });
  } catch (error) {
    console.error("backend preorder-legacy clear preview failed", error);
    return NextResponse.json({ ok: false, error: "讀取失敗，請稍後再試。" }, { status: 500 });
  }
}
