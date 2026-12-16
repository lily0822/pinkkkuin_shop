import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

// 箱箱的好購運登入狀態：office_warehouse_sessions（202612170003）。
// 瀏覽器狀態（cookie＋localStorage，含登入權杖）一律加密後才寫進資料庫。

export type WarehouseStatus = "none" | "captcha" | "active" | "expired";

export type WarehouseRow = {
  id: string;
  status: WarehouseStatus;
  pending_state: string | null;
  pending_expires_at: string | null;
  session_state: string | null;
  token_expires_at: string | null;
  logged_in_at: string | null;
  last_checked_at: string | null;
  last_valid_at: string | null;
  expired_at: string | null;
  expiry_notified_at: string | null;
  last_error: string | null;
  last_timings: Record<string, number> | null;
};

const TABLE = "office_warehouse_sessions";
const ID = "howgowin";
const AAD = Buffer.from("pinkkkuin-office:howgowin-session:v1");

export class SessionConfigError extends Error {}

function encryptionKey() {
  const raw = process.env.OFFICE_SESSION_ENCRYPTION_KEY?.trim() || "";
  const key = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (key.length !== 32) throw new SessionConfigError("伺服器還沒設定登入狀態的加密金鑰（OFFICE_SESSION_ENCRYPTION_KEY）。");
  return key;
}

export function assertEncryptionKey() {
  encryptionKey();
}

export function sealState(value: unknown) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(AAD);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return `v1.${iv.toString("base64")}.${cipher.getAuthTag().toString("base64")}.${body.toString("base64")}`;
}

export function openState<T>(sealed: string | null): T | null {
  if (!sealed) return null;
  const [version, iv, tag, body] = sealed.split(".");
  if (version !== "v1" || !iv || !tag || !body) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64"));
    decipher.setAAD(AAD);
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(body, "base64")), decipher.final()]).toString("utf8")) as T;
  } catch (error) {
    // 金鑰換過或資料壞了：當作沒有保存的狀態，請使用者重新登入
    if (error instanceof SessionConfigError) throw error;
    return null;
  }
}

const COLUMNS = "id,status,pending_state,pending_expires_at,session_state,token_expires_at,logged_in_at,last_checked_at,last_valid_at,expired_at,expiry_notified_at,last_error,last_timings";

export async function readSession(): Promise<WarehouseRow> {
  const { data, error } = await createSupabaseServiceClient().from(TABLE).select(COLUMNS).eq("id", ID).maybeSingle<WarehouseRow>();
  if (error) throw error;
  return data ?? {
    id: ID, status: "none", pending_state: null, pending_expires_at: null, session_state: null, token_expires_at: null,
    logged_in_at: null, last_checked_at: null, last_valid_at: null, expired_at: null, expiry_notified_at: null,
    last_error: null, last_timings: null,
  };
}

export async function writeSession(patch: Partial<Omit<WarehouseRow, "id">>) {
  const { data, error } = await createSupabaseServiceClient().from(TABLE)
    .upsert({ id: ID, ...patch }, { onConflict: "id" }).select(COLUMNS).single<WarehouseRow>();
  if (error) throw error;
  return data;
}
