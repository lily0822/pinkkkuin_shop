import { NextRequest, NextResponse } from "next/server";
import { getDisabledMessage, getSiteFeatureFlag, isEffectivelyEnabled } from "@/lib/site-feature-flags";
import { checkRateLimit, emailKey } from "@/lib/auth/rate-limit";
import { authJsonError, createSupabaseRouteClient } from "@/lib/supabase/route";

const VERIFY_EMAIL_LIMIT = 10;
const VERIFY_WINDOW_SECONDS = 600;

function normalizeEmail(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function normalizeCode(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

// 密碼在上一步（/api/auth/signup）就已經設定好了，這裡只驗證碼——驗證
// 成功 verifyOtp 會直接回傳可用的 session（寫進 cookie），不用再多一次
// 登入動作。用一般的 route client（anon key + cookies），不是 service
// client，這樣 Supabase 才會把 session 正確寫回瀏覽器。type 用
// "signup"（確認註冊），不是官網那套 OTP-only 流程用的 "email"。
export async function POST(request: NextRequest) {
  const signupFlag = await getSiteFeatureFlag("signup");
  if (!isEffectivelyEnabled(signupFlag)) {
    return authJsonError(getDisabledMessage(signupFlag), 403);
  }

  let body: { email?: unknown; code?: unknown };
  try {
    body = await request.json();
  } catch {
    return authJsonError("請確認輸入內容後再試。");
  }

  const email = normalizeEmail(body.email);
  const code = normalizeCode(body.code);
  if (!email) return authJsonError("請重新整理後再試。");
  // 不要寫死 6 位數：驗證碼實際位數是 Supabase 專案的 OTP 長度設定，不是
  // 固定值，長度只用一個寬鬆區間擋明顯不對的輸入，真正的對錯交給
  // verifyOtp 判斷。
  if (!/^\d{6,10}$/.test(code)) return authJsonError("請輸入驗證碼。");

  // 防暴力猜碼：同 email 10 分鐘內最多比對 10 次，跟寄碼的限流是分開的
  // scope，兩邊互不影響彼此的額度。
  const limit = await checkRateLimit("auth_signup_verify_code_email", emailKey(email), VERIFY_EMAIL_LIMIT, VERIFY_WINDOW_SECONDS);
  if (!limit.allowed) {
    return authJsonError("請稍後再試。", 429, { retryAfterSeconds: limit.retryAfterSeconds || 60 });
  }

  const response = NextResponse.json({ ok: true });
  const supabase = createSupabaseRouteClient(request, response);
  const { error } = await supabase.auth.verifyOtp({ email, token: code, type: "signup" });

  if (error) {
    return authJsonError("驗證碼錯誤或已過期，請重新寄送。", 400);
  }

  return response;
}
