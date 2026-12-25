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

// 「匯入舊單」彈窗第三步（確認匯入）：整批丟給 import_preorder_legacy_
// batch() 一次處理完——這支 RPC 自己用 sheetRow 當匯入鍵做到可以重複
// 執行、每組（customer+series）各自失敗互不影響，這裡只負責傳參數跟
// 把結果（成功幾組/幾列、略過幾組、失敗清單）原樣交回前端顯示。不會發
// 任何 LINE 推播——整支 RPC 本身也沒有呼叫任何通知相關的函式。
export async function POST(request: NextRequest) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_legacy_import", 10);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  let body: { rows?: unknown; groups?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "檔案格式不正確，請重新選擇 .json 檔。" }, { status: 400 });
  }

  const rows = Array.isArray(body.rows) ? body.rows : null;
  const groups = Array.isArray(body.groups) ? body.groups : null;
  if (!rows || !groups || !rows.length || !groups.length) {
    return NextResponse.json({ ok: false, error: "檔案內容不正確，請確認是「舊預購訂單整理工具」匯出的 JSON。" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase.rpc("import_preorder_legacy_batch", { p_rows: rows, p_groups: groups });
    if (error) throw error;
    const result = (data || {}) as { importedGroups?: number; skippedGroups?: number; importedRows?: number; failures?: unknown[] };
    return NextResponse.json({
      ok: true,
      importedGroups: result.importedGroups || 0,
      skippedGroups: result.skippedGroups || 0,
      importedRows: result.importedRows || 0,
      failures: result.failures || [],
    });
  } catch (error) {
    console.error("backend preorder-legacy import confirm failed", error);
    return NextResponse.json({ ok: false, error: "匯入失敗，請稍後再試。" }, { status: 500 });
  }
}
