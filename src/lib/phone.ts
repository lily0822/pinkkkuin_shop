// 共用的台灣手機正規化／驗證規則——黑名單比對、會員註冊、結帳自動帶入都
// 共用同一套，避免兩邊各自寫一份、規則兵分二路。刻意不是 server-only：
// 前端（註冊精靈/補充資料頁）要用同一套規則即時顯示格式提示，後端驗證
// 才是最終依據，前端只是體驗用。
export function normalizeTaiwanMobile(value: string | null | undefined): string {
  let digits = String(value || "").trim().replace(/[\s\-()]/g, "");
  if (!digits) return "";
  if (digits.startsWith("+886")) digits = "0" + digits.slice(4);
  else if (digits.startsWith("886")) digits = "0" + digits.slice(3);
  return digits.replace(/[^\d]/g, "");
}

export function isValidTaiwanMobile(value: string | null | undefined): boolean {
  return /^09\d{8}$/.test(normalizeTaiwanMobile(value));
}
