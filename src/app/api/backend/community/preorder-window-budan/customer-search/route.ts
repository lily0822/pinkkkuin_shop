import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { backendAuthJsonError, getBackendRuntime, isBackendSessionValid, shouldRequireBackendAuth } from "@/lib/backend-auth";
import { backendRateLimit } from "@/lib/backend-security";
import { getLineUserBindingLabelsBatch } from "@/lib/line/live-bindings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const FETCH_LIMIT = 3000;
const RESULT_LIMIT = 30;

async function guardBackendRequest(request: NextRequest) {
  if (getBackendRuntime() === "unknown") {
    return new NextResponse("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  if (!shouldRequireBackendAuth()) return null;
  if (!(await isBackendSessionValid(request))) return backendAuthJsonError();
  return null;
}

// 「幫客人補單」自動完成下拉、「綁定LINE」選會員——都是同一個「搜尋
// 已經有會員帳號的客人」需求，只給 member_line_accounts 裡有紀錄的人
// （這支函式回傳的 userId 直接就是 create_admin_preorder_budan/
// bind_preorder_budan_customer 兩支 RPC 要的 p_customer_user_id／
// p_user_id）；大名稱顯示慣例照既有 preorder-window-orders 那套：有暱稱/
// IG 綁定就顯示那個，沒有才退回 LINE 名稱，小字永遠是「LINE：{LINE
// 名稱}」。
export async function GET(request: NextRequest) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_budan_customer_search", 80);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") || "").trim().toLocaleLowerCase().slice(0, 120);

  try {
    const supabase = createSupabaseServiceClient();
    const { data: links, error } = await supabase
      .from("member_line_accounts")
      .select("user_id, line_user_id")
      .order("linked_at", { ascending: false })
      .limit(FETCH_LIMIT);
    if (error) throw error;

    const rows = (links as { user_id: string; line_user_id: string }[] | null) || [];
    const lineUserIds = rows.map((r) => r.line_user_id);
    const bindingLabels = await getLineUserBindingLabelsBatch(lineUserIds);

    // LINE 顯示名稱另外從 community_line_identities 查一次（binding 標籤
    // 跟 LINE 名稱同一張表，但沒綁暱稱/IG 的客人也要有 LINE 名稱可以顯示
    // 跟搜尋，所以不能只靠 getLineUserBindingLabelsBatch 那個 Map）。
    const { data: identityRows } = await supabase
      .from("community_line_identities")
      .select("line_user_id, line_display_name")
      .in("line_user_id", lineUserIds);
    const lineNameByLineUserId = new Map(
      ((identityRows as { line_user_id: string; line_display_name: string | null }[] | null) || []).map((r) => [r.line_user_id, r.line_display_name || "LINE 使用者"]),
    );

    let customers = rows.map((row) => {
      const binding = bindingLabels.get(row.line_user_id);
      const lineDisplayName = lineNameByLineUserId.get(row.line_user_id) || "LINE 使用者";
      return {
        userId: row.user_id,
        lineUserId: row.line_user_id,
        nickname: binding?.value || lineDisplayName,
        lineDisplayName,
      };
    });

    if (q) {
      customers = customers.filter(
        (c) => c.nickname.toLocaleLowerCase().includes(q) || c.lineDisplayName.toLocaleLowerCase().includes(q),
      );
    }

    return NextResponse.json({ ok: true, customers: customers.slice(0, RESULT_LIMIT) });
  } catch {
    return NextResponse.json({ ok: false, error: "客人搜尋失敗，請稍後再試。" }, { status: 500 });
  }
}
