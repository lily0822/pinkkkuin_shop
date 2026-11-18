import { NextRequest, NextResponse } from "next/server";
import { validatePassword } from "@/lib/auth/password";
import { authJsonError, createSupabaseRouteClient } from "@/lib/supabase/route";
import { checkRateLimit, emailKey } from "@/lib/auth/rate-limit";

const VERIFY_EMAIL_LIMIT = 10;
const VERIFY_WINDOW_SECONDS = 600;

function normalizeEmail(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export async function POST(request: NextRequest) {
  let body: { email?: unknown; code?: unknown; password?: unknown; confirmPassword?: unknown };
  try {
    body = await request.json();
  } catch {
    return authJsonError("請確認輸入內容後再試。");
  }

  const email = normalizeEmail(body.email);
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const confirmPassword = typeof body.confirmPassword === "string" ? body.confirmPassword : "";

  if (!email) return authJsonError("請輸入有效的 Email。");
  if (!/^\d{6,10}$/.test(code)) return authJsonError("請輸入驗證碼。");

  // 防暴力猜碼：同 email 10 分鐘內最多比對 10 次，跟寄碼的限流是分開的
  // scope，兩邊互不影響彼此的額度。
  const limit = await checkRateLimit("auth_forgot_password_verify_email", emailKey(email), VERIFY_EMAIL_LIMIT, VERIFY_WINDOW_SECONDS);
  if (!limit.allowed) {
    return authJsonError("請稍後再試。", 429, { retryAfterSeconds: limit.retryAfterSeconds || 60 });
  }

  // 先驗密碼格式，驗證碼本身是一次性的——格式錯在驗證碼比對之前擋下來，
  // 才不會讓一個本來正確的驗證碼因為密碼沒填好而白白被消耗掉。
  const passwordError = validatePassword(password, confirmPassword);
  if (passwordError) return authJsonError(passwordError);

  const response = NextResponse.json({ ok: true, message: "密碼已更新，請用新密碼登入。" });
  const supabase = createSupabaseRouteClient(request, response);

  const { error: verifyError } = await supabase.auth.verifyOtp({ email, token: code, type: "recovery" });
  if (verifyError) return authJsonError("驗證碼錯誤或已過期，請重新取得。", 400);

  const { error: updateError } = await supabase.auth.updateUser({ password });
  if (updateError) return authJsonError("密碼更新失敗，請稍後再試。", 500);

  await supabase.auth.signOut();
  return response;
}
