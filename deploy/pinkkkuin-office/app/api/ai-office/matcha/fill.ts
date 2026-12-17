import "server-only";

import type { Page } from "playwright-core";
import { DIALOG_ERRORS, DIALOG_OPEN, FILL_DIALOG, MARK_SEARCH, OPEN_PARCEL, type FillPageData, type FillPageResult } from "./fill-page-scripts";
import { blockedHint, tokenExpiry, visitParcels, withBrowser, type StorageState } from "./howgowin";

// 📦 箱箱 第 2 步：用保存的好購運登入，填一個包裹（一個請求只做一個包裹）。
// 只在使用者看過「集運單確認表」、按下「確認送出」後才會呼叫。
// tryOnly（試填）：填好、截圖，不按 Ok 就關掉瀏覽器（好購運不會存任何東西）。

export type FillOutcome =
  | { status: "expired"; reason: string }
  | {
    status: "success" | "tried" | "skipped" | "notfound" | "failed";
    reason: string;
    log: string[];
    // 只回給畫面看，不存資料庫、不存 Cloudinary
    screenshot: string | null;
    state: StorageState | null;
    tokenExpiresAt: string | null;
  };

const evaluate = <T>(page: Page, script: string, arg?: unknown) =>
  page.evaluate(arg === undefined ? `${script}()` : `${script}(${JSON.stringify(arg)})`) as Promise<T>;

async function shot(page: Page) {
  const image = await page.screenshot({ type: "jpeg", quality: 55, fullPage: true }).catch(() => null);
  return image ? `data:image/jpeg;base64,${image.toString("base64")}` : null;
}

async function waitFor(check: () => Promise<boolean>, tries: number, gap: number) {
  for (let index = 0; index < tries; index += 1) {
    if (await check()) return true;
    await new Promise((resolve) => setTimeout(resolve, gap));
  }
  return false;
}

/** 在「我的包裹」找單號那一列並按鉛筆；目前頁面沒有就用搜尋框搜一次。 */
async function openParcel(page: Page, tracking: string) {
  let open = await evaluate<{ found: boolean; why?: string }>(page, OPEN_PARCEL, tracking);
  if (!open.found && await evaluate<boolean>(page, MARK_SEARCH)) {
    const box = page.locator('[data-pk-search="1"]');
    await box.fill(tracking);
    await box.press("Enter");
    await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
    await page.waitForTimeout(800);
    open = await evaluate<{ found: boolean; why?: string }>(page, OPEN_PARCEL, tracking);
  }
  if (!open.found) return open;
  await page.locator('[data-pk-edit="1"]').click();
  return open;
}

export async function fillParcel(state: StorageState, data: FillPageData, tryOnly: boolean): Promise<FillOutcome> {
  const { result } = await withBrowser(state, async (page, context, at): Promise<FillOutcome> => {
    at("打開我的包裹");
    const parcels = await visitParcels(page);
    if (!parcels.valid) return { status: "expired", reason: (await blockedHint(page)) || "好購運的登入已經失效。" };
    const done = async (outcome: Omit<Extract<FillOutcome, { log: string[] }>, "state" | "tokenExpiresAt">) => ({
      ...outcome, state: await context.storageState().catch(() => null), tokenExpiresAt: tokenExpiry(parcels.token),
    });

    at("找包裹");
    const open = await openParcel(page, data.tracking);
    if (!open.found) {
      return done({ status: "notfound", reason: open.why || "找不到這個單號。", log: [], screenshot: null });
    }

    at("填寫包裹");
    let filled: FillPageResult | null = null;
    await waitFor(async () => {
      const attempt = await evaluate<FillPageResult>(page, FILL_DIALOG, data);
      if (attempt.found) filled = attempt;
      return attempt.found;
    }, 16, 500);
    const outcome = filled as FillPageResult | null;
    if (!outcome) return done({ status: "failed", reason: "按了鉛筆，但沒有等到編輯視窗。", log: [], screenshot: await shot(page) });
    if (outcome.aborted) return done({ status: "skipped", reason: outcome.reason || "安全檢查沒過，沒有填。", log: outcome.log, screenshot: await shot(page) });
    if (outcome.problems?.length) {
      // 有地方沒填好：不按 Ok，關掉瀏覽器就不會存
      return done({ status: "failed", reason: `沒有按 Ok：${outcome.problems.join(" ")}`, log: outcome.log, screenshot: await shot(page) });
    }

    at("截圖");
    if (tryOnly) {
      return done({ status: "tried", reason: "試填完成：已填好但沒有按 Ok，好購運不會存。", log: outcome.log, screenshot: await shot(page) });
    }

    at("按 Ok");
    await page.locator('[data-pk-ok="1"]').click();
    const closed = await waitFor(async () => !(await evaluate<boolean>(page, DIALOG_OPEN)), 24, 500);
    if (!closed) {
      const errors = await evaluate<string[]>(page, DIALOG_ERRORS).catch(() => [] as string[]);
      return done({ status: "failed", reason: `按了 Ok，但編輯視窗沒有關掉${errors.length ? `：${errors.join("；")}` : "（可能有欄位沒通過檢查）"}。`, log: outcome.log, screenshot: await shot(page) });
    }
    await page.waitForLoadState("networkidle", { timeout: 6_000 }).catch(() => undefined);
    return done({ status: "success", reason: "已填好並按 Ok。", log: outcome.log, screenshot: await shot(page) });
  });
  return result;
}
