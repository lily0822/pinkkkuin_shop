// products.deadline 這次從 date 升級成 timestamptz（見 migration
// 202612040001_preorder_liff_window.sql 開頭的說明：後台編輯表單其實
// 一直都是 datetime-local，只是資料庫欄位是 date，時間部分被靜默
// 截斷）。這支集中負責「把 Supabase 回來的 ISO 字串，換算成台北時間
// 顯示給客人看」，所有客人端會顯示截止時間的地方都共用這支，不要各自
// 再用 new Date(...).toLocaleString() 各寫一份——那樣容易在某個地方漏改
// 時區、或漏改成 12/20 這種跟使用者範例文字不一致的格式。
//
// 後台「datetime-local 輸入框」要的字串格式不一樣（沒有秒數/時區，是
// 給 <input> 的 value 用），那支獨立寫在 src/lib/backend/product-sync.ts
// 裡（只有後台商品編輯表單這一個消費者，不需要放在這支共用檔案）。

function taipeiParts(iso: string): Record<string, string> | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Taipei",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const result: Record<string, string> = {};
  parts.forEach((part) => {
    result[part.type] = part.value;
  });
  return result;
}

// "12/20 23:00" 格式——跟使用者規格的範例文字（「12/20 23:00 截止」）
// 逐字對應，呼叫端自己決定要不要補「截止」這個字。
export function formatPreorderDeadlineDisplay(deadline: string | null | undefined): string {
  if (!deadline) return "";
  const parts = taipeiParts(deadline);
  if (!parts) return "";
  return `${parts.month}/${parts.day} ${parts.hour}:${parts.minute}`;
}

export function isPreorderDeadlinePassed(deadline: string | null | undefined): boolean {
  if (!deadline) return false;
  const date = new Date(deadline);
  if (Number.isNaN(date.getTime())) return false;
  return date.getTime() < Date.now();
}
