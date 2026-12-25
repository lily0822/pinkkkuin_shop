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

type LegacyRow = {
  sheetRow?: unknown;
  series?: unknown;
  customer?: unknown;
  product?: unknown;
  quantity?: unknown;
  unitPrice?: unknown;
  purchaseStatus?: unknown;
  note?: unknown;
};
type LegacyGroup = { customer?: unknown; series?: unknown; remit?: unknown; payable?: unknown };

// 「匯入舊單」彈窗第二步（預覽）：數字要真的從上傳的檔案＋資料庫算
// （已匯入過的列另外標出來），不是隨便顯示一組固定的假數字。這支路由
// 完全不寫資料庫，純粹讀取 preorder_legacy_import_rows 比對 sheetRow。
export async function POST(request: NextRequest) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_legacy_preview", 20);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  let body: { rows?: unknown; groups?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "檔案格式不正確，請重新選擇 .json 檔。" }, { status: 400 });
  }

  const rows = Array.isArray(body.rows) ? (body.rows as LegacyRow[]) : null;
  const groups = Array.isArray(body.groups) ? (body.groups as LegacyGroup[]) : null;
  if (!rows || !groups || !rows.length || !groups.length) {
    return NextResponse.json({ ok: false, error: "檔案內容不正確，請確認是「舊預購訂單整理工具」匯出的 JSON。" }, { status: 400 });
  }

  try {
    const sheetRows = rows.map((row) => Number(row.sheetRow)).filter((value) => Number.isInteger(value));
    const supabase = createSupabaseServiceClient();
    let alreadyImported = 0;
    if (sheetRows.length) {
      const { data, error } = await supabase.from("preorder_legacy_import_rows").select("sheet_row").in("sheet_row", sheetRows);
      if (error) throw error;
      alreadyImported = (data || []).length;
    }

    const customers = new Set<string>();
    const series = new Set<string>();
    const statusCounts: Record<string, number> = { pending: 0, confirmed: 0, arrived: 0, unavailable: 0 };
    for (const row of rows) {
      if (typeof row.customer === "string" && row.customer.trim()) customers.add(row.customer.trim());
      if (typeof row.series === "string" && row.series.trim()) series.add(row.series.trim());
      const status = typeof row.purchaseStatus === "string" ? row.purchaseStatus : "pending";
      if (status in statusCounts) statusCounts[status] += 1;
    }

    let paidGroups = 0;
    let paidAmount = 0;
    let unpaidGroups = 0;
    let unpaidAmount = 0;
    let cancelledGroups = 0;
    let codGroups = 0;
    for (const group of groups) {
      const payable = Number(group.payable) || 0;
      if (group.remit === "paid") {
        paidGroups += 1;
        paidAmount += payable;
      } else if (group.remit === "unpaid") {
        unpaidGroups += 1;
        unpaidAmount += payable;
      } else if (group.remit === "cancelled") {
        cancelledGroups += 1;
      } else if (group.remit === "cod") {
        codGroups += 1;
      }
    }

    return NextResponse.json({
      ok: true,
      totalRows: rows.length,
      totalCustomers: customers.size,
      totalSeries: series.size,
      totalGroups: groups.length,
      paidGroups,
      paidAmount,
      unpaidGroups,
      unpaidAmount,
      cancelledGroups,
      codGroups,
      alreadyImportedRows: alreadyImported,
      statusCounts,
    });
  } catch (error) {
    console.error("backend preorder-legacy import preview failed", error);
    return NextResponse.json({ ok: false, error: "預覽失敗，請稍後再試。" }, { status: 500 });
  }
}
