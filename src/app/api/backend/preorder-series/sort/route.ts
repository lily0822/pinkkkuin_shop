import { NextRequest, NextResponse } from "next/server";
import { backendAuthJsonError, getBackendRuntime, isBackendSessionValid, isSameOriginMutation, shouldRequireBackendAuth } from "@/lib/backend-auth";
import { backendRateLimit } from "@/lib/backend-security";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  if (getBackendRuntime() === "unknown") return new NextResponse("Not found", { status: 404 });
  if (shouldRequireBackendAuth() && !(await isBackendSessionValid(request))) return backendAuthJsonError();
  if (!isSameOriginMutation(request)) return backendAuthJsonError("請從後台頁面操作。", 403);

  const rate = await backendRateLimit(request, "backend_preorder_catalog_sort", 40);
  if (!rate.ok) return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, {
    status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) },
  });

  const body = await request.json().catch(() => null);
  const seriesId: unknown = body?.seriesId;
  const rows: unknown = body?.rows;
  if (!(seriesId === null || (typeof seriesId === "string" && UUID.test(seriesId))) ||
    !Array.isArray(rows) || !rows.length || rows.length > 2000) {
    return NextResponse.json({ ok: false, error: "排序資料不完整。" }, { status: 400 });
  }

  const parsed: { id: string; position: number }[] = [];
  const ids = new Set<string>();
  for (const row of rows) {
    if (typeof row?.id !== "string" || !UUID.test(row.id) || ids.has(row.id.toLowerCase()) ||
      !Number.isInteger(row.position) || row.position < 0 || row.position > 2_147_483_647) {
      return NextResponse.json({ ok: false, error: "請輸入有效的非負整數排序。" }, { status: 400 });
    }
    ids.add(row.id.toLowerCase());
    parsed.push({ id: row.id, position: row.position });
  }

  const supabase = createSupabaseServiceClient();
  const { error } = await supabase.rpc("set_preorder_catalog_sort", { p_series_id: seriesId, p_rows: parsed });
  if (error?.code === "P0001") return NextResponse.json({ ok: false, error: "系列或商品已變更，請重新整理後再排序。" }, { status: 409 });
  if (error?.code === "PGRST202") return NextResponse.json({ ok: false, error: "請先在此環境套用預購排序的資料庫更新。" }, { status: 503 });
  if (error) return NextResponse.json({ ok: false, error: "排序儲存失敗，請稍後再試。" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
