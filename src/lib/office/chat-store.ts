import "server-only";

import { randomUUID } from "node:crypto";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

// AI 辦公室聊天紀錄（office_chat_messages）。三隻企鵝各一條，存資料庫：換電腦、關網頁都還在。
// 隱私：寫入前一律遮掉客人的電話、Email、地址；太長的貼文（訂單原文）只留一行摘要。

export type ChatStation = "strawberry" | "glasses" | "matcha";
export type ChatRow = { id: number; cid: string; station: ChatStation; role: "user" | "assistant"; text: string; data: Record<string, unknown>; created_at: string };

const COLUMNS = "id,cid,station,role,text,data,created_at";
const db = () => createSupabaseServiceClient();
export const CHAT_LONG_TEXT = 1500;

const MASK = "［已遮蔽］";
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE = /(?:\+?886[-\s]?|0)9\d{2}[-\s]?\d{3}[-\s]?\d{3}|(?<!\d)0\d{1,2}[-\s]\d{6,8}(?!\d)|(?<!\d)0\d{9,10}(?!\d)/g;
const ADDRESS = /[一-鿿]{2,3}[縣市][一-鿿]{1,5}[區鄉鎮市][^\s，,。；;]{2,40}?[路街道][^\s，,。；;]{0,30}/g;

/** 遮掉個資；很長的文字（訂單原文）只留摘要。 */
export function scrubChatText(text: string) {
  const masked = text.replace(EMAIL, MASK).replace(PHONE, MASK).replace(ADDRESS, MASK);
  if (masked.length <= CHAT_LONG_TEXT) return masked;
  const lines = masked.split(/\r?\n/).length;
  const order = masked.match(/CHIIKAWA-\d{4,}/i)?.[0];
  return `（貼了一段長文字${order ? `，訂單 ${order}` : ""}，${lines} 行；原文不保存）`;
}

function scrubData(data: Record<string, unknown>) {
  // 卡片資料只留需要的東西；轉成 JSON 再遮一次，確保巢狀字串也乾淨
  return JSON.parse(scrubChatText(JSON.stringify(data).slice(0, 60_000))) as Record<string, unknown>;
}

export async function addChatMessage(station: ChatStation, role: "user" | "assistant", text: string, data: Record<string, unknown> = {}, cid: string = randomUUID()) {
  const { error } = await db().from("office_chat_messages").upsert(
    { cid, station, role, text: scrubChatText(text).slice(0, 12_000), data: scrubData(data) }, { onConflict: "cid" });
  if (error) throw error;
  return cid;
}

/** 最新的 limit 則（舊→新）。after＝只拿比這個 id 新的。 */
export async function listChat(station: ChatStation, options: { limit?: number; after?: number } = {}) {
  let query = db().from("office_chat_messages").select(COLUMNS).eq("station", station);
  if (options.after) query = query.gt("id", options.after).order("id", { ascending: true }).limit(200);
  else query = query.order("id", { ascending: false }).limit(options.limit ?? 200);
  const { data, error } = await query.returns<ChatRow[]>();
  if (error) throw error;
  const rows = data ?? [];
  return options.after ? rows : rows.reverse();
}

export async function clearChat(station: ChatStation) {
  const { error } = await db().from("office_chat_messages").delete().eq("station", station);
  if (error) throw error;
}

/** 超過 2000 則的舊紀錄清掉（控制資料量）。 */
export async function trimChat(station: ChatStation) {
  const { data } = await db().from("office_chat_messages").select("id").eq("station", station).order("id", { ascending: false }).range(1999, 1999);
  const cut = data?.[0]?.id;
  if (cut) await db().from("office_chat_messages").delete().eq("station", station).lt("id", cut);
}
