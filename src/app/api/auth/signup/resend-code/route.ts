import { NextRequest, NextResponse } from "next/server";
import { getDisabledMessage, getSiteFeatureFlag, isEffectivelyEnabled } from "@/lib/site-feature-flags";
import { checkRateLimit, clientIpKey, emailKey } from "@/lib/auth/rate-limit";
import { authJsonError, createSupabaseRouteClient } from "@/lib/supabase/route";

const RESEND_IP_LIMIT = 20;
const RESEND_EMAIL_LIMIT = 5;
const RESEND_WINDOW_SECONDS = 600;
const DEFAULT_RETRY_AFTER_SECONDS = 60;

function normalizeEmail(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

// 重新寄送註冊驗證碼——帳號跟密碼在第一步已經建立好，這裡只是請 Supabase
// 再寄一次新的驗證碼（會讓舊的那組失效）。跟 /api/auth/signup 分開限流，
// 兩邊互不影響彼此的額度。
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

  const ipLimit = await checkRateLimit("auth_signup_resend_code_ip", clientIpKey(request), RESEND_IP_LIMIT, RESEND_WINDOW_SECONDS);
  if (!ipLimit.allowed) {
    return authJsonError("請求太頻繁，請稍後再試。", 429, { retryAfterSeconds: ipLimit.retryAfterSeconds || DEFAULT_RETRY_AFTER_SECONDS });
  }
  const emailLimit = await checkRateLimit("auth_signup_resend_code_email", emailKey(email), RESEND_EMAIL_LIMIT, RESEND_WINDOW_SECONDS);
  if (!emailLimit.allowed) {
    return authJsonError("請求太頻繁，請稍後再試。", 429, { retryAfterSeconds: emailLimit.retryAfterSeconds || DEFAULT_RETRY_AFTER_SECONDS });
  }

  const response = NextResponse.json({ ok: true, message: `已重新寄出驗證碼到 ${email}，10 分鐘內有效。` });
  const supabase = createSupabaseRouteClient(request, response);
  const { error } = await supabase.auth.resend({ type: "signup", email });

  if (error) {
    const status = typeof error.status === "number" ? error.status : 0;
    if (status === 429) return authJsonError("請求太頻繁，請稍後再試。", 429, { retryAfterSeconds: DEFAULT_RETRY_AFTER_SECONDS });
    return authJsonError("驗證碼寄送失敗，請稍後再試。", 500);
  }

  return response;
}
