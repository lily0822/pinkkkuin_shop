import "server-only";

import type { Browser, BrowserContext, Page } from "playwright-core";

// 箱箱用雲端無頭瀏覽器操作好購運（member.howgowin.com.tw，Angular 網頁）。
// 這個檔案只做登入：截驗證碼給使用者看、用使用者打的驗證碼登入、進「我的包裹」
// 截圖確認。驗證碼一律由使用者輸入，這裡不做任何辨識或繞過。
// 填包裹（第 2 步）在 fill.ts，只在使用者按「確認送出」後才做。
//
// 好購運的驗證碼綁在伺服器連線（GlobalCargoHub.Session cookie）上，所以截圖
// 那一刻的瀏覽器狀態要保存下來，登入時接回同一個連線；登入頁重新打開時會
// 再要一張驗證碼，那一次請求要擋掉，不然使用者看到的那張就作廢了。
// 登入成功後好購運把登入權杖放在 localStorage 的 _acctoken。

const ORIGIN = "https://member.howgowin.com.tw";
const SIGNIN_URL = `${ORIGIN}/auth/signin`;
export const PARCELS_URL = `${ORIGIN}/member/entrust`;
const CAPTCHA_PATTERN = "**/api/Login/GetCaptcha**";
// 1×1 透明 PNG：登入時代替「再要一張驗證碼」的請求
const BLANK_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

export type StorageState = Awaited<ReturnType<BrowserContext["storageState"]>>;
export type Timings = { launchMs: number; totalMs: number };

/** 箱箱的操作步驟（記錄和畫面都用這個名字，方便回報卡在哪裡）。 */
export type WarehouseStep = "開瀏覽器" | "打開登入頁" | "截驗證碼" | "填登入資料" | "送出登入" | "換驗證碼" | "打開我的包裹" | "保存登入狀態"
  | "找包裹" | "打開編輯視窗" | "填寫包裹" | "填數字欄" | "按 Ok" | "截圖";

/** 已經整理成中文、可以直接給使用者看的錯誤。 */
export class WarehouseError extends Error {
  step?: WarehouseStep;
}

/** 非預期的錯誤：記下卡在哪一步，原本的錯誤放在 cause。 */
export class WarehouseStepError extends Error {
  constructor(readonly step: WarehouseStep, readonly original: unknown) {
    super(original instanceof Error ? original.message : String(original));
    this.name = original instanceof Error ? original.name : "Error";
  }
}

const REDACTED = "***";

/** 把錯誤訊息裡的帳號、密碼、金鑰、cookie、權杖遮掉，才能寫進紀錄。 */
export function redactSecrets(text: string) {
  let out = text;
  for (const value of [process.env.HOWGOWIN_USERNAME?.trim(), process.env.HOWGOWIN_PASSWORD, process.env.OFFICE_SESSION_ENCRYPTION_KEY]) {
    if (value && value.length >= 3) out = out.split(value).join(REDACTED);
  }
  return out
    .replace(/eyJ[\w-]+\.[\w-]+(?:\.[\w-]*)?/g, REDACTED)
    .replace(/((?:set-)?cookie|authorization|token|_acctoken|session|password|passwd|captcha\w*)(["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;&}]+)/gi, `$1$2${REDACTED}`)
    .replace(/\?[^\s"'<>]+/g, `?${REDACTED}`)
    .replace(/[A-Za-z0-9+_-]{32,}={0,2}/g, REDACTED)
    .slice(0, 600);
}

export function credentials() {
  const username = process.env.HOWGOWIN_USERNAME?.trim() || "";
  const password = process.env.HOWGOWIN_PASSWORD || "";
  return username && password ? { username, password } : null;
}

async function launch(): Promise<Browser> {
  const { chromium } = await import("playwright-core");
  // 只給本機測試用：指到電腦上的 Chrome／Edge。雲端（Vercel）不用設。
  const localPath = process.env.HOWGOWIN_LOCAL_BROWSER?.trim();
  if (localPath && process.env.NODE_ENV !== "production") return chromium.launch({ executablePath: localPath, headless: true });
  const serverless = (await import("@sparticuz/chromium")).default;
  return chromium.launch({ executablePath: await serverless.executablePath(), args: serverless.args, headless: true });
}

export type StepMark = (step: WarehouseStep) => void;

export async function withBrowser<T>(state: StorageState | undefined, run: (page: Page, context: BrowserContext, at: StepMark) => Promise<T>) {
  const started = Date.now();
  let step: WarehouseStep = "開瀏覽器";
  const at: StepMark = (next) => { step = next; };
  const tagged = (error: unknown) => {
    if (error instanceof WarehouseError) {
      error.step ??= step;
      return error;
    }
    return new WarehouseStepError(step, error);
  };
  let browser: Browser;
  try {
    browser = await launch();
  } catch (error) {
    throw tagged(error);
  }
  const launchMs = Date.now() - started;
  try {
    const context = await browser.newContext({
      storageState: state, locale: "zh-TW", timezoneId: "Asia/Taipei", viewport: { width: 1200, height: 860 },
    });
    context.setDefaultTimeout(20_000);
    const page = await context.newPage();
    const result = await run(page, context, at);
    return { result, timings: { launchMs, totalMs: Date.now() - started } satisfies Timings };
  } catch (error) {
    throw tagged(error);
  } finally {
    await browser.close().catch(() => undefined);
  }
}

async function captchaImage(page: Page) {
  const image = page.locator('img[src*="GetCaptcha"]');
  await image.waitFor({ state: "visible" });
  await page.waitForFunction(() => {
    const element = document.querySelector<HTMLImageElement>('img[src*="GetCaptcha"]');
    return Boolean(element && element.complete && element.naturalWidth > 1);
  });
  return `data:image/png;base64,${(await image.screenshot({ type: "png" })).toString("base64")}`;
}

/** 好購運登入權杖（JWT）上寫的到期時間；讀不到就回 null。不驗簽、不回傳權杖本身。 */
export function tokenExpiry(token: string | null) {
  const payload = token?.split(".")[1];
  if (!payload) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { exp?: number };
    return typeof claims.exp === "number" ? new Date(claims.exp * 1000).toISOString() : null;
  } catch {
    return null;
  }
}

async function readToken(page: Page) {
  return page.evaluate(() => localStorage.getItem("_acctoken")).catch(() => null);
}

export async function blockedHint(page: Page) {
  const text = (await page.locator("body").innerText().catch(() => "")).slice(0, 2000);
  if (/cloudflare|access denied|forbidden|請確認您不是機器人|機器人|recaptcha|hcaptcha/i.test(text)) return "好購運跳出其他驗證或擋住了自動瀏覽器。";
  return "";
}

/** 打開登入頁、截驗證碼。回傳驗證碼圖片和要保存的瀏覽器狀態。 */
export async function openCaptcha() {
  return withBrowser(undefined, async (page, context, at) => {
    at("打開登入頁");
    const response = await page.goto(SIGNIN_URL, { waitUntil: "domcontentloaded", timeout: 30_000 });
    if (response && response.status() >= 400) throw new WarehouseError(`好購運登入頁打不開（HTTP ${response.status()}）。`);
    at("截驗證碼");
    const image = await captchaImage(page).catch(async () => {
      throw new WarehouseError((await blockedHint(page)) || "登入頁沒有出現驗證碼圖片，可能好購運改版了。");
    });
    at("保存登入狀態");
    return { image, state: await context.storageState() };
  });
}

export type LoginOutcome =
  | { ok: true; state: StorageState; tokenExpiresAt: string | null; screenshot: string | null; parcelsReachable: boolean }
  | { ok: false; message: string; image: string | null; state: StorageState | null };

/** 用使用者輸入的驗證碼登入；成功就進「我的包裹」截圖。失敗就換一張新的驗證碼回傳。 */
export async function submitLogin(pending: StorageState, code: string, account: { username: string; password: string }) {
  return withBrowser(pending, async (page, context, at): Promise<LoginOutcome> => {
    await context.route(CAPTCHA_PATTERN, (route) => route.fulfill({ status: 200, contentType: "image/png", body: BLANK_PNG }));
    at("打開登入頁");
    await page.goto(SIGNIN_URL, { waitUntil: "domcontentloaded", timeout: 30_000 });
    at("填登入資料");
    await page.locator("#userCode").waitFor({ state: "visible" });
    await page.locator("#userCode").fill(account.username);
    await page.locator("#password").fill(account.password);
    await page.locator("#captchaCode").fill(code);
    at("送出登入");
    const answer = page.waitForResponse((response) => /\/api\/Login\/DoAccLogin/i.test(response.url()) && response.request().method() === "POST", { timeout: 20_000 });
    await page.locator('form button[type="submit"]').click();
    const response = await answer.catch(() => null);
    const body = response ? await response.json().catch(() => null) as { message?: unknown } | null : null;
    await page.waitForFunction(() => Boolean(localStorage.getItem("_acctoken")), null, { timeout: 8_000 }).catch(() => undefined);
    const token = await readToken(page);
    if (!token) {
      const message = (typeof body?.message === "string" && body.message.trim().slice(0, 120))
        || (await blockedHint(page)) || (response ? `好購運沒有讓我登入（HTTP ${response.status()}）。` : "按下登入後好購運沒有回應。");
      // 驗證碼用過就作廢：換一張新的，讓使用者直接再試
      at("換驗證碼");
      await context.unroute(CAPTCHA_PATTERN);
      await page.locator('img[src*="GetCaptcha"]').click().catch(() => undefined);
      await page.waitForTimeout(300);
      const image = await captchaImage(page).catch(() => null);
      return { ok: false, message, image, state: image ? await context.storageState() : null };
    }
    const tokenExpiresAt = tokenExpiry(token);
    at("打開我的包裹");
    const parcels = await visitParcels(page);
    at("保存登入狀態");
    return { ok: true, state: await context.storageState(), tokenExpiresAt, screenshot: parcels.screenshot, parcelsReachable: parcels.valid };
  });
}

export async function visitParcels(page: Page) {
  let unauthorized = false;
  const listener = (response: { url(): string; status(): number }) => {
    if (response.url().startsWith(`${ORIGIN}/api/`) && response.status() === 401) unauthorized = true;
  };
  page.on("response", listener);
  await page.goto(PARCELS_URL, { waitUntil: "domcontentloaded", timeout: 30_000 });
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
  page.off("response", listener);
  const token = await readToken(page);
  const valid = !unauthorized && Boolean(token) && new URL(page.url()).pathname.startsWith("/member/entrust");
  // 截圖只回給畫面看，不存資料庫
  const screenshot = valid ? `data:image/jpeg;base64,${(await page.screenshot({ type: "jpeg", quality: 60 })).toString("base64")}` : null;
  return { valid, screenshot, token };
}

/** 用保存的登入狀態進「我的包裹」，確認還有效。 */
export async function checkSession(state: StorageState) {
  return withBrowser(state, async (page, context, at) => {
    at("打開我的包裹");
    const parcels = await visitParcels(page);
    at("保存登入狀態");
    return {
      valid: parcels.valid,
      screenshot: parcels.screenshot,
      tokenExpiresAt: parcels.valid ? tokenExpiry(parcels.token) : null,
      state: parcels.valid ? await context.storageState() : null,
      blocked: parcels.valid ? "" : await blockedHint(page),
    };
  });
}
