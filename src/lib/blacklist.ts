import "server-only";

import { randomUUID } from "crypto";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { normalizeTaiwanMobile } from "@/lib/phone";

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

// 共用規則移到 src/lib/phone.ts（註冊/結帳/補充資料頁也用同一套，避免
// 兩邊規則兵分二路）；這裡保留原本的名字，只是改成轉呼叫共用函式，
// 呼叫端（下面兩處）不用跟著改。202611130001_storefront_blacklist.sql
// 裡 expire_unpaid_orders() 的 SQL 版本只去空白/連字號（沒有去括號），
// 台灣手機號碼本來就不會帶括號，兩邊比對結果不會因此不一致。
export function normalizePhoneForBlacklist(value: string | null | undefined): string {
  return normalizeTaiwanMobile(value);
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
  pairKey: string | null;
  blockedAt: string | null;
  reason: string;
  updatedAt: string;
  createdAt: string;
};

function isValidEmailForBlacklist(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export const BLACKLIST_BLOCKED_MESSAGE_EMAIL = "此 Email 已被限制，無法註冊。如有疑問請聯絡客服。";
export const BLACKLIST_BLOCKED_MESSAGE_PHONE = "此手機號碼已被限制，無法註冊。如有疑問請聯絡客服。";

// 202611190001_blacklist_blocked_at_reason.sql 套用前這兩欄不存在，用一個
// 短時間快取（不是永久快取，SQL 套用後最多 60 秒內會自動偵測到，不用等
// 重新部署）探測欄位在不在，讀取查詢據此決定要不要帶這兩欄，寫入則在
// 欄位不存在時直接擋下並提示使用者先套用 SQL（見 addManualBlacklistEntry）。
let blacklistExtraColumnsCache: { value: boolean; checkedAt: number } | null = null;
const BLACKLIST_SCHEMA_CACHE_TTL_MS = 60_000;

async function hasBlacklistExtraColumns(supabase: ReturnType<typeof createSupabaseServiceClient>): Promise<boolean> {
  if (blacklistExtraColumnsCache && Date.now() - blacklistExtraColumnsCache.checkedAt < BLACKLIST_SCHEMA_CACHE_TTL_MS) {
    return blacklistExtraColumnsCache.value;
  }
  const { error } = await supabase.from("storefront_blacklist_entries").select("blocked_at, reason").limit(1);
  const value = !error;
  blacklistExtraColumnsCache = { value, checkedAt: Date.now() };
  return value;
}

// 結帳時判斷帳號或手機是否已經達到黑名單門檻——只要任一筆（帳號那列或
// 手機那列）的任一計次達到門檻就擋。門檻讀後台設定，不寫死。extraPhones
// 給呼叫端多帶幾個候選手機號碼一起查（例如結帳表單填的手機之外，再加會員
// 資料裡存的手機），不影響既有只傳 account/phone 兩個參數的呼叫端。
export async function isStorefrontCustomerBlacklisted(input: {
  account?: string | null;
  phone?: string | null;
  extraPhones?: Array<string | null | undefined>;
}): Promise<boolean> {
  const account = normalizeAccountForBlacklist(input.account);
  const phone = normalizePhoneForBlacklist(input.phone);
  const extraPhones = (input.extraPhones || []).map((value) => normalizePhoneForBlacklist(value)).filter(Boolean);
  const identityValues = Array.from(new Set([account, phone, ...extraPhones].filter(Boolean)));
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
  const extra = await hasBlacklistExtraColumns(supabase);
  const baseColumns = "id, identity_type, identity_value, atm_expired_count, pickup_failed_count, manual_blocked, display_name, pair_key, updated_at, created_at";
  const { data, error } = await supabase
    .from("storefront_blacklist_entries")
    .select(extra ? `${baseColumns}, blocked_at, reason` : baseColumns)
    .order("updated_at", { ascending: false });
  if (error || !data) return [];
  return (data as unknown as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    identityType: row.identity_type as "account" | "phone",
    identityValue: String(row.identity_value),
    atmExpiredCount: Number(row.atm_expired_count),
    pickupFailedCount: Number(row.pickup_failed_count),
    manualBlocked: row.manual_blocked === true,
    displayName: String(row.display_name || ""),
    pairKey: (row.pair_key as string | null) ?? null,
    blockedAt: extra ? ((row.blocked_at as string | null) ?? null) : null,
    reason: extra ? String(row.reason || "") : "",
    updatedAt: String(row.updated_at),
    createdAt: String(row.created_at),
  }));
}

// 後台手動封鎖：手機／Email 至少填一個，名字只是留給後台辨認是誰，不參與
// 比對——同名同姓的人很多，用名字擋會誤殺。兩個都填時各存一列（phone 一列、
// account 一列），用同一個 pair_key 標記成同一人，後台列表合併顯示、手動
// 解除時兩列一起解除；結帳比對（isStorefrontCustomerBlacklisted）本來就是
// 分別查 identity_value，不受 pair_key 影響。
export async function addManualBlacklistEntry(input: { name?: unknown; phone?: unknown; email?: unknown; reason?: unknown }): Promise<void> {
  const rawPhone = String(input.phone || "").trim();
  const rawEmail = String(input.email || "").trim();
  const phone = rawPhone ? normalizePhoneForBlacklist(rawPhone) : "";
  const email = rawEmail ? normalizeAccountForBlacklist(rawEmail) : "";
  const name = String(input.name || "").trim().slice(0, 40);
  const reason = String(input.reason || "").trim().slice(0, 100);

  if (!rawPhone && !rawEmail) throw new Error("請至少輸入手機號碼或 Email。");
  if (rawPhone && (!phone || phone.length < 8 || phone.length > 12)) throw new Error("請輸入正確的手機號碼。");
  if (rawEmail && !isValidEmailForBlacklist(email)) throw new Error("請輸入正確的 Email 格式。");

  const supabase = createSupabaseServiceClient();
  const extra = await hasBlacklistExtraColumns(supabase);
  if (!extra) {
    throw new Error(
      "黑名單「加入時間／備註」功能尚未啟用，請先在 Supabase 套用 supabase/manual-fixes/202611190001_blacklist_blocked_at_reason.sql 後再試一次。",
    );
  }

  const now = new Date().toISOString();
  const pairKey = phone && email ? randomUUID() : null;

  const rows: Record<string, unknown>[] = [];
  if (phone) {
    rows.push({
      identity_type: "phone",
      identity_value: phone,
      manual_blocked: true,
      updated_at: now,
      blocked_at: now,
      reason,
      pair_key: pairKey,
      ...(name ? { display_name: name } : {}),
    });
  }
  if (email) {
    rows.push({
      identity_type: "account",
      identity_value: email,
      manual_blocked: true,
      updated_at: now,
      blocked_at: now,
      reason,
      pair_key: pairKey,
      ...(name ? { display_name: name } : {}),
    });
  }

  const { error } = await supabase
    .from("storefront_blacklist_entries")
    .upsert(rows, { onConflict: "identity_type,identity_value" });
  if (error) throw new Error("加入黑名單失敗，請確認已套用最新的資料庫更新。");
}

export async function resetBlacklistEntry(id: string): Promise<void> {
  if (!id) throw new Error("缺少黑名單紀錄 id。");
  const supabase = createSupabaseServiceClient();
  const { data: target, error: findError } = await supabase
    .from("storefront_blacklist_entries")
    .select("id, pair_key")
    .eq("id", id)
    .maybeSingle();
  if (findError || !target) throw new Error("解除失敗，請稍後再試。");

  const extra = await hasBlacklistExtraColumns(supabase);
  const resetPayload: Record<string, unknown> = {
    atm_expired_count: 0,
    pickup_failed_count: 0,
    manual_blocked: false,
    updated_at: new Date().toISOString(),
  };
  if (extra) {
    resetPayload.blocked_at = null;
    resetPayload.reason = null;
  }
  const query = target.pair_key
    ? supabase.from("storefront_blacklist_entries").update(resetPayload).eq("pair_key", target.pair_key)
    : supabase.from("storefront_blacklist_entries").update(resetPayload).eq("id", id);
  const { error } = await query;
  if (error) throw new Error("解除失敗，請稍後再試。");
}
