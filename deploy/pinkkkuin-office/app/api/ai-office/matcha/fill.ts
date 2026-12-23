import "server-only";

import type { BrowserContext, Page } from "playwright-core";
import { DIALOG_ERRORS, DIALOG_INFO, DIALOG_OPEN, FILL_DIALOG, MARK_SEARCH, OPEN_PARCEL, type FillPageData, type FillPageResult } from "./fill-page-scripts";
import { blockedHint, tokenExpiry, visitParcels, withBrowser, type StepMark, type StorageState } from "./howgowin";

// 📦 箱箱 第 2 步：用保存的好購運登入，填一個包裹（一個請求只做一個包裹）。
// 只在使用者看過「集運單確認表」、按下「確認送出」後才會呼叫。
// tryOnly（試填）：填好、截圖，不按 Ok 就關掉瀏覽器（好購運不會存任何東西）。

export type FillOutcome =
  | { status: "expired"; reason: string }
  | {
    status: "success" | "tried" | "skipped" | "notfound" | "failed";
    reason: string;
    log: string[];
    // 畫面上看的截圖（試填成功時只回給畫面，不存任何地方）
    screenshot: string | null;
    // 失敗時當下頁面的截圖（jpeg）：route 會存到 Cloudinary office-debug/（只留最近 20 張）
    debugShot?: Buffer | null;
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

type DialogInfo = { open: boolean; title: string; body: string; close: string };

// 看起來要她自己決定的視窗（付款、同意條款、帳號異常…）：不替她按，停下來、標失敗、把內容寫出來
const NEEDS_HUMAN = /付款|支付|結帳|扣款|儲值|同意|條款|帳號.{0,6}(異常|停用|凍結|鎖|限制)|停權|凍結|違規|刪除|重新登入|登入逾時/;

/** 好購運的彈出視窗標題＋內文（前 200 字），給畫面和工作結果看。 */
const describeDialog = (info: DialogInfo) => [info.title, info.body].filter(Boolean).join("：") || "（沒有文字的視窗）";

export class DialogBlockedError extends Error {
  constructor(public readonly info: DialogInfo, message: string) {
    super(message);
    this.name = "DialogBlockedError";
  }
}

/** 點擊之前先清掉擋路的彈出視窗。關掉的會記進 notes；要人決定的、或關不掉的丟 DialogBlockedError。 */
export async function clearDialogs(page: Page, notes: string[]) {
  for (let round = 0; round < 3; round += 1) {
    const info = await evaluate<DialogInfo>(page, DIALOG_INFO).catch(() => null);
    if (!info?.open) return;
    if (NEEDS_HUMAN.test(`${info.title} ${info.body}`)) {
      throw new DialogBlockedError(info, `好購運跳出一個需要你決定的視窗，我沒有按：${describeDialog(info)}`);
    }
    const marked = info.close ? page.locator('[data-pk-dlg-close="1"]') : null;
    if (marked && await marked.count()) await marked.first().click({ timeout: 5_000 }).catch(() => undefined);
    else await page.keyboard.press("Escape").catch(() => undefined);
    await page.waitForTimeout(600);
    const after = await evaluate<DialogInfo>(page, DIALOG_INFO).catch(() => null);
    if (after?.open) await page.keyboard.press("Escape").catch(() => undefined);
    await page.waitForTimeout(400);
    const still = await evaluate<DialogInfo>(page, DIALOG_INFO).catch(() => null);
    if (!still?.open) {
      notes.push(`好購運跳出：${describeDialog(info)}（已自動關閉）`);
      return;
    }
    if (round === 2) throw new DialogBlockedError(info, `被好購運的彈出視窗擋住：${describeDialog(info)}（關不掉）`);
  }
}

const numberOf = (text: string) => Number(String(text).replace(/[^\d.]/g, ""));

/** 數字欄（p-inputNumber）：點進去、全選刪除、逐字打、Tab 失焦，再讀回畫面上的值確認。回傳畫面上實際的值。 */
async function typeNumber(page: Page, field: ReturnType<Page["locator"]>, wanted: string) {
  await field.scrollIntoViewIfNeeded({ timeout: 3_000 }).catch(() => undefined);
  await field.click({ timeout: 5_000 });
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(wanted, { delay: 25 });
  await page.keyboard.press("Tab");
  await page.waitForTimeout(150);
  return await field.inputValue({ timeout: 3_000 }).catch(() => "");
}

/** 把標了記號的數量、單價欄用打字填進去並讀回確認；不對再試一次。回傳每一列哪一欄出了什麼問題。 */
export async function typeNumbers(page: Page, data: FillPageData, log: string[]) {
  const problems: string[] = [];
  for (const [index, item] of data.items.entries()) {
    for (const [column, wanted] of [["數量", item.qty], ["單價", item.price]] as const) {
      const field = page.locator(`[data-pk-num="${index + 1}|${column}"]`);
      if (!await field.count()) { problems.push(`第 ${index + 1} 列「${column}」：找不到這一欄的輸入框。`); continue; }
      let seen = "";
      let good = false;
      for (let attempt = 0; attempt < 2 && !good; attempt += 1) {
        seen = await typeNumber(page, field.first(), wanted).catch(() => "");
        good = seen.trim() !== "" && numberOf(seen) === numberOf(wanted);
      }
      if (!good) problems.push(`第 ${index + 1} 列「${column}」：想填 ${wanted}，畫面上實際是「${seen}」。`);
    }
  }
  // 總額：好購運自己算就只確認有算出來；可以編輯又沒算出來才用打字補
  for (const [index, item] of data.items.entries()) {
    const total = page.locator(`[data-pk-total="${index + 1}"]`);
    const expected = numberOf(item.qty) * numberOf(item.price);
    if (!await total.count()) {
      // 總額不是輸入框（純文字，好購運自己算）：只讀文字確認有數量×單價這個數字
      const row = page.locator(`[data-pk-row="${index + 1}"]`);
      if (!await row.count()) continue;
      const text = await row.first().innerText().catch(() => "");
      const numbers = (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((value) => numberOf(value));
      if (!numbers.includes(expected)) log.push(`⚠ 第 ${index + 1} 列「總額」文字裡找不到 ${expected}（單價×數量），請看畫面確認。`);
      continue;
    }
    let seen = await total.first().inputValue().catch(() => "");
    if (numberOf(seen) === expected) continue;
    const editable = await total.first().isEditable().catch(() => false);
    if (editable) {
      seen = await typeNumber(page, total.first(), String(expected)).catch(() => seen);
      if (numberOf(seen) === expected) { log.push(`✔ 第 ${index + 1} 列「總額」好購運沒有自動算，已打 ${expected}。`); continue; }
      problems.push(`第 ${index + 1} 列「總額」：應該是 ${expected}，畫面上實際是「${seen}」。`);
    } else {
      log.push(`⚠ 第 ${index + 1} 列「總額」好購運顯示「${seen}」（照單價×數量應該是 ${expected}），這一欄不能編輯所以沒有動。`);
    }
  }
  return problems;
}

/** 在「我的包裹」找單號那一列並按鉛筆；目前頁面沒有就用搜尋框搜一次。 */
async function openParcel(page: Page, tracking: string, notes: string[]) {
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
  // 點之前先清擋路的視窗；點不到（被新跳出的視窗擋住）就再清一次、再點
  await clearDialogs(page, notes);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await page.locator('[data-pk-edit="1"]').click({ timeout: attempt ? 10_000 : 8_000 });
      return open;
    } catch (error) {
      await clearDialogs(page, notes);
      if (attempt) {
        const info = await evaluate<DialogInfo>(page, DIALOG_INFO).catch(() => null);
        if (info?.open) throw new DialogBlockedError(info, `被好購運的彈出視窗擋住：${describeDialog(info)}`);
        throw error;
      }
      await evaluate<{ found: boolean }>(page, OPEN_PARCEL, tracking);
    }
  }
  return open;
}

export async function fillParcel(state: StorageState, data: FillPageData, tryOnly: boolean): Promise<FillOutcome> {
  const run = async (page: Page, context: BrowserContext, at: StepMark): Promise<FillOutcome> => {
    const notes: string[] = [];
    // 失敗時要留的畫面（jpeg）：做在每個 outcome 上
    const debug = async () => await page.screenshot({ type: "jpeg", quality: 55, fullPage: true }).catch(() => null);
    at("打開我的包裹");
    const parcels = await visitParcels(page);
    if (!parcels.valid) return { status: "expired", reason: (await blockedHint(page)) || "好購運的登入已經失效。" };
    const done = async (outcome: Omit<Extract<FillOutcome, { log: string[] }>, "state" | "tokenExpiresAt">) => ({
      ...outcome,
      log: [...notes, ...outcome.log],
      reason: notes.length ? `${outcome.reason} ${notes.join(" ")}` : outcome.reason,
      debugShot: outcome.status === "failed" || outcome.status === "notfound" ? await debug() : null,
      state: await context.storageState().catch(() => null), tokenExpiresAt: tokenExpiry(parcels.token),
    });

    at("找包裹");
    let open: Awaited<ReturnType<typeof openParcel>>;
    try {
      await clearDialogs(page, notes);
      open = await openParcel(page, data.tracking, notes);
    } catch (error) {
      if (error instanceof DialogBlockedError) return done({ status: "failed", reason: error.message, log: [], screenshot: await shot(page) });
      throw error;
    }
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

    at("填數字欄");
    const numberProblems = await typeNumbers(page, data, outcome.log);
    if (numberProblems.length) return done({ status: "failed", reason: `沒有按 Ok：${numberProblems.join(" ")}`, log: outcome.log, screenshot: await shot(page) });

    at("截圖");
    if (tryOnly) {
      return done({ status: "tried", reason: "已填好但沒有按 Ok，好購運不會存。", log: outcome.log, screenshot: await shot(page) });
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
  };
  // 沒預期的錯誤（逾時等）：把當下頁面的截圖掛在錯誤上，route 會存起來
  let lastShot: Buffer | null = null;
  try {
    const { result } = await withBrowser(state, async (page, context, at) => {
      try {
        return await run(page, context, at);
      } catch (error) {
        lastShot = await page.screenshot({ type: "jpeg", quality: 55, fullPage: true }).catch(() => null);
        throw error;
      }
    });
    return result;
  } catch (error) {
    if (error && typeof error === "object") (error as { debugShot?: Buffer | null }).debugShot = lastShot;
    throw error;
  }
}
