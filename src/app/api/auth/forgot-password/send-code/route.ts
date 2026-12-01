import { NextRequest, NextResponse } from "next/server";
import { authJsonError, createSupabaseRouteClient } from "@/lib/supabase/route";
import { checkRateLimit, clientIpKey, emailKey } from "@/lib/auth/rate-limit";
import { findMemberAccountByEmail } from "@/lib/auth/member-lookup";

const SEND_CODE_IP_LIMIT = 20;
const SEND_CODE_EMAIL_LIMIT = 5;
const SEND_CODE_WINDOW_SECONDS = 600;
const DEFAULT_RETRY_AFTER_SECONDS = 60;

const NOT_REGISTERED_MESSAGE = "此 Email 尚未註冊，請先註冊。";
const GOOGLE_ONLY_MESSAGE = "此 Email 是使用 Google 登入的，請改用「使用 Google 繼續」。";

function normalizeEmail(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export async function POST(request: NextRequest) {
  let body: { email?: unknown };
  try {
    body = await request.json();
  } catch {
    return authJsonError("請確認輸入內容後再試。");
  }

  const email = normalizeEmail(body.email);
  if (!email || !isEmail(email)) return authJsonError("請輸入有效的 Email。");

  const ipLimit = await checkRateLimit("auth_forgot_password_send_code_ip", clientIpKey(request), SEND_CODE_IP_LIMIT, SEND_CODE_WINDOW_SECONDS);
  if (!ipLimit.allowed) {
    return authJsonError("請稍後再試。", 429, { retryAfterSeconds: ipLimit.retryAfterSeconds || DEFAULT_RETRY_AFTER_SECONDS });
  }
  const emailLimit = await checkRateLimit("auth_forgot_password_send_code_email", emailKey(email), SEND_CODE_EMAIL_LIMIT, SEND_CODE_WINDOW_SECONDS);
  if (!emailLimit.allowed) {
    return authJsonError("請稍後再試。", 429, { retryAfterSeconds: emailLimit.retryAfterSeconds || DEFAULT_RETRY_AFTER_SECONDS });
  }

  // 不在回應/日誌印出 email 或使用者 id——下面只回傳固定文案，查帳號失敗
  // 時也一律回通用錯誤，不要把實際錯誤內容（可能夾帶 email）往外傳。
  let account;
  try {
    account = await findMemberAccountByEmail(email);
  } catch {
    return authJsonError("操作失敗，請稍後再試。", 500);
  }

  // 沒註冊過，或是 LINE 綁定用的合成佔位 email（使用者從來不知道、也沒辦法
  // 用這個地址收信）——兩種都視為「尚未註冊」，不寄信。
  if (!account || account.isLinePlaceholderEmail) {
    return authJsonError(NOT_REGISTERED_MESSAGE, 404, { reason: "not_registered" });
  }

  // 有 email 身分（含「驗證完信箱但還沒設密碼」這種中途放棄的情況——走
  // 這個流程剛好可以順便幫他把密碼設起來，不需要另外特判）才寄驗證碼；
  // 只有 Google 身分、沒有 email 身分的帳號沒有密碼可以重設。
  if (!account.hasEmailIdentity) {
    if (account.hasGoogleIdentity) {
      return authJsonError(GOOGLE_ONLY_MESSAGE, 409, { reason: "google_only" });
    }
    // 理論上不會有「兩種身分都沒有」的真實帳號，保守起見當成尚未註冊處理，
    // 不要寄信也不要暴露任何帳號細節。
    return authJsonError(NOT_REGISTERED_MESSAGE, 404, { reason: "not_registered" });
  }

  const response = NextResponse.json({ ok: true, message: `已寄出重設密碼驗證碼到 ${email}，10 分鐘內有效。` });
  const supabase = createSupabaseRouteClient(request, response);
  const { error } = await supabase.auth.resetPasswordForEmail(email);

  if (error) {
    const status = typeof error.status === "number" ? error.status : 0;
    if (status === 429) return authJsonError("請稍後再試。", 429, { retryAfterSeconds: DEFAULT_RETRY_AFTER_SECONDS });
    return authJsonError("驗證碼寄送失敗，請稍後再試。", 500);
  }

  return response;
}
