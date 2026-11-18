import { NextRequest, NextResponse } from "next/server";
import {
  backendAuthJsonError,
  getBackendRuntime,
  isBackendSessionValid,
  shouldRequireBackendAuth,
} from "@/lib/backend-auth";
import { backendRateLimit } from "@/lib/backend-security";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { findMemberAccountByEmail } from "@/lib/auth/member-lookup";
import { normalizeTaiwanMobile } from "@/lib/phone";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Match = { userId: string; name: string; phone: string; email: string };

async function guardBackendRequest(request: NextRequest) {
  if (getBackendRuntime() === "unknown") {
    return new NextResponse("Not found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  if (!shouldRequireBackendAuth()) return null;
  if (!(await isBackendSessionValid(request))) return backendAuthJsonError();
  return null;
}

// 黑名單手動加入表單的「自動帶入」查詢：輸入任何一個欄位就查，依優先序
// Email > 手機 > 姓名（前端一次只會送一個欄位，這個優先序只是保險）。
// Email 一定要用 findMemberAccountByEmail()（admin.listUsers() 分頁查），
// 不能直接相信 listUsers() 回傳列表裡的 identities 欄位（已知會是 null，
// 詳見 AI_HANDOFF.md／src/lib/auth/member-lookup.ts 的註解），這支函式
// 已經處理好這個問題。手機／姓名查 member_profiles（service role 繞過
// RLS），email 另外用 admin.getUserById() 補。回傳只給姓名/手機/Email/
// userId，不印出任何一筆的手機或 Email 到伺服器日誌。
export async function POST(request: NextRequest) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_blacklist_lookup", 40);
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, error: "操作太頻繁，請稍後再試。" },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  let body: { name?: unknown; phone?: unknown; email?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的查詢條件。" }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const rawPhone = typeof body.phone === "string" ? body.phone.trim() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const phone = rawPhone ? normalizeTaiwanMobile(rawPhone) : "";

  try {
    const supabase = createSupabaseServiceClient();

    if (email) {
      const account = await findMemberAccountByEmail(email);
      if (!account) return NextResponse.json({ ok: true, matches: [] });
      const { data: profile } = await supabase
        .from("member_profiles")
        .select("display_name, phone")
        .eq("user_id", account.userId)
        .maybeSingle();
      const match: Match = {
        userId: account.userId,
        name: String(profile?.display_name || ""),
        phone: String(profile?.phone || ""),
        email,
      };
      return NextResponse.json({ ok: true, matches: [match] });
    }

    if (phone) {
      const { data: rows, error } = await supabase
        .from("member_profiles")
        .select("user_id, display_name, phone")
        .eq("phone", phone)
        .limit(10);
      if (error) throw error;
      const matches = await resolveEmailsForProfiles(supabase, rows || []);
      return NextResponse.json({ ok: true, matches });
    }

    if (name) {
      const { data: rows, error } = await supabase
        .from("member_profiles")
        .select("user_id, display_name, phone")
        .ilike("display_name", `%${name}%`)
        .limit(10);
      if (error) throw error;
      const matches = await resolveEmailsForProfiles(supabase, rows || []);
      return NextResponse.json({ ok: true, matches });
    }

    return NextResponse.json({ ok: true, matches: [] });
  } catch (error) {
    console.error("黑名單會員查詢失敗", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ ok: false, error: "查詢失敗，請稍後再試。" }, { status: 500 });
  }
}

async function resolveEmailsForProfiles(
  supabase: ReturnType<typeof createSupabaseServiceClient>,
  rows: Array<{ user_id: string; display_name: string | null; phone: string | null }>,
): Promise<Match[]> {
  const matches: Match[] = [];
  for (const row of rows) {
    const { data, error } = await supabase.auth.admin.getUserById(row.user_id);
    if (error || !data?.user) continue;
    matches.push({
      userId: row.user_id,
      name: String(row.display_name || ""),
      phone: String(row.phone || ""),
      email: String(data.user.email || ""),
    });
  }
  return matches;
}
