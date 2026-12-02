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

// LINE 許願功能：許願視窗要讀「當下連線中的場次」，沒有連線中的話就用
// 「最近一個即將到來的場次」——跟 getCurrentOrMostRecentSession 刻意是
// 不同方向（後者「往過去找」，給查詢訂單在連線結束後還看得到剛結束
// 那一場用；這支「往未來找」，連線結束、下一場還沒開始的空檔期，客人
// 一樣可以許願，但應該歸到即將開始的下一場，不是已經結束的上一場——
// 許願內容通常是對下一場的期待，不是已經結束那場的事後補登）。兩者都
// 沒有（連下一場都還沒排）回傳 null——呼叫端（webhook 卡片／視窗頁／
// 送出願望 API）這時一律擋住，顯示「目前沒有開放許願的連線」，不接受
// 任何 fallback（使用者已經明確決定這個行為，不要自己發明「歸到未分
// 場次」之類的替代方案）。
export async function resolveWishSession(supabase: SupabaseService): Promise<LivestreamSession | null> {
  const current = await getCurrentSession(supabase);
  if (current) return current;
  return getNextUpcomingSession(supabase);
}
