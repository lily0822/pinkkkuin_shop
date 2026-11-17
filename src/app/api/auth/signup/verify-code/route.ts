import { NextRequest, NextResponse } from "next/server";
import { getDisabledMessage, getSiteFeatureFlag, isEffectivelyEnabled } from "@/lib/site-feature-flags";
import { authJsonError, createSupabaseRouteClient } from "@/lib/supabase/route";

function normalizeEmail(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function normalizeCode(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

// 驗證信箱認證碼——成功後直接產生登入 session（寫進 cookie），讓使用者
// 不用再多一次登入動作就能接著設密碼/填會員資料。用一般的 route client
// （anon key + cookies），不是 service client，這樣 Supabase 才會把
// session 正確寫回瀏覽器。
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
  // 不要寫死 6 位數：實測這個專案的 Supabase 專案送出的驗證碼實際上是
  // 8 位數（跟 GoTrue 的 OTP 長度設定有關，不是 Supabase 的全域預設值，
  // 這點已經在回報裡特別提醒使用者），長度用一個寬鬆區間擋明顯不對的
  // 輸入，真正的對錯交給 verifyOtp 判斷。
  if (!/^\d{6,10}$/.test(code)) return authJsonError("請輸入驗證碼。");

  const response = NextResponse.json({ ok: true });
  const supabase = createSupabaseRouteClient(request, response);
  const { error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });

  if (error) {
    return authJsonError("驗證碼錯誤或已過期，請重新取得。", 400);
  }

  return response;
}
