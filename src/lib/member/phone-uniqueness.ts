import "server-only";

import { createSupabaseServiceClient } from "@/lib/supabase/service";

// member_profiles 的 RLS 是自己才看得到自己那一列，所以要查「這支手機
// 有沒有被『別人』用過」一定要用 service role 繞過 RLS，不能用呼叫端
// 已經登入的 route client。只查這一欄，不帶出任何其他個資。
export async function findMemberIdByPhone(phone: string): Promise<string | null> {
  if (!phone) return null;
  const service = createSupabaseServiceClient();
  const { data, error } = await service
    .from("member_profiles")
    .select("user_id")
    .eq("phone", phone)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data?.user_id || null;
}

export const PHONE_ALREADY_USED_MESSAGE = "此手機號碼已被使用，請改用其他號碼，或登入原本的帳號。";
