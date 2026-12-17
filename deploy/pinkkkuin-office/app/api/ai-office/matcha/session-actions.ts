import "server-only";

import { notifyOffice } from "@/lib/office/notify";
import { writeSession, type WarehouseRow } from "./session-store";

// 箱箱登入狀態的共用動作（登入頁 route.ts 和填集運單 fill/route.ts 都用）。

export function now() {
  return new Date().toISOString();
}

export async function markExpired(row: WarehouseRow, reason: string) {
  const first = !row.expiry_notified_at || row.status !== "expired";
  const saved = await writeSession({
    status: "expired", session_state: null, expired_at: now(), last_error: reason,
    ...(first ? { expiry_notified_at: now() } : {}),
  });
  if (first) {
    await notifyOffice({ penguin: "matcha", title: "好購運登入失效", body: "請重新輸入驗證碼", kind: "warehouse-expired" })
      .catch((error) => console.error("matcha push failed", error instanceof Error ? error.message : "unknown"));
  }
  return saved;
}

/** 權杖上寫的到期時間過了，不用開瀏覽器就知道失效。 */
export async function refreshStatus(row: WarehouseRow) {
  if (row.status === "active" && row.token_expires_at && Date.parse(row.token_expires_at) <= Date.now()) {
    return markExpired(row, "登入權杖已經到期。");
  }
  if (row.status === "captcha" && row.pending_expires_at && Date.parse(row.pending_expires_at) <= Date.now()) {
    return writeSession({ status: row.session_state ? "active" : "none", pending_state: null, pending_expires_at: null });
  }
  return row;
}
