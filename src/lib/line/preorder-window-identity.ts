import "server-only";

import { findOrCreateMemberForLineUser } from "@/lib/line/member-binding";
import { isMemberDisabled } from "@/lib/member/status";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

type SupabaseServiceClient = ReturnType<typeof createSupabaseServiceClient>;

export type ResolvePreorderWindowUserResult =
  | { ok: true; userId: string }
  | { ok: false; error: string; disabled?: boolean };

// LINE 預購 LIFF 視窗的身分橋接：客人端只有簽章連結/LIFF token 帶的
// line_user_id，完全不是「登入」概念；伺服器端在真正要讀寫訂單時，
// 用這個 line_user_id 透過既有 member_line_accounts 找到（或第一次使用
// 時建立）對應的會員帳號，沿用「官方LINE預購流程」已經在用的同一支
// findOrCreateMemberForLineUser()（src/lib/line/member-binding.ts）——
// 不是另外寫一套，這樣同一個 LINE 使用者不管從哪條路徑（舊的聊天觸發
// 流程或這個新視窗）送出預購，都會算在同一個會員帳號底下，限購才有
// 意義。客人完全不會感覺到「被建了一個會員帳號」這件事，視窗裡沒有
// 任何登入/密碼相關的畫面。
export async function resolvePreorderWindowUser(
  service: SupabaseServiceClient,
  lineUserId: string,
): Promise<ResolvePreorderWindowUserResult> {
  const result = await findOrCreateMemberForLineUser(service, lineUserId);
  if (!result.ok) {
    return { ok: false, error: "系統發生問題，請稍後再試。" };
  }
  if (await isMemberDisabled(service, result.userId)) {
    return { ok: false, error: "您的會員帳號目前已停用，請聯繫客服。", disabled: true };
  }
  return { ok: true, userId: result.userId };
}
