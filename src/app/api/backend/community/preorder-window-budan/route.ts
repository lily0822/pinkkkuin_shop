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
import { createSignedUrl } from "@/lib/supabase/storage";
import { getLineUserBindingLabelsBatch } from "@/lib/line/live-bindings";
import { PreorderBudanLegacyIdError, resolvePreorderBudanLegacyIds } from "@/lib/backend/preorder-budan-legacy-ids";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PHOTO_BUCKET = "community-livestream-photos";
const SIGNED_URL_TTL_SECONDS = 60 * 60;

async function guardBackendRequest(request: NextRequest, mutation = false) {
  if (getBackendRuntime() === "unknown") {
    return new NextResponse("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  if (!shouldRequireBackendAuth()) return null;
  if (!(await isBackendSessionValid(request))) return backendAuthJsonError();
  if (mutation && !isSameOriginMutation(request)) return backendAuthJsonError("請從後台頁面操作。", 403);
  return null;
}

type FulfillmentRow = { order_item_id: string; photo_storage_path: string | null };
type ItemRow = {
  id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  created_at: string;
  orders: { id: string; order_no: string; user_id: string | null; created_at: string } | { id: string; order_no: string; user_id: string | null; created_at: string }[] | null;
  preorder_item_fulfillments: FulfillmentRow | FulfillmentRow[] | null;
};

function firstOf<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] || null : value;
}

// 後台「客人補單」分頁：列出所有還沒歸類的客人補單商品（is_budan=true
// 且 classify_status='pending'），依客人（訂單 user_id）分組——跟
// preorder-window-remittances/orders 兩支既有路由同一個精神，自己重新
// 查一次全站範圍的資料，不是改既有查詢硬塞新欄位進去（那兩支本來就沒有
// 處理「還沒歸類」這個概念，硬改會讓既有查詢邏輯變得難以推理）。
export async function GET(request: NextRequest) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_window_budan_get", 80);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  try {
    const supabase = createSupabaseServiceClient();

    const [{ data: itemRows, error: itemError }, { data: seriesRows, error: seriesError }] = await Promise.all([
      supabase
        .from("order_items")
        .select(
          "id,product_name,quantity,unit_price,created_at,orders!inner(id,order_no,user_id,created_at),preorder_item_fulfillments!inner(order_item_id,photo_storage_path,is_budan,classify_status)",
        )
        .eq("orders.order_type", "preorder")
        .is("orders.preorder_deleted_at", null)
        .eq("preorder_item_fulfillments.is_budan", true)
        .eq("preorder_item_fulfillments.classify_status", "pending")
        .order("created_at", { ascending: true })
        .limit(2000),
      supabase.from("product_series").select("id,name").eq("is_private_bucket", false).not("is_legacy", "is", true).order("sort_order", { ascending: true }).order("name", { ascending: true }),
    ]);
    if (itemError) throw itemError;
    if (seriesError) throw seriesError;

    const rows = (itemRows as unknown as ItemRow[] | null) || [];
    const userIds = [...new Set(rows.map((row) => firstOf(row.orders)?.user_id).filter((id): id is string => Boolean(id)))];

    const lineUserIdByUserId = new Map<string, string>();
    if (userIds.length) {
      const { data: links } = await supabase.from("member_line_accounts").select("user_id,line_user_id").in("user_id", userIds);
      (links || []).forEach((link) => lineUserIdByUserId.set(link.user_id as string, link.line_user_id as string));
    }
    const lineUserIds = [...new Set([...lineUserIdByUserId.values()])];
    const bindingLabels = lineUserIds.length ? await getLineUserBindingLabelsBatch(lineUserIds) : new Map();
    const { data: identityRows } = lineUserIds.length
      ? await supabase.from("community_line_identities").select("line_user_id, line_display_name").in("line_user_id", lineUserIds)
      : { data: [] as { line_user_id: string; line_display_name: string | null }[] };
    const lineNameByLineUserId = new Map((identityRows || []).map((r) => [r.line_user_id, r.line_display_name || "LINE 使用者"]));

    const photoUrlByPath = new Map<string, string>();
    const photoPaths = [...new Set(rows.map((row) => firstOf(row.preorder_item_fulfillments)?.photo_storage_path).filter((p): p is string => Boolean(p)))];
    await Promise.all(
      photoPaths.map(async (path) => {
        try {
          const url = await createSignedUrl(PHOTO_BUCKET, path, SIGNED_URL_TTL_SECONDS);
          if (url) photoUrlByPath.set(path, url);
        } catch {
          // 單張照片簽名失敗不影響整批列表——前端顯示沒有照片而已。
        }
      }),
    );

    const groups = new Map<
      string,
      {
        customerId: string;
        customerName: string;
        customerSub: string;
        orderNo: string;
        submittedAt: string;
        items: { id: string; productName: string; quantity: number; unitPrice: number; photoUrl: string | null }[];
      }
    >();

    rows.forEach((row) => {
      const order = firstOf(row.orders);
      const userId = order?.user_id;
      if (!userId) return;
      const fulfillment = firstOf(row.preorder_item_fulfillments);
      const lineUserId = lineUserIdByUserId.get(userId);
      const binding = lineUserId ? bindingLabels.get(lineUserId) : undefined;
      const lineName = lineUserId ? lineNameByLineUserId.get(lineUserId) || "LINE 使用者" : "（尚未綁定）";

      if (!groups.has(userId)) {
        groups.set(userId, {
          customerId: userId,
          customerName: binding?.value || lineName,
          customerSub: lineName,
          orderNo: order?.order_no || "",
          submittedAt: order?.created_at || row.created_at,
          items: [],
        });
      }
      groups.get(userId)!.items.push({
        id: row.id,
        productName: row.product_name,
        quantity: row.quantity,
        unitPrice: Number(row.unit_price || 0),
        photoUrl: (fulfillment?.photo_storage_path && photoUrlByPath.get(fulfillment.photo_storage_path)) || null,
      });
    });

    return NextResponse.json({
      ok: true,
      groups: [...groups.values()],
      seriesOptions: (seriesRows || []).map((s) => ({ id: s.id, name: s.name })),
    });
  } catch (error) {
    console.error("backend preorder-window-budan GET failed", error);
    return NextResponse.json({ ok: false, error: "讀取失敗，請稍後再試。" }, { status: 500 });
  }
}

type ClassifyItemBody = {
  orderItemId?: unknown;
  action?: unknown;
  productId?: unknown;
  variantId?: unknown;
  seriesId?: unknown;
  productName?: unknown;
  unitPrice?: unknown;
  purchaseStatus?: unknown;
};

// 後台「歸類勾選的商品」：整批一次送出，RPC 內部是單一交易，中途任何
// 一項不合法整批一起失敗（不會部分成功部分失敗），前端照模板規格顯示
// 「哪個欄位沒填」的錯誤由前端自己在送出前先檢查一輪，這裡仍然原地
// 把每個欄位重新驗證一次（後端永遠不信任前端已經檢查過）。
export async function POST(request: NextRequest) {
  const guard = await guardBackendRequest(request, true);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_window_budan_post", 40);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  let body: { items?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  const rawItems = Array.isArray(body.items) ? (body.items as ClassifyItemBody[]) : [];
  if (!rawItems.length) {
    return NextResponse.json({ ok: false, error: "請先勾選要歸類的商品。" }, { status: 400 });
  }

  const items = rawItems.map((raw) => ({
    orderItemId: typeof raw.orderItemId === "string" ? raw.orderItemId : "",
    action: typeof raw.action === "string" ? raw.action : "",
    productId: typeof raw.productId === "string" && raw.productId ? raw.productId : null,
    variantId: typeof raw.variantId === "string" && raw.variantId ? raw.variantId : null,
    seriesId: typeof raw.seriesId === "string" && raw.seriesId ? raw.seriesId : null,
    productName: typeof raw.productName === "string" ? raw.productName.trim() : "",
    unitPrice: Number(raw.unitPrice),
    purchaseStatus: typeof raw.purchaseStatus === "string" ? raw.purchaseStatus : "pending",
  }));

  if (items.some((item) => !item.orderItemId || !item.action)) {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();

    let resolvedItems: typeof items;
    try {
      resolvedItems = await resolvePreorderBudanLegacyIds(supabase, items);
    } catch (error) {
      if (error instanceof PreorderBudanLegacyIdError) {
        return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
      }
      throw error;
    }

    const { data, error } = await supabase.rpc("classify_preorder_budan_items", { p_items: resolvedItems });
    if (error) {
      console.error("classify_preorder_budan_items RPC failed:", error.code, error.message);
      return NextResponse.json({ ok: false, error: "歸類失敗，請重新整理頁面後再試。" }, { status: 400 });
    }
    return NextResponse.json({ ok: true, count: (data as { count?: number } | null)?.count || 0 });
  } catch (error) {
    console.error("backend preorder-window-budan POST failed", error);
    return NextResponse.json({ ok: false, error: "歸類失敗，請稍後再試。" }, { status: 500 });
  }
}
