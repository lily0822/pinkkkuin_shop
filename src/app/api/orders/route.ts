import { NextRequest, NextResponse } from "next/server";
import { fetchEmailOrdersByOrderNos, sendOrderCreatedEmail } from "@/lib/email/order-notifications";
import { sendMemberLineOrderNotification } from "@/lib/line/member-notifications";
import { sendAdminOrderCreatedPush } from "@/lib/push/order-notifications";
import { isMemberDisabled } from "@/lib/member/status";
import { appendSupabaseCookies, createSupabaseRouteClient } from "@/lib/supabase/route";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { isStorefrontCustomerBlacklisted } from "@/lib/blacklist";
import { isSiteFeatureEnabled } from "@/lib/site-feature-flags";
import {
  CREDIT_CARD_DATA_ERROR,
  containsCreditCardNumber,
  validateEcpayReceiverName,
  validateEcpayReceiverPhone,
} from "@/lib/checkout";
import {
  computeStockCartHash,
  readSelectedStoreCookie,
  verifySelectedStoreToken,
} from "@/lib/checkout-convenience-store";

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
  shoppingNoticeAgreed?: unknown;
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
    shoppingNoticeAgreed: normalizeBoolean(input.shoppingNoticeAgreed),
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
  const freeTextFields = [
    payload.customer.name,
    payload.customer.email,
    payload.recipient.name,
    payload.shipping.postalCode,
    payload.shipping.address,
    payload.note,
  ];
  if (freeTextFields.some(containsCreditCardNumber)) return CREDIT_CARD_DATA_ERROR;
  if (!payload.items.length) return "購物車是空的，請先選擇商品。";
  if (!payload.customer.name) return "請填寫顧客姓名。";
  if (!isTaiwanMobile(payload.customer.phone)) return "請填寫 09 開頭的 10 位手機號碼。";
  if (!isEmail(payload.customer.email)) return "請填寫正確的 Email。";
  if (!payload.recipient.name) return "請填寫收件人姓名。";
  if (!isTaiwanMobile(payload.recipient.phone)) return "請填寫收件人 09 開頭的 10 位手機號碼。";
  if (!payload.shipping.method) return "請選擇配送方式。";
  if (payload.shipping.method === "home_delivery") return "宅配目前暫不提供，請選擇其他配送方式。";
  if (payload.shipping.method === "meetup" && !payload.shipping.meetupConfirmed) return "請先確認 LINE 面交。";

  if (payload.shipping.method === "convenience_store") {
    const nameError = validateEcpayReceiverName(payload.recipient.name);
    if (nameError) return nameError;
    const phoneError = validateEcpayReceiverPhone(payload.recipient.phone);
    if (phoneError) return phoneError;
    if (payload.payment.method !== "credit_card") return "請選擇付款方式。";
    if (!payload.shoppingNoticeAgreed) return "請先閱讀並勾選同意購物須知。";
  }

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

// 面交只給預購（現貨不提供面交）；7-11 超商取貨只給現貨（預購不提供
// 超商取貨，對稱同一條規則）；現貨跟預購不能同一次結帳送出。這些都要
// 看購物車裡每個商品的實際 product_type，所以合併成一支，只查一次
// 商品類型。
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
  if (payload.shipping.method === "convenience_store" && hasPreorder) return "預購商品不提供 7-11 超商取貨。";

  // 預購前台暫時關閉（運營管理 > 網站功能開關 > 預購）時，伺服器端也要擋，
  // 不能只靠前端把商品/入口藏起來——面交只給預購用，所以關掉預購同時
  // 也會擋掉面交（有面交就一定有預購商品，上面的規則已經保證這點）。
  if (hasPreorder && !(await isSiteFeatureEnabled("preorder"))) {
    return "預購服務目前暫停，請稍後再試。";
  }
  return "";
}

// 7-11 門市選擇結果只看伺服器端這個簽章 cookie（見
// checkout-convenience-store.ts），完全不採用前端送來的任何門市欄位——
// 就算有人竄改前端送出的門市資料，這裡也不會讀取那些欄位。cartHash
// 要跟這次請求裡的現貨商品一致，購物車換過（或 cookie 過期/被清掉）
// 都會被這裡擋下，要求使用者重新選店。
type ResolveConvenienceStoreResult =
  | { ok: true; error?: undefined; store: { storeId: string; storeName: string; storeAddress: string } }
  | { ok: false; error: string; store?: undefined };

function resolveConvenienceStore(
  request: NextRequest,
  payload: ReturnType<typeof normalizePayload>,
): ResolveConvenienceStoreResult {
  const selected = verifySelectedStoreToken(readSelectedStoreCookie(request));
  if (!selected) return { ok: false, error: "請重新選擇 7-11 門市。" };

  const cartHash = computeStockCartHash(payload.items.map((item) => ({ productId: item.productId, quantity: item.quantity })));
  if (selected.cartHash !== cartHash) return { ok: false, error: "購物車內容已變更，請重新選擇 7-11 門市。" };

  return { ok: true, store: { storeId: selected.storeId, storeName: selected.storeName, storeAddress: selected.storeAddress } };
}

export async function POST(request: NextRequest) {
  const supabaseUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const supabaseKey = process.env.SUPABASE_ANON_KEY?.trim();
  if (!supabaseUrl || !supabaseKey) return jsonError("訂單系統尚未設定完成。", 500);
  const cookieResponse = NextResponse.json({ ok: true });
  const supabase = createSupabaseRouteClient(request, cookieResponse);

  // 不開放訪客結帳：未登入一律擋在這裡，不能只靠前端（結帳頁本身也會在
  // Server Component 擋，見 src/app/(site)/checkout/page.tsx）。前端收到
  // 401 會導去登入頁，購物車是 localStorage，不受這次請求失敗影響。
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    return appendSupabaseCookies(jsonError("請先登入會員後再結帳。", 401), cookieResponse);
  }
  if (await isMemberDisabled(supabase, userData.user.id)) {
    return appendSupabaseCookies(jsonError("會員帳號目前已停用，請聯繫客服。", 403), cookieResponse);
  }

  let body: CheckoutPayload;
  try {
    body = await request.json();
  } catch {
    return jsonError("送出的資料格式不正確。");
  }

  const payload = normalizePayload(body);

  // 聯絡資料（姓名/手機/Email）以會員資料為準，不信任前端送來的值：會員資料裡
  // 有值的欄位一律由伺服器覆蓋（前端也把這三格鎖唯讀，但這裡才是唯一防線）。
  // 會員資料缺的欄位（例如 LINE 登入沒有真 Email）才採用客人自己填的值。
  // 下面黑名單檢查讀的也是覆蓋後的 payload.customer.phone。
  const { data: memberProfile } = await supabase
    .from("member_profiles")
    .select("display_name,phone")
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (memberProfile?.display_name) payload.customer.name = text(memberProfile.display_name);
  if (memberProfile?.phone) payload.customer.phone = text(memberProfile.phone);
  const memberEmail = userData.user.email || "";
  if (memberEmail && !memberEmail.endsWith(".invalid")) payload.customer.email = memberEmail;

  const validationError = validatePayload(payload);
  if (validationError) return jsonError(validationError);

  // 黑名單：帳號（登入會員 email）、結帳表單填的客人手機、會員資料裡存的
  // 手機（member_profiles.phone，可能跟結帳表單臨時填的不同支）三者任一
  // 符合門檻就擋，不建立訂單、不扣庫存。門檻讀後台設定，不寫死。查
  // member_profiles 失敗不擋單（跟 isStorefrontCustomerBlacklisted 本身
  // 查詢失敗時 fail open 的行為一致），只記錯誤、不印手機。
  let memberProfilePhone: string | null = null;
  try {
    const service = createSupabaseServiceClient();
    const { data: profile } = await service
      .from("member_profiles")
      .select("phone")
      .eq("user_id", userData.user.id)
      .maybeSingle();
    memberProfilePhone = profile?.phone || null;
  } catch (error) {
    console.error("結帳黑名單檢查：讀取會員資料手機失敗", error instanceof Error ? error.message : "unknown");
  }

  const blacklisted = await isStorefrontCustomerBlacklisted({
    account: userData.user.email,
    phone: payload.customer.phone,
    extraPhones: [memberProfilePhone],
  });
  if (blacklisted) {
    return appendSupabaseCookies(
      NextResponse.json({ ok: false, error: "此訂單無法成立，請聯繫客服。", blocked: true }, { status: 403 }),
      cookieResponse,
    );
  }

  try {
    const compositionError = await validateItemComposition(payload, supabaseUrl, supabaseKey);
    if (compositionError) return jsonError(compositionError);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "商品資料驗證失敗，請稍後再試。", 500);
  }

  if (payload.shipping.method === "convenience_store") {
    const resolved = resolveConvenienceStore(request, payload);
    if (!resolved.ok) return jsonError(resolved.error);
    Object.assign(payload.shipping, {
      convenienceStoreType: "7-ELEVEN",
      convenienceStoreId: resolved.store.storeId,
      convenienceStoreName: resolved.store.storeName,
      convenienceStoreAddress: resolved.store.storeAddress,
    });
  }

  // 下單只能走伺服器：create_storefront_order 只開放 service_role 執行
  // （前台 anon / 登入會員都不能直接呼叫），所以黑名單、門市、購物須知等
  // 檢查不會被繞過。會員身分由上面 supabase.auth.getUser() 取得，建單後
  // 由伺服器補寫 orders.user_id（trigger 在 service_role 下抓不到 auth.uid()）。
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceKey) {
    return appendSupabaseCookies(jsonError("訂單系統尚未設定完成。", 500), cookieResponse);
  }
  const serviceHeaders = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
  };

  let result: unknown;
  try {
    const rpcResponse = await fetch(`${supabaseUrl}/rest/v1/rpc/create_storefront_order`, {
      method: "POST",
      headers: serviceHeaders,
      body: JSON.stringify({ payload }),
      cache: "no-store",
    });
    const rpcBody = await rpcResponse.json().catch(() => null);
    if (!rpcResponse.ok) {
      const message = rpcBody && typeof rpcBody === "object" && "message" in rpcBody
        ? String((rpcBody as { message?: unknown }).message || "")
        : "";
      return appendSupabaseCookies(
        jsonError(message || "訂單建立失敗，請稍後再試。", 400),
        cookieResponse,
      );
    }
    result = rpcBody;
  } catch {
    return appendSupabaseCookies(jsonError("訂單建立失敗，請稍後再試。", 500), cookieResponse);
  }

  const orders = normalizeOrders(result);

  if (userData.user && orders.length) {
    const orderNos = orders.map((order) => order.orderNo || "").filter(Boolean);
    if (orderNos.length) {
      // service_role 對 orders 只有 select 權限，不能直接 PATCH，所以用
      // security definer 函式（只給 service_role 執行）綁定會員。
      try {
        const linkResponse = await fetch(`${supabaseUrl}/rest/v1/rpc/link_storefront_orders_to_user`, {
          method: "POST",
          headers: serviceHeaders,
          body: JSON.stringify({ p_order_nos: orderNos, p_user_id: userData.user.id }),
          cache: "no-store",
        });
        if (!linkResponse.ok) console.error("訂單綁定會員失敗", linkResponse.status);
      } catch (error) {
        console.error("訂單綁定會員失敗", error instanceof Error ? error.message : "unknown");
      }
    }
  }
  const checkoutGroupId =
    result && typeof result === "object" && "checkoutGroupId" in result
      ? String((result as { checkoutGroupId?: unknown }).checkoutGroupId || "")
      : orders[0]?.checkoutGroupId || "";

  const emailOrders = await fetchEmailOrdersByOrderNos(
    orders.map((order) => order.orderNo || "").filter(Boolean),
  );
  await sendOrderCreatedEmail(emailOrders);
  await sendMemberLineOrderNotification("order_created", emailOrders);
  // 管理員新訂單通知改用階段C的手機推播取代（原本這裡還有一行
  // sendOrderCreatedLineNotification，吃 LINE 額度，已移除；sendMemberLineOrderNotification
  // 是發給客人的會員LINE通知，跟這個是兩件事，沒有動）。
  await sendAdminOrderCreatedPush(emailOrders);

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
