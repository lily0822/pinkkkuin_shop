import "server-only";

import type { Browser, Page, Response } from "playwright-core";
import { saveDebugShot } from "@/app/api/ai-office/matcha/debug-shot";

// 列表頁渲染（辦公室專用，蓋掉 src/lib/office/render-list.ts 的空殼）。
// 吉伊卡哇 pocket 的列表頁是 Next.js，商品由瀏覽器端程式向 Shopify 要來再畫上去，
// 原始 HTML 沒有商品連結。這裡用雲端無頭瀏覽器打開、等商品畫出來再收集連結。
// 瀏覽器啟動方式比照 app/api/ai-office/matcha/howgowin.ts；用完一定關閉。

export const LIST_RENDER_FAILED = "這個列表頁打不開或沒有商品，可以改貼商品頁網址";

export type RenderedList = { urls: string[]; nextUrl?: string };

const GOTO_MS = 20_000;
const WAIT_MS = 30_000;
const TAG = "[office-list-render]";
const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const BLOCK_PATTERN = /just a moment|access denied|captcha|attention required|verify you are human|are you a robot/i;

async function launch(): Promise<Browser> {
  const { chromium } = await import("playwright-core");
  // 只給本機測試用：指到電腦上的 Chrome／Edge。雲端（Vercel）不用設。
  const localPath = process.env.HOWGOWIN_LOCAL_BROWSER?.trim();
  if (localPath && process.env.NODE_ENV !== "production") return chromium.launch({ executablePath: localPath, headless: true });
  const serverless = (await import("@sparticuz/chromium")).default;
  return chromium.launch({ executablePath: await serverless.executablePath(), args: serverless.args, headless: true });
}

async function pageSnapshot(page: Page) {
  try {
    return {
      url: page.url(), title: await page.title().catch(() => ""),
      text: (await page.evaluate(() => (document.body?.innerText || "").replace(/\s+/g, " ").trim()).catch(() => "")).slice(0, 300),
    };
  } catch { return { url: "", title: "", text: "" }; }
}

export async function renderProductList(url: string): Promise<RenderedList> {
  let browser: Browser | undefined;
  let page: Page | undefined;
  let step = "啟動瀏覽器";
  let status: number | string = "?";
  try {
    browser = await launch();
    step = "開新頁面";
    page = await browser.newPage({
      userAgent: USER_AGENT, viewport: { width: 1366, height: 900 }, locale: "ja-JP", timezoneId: "Asia/Tokyo",
      extraHTTPHeaders: { "Accept-Language": "ja,en;q=0.8" },
    });
    step = "goto";
    try {
      const response: Response | null = await page.goto(url, { waitUntil: "networkidle", timeout: GOTO_MS });
      status = response?.status() ?? "?";
    } catch (error) {
      // networkidle 逾時不算失敗，繼續等商品
      console.error(TAG, "goto 未達 networkidle，繼續等商品", error instanceof Error ? error.message : String(error));
    }
    step = "檢查是否驗證頁";
    const head = await pageSnapshot(page);
    if (BLOCK_PATTERN.test(`${head.title} ${head.text}`)) throw new Error("網站擋掉雲端瀏覽器");
    step = "等商品";
    await page.waitForSelector('a[href*="/products/"]:not([href*="/products/?"]):not([href$="/products/"]):not([href$="/products"])', { timeout: WAIT_MS });
    // 商品卡片陸續畫出來：等連結數量穩定
    let last = -1;
    for (let i = 0; i < 6; i += 1) {
      const count = await page.evaluate(() => document.querySelectorAll('a[href*="/products/"]').length);
      if (count === last) break;
      last = count;
      await page.waitForTimeout(500);
    }
    const found = await page.evaluate(() => {
      const hrefs = Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]")).map((a) => ({
        href: a.href, text: (a.textContent || "").trim(), rel: a.rel || "", label: a.getAttribute("aria-label") || "",
      }));
      return hrefs;
    });
    const here = new URL(url);
    const urls: string[] = [];
    for (const item of found) {
      let link: URL;
      try { link = new URL(item.href, here); } catch { continue; }
      if (link.hostname !== here.hostname) continue;
      const match = link.pathname.match(/^\/products\/([^/]+)\/?$/);
      if (!match) continue;
      const clean = `${link.origin}/products/${match[1]}`;
      if (!urls.includes(clean)) urls.push(clean);
    }
    let nextUrl: string | undefined;
    for (const item of found) {
      let link: URL;
      try { link = new URL(item.href, here); } catch { continue; }
      if (link.hostname !== here.hostname || !/^\/products\/?$/.test(link.pathname) || link.href === here.href) continue;
      const cursor = link.searchParams.get("before") || link.searchParams.get("after");
      if (!cursor || cursor === here.searchParams.get("before") || cursor === here.searchParams.get("after")) continue;
      if (/next/i.test(item.rel) || /次|next|›|»|>/i.test(`${item.text} ${item.label}`)) { nextUrl = link.href; break; }
    }
    if (!urls.length) throw new Error(LIST_RENDER_FAILED);
    return { urls, ...(nextUrl ? { nextUrl } : {}) };
  } catch (error) {
    const snap = page ? await pageSnapshot(page) : { url: "", title: "", text: "" };
    const shot = page ? await page.screenshot({ type: "jpeg", quality: 60 }).then((buf) => saveDebugShot(buf)).catch(() => "") : "";
    console.error(TAG, JSON.stringify({
      error: error instanceof Error ? error.message : String(error), step, requestedUrl: url, finalUrl: snap.url,
      title: snap.title, httpStatus: status, text: snap.text, screenshot: shot,
    }));
    throw new Error(LIST_RENDER_FAILED);
  } finally {
    await browser?.close().catch(() => undefined);
  }
}
