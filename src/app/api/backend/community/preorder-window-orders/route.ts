import { NextRequest, NextResponse } from "next/server";
import {
  backendAuthJsonError,
  getBackendRuntime,
  isBackendSessionValid,
  isSameOriginMutation,
  shouldRequireBackendAuth,
} from "@/lib/backend-auth";
import { backendRateLimit } from "@/lib/backend-security";
import { listBackendSeries } from "@/lib/backend/product-series-sync";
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
  variant_id: string | null;
  variant_spec: string | null;
  quantity: number;
  unit_price: number;
  preorder_item_fulfillments: Fulfillment | Fulfillment[] | null;
  products: ItemProduct | ItemProduct[] | null;
};

type Fulfillment = {
  status: string;
  internal_note: string;
  paid_amount: number;
  remittance_id: string | null;
  catalog_snapshot: { seriesId?: string | null; seriesName?: string | null; imageUrl?: string | null } | null;
};
type ItemProduct = { series_id: string | null; image_url: string | null; product_series: { name: string } | { name: string }[] | null };
type OrderRow = {
  id: string;
  order_no: string;
  customer_name: string;
  user_id: string | null;
  status: string;
  source: string;
  created_at: string;
  order_items: ItemRow[];
};

const PAGE_SIZE = 100;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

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
    const canEditNotes = shouldRequireBackendAuth();
    const rawOffset = Number(request.nextUrl.searchParams.get("offset") || 0);
    const offset = Number.isSafeInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;
    const { data, error } = await supabase
      .from("orders")
      .select(
        "id,order_no,customer_name,user_id,status,source,created_at,order_items(id,product_id,product_name,variant_id,variant_spec,quantity,unit_price,preorder_item_fulfillments(status,internal_note,paid_amount,remittance_id,catalog_snapshot),products(series_id,image_url,product_series(name)))",
      )
      .eq("order_type", "preorder")
      .neq("source", "legacy_import")
      .is("preorder_deleted_at", null)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + PAGE_SIZE);
    if (error) throw error;

    const orders = ((data || []) as unknown as OrderRow[]).slice(0, PAGE_SIZE);
    const userIds = [...new Set(orders.map((order) => order.user_id).filter((id): id is string => Boolean(id)))];

    const lineUserIdByUserId = new Map<string, string>();
    if (userIds.length) {
      const { data: links } = await supabase.from("member_line_accounts").select("user_id,line_user_id").in("user_id", userIds);
      (links || []).forEach((link) => lineUserIdByUserId.set(link.user_id as string, link.line_user_id as string));
    }
    const lineUserIds = [...new Set([...lineUserIdByUserId.values()])];
    const bindingLabels = lineUserIds.length ? await getLineUserBindingLabelsBatch(lineUserIds) : new Map();

    const items = orders.flatMap((order) => order.order_items.map((row) => {
      const fulfillment = firstOf(row.preorder_item_fulfillments);
      const snapshot = fulfillment?.catalog_snapshot;
      const product = firstOf(row.products);
      const lineUserId = order.user_id ? lineUserIdByUserId.get(order.user_id) : undefined;
      const binding = lineUserId ? bindingLabels.get(lineUserId) : undefined;
      return {
        id: row.id,
        orderId: order.id,
        orderNo: order.order_no,
        canDeleteOrder: canEditNotes && order.source === "line_preorder_registration",
        customerKey: order.user_id || order.order_no,
        customerName: binding?.value || order.customer_name || "（尚未綁定）",
        // 按客人分頁客人列要顯示「LINE：名稱」或「沒連LINE」（只讀顯示用，
        // 不寫回任何資料）；判斷邏輯跟 preorder-window-remittances 的
        // bindingLabels 查法完全一樣（member_line_accounts → LINE 綁定），
        // 只是這裡額外把布林值／名稱回傳給前端。
        lineBound: Boolean(lineUserId),
        lineName: binding?.value || "",
        productId: row.product_id,
        productName: row.product_name,
        variantId: row.variant_id,
        variantSpec: row.variant_spec,
        imageUrl: snapshot?.imageUrl || product?.image_url || "",
        seriesId: snapshot?.seriesId || product?.series_id || null,
        seriesName: snapshot?.seriesName || firstOf(product?.product_series || null)?.name || "",
        quantity: row.quantity,
        unitPrice: Number(row.unit_price || 0),
        status: order.status === "cancelled" ? "cancelled" : fulfillment?.status || "pending",
        managed: Boolean(fulfillment),
        hasPayment: Boolean(fulfillment && (Number(fulfillment.paid_amount) > 0 || fulfillment.remittance_id)),
        canEditNotes: canEditNotes && Boolean(fulfillment),
        internalNote: canEditNotes ? fulfillment?.internal_note || "" : "",
        createdAt: order.created_at,
      };
    }));

    const seriesIds = [...new Set(items.flatMap((item) => item.seriesId ? [item.seriesId] : []))];
    const series = (await listBackendSeries(seriesIds)).map((row) => ({
      id: row.id, name: row.name, coverImageUrl: row.coverImageUrl, preorderType: row.preorderType,
      deadline: row.deadline, japanShipDisplay: row.japanShipDisplay, orderStatus: row.orderStatus,
      shippingStatus: row.shippingStatus, productCount: row.productCount, sortOrder: row.sortOrder,
      // 退回重做第三輪第9點：私人訂購固定 bucket 沒有真的排序／收單時間
      // （DB 欄位是 null，但 listBackendSeries() 會 fallback 成 0／格式化
      // 字串），轉給前台多帶這個旗標，讓訂單頁改顯示「—」，不是新建 API。
      isPrivateBucket: row.isPrivateBucket === true,
    }));
    return NextResponse.json({ ok: true, items, series, hasMore: (data?.length || 0) > PAGE_SIZE, nextOffset: offset + orders.length });
  } catch (error) {
    console.error("backend preorder-window-orders GET failed", error);
    return NextResponse.json({ ok: false, error: "讀取失敗，請稍後再試。" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const guard = await guardBackendRequest(request, true);
  if (guard) return guard;
  if (!shouldRequireBackendAuth()) return backendAuthJsonError("請在啟用管理員登入的環境刪除訂單。", 403);

  const rate = await backendRateLimit(request, "backend_preorder_window_orders_delete", 20);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  const orderId = request.nextUrl.searchParams.get("id");
  if (!orderId || !UUID.test(orderId)) {
    return NextResponse.json({ ok: false, error: "訂單編號不正確。" }, { status: 400 });
  }

  try {
    const { error } = await createSupabaseServiceClient().rpc("delete_line_preorder_order", { p_order_id: orderId });
    if (error?.code === "P0002") return NextResponse.json({ ok: false, error: "找不到這筆 LINE 預購訂單。" }, { status: 404 });
    if (error?.code === "P0001") return NextResponse.json({ ok: false, error: error.message }, { status: 409 });
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("backend preorder-window-orders DELETE failed", error);
    return NextResponse.json({ ok: false, error: "刪除失敗，請稍後再試。" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const guard = await guardBackendRequest(request, true);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_window_orders_post", 40);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  let body: { orderItemIds?: unknown; status?: unknown; internalNote?: unknown; orderItemId?: unknown; partialBoughtQty?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  // 「買到部分」拆單：{ orderItemId, partialBoughtQty }，跟批次改狀態的
  // { orderItemIds, status } 分開判斷（這個動作只能一列一列做，拆完的兩
  // 列要分別顯示拆單結果，不適合塞進批次那條路徑）。
  if (body?.partialBoughtQty !== undefined || (typeof body?.orderItemId === "string" && body?.orderItemIds === undefined && body?.status === undefined && body?.internalNote === undefined)) {
    const orderItemId = typeof body.orderItemId === "string" ? body.orderItemId : "";
    const boughtQty = Number(body.partialBoughtQty);
    if (!orderItemId || !UUID.test(orderItemId)) {
      return NextResponse.json({ ok: false, error: "品項編號不正確。" }, { status: 400 });
    }
    if (!Number.isInteger(boughtQty) || boughtQty < 1) {
      return NextResponse.json({ ok: false, error: "買到數量不正確。" }, { status: 400 });
    }
    try {
      const supabase = createSupabaseServiceClient();
      const { data, error } = await supabase.rpc("split_preorder_item_partial", {
        p_order_item_id: orderItemId,
        p_bought_qty: boughtQty,
      });
      if (error) {
        const message = error.message || "";
        if (message.includes("quantity_too_small")) return NextResponse.json({ ok: false, error: "這個品項數量不到 2 件，不能拆。" }, { status: 409 });
        if (message.includes("bought_qty_out_of_range")) return NextResponse.json({ ok: false, error: "買到數量超出範圍。" }, { status: 400 });
        if (message.includes("already_paid")) return NextResponse.json({ ok: false, error: "這個品項已經進入匯款流程，不能拆。" }, { status: 409 });
        if (message.includes("invalid_status")) return NextResponse.json({ ok: false, error: "這個品項目前的狀態不能拆。" }, { status: 409 });
        if (message.includes("item_not_found") || message.includes("fulfillment_not_found")) return NextResponse.json({ ok: false, error: "找不到這個預購品項。" }, { status: 404 });
        throw error;
      }
      return NextResponse.json({ ok: true, ...(data as Record<string, unknown>) });
    } catch (error) {
      console.error("backend preorder-window-orders split POST failed", error);
      return NextResponse.json({ ok: false, error: "操作失敗，請稍後再試。" }, { status: 500 });
    }
  }

  const orderItemIds = Array.isArray(body?.orderItemIds)
    ? [...new Set(body.orderItemIds.filter((id): id is string => typeof id === "string" && UUID.test(id)))]
    : [];
  const status = typeof body?.status === "string" ? body.status : "";
  if (!orderItemIds.length || orderItemIds.length > 100) {
    return NextResponse.json({ ok: false, error: "請至少選擇一筆。" }, { status: 400 });
  }
  const note = body.internalNote;
  if (note !== undefined ? orderItemIds.length !== 1 || typeof note !== "string" || note.length > 500 :
    !["pending", "confirmed", "arrived", "unavailable"].includes(status)) {
    return NextResponse.json({ ok: false, error: "狀態參數不正確。" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    if (typeof note === "string") {
      if (!shouldRequireBackendAuth()) return backendAuthJsonError("請在啟用管理員登入的環境編輯內部備註。", 403);
      const { data, error } = await supabase.from("preorder_item_fulfillments")
        .update({ internal_note: note.trim() }).eq("order_item_id", orderItemIds[0]).select("order_item_id").maybeSingle();
      if (error) throw error;
      if (!data) return NextResponse.json({ ok: false, error: "找不到預購品項。" }, { status: 404 });
      return NextResponse.json({ ok: true, internalNote: note.trim() });
    }
    const { data, error } = await supabase.rpc("set_preorder_item_status", { p_order_item_ids: orderItemIds, p_status: status });
    if (error) throw error;
    if (!data) return NextResponse.json({ ok: false, error: "這個品項已取消、已進入匯款流程，或已無法更新。" }, { status: 409 });
    return NextResponse.json({ ok: true, updated: data || 0 });
  } catch (error) {
    console.error("backend preorder-window-orders POST failed", error);
    return NextResponse.json({ ok: false, error: "操作失敗，請稍後再試。" }, { status: 500 });
  }
}
