import "server-only";

import { unstable_cache } from "next/cache";
import { cache } from "react";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

// 門檻設定沿用 schedule_settings type-as-key 模式（比照 shipping-settings.ts），
// 不開新表存門檻；黑名單計次本身存在 storefront_blacklist_entries
// （見 supabase/manual-fixes/202611130001_storefront_blacklist.sql）。
const SETTINGS_TYPE = "storefront-blacklist-thresholds";

export type BlacklistThresholds = {
  atmExpiredThreshold: number;
  pickupFailedThreshold: number;
};

export const DEFAULT_BLACKLIST_THRESHOLDS: BlacklistThresholds = {
  atmExpiredThreshold: 3,
  pickupFailedThreshold: 3,
};

function sanitizeThresholds(input: unknown): BlacklistThresholds {
  const record = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const atm = Number(record.atmExpiredThreshold);
  const pickup = Number(record.pickupFailedThreshold);
  return {
    atmExpiredThreshold: Number.isInteger(atm) && atm > 0 ? atm : DEFAULT_BLACKLIST_THRESHOLDS.atmExpiredThreshold,
    pickupFailedThreshold: Number.isInteger(pickup) && pickup > 0 ? pickup : DEFAULT_BLACKLIST_THRESHOLDS.pickupFailedThreshold,
  };
}

const fetchBlacklistThresholdsCached = unstable_cache(
  async function getBlacklistThresholds(): Promise<BlacklistThresholds> {
    try {
      const supabase = createSupabaseServiceClient();
      const { data, error } = await supabase
        .from("schedule_settings")
        .select("image")
        .eq("type", SETTINGS_TYPE)
        .maybeSingle();
      if (error || !data?.image) return DEFAULT_BLACKLIST_THRESHOLDS;
      return sanitizeThresholds(JSON.parse(data.image));
    } catch {
      return DEFAULT_BLACKLIST_THRESHOLDS;
    }
  },
  ["blacklist-thresholds-v1"],
  { revalidate: 45, tags: ["blacklist-thresholds"] },
);

export const getBlacklistThresholds = cache(fetchBlacklistThresholdsCached);

export async function saveBlacklistThresholds(input: {
  atmExpiredThreshold?: unknown;
  pickupFailedThreshold?: unknown;
}): Promise<BlacklistThresholds> {
  const atm = Number(input.atmExpiredThreshold);
  const pickup = Number(input.pickupFailedThreshold);
  const errors: string[] = [];
  if (!Number.isInteger(atm) || atm <= 0) errors.push("ATM 逾期門檻必須是大於 0 的整數。");
  if (!Number.isInteger(pickup) || pickup <= 0) errors.push("包裹未取門檻必須是大於 0 的整數。");
  if (errors.length) throw new Error(errors.join(" "));

  const sanitized: BlacklistThresholds = { atmExpiredThreshold: atm, pickupFailedThreshold: pickup };
  const supabase = createSupabaseServiceClient();
  const { error } = await supabase
    .from("schedule_settings")
    .upsert({ legacy_id: SETTINGS_TYPE, type: SETTINGS_TYPE, image: JSON.stringify(sanitized) }, { onConflict: "type" });
  if (error) throw new Error("門檻設定儲存失敗，請稍後再試。");
  return sanitized;
}

// 去空白/連字號，+886（或不帶+的886）開頭轉 0 開頭，只留數字——跟
// 202611130001_storefront_blacklist.sql 裡 expire_unpaid_orders() 的 SQL 版本
// 用同一套規則，兩邊算出來的 identity_value 才會一致、比對得上。
export function normalizePhoneForBlacklist(value: string | null | undefined): string {
  let digits = String(value || "").trim().replace(/[\s-]/g, "");
  if (!digits) return "";
  if (digits.startsWith("+886")) digits = "0" + digits.slice(4);
  else if (digits.startsWith("886")) digits = "0" + digits.slice(3);
  return digits.replace(/[^\d]/g, "");
}

export function normalizeAccountForBlacklist(value: string | null | undefined): string {
  return String(value || "").trim().toLowerCase();
}

export type BlacklistEntry = {
  id: string;
  identityType: "account" | "phone";
  identityValue: string;
  atmExpiredCount: number;
  pickupFailedCount: number;
  manualBlocked: boolean;
  displayName: string;
  updatedAt: string;
  createdAt: string;
};

// 結帳時判斷帳號或手機是否已經達到黑名單門檻——只要任一筆（帳號那列或
// 手機那列）的任一計次達到門檻就擋。門檻讀後台設定，不寫死。
export async function isStorefrontCustomerBlacklisted(input: {
  account?: string | null;
  phone?: string | null;
}): Promise<boolean> {
  const account = normalizeAccountForBlacklist(input.account);
  const phone = normalizePhoneForBlacklist(input.phone);
  const identityValues = [account, phone].filter(Boolean);
  if (!identityValues.length) return false;

  const thresholds = await getBlacklistThresholds();
  const supabase = createSupabaseServiceClient();
  const { data, error } = await supabase
    .from("storefront_blacklist_entries")
    .select("atm_expired_count, pickup_failed_count, manual_blocked")
    .in("identity_value", identityValues);
  if (error || !data) {
    // 放行（fail open）的行為不變，但記下來，不然黑名單失效時完全查不到；
    // 故意不印手機或帳號，只留錯誤訊息本身。
    console.error("isStorefrontCustomerBlacklisted 查詢失敗", error?.message || "no data");
    return false;
  }

  return data.some(
    (row) =>
      row.manual_blocked === true ||
      row.atm_expired_count >= thresholds.atmExpiredThreshold ||
      row.pickup_failed_count >= thresholds.pickupFailedThreshold,
  );
}

export async function listBlacklistEntries(): Promise<BlacklistEntry[]> {
  const supabase = createSupabaseServiceClient();
  const { data, error } = await supabase
    .from("storefront_blacklist_entries")
    .select("id, identity_type, identity_value, atm_expired_count, pickup_failed_count, manual_blocked, display_name, updated_at, created_at")
    .order("updated_at", { ascending: false });
  if (error || !data) return [];
  return data.map((row) => ({
    id: row.id,
    identityType: row.identity_type,
    identityValue: row.identity_value,
    atmExpiredCount: row.atm_expired_count,
    pickupFailedCount: row.pickup_failed_count,
    manualBlocked: row.manual_blocked === true,
    displayName: String(row.display_name || ""),
    updatedAt: row.updated_at,
    createdAt: row.created_at,
  }));
}

// 後台手動封鎖：用手機號碼比對（結帳時就是用手機比對），名字只是留給後台辨認
// 是誰，不參與比對——同名同姓的人很多，用名字擋會誤殺。
export async function addManualBlacklistEntry(input: { name?: unknown; phone?: unknown }): Promise<void> {
  const phone = normalizePhoneForBlacklist(String(input.phone || ""));
  const name = String(input.name || "").trim().slice(0, 40);
  if (!phone || phone.length < 8 || phone.length > 12) throw new Error("請輸入正確的手機號碼。");
  const supabase = createSupabaseServiceClient();
  const payload: Record<string, unknown> = {
    identity_type: "phone",
    identity_value: phone,
    manual_blocked: true,
    updated_at: new Date().toISOString(),
  };
  if (name) payload.display_name = name;
  const { error } = await supabase
    .from("storefront_blacklist_entries")
    .upsert(payload, { onConflict: "identity_type,identity_value" });
  if (error) throw new Error("加入黑名單失敗，請確認已套用最新的資料庫更新。");
}

export async function resetBlacklistEntry(id: string): Promise<void> {
  if (!id) throw new Error("缺少黑名單紀錄 id。");
  const supabase = createSupabaseServiceClient();
  const { error } = await supabase
    .from("storefront_blacklist_entries")
    .update({ atm_expired_count: 0, pickup_failed_count: 0, manual_blocked: false, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error("解除失敗，請稍後再試。");
}
