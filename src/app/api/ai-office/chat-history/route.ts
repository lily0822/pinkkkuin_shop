import { NextRequest, NextResponse } from "next/server";
import { officeGuard } from "@/lib/office/guard";
import { addChatMessage, clearChat, listChat, trimChat, type ChatStation } from "@/lib/office/chat-store";

// AI 辦公室聊天紀錄：三隻企鵝各一條，存資料庫（換電腦、關網頁都還在）。
// 寫入前一律遮掉客人電話／地址／Email，太長的貼文只留摘要（lib/office/chat-store.ts）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATIONS = new Set(["strawberry", "glasses", "matcha"]);

function fail(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function GET(request: NextRequest) {
  const blocked = await officeGuard(request, { mutation: false });
  if (blocked) return blocked;
  const url = new URL(request.url);
  const station = url.searchParams.get("station") ?? "";
  if (!STATIONS.has(station)) return fail("請指定企鵝。");
  try {
    const after = Number(url.searchParams.get("after")) || 0;
    const rows = await listChat(station as ChatStation, { after: after || undefined, limit: 300 });
    return NextResponse.json({ ok: true, messages: rows.map((row) => ({ id: row.id, cid: row.cid, role: row.role, text: row.text, data: row.data, createdAt: row.created_at })) });
  } catch {
    return fail("聊天紀錄暫時讀不到。請確認這個環境的資料庫已套用 office_chat_messages migration（202612210001）。", 502);
  }
}

export async function POST(request: NextRequest) {
  const blocked = await officeGuard(request);
  if (blocked) return blocked;
  const body = await request.json().catch(() => null) as { station?: unknown; messages?: unknown } | null;
  const station = typeof body?.station === "string" ? body.station : "";
  if (!STATIONS.has(station) || !Array.isArray(body?.messages)) return fail("資料格式不對。");
  try {
    for (const raw of body.messages.slice(0, 40)) {
      const item = (raw ?? {}) as Record<string, unknown>;
      const cid = typeof item.cid === "string" && /^[A-Za-z0-9-]{8,64}$/.test(item.cid) ? item.cid : "";
      const role = item.role === "user" || item.role === "assistant" ? item.role : null;
      if (!cid || !role) continue;
      const data = item.data && typeof item.data === "object" && !Array.isArray(item.data) ? item.data as Record<string, unknown> : {};
      await addChatMessage(station as ChatStation, role, typeof item.text === "string" ? item.text : "", data, cid);
    }
    void trimChat(station as ChatStation).catch(() => undefined);
    return NextResponse.json({ ok: true });
  } catch {
    return fail("聊天紀錄存不進去。", 502);
  }
}

export async function DELETE(request: NextRequest) {
  const blocked = await officeGuard(request);
  if (blocked) return blocked;
  const body = await request.json().catch(() => null) as { station?: unknown } | null;
  const station = typeof body?.station === "string" ? body.station : "";
  if (!STATIONS.has(station)) return fail("請指定企鵝。");
  try {
    await clearChat(station as ChatStation);
    return NextResponse.json({ ok: true });
  } catch {
    return fail("沒有清掉，請再試一次。", 502);
  }
}
