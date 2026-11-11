import { NextRequest, NextResponse } from "next/server";
import { fetchEmailOrdersByOrderNos, sendOrderCreatedEmail } from "@/lib/email/order-notifications";
import { sendOrderCreatedLineNotification } from "@/lib/line/admin-notifications";
import { sendMemberLineOrderNotification } from "@/lib/line/member-notifications";
import { isMemberDisabled } from "@/lib/member/status";
import { appendSupabaseCookies, createSupabaseRouteClient } from "@/lib/supabase/route";

type CheckoutItemInput = {
  productId?: unknown;
  variantId?: unknown;
  quantity?: unknown;
};

type CheckoutPayload = {
  customer?: {
    name?: unknown;
    phone?: unknown;
    email?: unknown;
  };
  recipient?: {
    name?: unknown;
    phone?: unknown;
  };
  shipping?: {
    method?: unknown;
    postalCode?: unknown;
    address?: unknown;
    meetupConfirmed?: unknown;
    meetup_confirmed?: unknown;
  };
  payment?: {
    method?: unknown;
  };
  items?: CheckoutItemInput[];
  note?: unknown;
};

type StorefrontOrderResult = {
  orderNo?: string;
  orderType?: string;
  checkoutGroupId?: string;
  subtotal?: number;
  shippingFee?: number;
  discountAmount?: number;
  total?: number;
  paymentStatus?: string;
  shippingStatus?: string;
  status?: string;
};

type StorefrontRpcResult = {
  checkoutGroupId?: string;
  orders?: StorefrontOrderResult[];
} & StorefrontOrderResult;

type ProductTypeRow = {
  id: string;
  legacy_id: string | null;
  product_type: "stock" | "preorder";
};

function jsonError(message: string, status = 400) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeQuantity(value: unknown) {
  const quantity = Math.floor(Number(value));
  return Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
}

function normalizeBoolean(value: unknown) {
  return value === true || value === "true" || value === 1 || value === "1";
}

function normalizePayload(input: CheckoutPayload) {
  return {
    customer: {
      name: text(input.customer?.name),
      phone: text(input.customer?.phone),
      email: text(input.customer?.email),
    },
    recipient: {
      name: text(input.recipient?.name),
      phone: text(input.recipient?.phone),
    },
    shipping: {
      method: text(input.shipping?.method),
      postalCode: text(input.shipping?.postalCode),
      address: text(input.shipping?.method) === "home_delivery" ? text(input.shipping?.address) : "",
      meetupConfirmed:
        text(input.shipping?.method) === "meetup"
          ? normalizeBoolean(input.shipping?.meetupConfirmed ?? input.shipping?.meetup_confirmed)
          : false,
    },
    payment: {
      method: text(input.payment?.method) || "pending",
    },
    note: text(input.note),
    items: Array.isArray(input.items)
      ? input.items.map((item) => ({
          productId: text(item.productId),
          variantId: text(item.variantId) || null,
          quantity: normalizeQuantity(item.quantity),
        }))
      : [],
  };
}

function isTaiwanMobile(value: string) {
  return /^09\d{8}$/.test(value);
}

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validatePayload(payload: ReturnType<typeof normalizePayload>) {
  if (!payload.items.length) return "購物車是空的，請先選擇商品。";
  if (!payload.customer.name) return "請填寫顧客姓名。";
  if (!isTaiwanMobile(payload.customer.phone)) return "請填寫 09 開頭的 10 位手機號碼。";
  if (!isEmail(payload.customer.email)) return "請填寫正確的 Email。";
  if (!payload.recipient.name) return "請填寫收件人姓名。";
  if (!isTaiwanMobile(payload.recipient.phone)) return "請填寫收件人 09 開頭的 10 位手機號碼。";
  if (!payload.shipping.method) return "請選擇配送方式。";
  if (payload.shipping.method === "convenience_store") return "超商取貨尚未開放，請選擇其他配送方式。";
  if (payload.shipping.method === "home_delivery") return "宅配目前暫不提供，請選擇其他配送方式。";
  if (payload.shipping.method === "meetup" && !payload.shipping.meetupConfirmed) return "請先確認 LINE 面交。";
  return "";
}

function normalizeOrders(result: unknown) {
  const rpcResult = result as StorefrontRpcResult | null;
  if (Array.isArray(rpcResult?.orders)) return rpcResult.orders;
  if (rpcResult && typeof rpcResult === "object" && rpcResult.orderNo) return [rpcResult];
  return [];
}

function isUuid(value: string) {
  // 原本缺一個 dash（第四段跟第五段黏成 1+12=13 字元），任何真實 UUID
  // 都比對不過——這支函式判斷結果會讓 fetchProductTypes() 把所有真實
  // UUID 商品 id 都錯誤歸類成「legacy id」去查 legacy_id 欄位，沒有
  // legacy_id 的商品（沒設過 legacy_id 的）會查不到、觸發「商品資料
  // 驗證失敗」擋掉面交結帳，是跟會員訂單明細同一個根因的另一個真實
  // 受影響處，一起修正。
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function postgrestInList(values: string[]) {
  return values.map((value) => `"${value.replace(/"/g, '\\"')}"`).join(",");
}

async function fetchProductTypes(supabaseUrl: string, supabaseKey: string, productIds: string[]) {
  const uniqueIds = Array.from(new Set(productIds.filter(Boolean)));
  const uuidIds = uniqueIds.filter(isUuid);
  const legacyIds = uniqueIds.filter((id) => !isUuid(id));
  const headers = {
    apikey: supabaseKey,
    Authorization: `Bearer ${supabaseKey}`,
  };

  async function read(path: string) {
    const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, { headers, cache: "no-store" });
    if (!response.ok) throw new Error("商品資料驗證失敗，請稍後再試。");
    return (await response.json()) as ProductTypeRow[];
  }

  const rows: ProductTypeRow[] = [];
  const select = encodeURIComponent("id,legacy_id,product_type");
  if (uuidIds.length) {
    rows.push(...await read(`products?select=${select}&id=in.(${postgrestInList(uuidIds)})`));
  }
  if (legacyIds.length) {
    rows.push(...await read(`products?select=${select}&legacy_id=in.(${postgrestInList(legacyIds)})`));
  }

  return rows;
}

// 面交只給預購（現貨不提供面交）；現貨跟預購不能同一次結帳送出。
// 這兩條都要看購物車裡每個商品的實際 product_type，所以合併成一支，
// 只查一次商品類型。
async function validateItemComposition(payload: ReturnType<typeof normalizePayload>, supabaseUrl: string, supabaseKey: string) {
  const productRows = await fetchProductTypes(supabaseUrl, supabaseKey, payload.items.map((item) => item.productId));
  const typeById = new Map<string, ProductTypeRow["product_type"]>();
  productRows.forEach((row) => {
    typeById.set(row.id, row.product_type);
    if (row.legacy_id) typeById.set(row.legacy_id, row.product_type);
  });

  const hasMissingProduct = payload.items.some((item) => !typeById.has(item.productId));
  if (hasMissingProduct) return "商品資料驗證失敗，請重新整理後再試。";

  const hasStock = payload.items.some((item) => typeById.get(item.productId) === "stock");
  const hasPreorder = payload.items.some((item) => typeById.get(item.productId) === "preorder");
  if (hasStock && hasPreorder) return "現貨與預購請分開結帳。";
  if (payload.shipping.method === "meetup" && hasStock) return "現貨商品不提供面交。";
  return "";
}

export async function POST(request: NextRequest) {
  const supabaseUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const supabaseKey = process.env.SUPABASE_ANON_KEY?.trim();
  if (!supabaseUrl || !supabaseKey) return jsonError("訂單系統尚未設定完成。", 500);
  const cookieResponse = NextResponse.json({ ok: true });
  const supabase = createSupabaseRouteClient(request, cookieResponse);

  let body: CheckoutPayload;
  try {
    body = await request.json();
  } catch {
    return jsonError("送出的資料格式不正確。");
  }

  const payload = normalizePayload(body);
  const validationError = validatePayload(payload);
  if (validationError) return jsonError(validationError);
  try {
    const compositionError = await validateItemComposition(payload, supabaseUrl, supabaseKey);
    if (compositionError) return jsonError(compositionError);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "商品資料驗證失敗，請稍後再試。", 500);
  }

  const { data: userData } = await supabase.auth.getUser();
  if (userData.user && await isMemberDisabled(supabase, userData.user.id)) {
    return appendSupabaseCookies(
      jsonError("會員帳號目前已停用，請登出後以訪客身分結帳或聯繫客服。", 403),
      cookieResponse,
    );
  }

  const { data: result, error } = await supabase.rpc("create_storefront_order", { payload });
  if (error) {
    return appendSupabaseCookies(
      jsonError(error.message || "訂單建立失敗，請稍後再試。", 400),
      cookieResponse,
    );
  }

  const orders = normalizeOrders(result);
  const checkoutGroupId =
    result && typeof result === "object" && "checkoutGroupId" in result
      ? String((result as { checkoutGroupId?: unknown }).checkoutGroupId || "")
      : orders[0]?.checkoutGroupId || "";

  const emailOrders = await fetchEmailOrdersByOrderNos(
    orders.map((order) => order.orderNo || "").filter(Boolean),
  );
  await sendOrderCreatedEmail(emailOrders);
  await sendOrderCreatedLineNotification(emailOrders);
  await sendMemberLineOrderNotification("order_created", emailOrders);

  return appendSupabaseCookies(
    NextResponse.json({
      ok: true,
      checkoutGroupId: checkoutGroupId || null,
      orders,
      order: orders[0] || null,
    }),
    cookieResponse,
  );
}
