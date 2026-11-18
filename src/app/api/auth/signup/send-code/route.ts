import { NextRequest, NextResponse } from "next/server";
import { getDisabledMessage, getSiteFeatureFlag, isEffectivelyEnabled } from "@/lib/site-feature-flags";
import { authJsonError, createSupabaseRouteClient } from "@/lib/supabase/route";
import { checkRateLimit, clientIpKey, emailKey } from "@/lib/auth/rate-limit";
import { findMemberAccountByEmail } from "@/lib/auth/member-lookup";
import { BLACKLIST_BLOCKED_MESSAGE_EMAIL, isStorefrontCustomerBlacklisted } from "@/lib/blacklist";

const SEND_CODE_IP_LIMIT = 20;
const SEND_CODE_EMAIL_LIMIT = 5;
const SEND_CODE_WINDOW_SECONDS = 600;
const DEFAULT_RETRY_AFTER_SECONDS = 60;

function normalizeEmail(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export async function POST(request: NextRequest) {
  const signupFlag = await getSiteFeatureFlag("signup");
  if (!isEffectivelyEnabled(signupFlag)) {
    return authJsonError(getDisabledMessage(signupFlag), 403);
  }

  let body: { email?: unknown };
  try {
    body = await request.json();
  } catch {
    return authJsonError("請確認輸入內容後再試。");
  }

  const email = normalizeEmail(body.email);
  if (!email || !isEmail(email)) return authJsonError("請輸入有效的 Email。");

  const ipLimit = await checkRateLimit("auth_signup_send_code_ip", clientIpKey(request), SEND_CODE_IP_LIMIT, SEND_CODE_WINDOW_SECONDS);
  if (!ipLimit.allowed) {
    return authJsonError("請求太頻繁，請稍後再試。", 429, { retryAfterSeconds: ipLimit.retryAfterSeconds || DEFAULT_RETRY_AFTER_SECONDS });
  }

  const emailLimit = await checkRateLimit("auth_signup_send_code_email", emailKey(email), SEND_CODE_EMAIL_LIMIT, SEND_CODE_WINDOW_SECONDS);
  if (!emailLimit.allowed) {
    return authJsonError("請求太頻繁，請稍後再試。", 429, { retryAfterSeconds: emailLimit.retryAfterSeconds || DEFAULT_RETRY_AFTER_SECONDS });
  }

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
    return authJsonError(BLACKLIST_BLOCKED_MESSAGE_EMAIL, 403);
  }

  const response = NextResponse.json({ ok: true, message: `已寄出驗證碼到 ${email}，10 分鐘內有效。` });
  const supabase = createSupabaseRouteClient(request, response);
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true },
  });

  if (error) {
    const status = typeof error.status === "number" ? error.status : 0;
    if (status === 429) return authJsonError("請求太頻繁，請稍後再試。", 429, { retryAfterSeconds: DEFAULT_RETRY_AFTER_SECONDS });
    return authJsonError("驗證碼寄送失敗，請稍後再試。", 500);
  }

  return response;
}
