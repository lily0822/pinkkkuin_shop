import { NextRequest, NextResponse } from "next/server";
import { getSiteFeatureFlag, isEffectivelyEnabled } from "@/lib/site-feature-flags";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { appendSupabaseCookies, createSupabaseRouteClient } from "@/lib/supabase/route";
import { safeRelativePath } from "@/lib/supabase/server";
import { isStorefrontCustomerBlacklisted } from "@/lib/blacklist";

const MAX_LOOKUP_PAGES = 10;
const LOOKUP_PAGE_SIZE = 200;

async function findDuplicateUserIdByEmail(email: string, excludeUserId: string): Promise<string | null> {
  const service = createSupabaseServiceClient();
  for (let page = 1; page <= MAX_LOOKUP_PAGES; page += 1) {
    const { data, error } = await service.auth.admin.listUsers({ page, perPage: LOOKUP_PAGE_SIZE });
    if (error || !data?.users?.length) return null;
    const match = data.users.find((candidate) => candidate.id !== excludeUserId && candidate.email?.toLowerCase() === email.toLowerCase());
    if (match) return match.id;
    if (data.users.length < LOOKUP_PAGE_SIZE) return null;
  }
  return null;
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const providerError = requestUrl.searchParams.get("error");
  const next = safeRelativePath(requestUrl.searchParams.get("next"), "/member/orders");

  if (providerError) {
    return NextResponse.redirect(new URL("/login?oauth=failed", requestUrl.origin));
  }
  if (!code) {
    return NextResponse.redirect(new URL(next, requestUrl.origin));
  }

  const response = NextResponse.redirect(new URL(next, requestUrl.origin));
  const supabase = createSupabaseRouteClient(request, response);
  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
  if (exchangeError) {
    // 跟 provider 回傳的 error（使用者在 Google 畫面取消/拒絕）是不同的
    // 失敗原因——這裡是連結本身過期或已經用過一次，訊息要分開，不要
    // 都說成「Google 登入失敗」。
    return NextResponse.redirect(new URL("/login?oauth=expired", requestUrl.origin));
  }

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return response;

  const hasEmailIdentity = (user.identities || []).some((identity) => identity.provider === "email");
  const isNewUser = Date.now() - Date.parse(user.created_at) < 60_000;

  // Only a brand-new OAuth-created account (no pre-existing email identity) is gated here.
  // A normal login, or an existing session linking a new identity, never reaches this branch.
  if (isNewUser && !hasEmailIdentity) {
    const service = createSupabaseServiceClient();

    const signupFlag = await getSiteFeatureFlag("signup");
    if (!isEffectivelyEnabled(signupFlag)) {
      // deleteUser(id) 不帶第二個參數＝真正刪除這一列；第二個參數 true
      // 是 shouldSoftDelete（只會把 email 打亂成亂碼、保留那一列），
      // 之前這三個分支誤用過 true，已經全部修正為真正刪除，見
      // AI_HANDOFF.md。這裡只刪「這次登入剛建立的新帳號」（isNewUser 且
      // 沒有既有 email identity），不會動到任何既有會員。
      await service.auth.admin.deleteUser(user.id);
      await supabase.auth.signOut();
      return appendSupabaseCookies(NextResponse.redirect(new URL("/login?oauth=signup-disabled", requestUrl.origin)), response);
    }

    const email = user.email;
    if (email) {
      const duplicateId = await findDuplicateUserIdByEmail(email, user.id);
      if (duplicateId) {
        await service.auth.admin.deleteUser(user.id);
        await supabase.auth.signOut();
        return appendSupabaseCookies(NextResponse.redirect(new URL("/login?oauth=email-exists", requestUrl.origin)), response);
      }

      // 黑名單 Email 用 Google 開新帳號：比照上面「email-exists」的做法
      // 刪掉剛建立的新帳號、登出，導回登入頁顯示黑名單文案。LINE 開新
      // 帳號沒有真實 email（用合成的 @line.placeholder.invalid），不會
      // 命中這裡，會在補資料頁填手機時由 PUT /api/member/profile 的
      // 黑名單檢查擋下。
      if (await isStorefrontCustomerBlacklisted({ account: email })) {
        await service.auth.admin.deleteUser(user.id);
        await supabase.auth.signOut();
        return appendSupabaseCookies(NextResponse.redirect(new URL("/login?oauth=blacklisted", requestUrl.origin)), response);
      }
    }
  }

  return response;
}
