import { NextRequest, NextResponse } from "next/server";
import { appendSupabaseCookies, authJsonError, createSupabaseRouteClient } from "@/lib/supabase/route";
import { isMemberDisabled } from "@/lib/member/status";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

function isUuid(value: string) {
  // 原本缺一個 dash（第四段跟第五段黏在一起變成 1+12=13 字元），導致
  // 任何真實 UUID 都比對不過，orderId 永遠落到 order_no 分支去查、
  // 當然查不到——這是「展開明細顯示找不到訂單」這個 bug 的真正根因，
  // 不是權限/RLS 問題（已經用真實會員 session 直接打這支 API 重現過）。
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function mapOrderDetail(row: Record<string, unknown>, images: Map<string, string> = new Map()) {
  const items = Array.isArray(row.order_items) ? row.order_items : [];
  return {
    id: String(row.id || ""),
    orderNo: String(row.order_no || ""),
    productType: String(row.order_type || ""),
    createdAt: String(row.created_at || ""),
    subtotal: Number(row.subtotal || 0),
    shippingFee: Number(row.shipping_fee || 0),
    discountAmount: Number(row.discount_amount || 0),
    total: Number(row.total || 0),
    status: String(row.status || ""),
    paymentStatus: String(row.payment_status || ""),
    shippingStatus: String(row.shipping_status || ""),
    items: items.map((item) => {
      const record = item as Record<string, unknown>;
      return {
        id: String(record.id || ""),
        productName: String(record.product_name || "未命名商品"),
        variantSpec: String(record.variant_spec || ""),
        productType: String(record.product_type || row.order_type || ""),
        unitPrice: Number(record.unit_price || 0),
        quantity: Number(record.quantity || 0),
        subtotal: Number(record.subtotal || 0),
        imageUrl: images.get(`${record.product_id || ""}|${record.variant_id || ""}`) || images.get(`${record.product_id || ""}|`) || "",
      };
    }),
  };
}

export async function GET(request: NextRequest, context: RouteContext) {
  const cookieResponse = NextResponse.json({ ok: true });
  const supabase = createSupabaseRouteClient(request, cookieResponse);
  const { data: userData, error: userError } = await supabase.auth.getUser();
  const user = userData.user;
  if (userError || !user) {
    return appendSupabaseCookies(authJsonError("請先登入會員。", 401), cookieResponse);
  }

  if (await isMemberDisabled(supabase, user.id)) {
    return appendSupabaseCookies(authJsonError("會員帳號目前已停用。", 403), cookieResponse);
  }

  const { id } = await context.params;
  const orderId = String(id || "").trim();
  if (!orderId) {
    return appendSupabaseCookies(authJsonError("找不到訂單。", 404), cookieResponse);
  }

  let query = supabase
    .from("orders")
    .select(`
      id,
      order_no,
      order_type,
      created_at,
      subtotal,
      shipping_fee,
      discount_amount,
      total,
      status,
      payment_status,
      shipping_status,
      order_items (
        id,
        product_name,
        variant_spec,
        product_type,
        unit_price,
        quantity,
        subtotal,
        product_id,
        variant_id
      )
    `)
    .eq("user_id", user.id)
    .is("preorder_deleted_at", null);

  query = isUuid(orderId) ? query.eq("id", orderId) : query.eq("order_no", orderId);

  const { data, error } = await query.maybeSingle();
  if (error) {
    return appendSupabaseCookies(authJsonError("訂單資料讀取失敗，請稍後再試。", 500), cookieResponse);
  }
  if (!data) {
    return appendSupabaseCookies(authJsonError("找不到訂單。", 404), cookieResponse);
  }

  // 補上商品圖片（規格專屬圖優先，否則商品主圖）；讀不到就不顯示圖片，不影響明細。
  const images = new Map<string, string>();
  try {
    const orderItems = Array.isArray(data.order_items) ? (data.order_items as Array<Record<string, unknown>>) : [];
    const productIds = Array.from(new Set(orderItems.map((item) => String(item.product_id || "")).filter(Boolean)));
    if (productIds.length) {
      // 訂單已確認屬於這位會員；商品圖片是公開資料，改用伺服器端金鑰讀取，
      // 不受會員身分的資料表權限影響。
      const baseUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
      const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
      let imageRows: Array<{ product_id: string; variant_id: string | null; secure_url: string; sort_order: number | null; is_primary: boolean | null }> = [];
      if (baseUrl && serviceKey) {
        const url = new URL(`${baseUrl}/rest/v1/product_images`);
        url.searchParams.set("select", "product_id,variant_id,secure_url,sort_order,is_primary");
        url.searchParams.set("product_id", `in.(${productIds.join(",")})`);
        const response = await fetch(url, { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }, cache: "no-store" });
        if (response.ok) imageRows = await response.json();
      }
      const sorted = imageRows
        .filter((row) => row.secure_url)
        .sort((a, b) => Number(b.is_primary ? 1 : 0) - Number(a.is_primary ? 1 : 0) || Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0));
      for (const row of sorted) {
        const key = `${row.product_id}|${row.variant_id || ""}`;
        if (!images.has(key)) images.set(key, String(row.secure_url));
      }
    }
  } catch {
    // 圖片只是輔助資訊，失敗就略過
  }

  return appendSupabaseCookies(
    NextResponse.json({ ok: true, order: mapOrderDetail(data, images) }),
    cookieResponse,
  );
}
