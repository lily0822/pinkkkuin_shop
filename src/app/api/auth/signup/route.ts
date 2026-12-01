import { NextRequest, NextResponse } from "next/server";
import { validatePassword } from "@/lib/auth/password";
import { checkRateLimit, clientIpKey, emailKey } from "@/lib/auth/rate-limit";
import { findMemberAccountByEmail } from "@/lib/auth/member-lookup";
import { getDisabledMessage, getSiteFeatureFlag, isEffectivelyEnabled } from "@/lib/site-feature-flags";
import { authJsonError, createSupabaseRouteClient } from "@/lib/supabase/route";
import { isStorefrontCustomerBlacklisted } from "@/lib/blacklist";

const SIGNUP_IP_LIMIT = 20;
const SIGNUP_EMAIL_LIMIT = 5;
const SIGNUP_WINDOW_SECONDS = 600;
const DEFAULT_RETRY_AFTER_SECONDS = 60;

function normalizeEmail(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function normalizePassword(value: unknown) {
  return typeof value === "string" ? value : "";
}

// 這支 API 同時負責「建立帳號」跟「寄出驗證碼」：Production Supabase 的
// 註冊確認信已經改成寄 6～10 位數驗證碼（{{ .Token }}），不是連結，所以
// signUp() 本身就會觸發寄碼；前端收到成功回應後直接切到輸入驗證碼畫面，
// 不需要另外呼叫一支「send-code」。驗證碼比對在 verify-code 這支做。
export async function POST(request: NextRequest) {
  const signupFlag = await getSiteFeatureFlag("signup");
  if (!isEffectivelyEnabled(signupFlag)) {
    return authJsonError(getDisabledMessage(signupFlag), 403);
  }

  let body: { email?: unknown; password?: unknown; confirmPassword?: unknown };
  try {
    body = await request.json();
  } catch {
    return authJsonError("請確認輸入內容後再試。");
  }

  const email = normalizeEmail(body.email);
  const password = normalizePassword(body.password);
  const confirmPassword = normalizePassword(body.confirmPassword);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return authJsonError("請輸入有效的 Email。");
  const passwordError = validatePassword(password, confirmPassword);
  if (passwordError) return authJsonError(passwordError);

  const ipLimit = await checkRateLimit("auth_signup_ip", clientIpKey(request), SIGNUP_IP_LIMIT, SIGNUP_WINDOW_SECONDS);
  if (!ipLimit.allowed) {
    return authJsonError("請求太頻繁，請稍後再試。", 429, { retryAfterSeconds: ipLimit.retryAfterSeconds || DEFAULT_RETRY_AFTER_SECONDS });
  }
  const emailLimit = await checkRateLimit("auth_signup_email", emailKey(email), SIGNUP_EMAIL_LIMIT, SIGNUP_WINDOW_SECONDS);
  if (!emailLimit.allowed) {
    return authJsonError("請求太頻繁，請稍後再試。", 429, { retryAfterSeconds: emailLimit.retryAfterSeconds || DEFAULT_RETRY_AFTER_SECONDS });
  }

  // 先查帳號現況，避免已註冊的 Email 又跑一次 signUp()——Supabase 對已經
  // 註冊過的 Email 不會回錯誤（避免帳號列舉），只會靜靜不寄信，不先擋的話
  // 使用者會卡在「已送出但收不到驗證碼」。
  try {
    const account = await findMemberAccountByEmail(email);
    if (account?.emailConfirmed) {
      return authJsonError("此 Email 已註冊，請直接登入。", 409);
    }
  } catch {
    return authJsonError("Email 檢查失敗，請稍後再試。", 500);
  }

  // 黑名單 Email 擋在寄驗證碼之前，不浪費一次寄信額度。
  if (await isStorefrontCustomerBlacklisted({ account: email })) {
    return authJsonError("此 Email 已被限制，無法註冊。如有疑問請聯絡客服。", 403);
  }

  const response = NextResponse.json({ ok: true, message: `已寄出驗證碼到 ${email}，10 分鐘內有效。` });
  const supabase = createSupabaseRouteClient(request, response);
  const { error } = await supabase.auth.signUp({ email, password });

  if (error) {
    const status = typeof error.status === "number" ? error.status : 0;
    if (status === 429) return authJsonError("請求太頻繁，請稍後再試。", 429, { retryAfterSeconds: DEFAULT_RETRY_AFTER_SECONDS });
    return authJsonError("註冊申請無法完成，請稍後再試。", 500);
  }
  return response;
}
