import "server-only";

import { unstable_cache } from "next/cache";
import { cache } from "react";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { DEFAULT_SHIPPING_SETTINGS, type ShippingSettings } from "@/lib/shipping-fee";

// 比照 site-feature-flags.ts 的 schedule_settings KV 模式，不開新表。
// 這裡只負責「現貨」訂單運費設定的讀寫；實際下單時的運費計算在
// Supabase RPC create_storefront_order 裡用同一個 type 重新讀一次、
// 伺服器端重新算，不信任這裡回傳的值會原封不動被前端送回來。
const SETTINGS_TYPE = "storefront-shipping";

function sanitizeForRead(input: unknown): ShippingSettings {
  const record = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const feeAmount = Number(record.feeAmount);
  const threshold = Number(record.freeShippingThreshold);
  return {
    feeAmount: Number.isFinite(feeAmount) && feeAmount >= 0 ? Math.round(feeAmount) : DEFAULT_SHIPPING_SETTINGS.feeAmount,
    freeShippingThreshold:
      Number.isFinite(threshold) && threshold >= 0 ? Math.round(threshold) : DEFAULT_SHIPPING_SETTINGS.freeShippingThreshold,
    freeShippingEnabled: record.freeShippingEnabled === true,
  };
}

// 兩層快取：unstable_cache 跨請求（45 秒，或後台存檔時 revalidateTag
// ("shipping-settings") 手動失效，見 /api/backend/shipping-settings 的
// POST），外層 React cache() 同一個請求內去重（理由跟 appearance-
// settings.ts/site-feature-flags.ts 一樣）。讀取失敗/還沒設定過時一律
// fallback 回預設值（運費 60、不免運），不會因為設定讀取失敗就讓結帳頁壞掉。
const fetchShippingSettingsCached = unstable_cache(
  async function getShippingSettings(): Promise<ShippingSettings> {
    try {
      const supabase = createSupabaseServiceClient();
      const { data, error } = await supabase.from("schedule_settings").select("image").eq("type", SETTINGS_TYPE).maybeSingle();
      if (error || !data?.image) return DEFAULT_SHIPPING_SETTINGS;
      return sanitizeForRead(JSON.parse(data.image));
    } catch {
      return DEFAULT_SHIPPING_SETTINGS;
    }
  },
  ["shipping-settings-v1"],
  { revalidate: 45, tags: ["shipping-settings"] },
);

export const getShippingSettings = cache(fetchShippingSettingsCached);

function validateShippingSettingsInput(input: {
  feeAmount?: unknown;
  freeShippingThreshold?: unknown;
  freeShippingEnabled?: unknown;
}): string[] {
  const errors: string[] = [];
  const { feeAmount, freeShippingThreshold } = input;

  if (feeAmount === undefined || feeAmount === null || feeAmount === "") {
    errors.push("運費金額不可為空。");
  } else if (!Number.isInteger(Number(feeAmount)) || Number(feeAmount) < 0) {
    errors.push("運費金額必須是不小於 0 的整數。");
  }

  if (freeShippingThreshold === undefined || freeShippingThreshold === null || freeShippingThreshold === "") {
    errors.push("免運門檻不可為空。");
  } else if (!Number.isInteger(Number(freeShippingThreshold)) || Number(freeShippingThreshold) < 0) {
    errors.push("免運門檻必須是不小於 0 的整數。");
  }

  return errors;
}

export async function saveShippingSettings(input: {
  feeAmount?: unknown;
  freeShippingThreshold?: unknown;
  freeShippingEnabled?: unknown;
}): Promise<ShippingSettings> {
  const errors = validateShippingSettingsInput(input);
  if (errors.length) throw new Error(errors.join(" "));

  const sanitized: ShippingSettings = {
    feeAmount: Math.round(Number(input.feeAmount)),
    freeShippingThreshold: Math.round(Number(input.freeShippingThreshold)),
    freeShippingEnabled: input.freeShippingEnabled === true,
  };

  const supabase = createSupabaseServiceClient();
  const { error } = await supabase
    .from("schedule_settings")
    .upsert({ legacy_id: SETTINGS_TYPE, type: SETTINGS_TYPE, image: JSON.stringify(sanitized) }, { onConflict: "type" });
  if (error) throw new Error("設定儲存失敗，請稍後再試。");
  return sanitized;
}
