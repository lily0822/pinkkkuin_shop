import { NextRequest, NextResponse } from "next/server";
import { officeGuard } from "@/lib/office/guard";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

// 📦 箱箱 填集運單的工作紀錄（辦公室下方的工作框用）。
// 只存訂單編號、來源、包裹數、件數、各結果的數量和時間；不存截圖、單號、商品明細。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TABLE = "office_fill_jobs";
const COLUMNS = "id,order_nos,source,parcels,items,try_only,status,success,tried,skipped,notfound,failed,finished_at,created_at,updated_at";
const SOURCES = new Set(["吉伊卡哇注文頁", "樂天注文詳細頁", "廠商條碼表", "範本表格", ""]);
const STATUSES = new Set(["running", "stopped", "waiting", "done"]);

type JobRow = {
  id: string; order_nos: string[]; source: string; parcels: number; items: number; try_only: boolean; status: string;
  success: number; tried: number; skipped: number; notfound: number; failed: number;
  finished_at: string | null; created_at: string; updated_at: string;
};

function fail(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

const count = (value: unknown, max = 999) => Math.max(0, Math.min(max, Math.floor(Number(value) || 0)));

function view(row: JobRow) {
  return {
    id: row.id, orderNos: row.order_nos, source: row.source, parcels: row.parcels, items: row.items, tryOnly: row.try_only, status: row.status,
    success: row.success, tried: row.tried, skipped: row.skipped, notfound: row.notfound, failed: row.failed,
    finishedAt: row.finished_at, createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

function counts(body: Record<string, unknown>) {
  return { success: count(body.success), tried: count(body.tried), skipped: count(body.skipped), notfound: count(body.notfound), failed: count(body.failed) };
}

export async function GET(request: NextRequest) {
  const blocked = await officeGuard(request, { mutation: false });
  if (blocked) return blocked;
  const { data, error } = await createSupabaseServiceClient().from(TABLE).select(COLUMNS).order("created_at", { ascending: false }).limit(40);
  if (error) return fail("箱箱的工作紀錄讀不到。請確認這個環境的資料庫已套用 office_fill_jobs migration。", 502);
  return NextResponse.json({ ok: true, jobs: (data as JobRow[]).map(view) });
}

export async function POST(request: NextRequest) {
  const blocked = await officeGuard(request);
  if (blocked) return blocked;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return fail("資料格式不對。");
  const db = createSupabaseServiceClient();
  if (body.action === "start") {
    const orderNos = [...new Set((Array.isArray(body.orderNos) ? body.orderNos : [])
      .filter((value): value is string => typeof value === "string" && /^[A-Za-z0-9-]{3,40}$/.test(value)))].slice(0, 10);
    const source = typeof body.source === "string" && SOURCES.has(body.source) ? body.source : "";
    const { data, error } = await db.from(TABLE).insert({
      order_nos: orderNos, source, parcels: count(body.parcels), items: count(body.items, 9999), try_only: body.tryOnly !== false, status: "running",
    }).select(COLUMNS).single<JobRow>();
    if (error) return fail("工作紀錄存不進去（不影響填寫）。", 502);
    return NextResponse.json({ ok: true, job: view(data) });
  }
  if (body.action === "update") {
    const id = typeof body.id === "string" && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : "";
    const status = typeof body.status === "string" && STATUSES.has(body.status) ? body.status : "";
    if (!id || !status) return fail("資料格式不對。");
    const { data, error } = await db.from(TABLE).update({
      status, ...counts(body), finished_at: status === "done" ? new Date().toISOString() : null,
    }).eq("id", id).select(COLUMNS).maybeSingle<JobRow>();
    if (error || !data) return fail("工作紀錄更新不了（不影響填寫）。", 502);
    return NextResponse.json({ ok: true, job: view(data) });
  }
  return fail("不支援的操作。");
}
