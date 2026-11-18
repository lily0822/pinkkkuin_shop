import { NextRequest, NextResponse } from "next/server";
import { authJsonError, createSupabaseRouteClient } from "@/lib/supabase/route";
import { normalizeProfileInput, validateProfileInput } from "@/lib/member/validation";
import { isMemberDisabled } from "@/lib/member/status";
import { findMemberIdByPhone, PHONE_ALREADY_USED_MESSAGE } from "@/lib/member/phone-uniqueness";

export const dynamic = "force-dynamic";

function unauthorized() {
  return authJsonError("請先登入會員。", 401);
}

export async function GET(request: NextRequest) {
  const response = NextResponse.json({ ok: true });
  const supabase = createSupabaseRouteClient(request, response);
  const { data: userData, error: userError } = await supabase.auth.getUser();
  const user = userData.user;
  if (userError || !user) return unauthorized();
  if (await isMemberDisabled(supabase, user.id)) return authJsonError("會員帳號目前已停用。", 403);

  const { data, error } = await supabase
    .from("member_profiles")
    .select("user_id,display_name,phone,status,created_at,updated_at")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) return authJsonError("會員資料讀取失敗，請稍後再試。", 500);
  return NextResponse.json({
    ok: true,
    email: user.email || "",
    emailVerified: Boolean(user.email_confirmed_at),
    profile: data
      ? {
          displayName: data.display_name || "",
          phone: data.phone || "",
          status: data.status || "active",
        }
      : null,
  });
}

export async function PUT(request: NextRequest) {
  const response = NextResponse.json({ ok: true });
  const supabase = createSupabaseRouteClient(request, response);
  const { data: userData, error: userError } = await supabase.auth.getUser();
  const user = userData.user;
  if (userError || !user) return unauthorized();
  if (await isMemberDisabled(supabase, user.id)) return authJsonError("會員帳號目前已停用。", 403);

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return authJsonError("請確認輸入內容後再試。");
  }

  const input = normalizeProfileInput(body);
  const validationError = validateProfileInput(input);
  if (validationError) return authJsonError(validationError);

  // 應用層先查一次手機是不是已經被「別人」用掉——自己的帳號沿用原號碼
  // 不算重複。資料庫那邊的 partial unique index（member_profiles.phone，
  // 只對非空值生效）是第二道保險，防同時送出的競態；索引還沒套用前，
  // 這裡的應用層檢查是唯一的防線。
  if (input.phone) {
    try {
      const ownerId = await findMemberIdByPhone(input.phone);
      if (ownerId && ownerId !== user.id) {
        return authJsonError(PHONE_ALREADY_USED_MESSAGE, 409);
      }
    } catch {
      return authJsonError("會員資料儲存失敗，請稍後再試。", 500);
    }
  }

  const { data, error } = await supabase
    .from("member_profiles")
    .upsert({
      user_id: user.id,
      display_name: input.displayName || null,
      phone: input.phone || null,
      status: "active",
    })
    .select("display_name,phone,status")
    .single();

  if (error) {
    // 23505 = unique_violation——資料庫的 partial unique index 套用後才會
    // 真的觸發，是應用層檢查沒擋到的競態情況（例如兩個分頁同時送出）。
    if (error.code === "23505") return authJsonError(PHONE_ALREADY_USED_MESSAGE, 409);
    return authJsonError("會員資料儲存失敗，請稍後再試。", 500);
  }
  return NextResponse.json({
    ok: true,
    profile: {
      displayName: data.display_name || "",
      phone: data.phone || "",
      status: data.status || "active",
    },
  });
}
