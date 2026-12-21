import { NextRequest, NextResponse } from "next/server";
import { officeGuard } from "@/lib/office/guard";
import { addMemory, deleteMemory, isScope, listMemories, updateMemory } from "@/lib/office/memory-store";

// 企鵝的記憶：看、新增、改、刪（工作設定視窗和聊天裡的確認卡都用這支）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID = /^[0-9a-f-]{36}$/i;

function fail(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function GET(request: NextRequest) {
  const blocked = await officeGuard(request, { mutation: false });
  if (blocked) return blocked;
  try {
    return NextResponse.json({ ok: true, memories: (await listMemories()).map((row) => ({ id: row.id, scope: row.scope, text: row.text, createdAt: row.created_at })) });
  } catch {
    return fail("記憶暫時讀不到。請確認這個環境的資料庫已套用 office_memories migration（202612210001）。", 502);
  }
}

export async function POST(request: NextRequest) {
  const blocked = await officeGuard(request);
  if (blocked) return blocked;
  const body = await request.json().catch(() => null) as { action?: unknown; scope?: unknown; text?: unknown; id?: unknown; scopes?: unknown } | null;
  try {
    if (body?.action === "add") {
      // 「三隻都記」＝記成共用的一筆
      if (!isScope(body.scope)) return fail("不知道要記在哪裡。");
      return NextResponse.json({ ok: true, memory: await addMemory(body.scope, String(body.text ?? "")) });
    }
    if (body?.action === "update") {
      if (typeof body.id !== "string" || !ID.test(body.id)) return fail("找不到這則記憶。");
      const row = await updateMemory(body.id, String(body.text ?? ""));
      return row ? NextResponse.json({ ok: true, memory: row }) : fail("找不到這則記憶。", 404);
    }
    if (body?.action === "delete") {
      const ids = (Array.isArray(body.id) ? body.id : [body.id]).filter((value): value is string => typeof value === "string" && ID.test(value)).slice(0, 20);
      if (!ids.length) return fail("找不到這則記憶。");
      for (const id of ids) await deleteMemory(id);
      return NextResponse.json({ ok: true });
    }
    return fail("不支援的操作。");
  } catch (error) {
    return fail(error instanceof Error && error.message.includes("空的") ? error.message : "記憶沒有存好，請稍後再試。", 502);
  }
}
