import { NextRequest, NextResponse } from "next/server";
import { officeGuard } from "@/lib/office/guard";
import { backendRateLimit } from "@/lib/backend-security";
import { listSeriesOptions, summarizeSeries } from "@/lib/office/preorder-summary";

// 📦 箱箱「預購訂單統整」：只讀。GET＝預購系列清單；POST { seriesIds }＝統整結果。
// 這是給她看的畫面，不經過 AI，客人資料不送進 AI。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function fail(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function GET(request: NextRequest) {
  const blocked = await officeGuard(request, { mutation: false });
  if (blocked) return blocked;
  try {
    return NextResponse.json({ ok: true, series: await listSeriesOptions() });
  } catch (error) {
    console.error("office orders-summary series failed", error instanceof Error ? error.message : "unknown");
    return fail("預購系列暫時讀不到。", 500);
  }
}

export async function POST(request: NextRequest) {
  const blocked = await officeGuard(request);
  if (blocked) return blocked;
  const rate = await backendRateLimit(request, "office_orders_summary", 30);
  if (!rate.ok) return fail("操作太頻繁，請稍後再試。", 429);
  const body = await request.json().catch(() => null) as { seriesIds?: unknown } | null;
  const seriesIds = [...new Set((Array.isArray(body?.seriesIds) ? body.seriesIds : []).filter((id): id is string => typeof id === "string" && UUID.test(id)))].slice(0, 20);
  if (!seriesIds.length) return fail("請至少勾一個預購系列。", 400);
  try {
    return NextResponse.json({ ok: true, ...(await summarizeSeries(seriesIds)) });
  } catch (error) {
    console.error("office orders-summary failed", error instanceof Error ? error.message : "unknown");
    return fail("訂單統整暫時讀不到，請稍後再試。", 500);
  }
}
