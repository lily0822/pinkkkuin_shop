import "server-only";

// 綠界付款相關的資料庫呼叫：全部用 service_role（付款函式只開放給 service_role）。
// 不記錄任何請求內容，避免把付款資料寫進 log（安全規則 1）。

function config() {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return {
    url,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
  };
}

export class PaymentDbError extends Error {
  constructor(message: string, readonly status = 500) {
    super(message);
  }
}

export async function paymentRpc<T = Record<string, unknown>>(name: string, args: Record<string, unknown>): Promise<T> {
  const cfg = config();
  if (!cfg) throw new PaymentDbError("付款系統尚未設定完成。", 500);
  const response = await fetch(`${cfg.url}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: cfg.headers,
    body: JSON.stringify(args),
    cache: "no-store",
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message = body && typeof body === "object" && "message" in body ? String((body as { message?: unknown }).message || "") : "";
    throw new PaymentDbError(message || "付款資料處理失敗，請稍後再試。", response.status === 400 ? 400 : 500);
  }
  return body as T;
}

export type PaymentOrderInfo = {
  order_no: string;
  checkout_group_id: string;
  total: number;
  payment_method: string | null;
  payment_status: string;
  status: string;
  atm_bank_code: string | null;
  atm_virtual_account: string | null;
  payment_expires_at: string | null;
  customer_email: string | null;
  created_at: string;
  shipping_fee: number | null;
  delivery_method: string | null;
  convenience_store_id: string | null;
  convenience_store_name: string | null;
  convenience_store_address: string | null;
  cancel_reason: string | null;
};

const ORDER_SELECT =
  "order_no,checkout_group_id,total,payment_method,payment_status,status,atm_bank_code,atm_virtual_account,payment_expires_at,customer_email,created_at,shipping_fee,delivery_method,convenience_store_id,convenience_store_name,convenience_store_address,cancel_reason";

// 用「訂單編號 + 結帳批次 ID」查付款資訊（批次 ID 是下單時才拿得到的隨機 UUID，
// 等於一把查詢憑證）。
export async function fetchPaymentOrder(orderNo: string, groupId: string): Promise<PaymentOrderInfo | null> {
  const cfg = config();
  if (!cfg || !orderNo || !groupId) return null;
  const url = new URL(`${cfg.url}/rest/v1/orders`);
  url.searchParams.set("select", ORDER_SELECT);
  url.searchParams.set("order_no", `eq.${orderNo}`);
  url.searchParams.set("checkout_group_id", `eq.${groupId}`);
  url.searchParams.set("limit", "1");
  const response = await fetch(url, { headers: cfg.headers, cache: "no-store" });
  if (!response.ok) return null;
  const rows = (await response.json().catch(() => [])) as PaymentOrderInfo[];
  return rows[0] || null;
}

// 綠界通知只帶 MerchantTradeNo，這裡找出它對應的訂單編號與結帳批次。
export async function fetchOrderByTradeNo(merchantTradeNo: string): Promise<PaymentOrderInfo | null> {
  const cfg = config();
  if (!cfg || !merchantTradeNo) return null;
  const url = new URL(`${cfg.url}/rest/v1/ecpay_payment_attempts`);
  url.searchParams.set("select", `orders(${ORDER_SELECT})`);
  url.searchParams.set("merchant_trade_no", `eq.${merchantTradeNo}`);
  url.searchParams.set("limit", "1");
  const response = await fetch(url, { headers: cfg.headers, cache: "no-store" });
  if (!response.ok) return null;
  const rows = (await response.json().catch(() => [])) as Array<{ orders: PaymentOrderInfo | null }>;
  return rows[0]?.orders || null;
}
