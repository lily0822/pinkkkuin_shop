import "server-only";

import type { SupabaseService } from "@/lib/line/livestream-sessions";

// 給客人端（我的訂單/匯款分頁、LINE 查詢訂單/匯款回覆）判斷「這筆訂單
// 的付款狀態要不要降級成『已申報（核對中）』」用——回傳這個客人名下
// 「至少被一筆尚未核對（reviewed_at is null）的匯款紀錄涵蓋」的訂單 id
// 集合。同一筆訂單可能被不只一筆匯款涵蓋（補差額情境），只要其中任何
// 一筆還沒核對，這筆訂單就該顯示「核對中」，不是「已匯款」——不是看
// 「最後一筆」或「第一筆」，是看「有沒有任何一筆沒核對過」。
export async function getUnreviewedRemittanceOrderIds(supabase: SupabaseService, lineUserId: string): Promise<Set<string>> {
  const { data } = await supabase
    .from("community_livestream_remittances")
    .select("order_ids, reviewed_at")
    .eq("line_user_id", lineUserId)
    .is("reviewed_at", null);

  const result = new Set<string>();
  ((data as { order_ids: string[] | null }[] | null) || []).forEach((row) => {
    (row.order_ids || []).forEach((id) => result.add(id));
  });
  return result;
}
