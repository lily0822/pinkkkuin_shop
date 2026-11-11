import { NextRequest, NextResponse } from "next/server";
import { createSupabaseRouteClient } from "@/lib/supabase/route";
import { clearPendingSelectionCookie, clearSelectedStoreCookie } from "@/lib/checkout-convenience-store";

export async function POST(request: NextRequest) {
  const response = NextResponse.json({ ok: true });
  const supabase = createSupabaseRouteClient(request, response);
  await supabase.auth.signOut();
  // 登出要讓 7-11 選店結果失效，不要讓下一個人（共用裝置）接著用。
  clearPendingSelectionCookie(response, request);
  clearSelectedStoreCookie(response, request);
  return response;
}
