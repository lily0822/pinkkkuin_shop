import "server-only";

import { createSupabaseServiceClient } from "@/lib/supabase/service";

export const LINE_PLACEHOLDER_EMAIL_SUFFIX = "@line.placeholder.invalid";

export type MemberAccountLookup = {
  userId: string;
  emailConfirmed: boolean;
  hasEmailIdentity: boolean;
  hasGoogleIdentity: boolean;
  isLinePlaceholderEmail: boolean;
};

// 查這個 email 對應的帳號現況——用 admin.listUsers() 分頁找，不是
// generateLink()，因為 generateLink() 本身會佔用這個 email 的寄信額度
// （即使沒有真的寄信），緊接著再呼叫 signInWithOtp()/resetPasswordForEmail()
// 一定會被 GoTrue 的 rate limit 擋掉（已經對 Staging 實測確認過這個行為）。
// listUsers() 是單純查詢，不會佔用寄信額度。現在會員數不多，分頁找全部
// 使用者在效能上完全沒問題；之後會員數大幅成長的話，這裡要換成查詢
// 得更精準的方式（例如專門的 email 索引），先在這裡記一句提醒。
//
// 註冊（send-code）判斷「已經註冊」跟忘記密碼判斷「要不要寄重設密碼碼/
// 顯示哪種訊息」共用這一支函式，不要各自寫一套 listUsers 分頁邏輯。
export async function findMemberAccountByEmail(email: string): Promise<MemberAccountLookup | null> {
  const service = createSupabaseServiceClient();
  let page = 1;
  const perPage = 1000;
  for (let guard = 0; guard < 20; guard += 1) {
    const { data, error } = await service.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    const match = data.users.find((user) => user.email?.toLowerCase() === email);
    if (match) {
      // admin.listUsers() 回傳的每個使用者物件不含完整的 identities
      // （實測是 null，不是空陣列也不是完整資料——跟 admin.createUser()/
      // admin.getUserById() 的回傳形狀不一樣），要另外呼叫
      // getUserById() 才拿得到真正的 identities 陣列，不能直接信任
      // listUsers() 這筆資料裡的 identities 欄位。
      const { data: fullUser, error: getUserError } = await service.auth.admin.getUserById(match.id);
      if (getUserError) throw getUserError;
      const identities = fullUser.user.identities || [];
      return {
        userId: match.id,
        emailConfirmed: Boolean(match.email_confirmed_at),
        hasEmailIdentity: identities.some((identity) => identity.provider === "email"),
        hasGoogleIdentity: identities.some((identity) => identity.provider === "google"),
        isLinePlaceholderEmail: email.endsWith(LINE_PLACEHOLDER_EMAIL_SUFFIX),
      };
    }
    if (data.users.length < perPage) return null;
    page += 1;
  }
  return null;
}
