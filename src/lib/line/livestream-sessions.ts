import "server-only";

import { createSupabaseServiceClient } from "@/lib/supabase/service";

export type SupabaseService = ReturnType<typeof createSupabaseServiceClient>;

export type LivestreamSession = {
  id: string;
  name: string;
  starts_at: string;
  ends_at: string;
};

// 「現在有沒有進行中的連線」——下單觸發（功能一）、確認頁送出訂單都要
// 用這支判斷，而且一定是「呼叫當下重新查」，不能信任任何快照（場次可能
// 在客人填單價的這段時間內結束）。同一時間最多一筆（資料庫 exclusion
// constraint 保證），這裡用 limit(1) 純粹是防禦性寫法。
export async function getCurrentSession(supabase: SupabaseService): Promise<LivestreamSession | null> {
  const nowIso = new Date().toISOString();
  const { data } = await supabase
    .from("community_livestream_sessions")
    .select("id, name, starts_at, ends_at")
    .lte("starts_at", nowIso)
    .gt("ends_at", nowIso)
    .limit(1)
    .maybeSingle();
  return (data as LivestreamSession | null) || null;
}

// 「當下連線」的定義（第二階段查詢訂單／這次後台篩選的預設值共用）：
// 有進行中的場次就是那一場；沒有的話退而求其次抓「最近一場已經開始的
// 場次」，直到下一場開始才換掉——賣家常在連線後隔天才採買、填價格，
// 客人要能一直看到結果直到下一場真正開始。
export async function getCurrentOrMostRecentSession(supabase: SupabaseService): Promise<LivestreamSession | null> {
  const current = await getCurrentSession(supabase);
  if (current) return current;

  const nowIso = new Date().toISOString();
  const { data } = await supabase
    .from("community_livestream_sessions")
    .select("id, name, starts_at, ends_at")
    .lte("starts_at", nowIso)
    .order("starts_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as LivestreamSession | null) || null;
}

// 「下一個即將到來的場次」——還沒開始（starts_at > 現在）的場次裡，
// starts_at 最早的那一個。這張表沒有獨立的「狀態」或「排序」欄位——是否
// 進行中/已結束/未開始本來就是拿 starts_at/ends_at 跟 now() 當場比較
// 算出來的（見 communityLivestreamSessionStatus，後台/這裡都是同一套
// 邏輯），不是存在資料庫裡的欄位，所以用 starts_at 由小到大排序、取
// 第一筆，是這個資料結構底下唯一合理、沒有歧義的「下一場」判斷依據。
export async function getNextUpcomingSession(supabase: SupabaseService): Promise<LivestreamSession | null> {
  const nowIso = new Date().toISOString();
  const { data } = await supabase
    .from("community_livestream_sessions")
    .select("id, name, starts_at, ends_at")
    .gt("starts_at", nowIso)
    .order("starts_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return (data as LivestreamSession | null) || null;
}

// 「連線中或下一場」——給客人端全螢幕視窗類功能（許願視窗、下單視窗）
// 當下該顯示/綁定哪一場用：有連線中的場次就是那一場；沒有的話退一步
// 用「最近一個即將到來的場次」。跟 getCurrentOrMostRecentSession 刻意
// 是不同方向（後者「往過去找」，給查詢訂單在連線結束後還看得到剛結束
// 那一場用；這支「往未來找」，連線結束、下一場還沒開始的空檔期，客人
// 一樣可以打開視窗，內容歸到即將開始的下一場，不是已經結束的上一場）。
// 兩者都沒有（連下一場都還沒排）回傳 null——呼叫端這時一律擋住整個
// 視窗，顯示「目前沒有開放＊的連線」，不接受任何 fallback。
//
// 這支原本叫 resolveWishSession，只給許願視窗用；下單視窗（2026-12-03
// 新增）沿用同一套邏輯，改成這個通用名字，兩個 feature 共用同一支，
// 不要各自重寫一份。**只用在「視窗要不要開、標題顯示哪一場」這個層次
// ——實際送出動作（許願本身／下單 submit_livestream_order）各自有自己
// 的場次有效性規則，不是都適用這支的「連線中或下一場」判斷**（下單
// 送出時場次必須是「真的連線中」，比這支嚴格，見
// src/app/api/live/order/submit/route.ts 的說明）。
export async function resolveCurrentOrUpcomingSession(supabase: SupabaseService): Promise<LivestreamSession | null> {
  const current = await getCurrentSession(supabase);
  if (current) return current;
  return getNextUpcomingSession(supabase);
}
