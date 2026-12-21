import "server-only";

import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { scrubChatText } from "@/lib/office/chat-store";

// 企鵝的記憶（office_memories）：她教過的規則、偏好、做法。scope＝哪隻企鵝自己的，shared＝三隻共用。
// 每次對話帶進 AI；她可以在「工作設定」看、改、刪，也可以說「忘掉 OO」。不存客人個資（寫入前遮掉）。

export type MemoryScope = "strawberry" | "glasses" | "matcha" | "shared";
export type MemoryRow = { id: string; scope: MemoryScope; text: string; created_at: string };

const SCOPES = new Set(["strawberry", "glasses", "matcha", "shared"]);
const db = () => createSupabaseServiceClient();
export const isScope = (value: unknown): value is MemoryScope => typeof value === "string" && SCOPES.has(value);

export function cleanMemory(text: unknown) {
  return scrubChatText(typeof text === "string" ? text : "").replace(/\s+/g, " ").trim().slice(0, 500);
}

export async function listMemories(scopes?: MemoryScope[]) {
  let query = db().from("office_memories").select("id,scope,text,created_at").order("created_at", { ascending: true }).limit(300);
  if (scopes) query = query.in("scope", scopes);
  const { data, error } = await query.returns<MemoryRow[]>();
  if (error) throw error;
  return data ?? [];
}

export async function addMemory(scope: MemoryScope, text: string) {
  const clean = cleanMemory(text);
  if (!clean) throw new Error("記憶內容是空的。");
  // 一樣的內容不重複記
  const same = (await listMemories([scope])).find((row) => row.text === clean);
  if (same) return same;
  const { data, error } = await db().from("office_memories").insert({ scope, text: clean }).select("id,scope,text,created_at").single<MemoryRow>();
  if (error) throw error;
  return data;
}

export async function updateMemory(id: string, text: string) {
  const clean = cleanMemory(text);
  if (!clean) throw new Error("記憶內容是空的。");
  const { data, error } = await db().from("office_memories").update({ text: clean }).eq("id", id).select("id,scope,text,created_at").maybeSingle<MemoryRow>();
  if (error) throw error;
  return data;
}

export async function deleteMemory(id: string) {
  const { error } = await db().from("office_memories").delete().eq("id", id);
  if (error) throw error;
}

/** 「忘掉 OO」：找出內容含關鍵字的記憶（這隻企鵝自己的＋共用的）。 */
export async function findMemories(station: MemoryScope, query: string) {
  const words = query.split(/[\s，,、]+/).map((word) => word.trim()).filter((word) => word.length >= 1).slice(0, 5);
  if (!words.length) return [];
  return (await listMemories([station, "shared"])).filter((row) => words.some((word) => row.text.includes(word)));
}
