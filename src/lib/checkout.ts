import type { CartItem } from "@/components/cart-provider";

export const CREDIT_CARD_DATA_ERROR = "請勿在備註中填寫信用卡資料。";

function passesLuhn(value: string): boolean {
  let sum = 0;
  let doubleDigit = false;

  for (let index = value.length - 1; index >= 0; index -= 1) {
    let digit = Number(value[index]);
    if (doubleDigit) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    doubleDigit = !doubleDigit;
  }

  return sum % 10 === 0;
}

// 自由文字中只要有一段內容在移除空白與連字號後，是 13～19 位數字且
// 通過 Luhn，就視為信用卡號。切開其他文字後逐段檢查，避免使用者在
// 「卡號：4111 ...」前後加說明文字就繞過防呆。
export function containsCreditCardNumber(value: unknown): boolean {
  if (typeof value !== "string") return false;

  return value
    .split(/[^\d\s-]+/)
    .map((candidate) => candidate.replace(/[\s-]/g, ""))
    .some((candidate) => /^\d{13,19}$/.test(candidate) && passesLuhn(candidate));
}

export type ShippingMethod = "convenience_store" | "home_delivery" | "meetup" | "";
export type PaymentMethod = "pending" | "credit_card" | "atm" | "";

export type CheckoutForm = {
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  sameAsCustomer: boolean;
  recipientName: string;
  recipientPhone: string;
  shippingMethod: ShippingMethod;
  postalCode: string;
  shippingAddress: string;
  meetupConfirmed: boolean;
  paymentMethod: PaymentMethod;
  // 現貨結帳頁才會用到：購物須知勾選（必填），7-11 選店結果只存在伺服器
  // 端簽章 cookie 裡（見 checkout-convenience-store.ts），這裡不放門市資料，
  // 避免有人以為「表單裡有門市欄位」就能從前端偽造。
  shoppingNoticeAgreed: boolean;
  note: string;
};

// 綠界物流「建立物流訂單」/「開啟物流選擇頁」API 文件（developers.ecpay.
// com.tw/?p=22414、/10112/）訂的收件人姓名規則：4~10 字元，純英文(半形)
// 需 4~10 個字、含中文/全形字元需 2~5 個字，不可包含數字、特殊符號或
// 空白。文件沒有提供完整的禁用符號清單可引用（部分版本只以圖片列出），
// 「4~10 字是以字元數還是 byte 數計算」官方文件也沒寫清楚——這幾點都已
// 經在報告裡列成風險，請使用者之後找綠界窗口或文件確認完整清單與計算
// 方式，這裡的特殊符號黑名單是常見半形符號的保守猜測，不是完整對照表。
const ECPAY_NAME_FORBIDDEN_SYMBOLS = /[!-/:-@[-`{-~]/;

export function validateEcpayReceiverName(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "請填寫收件人姓名";
  if (/[0-9]/.test(trimmed)) return "姓名不可包含數字";
  if (/\s/.test(trimmed)) return "姓名不可包含空白";
  if (ECPAY_NAME_FORBIDDEN_SYMBOLS.test(trimmed)) return "姓名不可包含特殊符號";
  const isPureAscii = /^[A-Za-z]+$/.test(trimmed);
  if (isPureAscii) {
    if (trimmed.length < 4 || trimmed.length > 10) return "英文姓名需為 4~10 個字元（超商取貨規則）";
    return "";
  }
  if (trimmed.length < 2 || trimmed.length > 5) return "中文姓名需為 2~5 個字（超商取貨規則）";
  return "";
}

// 同一份文件：收件人手機只允許數字、10 碼、必須以 09 開頭——跟原本
// isTaiwanMobile() 的規則剛好一樣，這裡沿用同一個正規表示式，只是訊息
// 改成說明這是綠界超商取貨的規則。
export function validateEcpayReceiverPhone(value: string): string {
  const trimmed = value.trim();
  if (!/^09\d{8}$/.test(trimmed)) return "請填寫 09 開頭的 10 碼手機號碼（超商取貨規則）";
  return "";
}

export type CheckoutItem = {
  productId: string;
  productName: string;
  variantId: string | null;
  variantSpec: string | null;
  unitPrice: number;
  quantity: number;
  subtotal: number;
  image?: string;
  productType: string;
};

export type CheckoutOrderDraft = {
  customer: {
    name: string;
    phone: string;
    email: string;
  };
  recipient: {
    name: string;
    phone: string;
  };
  shipping: {
    method: ShippingMethod;
    postalCode?: string;
    address?: string;
    meetupConfirmed?: boolean;
    fee: number;
    status: "not_started";
  };
  payment: {
    method: PaymentMethod;
    status: "not_started";
  };
  shoppingNoticeAgreed: boolean;
  amounts: {
    subtotal: number;
    discountAmount: number;
    shippingFee: number;
    totalAmount: number;
  };
  items: CheckoutItem[];
  note?: string;
};

// 瀏覽器端用 Web Crypto 算現貨購物車的 hash，演算法要跟伺服器端
// checkout-convenience-store.ts 的 computeStockCartHash() 完全一致
// （同樣的欄位順序、同樣先排序），兩邊才會算出同一個值，用來判斷
// 「購物車換過了，7-11 選店結果要失效」。
export async function computeStockCartHashClient(items: Array<{ productId: string; quantity: number }>): Promise<string> {
  const normalized = items
    .map((item) => ({ productId: String(item.productId || "").trim(), quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)) }))
    .filter((item) => item.productId)
    .sort((a, b) => a.productId.localeCompare(b.productId));
  const data = new TextEncoder().encode(JSON.stringify(normalized));
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function cartItemsToCheckoutItems(items: CartItem[]): CheckoutItem[] {
  return items.map((item) => ({
    productId: item.productId,
    productName: item.productName,
    variantId: item.variantId,
    variantSpec: item.variantSpec,
    unitPrice: Math.round(Number(item.unitPrice || 0)),
    quantity: Math.max(1, Math.floor(Number(item.quantity || 1))),
    subtotal: Math.round(Number(item.unitPrice || 0)) * Math.max(1, Math.floor(Number(item.quantity || 1))),
    image: item.image,
    productType: item.productType,
  }));
}

// estimatedShippingFee 只是前台預覽用的數字（算法見 shipping-fee.ts 的
// computeShippingFee），伺服器送出訂單時不會信任這個值——Supabase RPC
// create_storefront_order 會用自己讀到的運費設定重新算一次，實際寫進
// 訂單的金額以那邊為準。
export function createCheckoutDraft(form: CheckoutForm, items: CartItem[], estimatedShippingFee = 0): CheckoutOrderDraft {
  const checkoutItems = cartItemsToCheckoutItems(items);
  const subtotal = checkoutItems.reduce((sum, item) => sum + item.subtotal, 0);
  const shippingFee = Math.max(0, Math.round(Number(estimatedShippingFee) || 0));
  const discountAmount = 0;

  return {
    customer: {
      name: form.customerName.trim(),
      phone: form.customerPhone.trim(),
      email: form.customerEmail.trim(),
    },
    recipient: {
      name: form.recipientName.trim(),
      phone: form.recipientPhone.trim(),
    },
    shipping: {
      method: form.shippingMethod,
      postalCode: form.shippingMethod === "home_delivery" ? form.postalCode.trim() || undefined : undefined,
      address: form.shippingMethod === "home_delivery" ? form.shippingAddress.trim() || undefined : undefined,
      meetupConfirmed: form.shippingMethod === "meetup" ? form.meetupConfirmed : undefined,
      fee: shippingFee,
      status: "not_started",
    },
    payment: {
      method: form.paymentMethod,
      status: "not_started",
    },
    shoppingNoticeAgreed: form.shoppingNoticeAgreed,
    amounts: {
      subtotal,
      discountAmount,
      shippingFee,
      totalAmount: subtotal - discountAmount + shippingFee,
    },
    items: checkoutItems,
    note: form.note.trim() || undefined,
  };
}
