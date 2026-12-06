// products.deadline 這次從 date 升級成 timestamptz（見 migration
// 202612040001_preorder_liff_window.sql 開頭的說明：後台編輯表單其實
// 一直都是 datetime-local，只是資料庫欄位是 date，時間部分被靜默
// 截斷）。這支集中負責「把 Supabase 回來的 ISO 字串，換算成台北時間
// 顯示給客人看」，所有客人端會顯示截止時間的地方都共用這支，不要各自
// 再用 new Date(...).toLocaleString() 各寫一份——那樣容易在某個地方漏改
// 時區、或漏改成 12/20 這種跟使用者範例文字不一致的格式。
//
// 後台「datetime-local 輸入框」要的字串格式換算（toTaipeiTimestamptz／
// toTaipeiDatetimeLocalValue）原本只給商品編輯表單用、寫在
// src/lib/backend/product-sync.ts 裡；這輪「預購系列管理」新增系列層級
// 的收單時間後，系列存檔（product-series-sync.ts）也需要同一套換算，
// 搬到這支共用檔案，product-sync.ts 改成從這裡 import，不要維持兩份。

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

// B 項：已截止的系列會越來越多，客人端不能每次都全部載入——截止超過
// 這個天數的系列，客人端任何預購系列 API 都不回傳（資料庫與後台保留，
// 不刪除，只是客人端看不到）。數字可調整，之後要改成 60/120 天只要改
// 這裡一個常數。
export const PREORDER_CLOSED_VISIBLE_DAYS = 90;

export function isPreorderClosedBeyondVisibleWindow(deadline: string | null | undefined): boolean {
  if (!deadline) return false;
  const date = new Date(deadline);
  if (Number.isNaN(date.getTime())) return false;
  const cutoff = Date.now() - PREORDER_CLOSED_VISIBLE_DAYS * 24 * 60 * 60 * 1000;
  return date.getTime() < cutoff;
}

// 台北本地時間字串 → Supabase timestamptz 要的明確帶時區字串。明確補
// "+08:00"，不依賴資料庫連線的 session timezone 設定。接受兩種輸入
// 格式：原生 datetime-local 送出的 "YYYY-MM-DDTHH:mm"，跟後台統一元件
// 改版（20261206）共用日期時間元件送出的 "YYYY/MM/DD HH:mm"（後台
// 「預購系列管理」收單時間這輪換成這個元件，輸入框本身不再是
// type="datetime-local"）——兩種格式都接受，不是只支援新格式，避免
// 之後還有別的呼叫端送舊格式進來時悄悄失效。
export function toTaipeiTimestamptz(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/.exec(trimmed);
  const slashMatch = /^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2})$/.exec(trimmed);
  const match = isoMatch || slashMatch;
  if (!match) return null;
  const [, y, mo, d, h, mi] = match;
  return `${y}-${mo}-${d}T${h}:${mi}:00+08:00`;
}

// Supabase 回來的帶時區 ISO 字串 → datetime-local 輸入框要的台北本地
// "YYYY-MM-DDTHH:mm" 字串（沒有這一步，讀回來的值對 datetime-local
// 來說是不合法的，瀏覽器會顯示空白）。
export function toTaipeiDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value || "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

// Supabase 回來的帶時區 ISO 字串 → 後台共用日期時間元件要的
// "YYYY/MM/DD HH:mm" 字串（後台統一元件改版，給「預購系列管理」的
// 收單時間欄位用；跟 toTaipeiDatetimeLocalValue 分開一支，因為後者
// 還有 product-sync.ts 的既有呼叫端在用，不去動它的輸出格式）。
export function toTaipeiSlashDisplayValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value || "00";
  return `${get("year")}/${get("month")}/${get("day")} ${get("hour")}:${get("minute")}`;
}

// 日本出貨時間顯示——年/月必填才顯示（旬可留空），格式「2027年1月」或
// 「2027年1月上旬」，三者都沒填回傳空字串（呼叫端據此決定要不要整行
// 隱藏）。
const JAPAN_SHIP_PERIOD_LABELS: Record<string, string> = { early: "上旬", mid: "中旬", late: "下旬" };

export function formatJapanShipDisplay(
  year: number | null | undefined,
  month: number | null | undefined,
  period: string | null | undefined,
): string {
  if (!year || !month) return "";
  const periodLabel = period ? JAPAN_SHIP_PERIOD_LABELS[period] || "" : "";
  return `${year}年${month}月${periodLabel}`;
}
