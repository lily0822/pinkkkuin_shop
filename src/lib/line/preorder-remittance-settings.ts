import "server-only";

import { createSupabaseServiceClient } from "@/lib/supabase/service";

// 「賣貨便預留」手續費——客人在 LINE 預購視窗的匯款分頁勾選一個系列
// 匯款時，每個系列扣一次這個金額（賣貨便本身的費用，不是商品折扣）。
// 沿用既有的 schedule_settings KV 模式（見 preorder-push-settings.ts），
// 獨立一個 type，不跟推播開關混在一起。
export type PreorderRemittanceSettings = {
  deductionAmount: number;
};

const SETTINGS_TYPE = "preorder-remittance-settings";
const DEFAULT_DEDUCTION_AMOUNT = 20;

function sanitize(input: Partial<Record<keyof PreorderRemittanceSettings, unknown>>): PreorderRemittanceSettings {
  const raw = Number(input.deductionAmount);
  const deductionAmount = Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : DEFAULT_DEDUCTION_AMOUNT;
  return { deductionAmount };
}

export async function getPreorderRemittanceSettings(): Promise<PreorderRemittanceSettings> {
  try {
    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase.from("schedule_settings").select("image").eq("type", SETTINGS_TYPE).maybeSingle();
    if (error || !data?.image) return { deductionAmount: DEFAULT_DEDUCTION_AMOUNT };
    return sanitize(JSON.parse(data.image));
  } catch {
    return { deductionAmount: DEFAULT_DEDUCTION_AMOUNT };
  }
}

export async function savePreorderRemittanceSettings(next: Partial<Record<keyof PreorderRemittanceSettings, unknown>>): Promise<PreorderRemittanceSettings> {
  const sanitized = sanitize(next);
  const supabase = createSupabaseServiceClient();
  const { error } = await supabase
    .from("schedule_settings")
    .upsert({ legacy_id: SETTINGS_TYPE, type: SETTINGS_TYPE, image: JSON.stringify(sanitized) }, { onConflict: "type" });
  if (error) throw error;
  return sanitized;
}
