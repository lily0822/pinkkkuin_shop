import { NextRequest, NextResponse } from "next/server";
import { validatePassword } from "@/lib/auth/password";
import { authJsonError, createSupabaseRouteClient } from "@/lib/supabase/route";

function normalizePassword(value: unknown) {
  return typeof value === "string" ? value : "";
}

// 設定密碼——必須已經登入（驗證碼那一步成功後就有 session），不吃
// email，一律對「目前這個 session 的使用者」生效，避免有人冒用別人的
// email 字串呼叫這支 API。
export async function POST(request: NextRequest) {
  const response = NextResponse.json({ ok: true });
  const supabase = createSupabaseRouteClient(request, response);
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return authJsonError("請先完成 Email 驗證。", 401);
  }

  let body: { password?: unknown; confirmPassword?: unknown };
  try {
    body = await request.json();
  } catch {
    return authJsonError("請確認輸入內容後再試。");
  }

  const password = normalizePassword(body.password);
  const confirmPassword = normalizePassword(body.confirmPassword);
  const passwordError = validatePassword(password, confirmPassword);
  if (passwordError) return authJsonError(passwordError);

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return authJsonError("密碼設定失敗，請稍後再試。", 500);

  return response;
}
