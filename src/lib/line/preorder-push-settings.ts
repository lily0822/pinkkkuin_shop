import "server-only";

import { createSupabaseServiceClient } from "@/lib/supabase/service";

// 預購視窗送出預購/匯款時要不要推播通知管理者——獨立於連線下單視窗的
// 開關（livestream-push-settings.ts），兩個功能各自一組，後台「手機
// 通知」卡片裡會各自顯示，不要共用同一個設定省事——這次是獨立功能，
// 開關也要能獨立控制。沿用同一套 schedule_settings KV 模式。
export type PreorderPushSettings = {
  orderSubmitted: boolean;
  remittanceSubmitted: boolean;
};

const SETTINGS_TYPE = "preorder-window-push-settings";

const DEFAULT_SETTINGS: PreorderPushSettings = {
  orderSubmitted: true,
  remittanceSubmitted: true,
};

function sanitize(input: Partial<Record<keyof PreorderPushSettings, unknown>>): PreorderPushSettings {
  return {
    orderSubmitted: typeof input.orderSubmitted === "boolean" ? input.orderSubmitted : DEFAULT_SETTINGS.orderSubmitted,
    remittanceSubmitted: typeof input.remittanceSubmitted === "boolean" ? input.remittanceSubmitted : DEFAULT_SETTINGS.remittanceSubmitted,
  };
}

export async function getPreorderPushSettings(): Promise<PreorderPushSettings> {
  try {
    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase.from("schedule_settings").select("image").eq("type", SETTINGS_TYPE).maybeSingle();
    if (error || !data?.image) return { ...DEFAULT_SETTINGS };
    return sanitize(JSON.parse(data.image));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function savePreorderPushSettings(next: Partial<Record<keyof PreorderPushSettings, unknown>>): Promise<PreorderPushSettings> {
  const sanitized = sanitize(next);
  const supabase = createSupabaseServiceClient();
  const { error } = await supabase
    .from("schedule_settings")
    .upsert({ legacy_id: SETTINGS_TYPE, type: SETTINGS_TYPE, image: JSON.stringify(sanitized) }, { onConflict: "type" });
  if (error) throw error;
  return sanitized;
}
