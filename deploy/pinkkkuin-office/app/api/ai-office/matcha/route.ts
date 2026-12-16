import { NextRequest, NextResponse } from "next/server";
import { officeGuard } from "@/lib/office/guard";
import { notifyOffice } from "@/lib/office/notify";
import { checkSession, credentials, openCaptcha, redactSecrets, submitLogin, WarehouseError, WarehouseStepError, type StorageState, type Timings } from "./howgowin";
import { assertEncryptionKey, openState, readSession, sealState, SessionConfigError, writeSession, type WarehouseRow } from "./session-store";

// 📦 箱箱 第 1 步：雲端瀏覽器登入好購運（只登入，不填任何包裹資料）。
// 帳號密碼只從伺服器環境變數讀，不回傳、不寫紀錄、不送給 AI。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CAPTCHA_TTL_MS = 4 * 60_000;

function fail(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

function now() {
  return new Date().toISOString();
}

/** 給畫面的狀態：不含任何加密的瀏覽器狀態。 */
function view(row: WarehouseRow) {
  return {
    configured: Boolean(credentials()),
    status: row.status,
    captchaExpiresAt: row.status === "captcha" ? row.pending_expires_at : null,
    tokenExpiresAt: row.token_expires_at,
    loggedInAt: row.logged_in_at,
    lastCheckedAt: row.last_checked_at,
    lastValidAt: row.last_valid_at,
    expiredAt: row.expired_at,
    lastError: row.last_error || "",
    lastTimings: row.last_timings,
  };
}

async function markExpired(row: WarehouseRow, reason: string) {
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
async function refreshStatus(row: WarehouseRow) {
  if (row.status === "active" && row.token_expires_at && Date.parse(row.token_expires_at) <= Date.now()) {
    return markExpired(row, "登入權杖已經到期。");
  }
  if (row.status === "captcha" && row.pending_expires_at && Date.parse(row.pending_expires_at) <= Date.now()) {
    return writeSession({ status: row.session_state ? "active" : "none", pending_state: null, pending_expires_at: null });
  }
  return row;
}

function timingsOf(timings: Timings) {
  return { launchMs: timings.launchMs, totalMs: timings.totalMs };
}

export async function GET(request: NextRequest) {
  const blocked = await officeGuard(request, { mutation: false, stagingOnly: true });
  if (blocked) return blocked;
  try {
    return NextResponse.json({ ok: true, ...view(await refreshStatus(await readSession())) });
  } catch (error) {
    console.error("matcha status failed", error instanceof Error ? error.message : "unknown");
    return fail("箱箱的登入紀錄暫時讀不到。請確認 Staging 已套用 office_warehouse_sessions migration。", 500);
  }
}

export async function POST(request: NextRequest) {
  const blocked = await officeGuard(request, { stagingOnly: true });
  if (blocked) return blocked;
  const body = await request.json().catch(() => null) as { action?: unknown; code?: unknown } | null;
  const action = typeof body?.action === "string" ? body.action : "";
  const account = credentials();
  try {
    if (action === "forget") {
      return NextResponse.json({ ok: true, ...view(await writeSession({
        status: "none", pending_state: null, pending_expires_at: null, session_state: null, token_expires_at: null, last_error: "",
      })) });
    }
    if (!account) return fail("伺服器還沒設定好購運的帳號密碼（HOWGOWIN_USERNAME／HOWGOWIN_PASSWORD）。", 503);
    assertEncryptionKey();

    if (action === "start") {
      const { result, timings } = await openCaptcha();
      const row = await writeSession({
        status: "captcha", pending_state: sealState(result.state),
        pending_expires_at: new Date(Date.now() + CAPTCHA_TTL_MS).toISOString(), last_error: "", last_timings: { captchaLaunchMs: timings.launchMs, captchaTotalMs: timings.totalMs },
      });
      return NextResponse.json({ ok: true, ...view(row), captcha: result.image, timings: timingsOf(timings) });
    }

    if (action === "login") {
      const code = typeof body?.code === "string" ? body.code.trim() : "";
      if (!/^[A-Za-z0-9]{3,8}$/.test(code)) return fail("請輸入圖片上的驗證碼。");
      const row = await refreshStatus(await readSession());
      const pending = row.status === "captcha" ? openState<StorageState>(row.pending_state) : null;
      if (!pending) return fail("驗證碼已經過期，請按「換一張」重新開始。", 409);
      const { result, timings } = await submitLogin(pending, code, account);
      if (!result.ok) {
        const saved = await writeSession({
          status: result.state ? "captcha" : row.session_state ? "active" : "none",
          pending_state: result.state ? sealState(result.state) : null,
          pending_expires_at: result.state ? new Date(Date.now() + CAPTCHA_TTL_MS).toISOString() : null,
          last_error: result.message, last_timings: { loginLaunchMs: timings.launchMs, loginTotalMs: timings.totalMs },
        });
        return NextResponse.json({ ok: false, error: result.message, ...view(saved), captcha: result.image, timings: timingsOf(timings) }, { status: 409 });
      }
      const saved = await writeSession({
        status: "active", pending_state: null, pending_expires_at: null, session_state: sealState(result.state),
        token_expires_at: result.tokenExpiresAt, logged_in_at: now(), last_checked_at: now(),
        last_valid_at: result.parcelsReachable ? now() : null, expired_at: null, expiry_notified_at: null,
        last_error: result.parcelsReachable ? "" : "登入成功，但「我的包裹」頁面沒有打開。",
        last_timings: { loginLaunchMs: timings.launchMs, loginTotalMs: timings.totalMs },
      });
      return NextResponse.json({ ok: true, ...view(saved), screenshot: result.screenshot, timings: timingsOf(timings) });
    }

    if (action === "check") {
      const row = await refreshStatus(await readSession());
      const state = row.status === "active" ? openState<StorageState>(row.session_state) : null;
      if (!state) {
        const saved = row.status === "active" ? await markExpired(row, "保存的登入狀態讀不到了。") : row;
        return NextResponse.json({ ok: false, error: "請重新輸入驗證碼登入。", ...view(saved) }, { status: 409 });
      }
      const { result, timings } = await checkSession(state);
      if (!result.valid) {
        const saved = await markExpired(row, result.blocked || "好購運已經登出（我的包裹打不開）。");
        return NextResponse.json({ ok: false, error: result.blocked || "登入已失效，請重新輸入驗證碼。", ...view(saved), timings: timingsOf(timings) }, { status: 409 });
      }
      const saved = await writeSession({
        session_state: result.state ? sealState(result.state) : row.session_state, last_checked_at: now(), last_valid_at: now(),
        token_expires_at: result.tokenExpiresAt ?? row.token_expires_at, last_error: "",
        last_timings: { checkLaunchMs: timings.launchMs, checkTotalMs: timings.totalMs },
      });
      return NextResponse.json({ ok: true, ...view(saved), screenshot: result.screenshot, timings: timingsOf(timings) });
    }

    return fail("不支援的操作。");
  } catch (error) {
    const step = error instanceof WarehouseError || error instanceof WarehouseStepError ? error.step : undefined;
    const where = step ? `（失敗步驟：${step}）` : "";
    // 記下哪一步、錯誤類型和訊息；帳號、密碼、金鑰、cookie、權杖先遮掉
    console.error("matcha action failed", JSON.stringify({
      action, step: step ?? "伺服器處理",
      name: error instanceof Error ? error.name : "unknown",
      message: redactSecrets(error instanceof Error ? error.message : String(error)),
    }));
    if (error instanceof SessionConfigError || error instanceof WarehouseError) return fail(`${error.message}${where}`, 502);
    const timeout = error instanceof Error && /timeout/i.test(error.name + error.message);
    return fail(`${timeout ? "好購運太久沒有回應，請再試一次。" : "箱箱這次沒有操作成功，請再試一次。"}${where}`, 500);
  }
}
