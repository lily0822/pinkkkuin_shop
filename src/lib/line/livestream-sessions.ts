import "server-only";

import { createSupabaseServiceClient } from "@/lib/supabase/service";

export type SupabaseService = ReturnType<typeof createSupabaseServiceClient>;

export type LivestreamSession = {
  id: string;
  name: string;
  starts_at: string;
  ends_at: string;
};

// 「現在是哪一場」改成後台手動開關（is_active），不再依 starts_at／
// ends_at 跟現在時間自動算——這支是唯一權威來源，沒有開啟的場次就是
// null（不會 fallback 到任何以時間推算出來的場次）。
export async function getActiveSession(supabase: SupabaseService): Promise<LivestreamSession | null> {
  const { data } = await supabase
    .from("community_livestream_sessions")
    .select("id, name, starts_at, ends_at")
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();
  return (data as LivestreamSession | null) || null;
}

// 維持舊名字（呼叫端很多），但語意改成「開啟中的那一場」，不再是
// 「時間範圍內的那一場」。
export async function getCurrentSession(supabase: SupabaseService): Promise<LivestreamSession | null> {
  return getActiveSession(supabase);
}

// 有開啟的場次就是那一場；沒有開啟的場次，退回「最後一次開啟過」的
// 那一場（is_active 關閉之後，last_activated_at 還留著，讓客人在場次
// 關閉後仍能查到剛結束那場的訂單／匯款）；兩者都沒有才 null。
export async function getCurrentOrMostRecentSession(supabase: SupabaseService): Promise<LivestreamSession | null> {
  const active = await getActiveSession(supabase);
  if (active) return active;

  const { data } = await supabase
    .from("community_livestream_sessions")
    .select("id, name, starts_at, ends_at")
    .not("last_activated_at", "is", null)
    .order("last_activated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as LivestreamSession | null) || null;
}

// 以前「開啟中或下一場」會把「即將開始的場次」也算進去，讓客人在場次
// 還沒真的開始前就能先開許願／下單視窗；現在「開不開放」只看 is_active
// 這一個開關，不再有「下一場」這個概念（開不開放是後台手動決定的，不
// 是時間到了自動開）。維持舊名字（呼叫端很多），回傳值等同
// getActiveSession。
export async function resolveCurrentOrUpcomingSession(supabase: SupabaseService): Promise<LivestreamSession | null> {
  return getActiveSession(supabase);
}
