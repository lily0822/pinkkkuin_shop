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

function firstOf<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] || null : value;
}

type Fulfillment = { status: string; internal_note: string | null; is_budan: boolean };
type ProductSeries = { id: string; name: string } | { id: string; name: string }[] | null;
type Product = { series_id: string | null; product_series: ProductSeries };
type ItemRow = {
  id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  preorder_item_fulfillments: Fulfillment | Fulfillment[] | null;
  products: Product | Product[] | null;
};
type OrderRow = {
  id: string;
  order_no: string;
  customer_name: string;
  unbound_customer_name: string | null;
  user_id: string | null;
  legacy_remit_status: string | null;
  legacy_payable: number | null;
  legacy_remit_note: string | null;
  created_at: string;
  order_items: ItemRow[];
};

// 後台「預購訂單 → 舊單」畫面：列出所有 source='legacy_import' 的訂單，
// 整理成「系列 → 客人 → 商品」的結構（跟模板的 seed() 資料形狀刻意一
// 致，前端可以直接沿用模板的 render 邏輯）。一般的按系列／按訂單／匯款
// ／客人補單完全不會查到這些訂單（那幾支 API 都另外加了排除
// source='legacy_import' 的條件）。
export async function GET(request: NextRequest) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_legacy_get", 80);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase
      .from("orders")
      .select(
        "id,order_no,customer_name,unbound_customer_name,user_id,legacy_remit_status,legacy_payable,legacy_remit_note,created_at," +
          "order_items(id,product_name,quantity,unit_price,preorder_item_fulfillments(status,internal_note,is_budan),products(series_id,product_series(id,name)))",
      )
      .eq("order_type", "preorder")
      .eq("source", "legacy_import")
      .order("created_at", { ascending: true });
    if (error) throw error;

    const orders = (data || []) as unknown as OrderRow[];

    const userIds = [...new Set(orders.map((order) => order.user_id).filter((id): id is string => Boolean(id)))];
    const lineUserIdByUserId = new Map<string, string>();
    if (userIds.length) {
      const { data: links } = await supabase.from("member_line_accounts").select("user_id,line_user_id").in("user_id", userIds);
      (links || []).forEach((link) => lineUserIdByUserId.set(link.user_id as string, link.line_user_id as string));
    }
    const lineUserIds = [...new Set([...lineUserIdByUserId.values()])];
    const bindingLabels = lineUserIds.length ? await getLineUserBindingLabelsBatch(lineUserIds) : new Map();

    const seriesMap = new Map<string, { id: string; name: string; cus: unknown[] }>();

    for (const order of orders) {
      const firstItem = order.order_items[0];
      const product = firstItem ? firstOf(firstItem.products) : null;
      const series = product ? firstOf(product.product_series) : null;
      const seriesId = series?.id || product?.series_id || "unknown";
      const seriesName = series?.name || "（找不到舊系列）";
      if (!seriesMap.has(seriesId)) {
        seriesMap.set(seriesId, { id: seriesId, name: seriesName, cus: [] });
      }

      const lineUserId = order.user_id ? lineUserIdByUserId.get(order.user_id) : undefined;
      const binding = lineUserId ? bindingLabels.get(lineUserId) : undefined;
      const firstNote = order.order_items
        .map((row) => firstOf(row.preorder_item_fulfillments)?.internal_note || "")
        .find((note) => note && note.trim());

      const items = order.order_items.map((row) => {
        const fulfillment = firstOf(row.preorder_item_fulfillments);
        return {
          id: row.id,
          n: row.product_name,
          q: row.quantity,
          p: Number(row.unit_price || 0),
          st: fulfillment?.status || "pending",
        };
      });

      const subtotal = items.filter((item) => item.st !== "unavailable" && item.st !== "cancelled").reduce((sum, item) => sum + item.q * item.p, 0);

      seriesMap.get(seriesId)!.cus.push({
        id: order.id,
        orderNo: order.order_no,
        name: order.customer_name,
        remit: order.legacy_remit_status || "unpaid",
        bound: order.user_id || null,
        lineName: binding?.value || null,
        note: firstNote || null,
        subtotal,
        payable: order.legacy_payable != null ? Number(order.legacy_payable) : Math.max(subtotal - 20, 0),
        items,
      });
    }

    return NextResponse.json({ ok: true, data: [...seriesMap.values()] });
  } catch (error) {
    console.error("backend preorder-legacy GET failed", error);
    return NextResponse.json({ ok: false, error: "讀取失敗，請稍後再試。" }, { status: 500 });
  }
}
