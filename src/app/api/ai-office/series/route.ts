import { NextRequest, NextResponse } from "next/server";
import { officeGuard } from "@/lib/office/guard";
import { createOfficeSeries, parseSeriesInput, SeriesInputError } from "@/lib/office/series-create";

// 糯糯「新建系列」：她在聊天的確認卡按「建立」才會呼叫（寫入跟後台預購系列同一套，預設不啟用）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const blocked = await officeGuard(request);
  if (blocked) return blocked;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ ok: false, error: "資料格式不對。" }, { status: 400 });
  try {
    const saved = await createOfficeSeries(parseSeriesInput(body));
    return NextResponse.json({ ok: true, series: { id: saved.id, name: saved.name } });
  } catch (error) {
    if (error instanceof SeriesInputError) return NextResponse.json({ ok: false, error: error.message }, { status: 409 });
    console.error("office series create failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ ok: false, error: "系列沒有建立成功，請稍後再試（Google Sheet 或資料庫沒回應時，可能已建立一半，請到後台確認）。" }, { status: 502 });
  }
}
