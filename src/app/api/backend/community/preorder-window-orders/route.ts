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

type ItemRow = {
  id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  created_at: string;
  orders: { order_no: string; user_id: string | null } | { order_no: string; user_id: string | null }[] | null;
  preorder_item_fulfillments: { status: string } | { status: string }[] | null;
  products: { series_id: string | null; name: string | null } | { series_id: string | null; name: string | null }[] | null;
};

function firstOf<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] || null : value;
}

// LINE 預購視窗後台管理——列出 order_items（product_type='preorder' 且有
// 對應 preorder_item_fulfillments 列，不管客人是從新視窗還是舊的官方
// LINE預購流程送出的，兩邊共用同一套表，見 migration 202612040001）。
// 客人顯示名稱用 member_line_accounts → community_line_identities 這條
// 既有的社群綁定查法（跟連線下單/許願後台同一套），不是用 orders.
// customer_name（那欄位建立訂單當下才寫一次，之後客人改綁定不會跟著
// 更新，這裡要看「現在」綁的是什麼）。
export async function GET(request: NextRequest) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_window_orders_get", 80);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { data } = await supabase
      .from("order_items")
      .select(
        "id,product_id,product_name,quantity,unit_price,created_at,orders!inner(order_no,user_id,order_type),preorder_item_fulfillments(status),products(series_id,name)",
      )
      .eq("orders.order_type", "preorder")
      .order("created_at", { ascending: false })
      .limit(500);

    const rows = (data as unknown as ItemRow[] | null) || [];
    const userIds = [...new Set(rows.map((row) => firstOf(row.orders)?.user_id).filter((id): id is string => Boolean(id)))];

    const lineUserIdByUserId = new Map<string, string>();
    if (userIds.length) {
      const { data: links } = await supabase.from("member_line_accounts").select("user_id,line_user_id").in("user_id", userIds);
      (links || []).forEach((link) => lineUserIdByUserId.set(link.user_id as string, link.line_user_id as string));
    }
    const lineUserIds = [...new Set([...lineUserIdByUserId.values()])];
    const bindingLabels = lineUserIds.length ? await getLineUserBindingLabelsBatch(lineUserIds) : new Map();

    const items = rows.map((row) => {
      const order = firstOf(row.orders);
      const fulfillment = firstOf(row.preorder_item_fulfillments);
      const product = firstOf(row.products);
      const lineUserId = order?.user_id ? lineUserIdByUserId.get(order.user_id) : undefined;
      const binding = lineUserId ? bindingLabels.get(lineUserId) : undefined;
      return {
        id: row.id,
        orderNo: order?.order_no || "",
        customerName: binding?.value || "（尚未綁定）",
        productName: row.product_name,
        seriesId: product?.series_id || null,
        quantity: row.quantity,
        unitPrice: Number(row.unit_price || 0),
        status: fulfillment?.status || "pending",
        createdAt: row.created_at,
      };
    });

    return NextResponse.json({ ok: true, items });
  } catch (error) {
    console.error("backend preorder-window-orders GET failed", error);
    return NextResponse.json({ ok: false, error: "讀取失敗，請稍後再試。" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const guard = await guardBackendRequest(request, true);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_window_orders_post", 40);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  let body: { orderItemIds?: unknown; status?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  const orderItemIds = Array.isArray(body.orderItemIds) ? body.orderItemIds.filter((id): id is string => typeof id === "string" && id.length > 0) : [];
  const status = typeof body.status === "string" ? body.status : "";
  if (!orderItemIds.length) {
    return NextResponse.json({ ok: false, error: "請至少選擇一筆。" }, { status: 400 });
  }
  if (!["pending", "confirmed", "arrived"].includes(status)) {
    return NextResponse.json({ ok: false, error: "狀態參數不正確。" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase.rpc("set_preorder_item_status", { p_order_item_ids: orderItemIds, p_status: status });
    if (error) throw error;
    return NextResponse.json({ ok: true, updated: data || 0 });
  } catch (error) {
    console.error("backend preorder-window-orders POST failed", error);
    return NextResponse.json({ ok: false, error: "操作失敗，請稍後再試。" }, { status: 500 });
  }
}
