import { NextRequest, NextResponse } from "next/server";
import { officeGuard } from "@/lib/office/guard";
import { notifyOffice } from "@/lib/office/notify";
import { fillParcel } from "../fill";
import { saveDebugShot } from "../debug-shot";
import type { FillPageData } from "../fill-page-scripts";
import { credentials, redactSecrets, WarehouseError, WarehouseStepError, type StorageState } from "../howgowin";
import { lookupChiikawaSku, lookupConfigured, lookupJan, type Candidate } from "../lookup";
import { findPocketProductUrls } from "@/lib/office/render-list";
import { markExpired, now, refreshStatus } from "../session-actions";
import { assertEncryptionKey, openState, readSession, sealState, SessionConfigError, writeSession } from "../session-store";

// 📦 箱箱 第 2 步：填集運單。
// - fill：用保存的好購運登入填「一個」包裹（每個包裹一個請求，避免超過函式時間；
//   一個失敗不影響其他）。只在使用者按「確認送出」後由畫面呼叫。
// - lookup：條碼／商品編號查商品網址和價格（只用官方 API／商店公開搜尋）。
// - notify：全部跑完發一次推播（只放數量和成功／失敗，不放商品內容）。
// 包裹內容只用來填表，不寫進資料庫、不寫紀錄；截圖只回給畫面，不存任何地方。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

function fail(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

const text = (value: unknown, max: number) => typeof value === "string" ? value.replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, max) : "";
const digits = (value: unknown, max: number) => text(value, 20).normalize("NFKC").replace(/[^\d.]/g, "").slice(0, max);

/** 只收要填的欄位，長度和格式都先擋好。 */
function parcelOf(value: unknown): FillPageData | string {
  const input = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const tracking = text(input.tracking, 40);
  if (!/^[A-Za-z0-9-]{6,40}$/.test(tracking)) return "單號格式不對（只能有英數字和 -）。";
  const company = text(input.company, 60);
  if (!company) return "沒有快遞公司。";
  const rows = Array.isArray(input.items) ? input.items.slice(0, 40) : [];
  const items = rows.map((row) => {
    const item = row && typeof row === "object" ? row as Record<string, unknown> : {};
    const url = text(item.url, 500);
    return { name: text(item.name, 200), url: /^https?:\/\//i.test(url) ? url : "", qty: digits(item.qty, 5), price: digits(item.price, 10) };
  });
  if (!items.length) return "沒有商品列。";
  if (items.some((item) => !item.name || !item.qty || !item.price)) return "有商品列缺少名稱、數量或單價。";
  return { tracking, company, note: text(input.note, 200), items };
}

async function lookup(body: Record<string, unknown>) {
  const jans = [...new Set((Array.isArray(body.jans) ? body.jans : []).map((jan) => text(jan, 13)).filter((jan) => /^\d{8}$|^\d{13}$/.test(jan)))].slice(0, 12);
  const skus = [...new Set((Array.isArray(body.skus) ? body.skus : []).map((sku) => text(sku, 40)).filter((sku) => /^[A-Za-z0-9-]{4,40}$/.test(sku)))].slice(0, 20);
  const configured = lookupConfigured();
  const janResults: Record<string, Candidate[]> = {};
  for (const [index, jan] of jans.entries()) {
    // 樂天 API 每秒最多 1 次
    if (index && configured.rakuten) await new Promise((resolve) => setTimeout(resolve, 1_050));
    janResults[jan] = await lookupJan(jan).catch(() => []);
  }
  // 吉伊卡哇：一次 4 個同時查
  const skuResults: Record<string, string> = {};
  for (let start = 0; start < skus.length; start += 4) {
    await Promise.all(skus.slice(start, start + 4).map(async (sku) => { skuResults[sku] = await lookupChiikawaSku(sku).catch(() => ""); }));
  }
  return NextResponse.json({ ok: true, configured, jans: janResults, skus: skuResults });
}

/** pocket 訂單頁：用商品名稱找商品網址（雲端瀏覽器，一次最多 5 個名稱）。 */
async function lookupPocket(body: Record<string, unknown>) {
  const names = [...new Set((Array.isArray(body.names) ? body.names : []).map((name) => text(name, 200)).filter(Boolean))].slice(0, 5);
  if (!names.length) return NextResponse.json({ ok: true, names: {} });
  const found = await findPocketProductUrls(names, 90_000).catch((error) => {
    console.error("[office-list-render] pocket name lookup failed", error instanceof Error ? error.message : "unknown");
    return {} as Awaited<ReturnType<typeof findPocketProductUrls>>;
  });
  return NextResponse.json({ ok: true, names: found });
}

async function notify(body: Record<string, unknown>) {
  const count = (key: string) => Math.max(0, Math.min(999, Math.floor(Number(body[key]) || 0)));
  const tried = count("tried");
  const parts = [
    ["成功", count("success")], ["試填", tried], ["跳過", count("skipped")], ["找不到", count("notfound")], ["失敗", count("failed")],
  ].filter(([, value]) => value).map(([label, value]) => `${label} ${value}`);
  await notifyOffice({
    penguin: "matcha", title: tried ? "集運單試填完成" : "集運單填寫完成", body: `${parts.join("｜") || "沒有包裹"}（包裹數）`, kind: "warehouse-fill",
  }).catch((error) => console.error("matcha fill push failed", error instanceof Error ? error.message : "unknown"));
  return NextResponse.json({ ok: true });
}

export async function POST(request: NextRequest) {
  const blocked = await officeGuard(request);
  if (blocked) return blocked;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const action = typeof body?.action === "string" ? body.action : "";
  if (!body) return fail("資料格式不對。");
  if (action === "lookup") return lookup(body);
  if (action === "lookup-pocket") return lookupPocket(body);
  if (action === "notify") return notify(body);
  if (action !== "fill") return fail("不支援的操作。");

  const parcel = parcelOf(body.parcel);
  if (typeof parcel === "string") return fail(parcel);
  const tryOnly = body.tryOnly !== false;
  if (!credentials()) return fail("伺服器還沒設定好購運的帳號密碼（HOWGOWIN_USERNAME／HOWGOWIN_PASSWORD）。", 503);
  try {
    assertEncryptionKey();
    const row = await refreshStatus(await readSession());
    const state = row.status === "active" ? openState<StorageState>(row.session_state) : null;
    if (!state) {
      if (row.status === "active") await markExpired(row, "保存的登入狀態讀不到了。");
      return NextResponse.json({ ok: true, status: "expired", reason: "好購運需要重新登入（輸入驗證碼）。" });
    }
    const outcome = await fillParcel(state, parcel, tryOnly);
    if (outcome.status === "expired") {
      await markExpired(row, outcome.reason);
      return NextResponse.json({ ok: true, status: "expired", reason: "好購運的登入失效了，請重新輸入驗證碼，箱箱會接著填。" });
    }
    if (outcome.state) {
      await writeSession({
        session_state: sealState(outcome.state), last_checked_at: now(), last_valid_at: now(),
        token_expires_at: outcome.tokenExpiresAt ?? row.token_expires_at, last_error: "",
      });
    }
    const debugUrl = await saveDebugShot(outcome.debugShot);
    return NextResponse.json({ ok: true, status: outcome.status, reason: outcome.reason, log: outcome.log, screenshot: outcome.screenshot, debugUrl });
  } catch (error) {
    const step = error instanceof WarehouseError || error instanceof WarehouseStepError ? error.step : undefined;
    // 只記哪一步和錯誤類型；包裹內容、帳號密碼、cookie、權杖都不記
    console.error("matcha fill failed", JSON.stringify({
      step: step ?? "伺服器處理", name: error instanceof Error ? error.name : "unknown",
      message: redactSecrets(error instanceof Error ? error.message : String(error)).replaceAll(parcel.tracking, "***"),
    }));
    if (error instanceof SessionConfigError) return fail(error.message, 502);
    const message = error instanceof Error ? error.message : "";
    const timeout = error instanceof Error && /timeout/i.test(error.name + message);
    const blocked = /p-dialog-mask|intercepts pointer events/i.test(message);
    const where = step ? `（卡在：${step}）` : "";
    const debugUrl = await saveDebugShot((error as { debugShot?: Buffer | null } | null)?.debugShot);
    const reason = blocked ? `被好購運的彈出視窗擋住，沒能關掉${where}，可以再試一次。`
      : `${timeout ? "好購運太久沒有回應" : "這個包裹沒有填成功"}${where}，可以再試一次。`;
    return NextResponse.json({ ok: true, status: "failed", reason, debugUrl });
  }
}
