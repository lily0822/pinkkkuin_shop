import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

// 綠界「全方位金流 AioCheckOut」：信用卡一律導轉到綠界付款頁，本站不接觸卡號
// （安全規則 1）。這個檔案只處理設定、CheckMacValue 簽章與表單產生，
// 完全沒有任何卡號欄位。

export type EcpayPaymentConfig = {
  merchantId: string;
  hashKey: string;
  hashIv: string;
  env: "staging" | "production";
};

function env(name: string) {
  return process.env[name]?.trim() || "";
}

// 綠界官方公開的測試帳號（開發者文件 Stage Environment 頁公開提供，不是機密）。
// 只在「非正式環境」且沒設環境變數時使用；Production 沒設環境變數就是沒設定，
// 不會退回測試帳號。
const PUBLIC_STAGE_CREDENTIALS = {
  merchantId: "3002607",
  hashKey: "pwFHCqoQZGmho4w6",
  hashIv: "EkRm7iFT261dpevs",
};

export function getEcpayPaymentConfig(): EcpayPaymentConfig | null {
  const isProduction = env("VERCEL_ENV") === "production" && env("APP_ENV") !== "staging";
  const merchantId = env("ECPAY_PAYMENT_MERCHANT_ID");
  const hashKey = env("ECPAY_PAYMENT_HASH_KEY");
  const hashIv = env("ECPAY_PAYMENT_HASH_IV");

  if (merchantId && hashKey && hashIv) {
    return {
      merchantId,
      hashKey,
      hashIv,
      env: env("ECPAY_PAYMENT_ENV").toLowerCase() === "production" && isProduction ? "production" : "staging",
    };
  }
  if (isProduction) return null;
  return { ...PUBLIC_STAGE_CREDENTIALS, env: "staging" };
}

export function getEcpayCheckoutUrl(config: EcpayPaymentConfig) {
  return config.env === "production"
    ? "https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5"
    : "https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5";
}

// 綠界要求的「.NET 風格」URL encode：先 encodeURIComponent，再把空白換成 +，
// 並把 ! * ( ) 之外的差異還原成綠界轉換表的結果（- _ . ! * ( ) 保持原樣）。
function ecpayUrlEncode(value: string) {
  return encodeURIComponent(value)
    .replace(/%20/g, "+")
    .replace(/'/g, "%27")
    .replace(/~/g, "%7e")
    .toLowerCase();
}

export function computeCheckMacValue(params: Record<string, string>, config: Pick<EcpayPaymentConfig, "hashKey" | "hashIv">) {
  const sorted = Object.keys(params)
    .filter((key) => key !== "CheckMacValue")
    .sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0));
  const query = sorted.map((key) => `${key}=${params[key]}`).join("&");
  const raw = `HashKey=${config.hashKey}&${query}&HashIV=${config.hashIv}`;
  return createHash("sha256").update(ecpayUrlEncode(raw)).digest("hex").toUpperCase();
}

export function verifyCheckMacValue(params: Record<string, string>, config: Pick<EcpayPaymentConfig, "hashKey" | "hashIv">) {
  const received = String(params.CheckMacValue || "").toUpperCase();
  if (!received) return false;
  const expected = computeCheckMacValue(params, config);
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function formDataToRecord(form: FormData) {
  const record: Record<string, string> = {};
  form.forEach((value, key) => {
    if (typeof value === "string") record[key] = value;
  });
  return record;
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function formatTradeDate(date: Date) {
  // 綠界要 yyyy/MM/dd HH:mm:ss（台北時間）
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value || "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}/${get("month")}/${get("day")} ${hour}:${get("minute")}:${get("second")}`;
}

export type EcpayCheckoutInput = {
  merchantTradeNo: string;
  amount: number;
  itemName: string;
  paymentMethod: "credit_card" | "atm";
  origin: string;
  // 客人在綠界頁面按「返回商店」時回到的網址
  backUrl: string;
  // ATM 繳費期限（天），預設 2 天
  atmExpireDays?: number;
};

// 回傳會自動送出的 HTML 表單頁，把瀏覽器整頁導去綠界付款頁。
export function buildEcpayCheckoutHtml(config: EcpayPaymentConfig, input: EcpayCheckoutInput) {
  const params: Record<string, string> = {
    MerchantID: config.merchantId,
    MerchantTradeNo: input.merchantTradeNo,
    MerchantTradeDate: formatTradeDate(new Date()),
    PaymentType: "aio",
    TotalAmount: String(Math.round(input.amount)),
    TradeDesc: "PinkkkuinShop",
    ItemName: input.itemName.slice(0, 200),
    ReturnURL: `${input.origin}/api/payments/ecpay/notify`,
    ChoosePayment: input.paymentMethod === "atm" ? "ATM" : "Credit",
    EncryptType: "1",
    ClientBackURL: input.backUrl,
    NeedExtraPaidInfo: "N",
  };

  if (input.paymentMethod === "credit_card") {
    // 信用卡付完款，瀏覽器導回我們的結果頁（綠界以 POST 帶回結果）
    params.OrderResultURL = `${input.origin}/api/payments/ecpay/result`;
  } else {
    params.ExpireDate = String(input.atmExpireDays ?? 2);
    params.PaymentInfoURL = `${input.origin}/api/payments/ecpay/payment-info`;
  }

  params.CheckMacValue = computeCheckMacValue(params, config);

  const inputs = Object.entries(params)
    .map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`)
    .join("\n");

  return `<!doctype html>
<html lang="zh-Hant">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>正在前往綠界付款頁…</title></head>
<body>
  <p>正在前往綠界付款頁，請稍候…</p>
  <form id="ecpay-form" method="POST" action="${escapeHtml(getEcpayCheckoutUrl(config))}">
    ${inputs}
  </form>
  <script>document.getElementById('ecpay-form').submit();</script>
</body>
</html>`;
}
