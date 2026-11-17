import { NextRequest, NextResponse } from "next/server";
import { getDisabledMessage, getSiteFeatureFlag, isEffectivelyEnabled } from "@/lib/site-feature-flags";
import { authJsonError, createSupabaseRouteClient } from "@/lib/supabase/route";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

function normalizeEmail(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

// 查這個 email 是不是已經是「完成過驗證」的帳號——用 admin.listUsers()
// 分頁找，不是 generateLink()，因為 generateLink() 本身會佔用這個 email
// 的寄信額度（即使沒有真的寄信），緊接著再呼叫 signInWithOtp() 一定會被
// GoTrue 的 rate limit 擋掉（已經對 Staging 實測確認過這個行為）。
// listUsers() 是單純查詢，不會佔用寄信額度。現在會員數不多，分頁找全部
// 使用者在效能上完全沒問題；之後會員數大幅成長的話，這裡要換成查詢
// 得更精準的方式（例如專門的 email 索引），先在這裡記一句提醒。
async function findConfirmedUserByEmail(email: string): Promise<boolean> {
  const service = createSupabaseServiceClient();
  let page = 1;
  const perPage = 1000;
  for (let guard = 0; guard < 20; guard += 1) {
    const { data, error } = await service.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    const match = data.users.find((user) => user.email?.toLowerCase() === email);
    if (match) return Boolean(match.email_confirmed_at);
    if (data.users.length < perPage) return false;
    page += 1;
  }
  return false;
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

  try {
    const alreadyConfirmed = await findConfirmedUserByEmail(email);
    if (alreadyConfirmed) {
      return authJsonError("此 Email 已註冊，請直接登入。", 409);
    }
  } catch {
    return authJsonError("Email 檢查失敗，請稍後再試。", 500);
  }

  const response = NextResponse.json({ ok: true, message: `已寄出驗證碼到 ${email}，10 分鐘內有效。` });
  const supabase = createSupabaseRouteClient(request, response);
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true },
  });

  if (error) {
    const status = typeof error.status === "number" ? error.status : 0;
    if (status === 429) return authJsonError("請求太頻繁，請稍後再試。", 429);
    return authJsonError("驗證碼寄送失敗，請稍後再試。", 500);
  }

  return response;
}
