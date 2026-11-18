import { isValidTaiwanMobile, normalizeTaiwanMobile } from "@/lib/phone";

export type MemberProfileInput = {
  displayName: string;
  phone: string;
};

export type MemberAddressInput = {
  recipientName: string;
  phone: string;
  postalCode: string;
  city: string;
  district: string;
  addressLine: string;
  isDefault: boolean;
};

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function bool(value: unknown) {
  return value === true || value === "true" || value === 1 || value === "1";
}

// 手機正規化（去空格/連字號/括號，+886 或 886 開頭轉 0 開頭）跟驗證
// （09 開頭共 10 碼）都共用 src/lib/phone.ts——會員註冊精靈/補充資料頁/
// 這支既有的會員資料編輯都是同一套規則，不是只給新流程用的另一套。
// 存進資料庫的一律是正規化後的值，不是使用者輸入的原始字串。
export function normalizeProfileInput(input: Record<string, unknown>): MemberProfileInput {
  return {
    displayName: text(input.displayName),
    phone: normalizeTaiwanMobile(text(input.phone)),
  };
}

// 姓名至少 2 個字——用 Unicode 字元計數（Array.from 會照 code point 切，
// 中文字一字算一，不是用 UTF-16 code unit 的 .length），註冊精靈第 3
// 步、補資料頁、會員資料編輯頁都共用這支，不要各自寫一套規則。
export function validateDisplayName(value: string): string {
  if (Array.from(value.trim()).length < 2) return "姓名至少需要 2 個字。";
  return "";
}

export function validateProfileInput(input: MemberProfileInput) {
  const nameError = validateDisplayName(input.displayName);
  if (nameError) return nameError;
  if (input.displayName.length > 40) return "顯示名稱最多 40 個字。";
  if (input.phone && !isValidTaiwanMobile(input.phone)) return "請填寫正確的台灣手機號碼（09 開頭共 10 碼）。";
  return "";
}

export function normalizeAddressInput(input: Record<string, unknown>): MemberAddressInput {
  return {
    recipientName: text(input.recipientName),
    phone: text(input.phone),
    postalCode: text(input.postalCode),
    city: text(input.city),
    district: text(input.district),
    addressLine: text(input.addressLine),
    isDefault: bool(input.isDefault),
  };
}

export function validateAddressInput(input: MemberAddressInput) {
  if (!input.recipientName) return "請填寫收件人姓名。";
  if (input.recipientName.length > 40) return "收件人姓名最多 40 個字。";
  if (!input.phone) return "請填寫收件人電話。";
  if (input.phone.length < 8 || input.phone.length > 20 || !/^[0-9+\-\s()]+$/.test(input.phone)) return "收件人電話格式不正確。";
  if (!/^\d{3,6}$/.test(input.postalCode)) return "郵遞區號格式不正確。";
  if (!input.city) return "請填寫縣市。";
  if (!input.district) return "請填寫鄉鎮市區。";
  if (!input.addressLine) return "請填寫詳細地址。";
  if (input.city.length > 30 || input.district.length > 30 || input.addressLine.length > 120) return "地址內容太長。";
  return "";
}
