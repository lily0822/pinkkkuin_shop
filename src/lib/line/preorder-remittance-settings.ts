import "server-only";

import { createSupabaseServiceClient } from "@/lib/supabase/service";

// 「賣貨便預留」手續費——客人在 LINE 預購視窗的匯款分頁勾選一個系列
// 匯款時，每個系列扣一次這個金額（賣貨便本身的費用，不是商品折扣）。
// 沿用既有的 schedule_settings KV 模式（見 preorder-push-settings.ts），
// 獨立一個 type，不跟推播開關混在一起。
export type PreorderRemittanceSettings = {
  deductionAmount: number;
  // 「催款公版」——匯款頁「尚未匯款」卡片右上角編輯的公版文字＋預設天數，
  // 給老闆娘在每位客人的「催款」小視窗複製貼上用（純文字，不是推播），
  // 跟上面的賣貨便預留金額一樣全後台共用、存資料庫（不是 localStorage）。
  reminderTemplate: string;
  reminderDefaultDays: number;
};

const SETTINGS_TYPE = "preorder-remittance-settings";
const DEFAULT_DEDUCTION_AMOUNT = 20;
export const DEFAULT_REMINDER_TEMPLATE =
  "{LINE名字}您好，目前預購系統尚有以下商品尚未匯款，請於{天數}日內匯款完成\n可點選下方圖文選單中的「預購下單」顯示明細\n\n{明細}";
const DEFAULT_REMINDER_DAYS = 2;

function sanitize(input: Partial<Record<keyof PreorderRemittanceSettings, unknown>>): PreorderRemittanceSettings {
  const raw = Number(input.deductionAmount);
  const deductionAmount = Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : DEFAULT_DEDUCTION_AMOUNT;
  const tplRaw = typeof input.reminderTemplate === "string" ? input.reminderTemplate : "";
  const reminderTemplate = tplRaw.trim() ? tplRaw.slice(0, 2000) : DEFAULT_REMINDER_TEMPLATE;
  const daysRaw = Number(input.reminderDefaultDays);
  const reminderDefaultDays = Number.isFinite(daysRaw) && daysRaw > 0 ? Math.floor(daysRaw) : DEFAULT_REMINDER_DAYS;
  return { deductionAmount, reminderTemplate, reminderDefaultDays };
}

export async function getPreorderRemittanceSettings(): Promise<PreorderRemittanceSettings> {
  try {
    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase.from("schedule_settings").select("image").eq("type", SETTINGS_TYPE).maybeSingle();
    if (error || !data?.image) {
      return { deductionAmount: DEFAULT_DEDUCTION_AMOUNT, reminderTemplate: DEFAULT_REMINDER_TEMPLATE, reminderDefaultDays: DEFAULT_REMINDER_DAYS };
    }
    return sanitize(JSON.parse(data.image));
  } catch {
    return { deductionAmount: DEFAULT_DEDUCTION_AMOUNT, reminderTemplate: DEFAULT_REMINDER_TEMPLATE, reminderDefaultDays: DEFAULT_REMINDER_DAYS };
  }
}

// 只傳局部欄位（例如舊的「賣貨便預留金額」設定區塊只送 deductionAmount）
// 時，要先讀現有設定再合併覆蓋，不能整包用 sanitize() 的預設值蓋掉——
// 不然改賣貨便預留金額會把老闆娘存好的催款公版文字／天數洗回預設值。
export async function savePreorderRemittanceSettings(next: Partial<Record<keyof PreorderRemittanceSettings, unknown>>): Promise<PreorderRemittanceSettings> {
  const current = await getPreorderRemittanceSettings();
  const sanitized = sanitize({ ...current, ...next });
  const supabase = createSupabaseServiceClient();
  const { error } = await supabase
    .from("schedule_settings")
    .upsert({ legacy_id: SETTINGS_TYPE, type: SETTINGS_TYPE, image: JSON.stringify(sanitized) }, { onConflict: "type" });
  if (error) throw error;
  return sanitized;
}
