import type { SupabaseClient } from "@supabase/supabase-js";

// 跟 supabase/migrations/202612290001_community_livestream_remittance_deduction.sql
// 的 submit_livestream_remittance 同一套規則，純粹給「客人送出之前要先
// 看到的應匯金額預覽」用——RPC 自己一定會再算一次、真的決定扣多少，這
// 裡只是讓客人在送出前看到的數字跟 RPC 最後算出來的一致，不會發生「畫
// 面上寫應匯 500，送出後卻被收 520」這種落差。
//
// 一場只扣一次 $20：同一個客人同一場（session_id 相同，含都是 null 的
// 情形）只要已經有一筆還在 pending 或已經 approved、且
// deduction_amount>0 的申報，這筆就不再扣。
export const LIVESTREAM_RESERVE_DEDUCTION = 20;

export async function hasLivestreamSessionDeductionBeenUsed(
  supabase: SupabaseClient,
  lineUserId: string,
  sessionId: string | null,
): Promise<boolean> {
  let query = supabase
    .from("community_livestream_remittances")
    .select("id", { count: "exact", head: true })
    .eq("line_user_id", lineUserId)
    .gt("deduction_amount", 0)
    .in("status", ["pending", "approved"]);
  query = sessionId ? query.eq("session_id", sessionId) : query.is("session_id", null);
  const { count, error } = await query;
  if (error) throw error;
  return (count ?? 0) > 0;
}

// 扣款金額：還沒扣過就是 20，扣過就是 0——不會因為 totalOwed 不夠扣就
// 夾成比較小的值（夾成 0 以上），這點刻意跟 RPC 一致：資格不足（扣完
// <=0）要整個擋下來，不是默默少扣一點。
export function resolveLivestreamDeduction(alreadyUsed: boolean): number {
  return alreadyUsed ? 0 : LIVESTREAM_RESERVE_DEDUCTION;
}

// 回傳扣完之後的應匯金額，<=0 代表這筆資格不足（連 $20 都不夠扣），
// 呼叫端要擋下來、不能讓客人進到選銀行／輸入金額的下一步。
export async function resolveLivestreamPayable(
  supabase: SupabaseClient,
  lineUserId: string,
  sessionId: string | null,
  totalOwed: number,
): Promise<{ deductionAmount: number; payable: number }> {
  const alreadyUsed = await hasLivestreamSessionDeductionBeenUsed(supabase, lineUserId, sessionId);
  const deductionAmount = totalOwed > 0 ? resolveLivestreamDeduction(alreadyUsed) : 0;
  return { deductionAmount, payable: totalOwed - deductionAmount };
}
