import "server-only";

import { createSupabaseServiceClient } from "@/lib/supabase/service";

// 連線下單視窗送出訂單/匯款時要不要推播通知管理者——沿用既有
// schedule_settings KV 模式（跟銀行帳號/關鍵字設定同一套），不開新表。
// 預設都是開啟；後台「手機通知」卡片（既有推播設定的地方）加這兩個
// 開關，不是另開一個設定區。
export type CommunityPushSettings = {
  orderSubmitted: boolean;
  remittanceSubmitted: boolean;
};

const SETTINGS_TYPE = "community-livestream-push-settings";

const DEFAULT_SETTINGS: CommunityPushSettings = {
  orderSubmitted: true,
  remittanceSubmitted: true,
};

function sanitize(input: Partial<Record<keyof CommunityPushSettings, unknown>>): CommunityPushSettings {
  return {
    orderSubmitted: typeof input.orderSubmitted === "boolean" ? input.orderSubmitted : DEFAULT_SETTINGS.orderSubmitted,
    remittanceSubmitted: typeof input.remittanceSubmitted === "boolean" ? input.remittanceSubmitted : DEFAULT_SETTINGS.remittanceSubmitted,
  };
}

export async function getCommunityPushSettings(): Promise<CommunityPushSettings> {
  try {
    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase.from("schedule_settings").select("image").eq("type", SETTINGS_TYPE).maybeSingle();
    if (error || !data?.image) return { ...DEFAULT_SETTINGS };
    return sanitize(JSON.parse(data.image));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveCommunityPushSettings(next: Partial<Record<keyof CommunityPushSettings, unknown>>): Promise<CommunityPushSettings> {
  const sanitized = sanitize(next);
  const supabase = createSupabaseServiceClient();
  const { error } = await supabase
    .from("schedule_settings")
    .upsert({ legacy_id: SETTINGS_TYPE, type: SETTINGS_TYPE, image: JSON.stringify(sanitized) }, { onConflict: "type" });
  if (error) throw error;
  return sanitized;
}
