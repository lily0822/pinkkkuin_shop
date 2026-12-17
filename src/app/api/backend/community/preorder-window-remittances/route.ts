import { NextRequest, NextResponse } from "next/server";
import {
  backendAuthJsonError,
  getBackendRuntime,
  isBackendSessionValid,
  isSameOriginMutation,
  shouldRequireBackendAuth,
} from "@/lib/backend-auth";
import { backendRateLimit } from "@/lib/backend-security";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { getLineUserBindingLabelsBatch } from "@/lib/line/live-bindings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function guardBackendRequest(request: NextRequest, mutation = false) {
  if (getBackendRuntime() === "unknown") {
    return new NextResponse("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  if (!shouldRequireBackendAuth()) return null;
  if (!(await isBackendSessionValid(request))) return backendAuthJsonError();
  if (mutation && !isSameOriginMutation(request)) return backendAuthJsonError("請從後台頁面操作。", 403);
  return null;
}

type RemittanceRow = {
  id: string;
  user_id: string;
  order_item_ids: string[];
  bank_name: string;
  account_last5: string;
  reported_amount: number;
  expected_amount_at_submit: number;
  status: string;
  reviewed_at: string | null;
  created_at: string;
};

// 預購匯款核對——列出 preorder_remittances。改成「後台核對完才算已
// 付款」規則之後，這裡只列 status='pending'（核對中、還沒處理過）的
// 申報，核對完成／退回之後就會自然從這份清單消失，不用再靠
// reviewed_at 是否為 null 判斷（status 才是真正的狀態來源，reviewed_at
// 只是「處理時間」的旁註）。涵蓋的商品項目用 order_item_ids 另外查
// order_items 補上名稱/數量，方便後台核對金額對不對。
export async function GET(request: NextRequest) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_window_remittances_get", 80);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  const url = new URL(request.url);
  const onlyUnreviewed = url.searchParams.get("unreviewed") === "1";

  try {
    const supabase = createSupabaseServiceClient();
    let query = supabase.from("preorder_remittances").select("*").order("created_at", { ascending: false }).limit(200);
    if (onlyUnreviewed) query = query.eq("status", "pending");
    const { data } = await query;
    const rows = (data as RemittanceRow[] | null) || [];

    const userIds = [...new Set(rows.map((row) => row.user_id))];
    const lineUserIdByUserId = new Map<string, string>();
    if (userIds.length) {
      const { data: links } = await supabase.from("member_line_accounts").select("user_id,line_user_id").in("user_id", userIds);
      (links || []).forEach((link) => lineUserIdByUserId.set(link.user_id as string, link.line_user_id as string));
    }
    const lineUserIds = [...new Set([...lineUserIdByUserId.values()])];
    const bindingLabels = lineUserIds.length ? await getLineUserBindingLabelsBatch(lineUserIds) : new Map();

    const allItemIds = [...new Set(rows.flatMap((row) => row.order_item_ids || []))];
    const itemSummaryById = new Map<string, { productName: string; quantity: number }>();
    if (allItemIds.length) {
      const { data: itemRows } = await supabase.from("order_items").select("id,product_name,quantity").in("id", allItemIds);
      (itemRows || []).forEach((item) => itemSummaryById.set(item.id as string, { productName: item.product_name as string, quantity: item.quantity as number }));
    }

    const remittances = rows.map((row) => {
      const lineUserId = lineUserIdByUserId.get(row.user_id);
      const binding = lineUserId ? bindingLabels.get(lineUserId) : undefined;
      return {
        id: row.id,
        customerName: binding?.value || "（尚未綁定）",
        bankName: row.bank_name,
        accountLast5: row.account_last5,
        reportedAmount: Number(row.reported_amount || 0),
        expectedAmount: Number(row.expected_amount_at_submit || 0),
        status: row.status,
        reviewedAt: row.reviewed_at,
        createdAt: row.created_at,
        items: (row.order_item_ids || []).map((id) => itemSummaryById.get(id) || { productName: "（商品已不存在）", quantity: 0 }),
      };
    });

    return NextResponse.json({ ok: true, remittances });
  } catch (error) {
    console.error("backend preorder-window-remittances GET failed", error);
    return NextResponse.json({ ok: false, error: "讀取失敗，請稍後再試。" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const guard = await guardBackendRequest(request, true);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_window_remittances_post", 40);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  let body: { id?: unknown; action?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }
  const id = typeof body.id === "string" ? body.id : "";
  if (!id) {
    return NextResponse.json({ ok: false, error: "缺少匯款紀錄編號。" }, { status: 400 });
  }
  const action = body.action === "approve" || body.action === "reject" ? body.action : "";
  if (!action) {
    return NextResponse.json({ ok: false, error: "請提供正確的操作（核對完成或退回）。" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { error } = await supabase.rpc("review_preorder_remittance", { p_remittance_id: id, p_action: action });
    if (error) {
      console.error("review_preorder_remittance RPC failed:", error.code, error.message);
      if (error.message?.includes("already_reviewed")) {
        return NextResponse.json({ ok: false, error: "這筆已經處理過了。" }, { status: 409 });
      }
      throw error;
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("backend preorder-window-remittances POST failed", error);
    return NextResponse.json({ ok: false, error: "操作失敗，請稍後再試。" }, { status: 500 });
  }
}
