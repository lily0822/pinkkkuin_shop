import "server-only";

import type { Browser } from "playwright-core";

// 列表頁渲染（辦公室專用，蓋掉 src/lib/office/render-list.ts 的空殼）。
// 吉伊卡哇 pocket 的列表頁是 Next.js，商品由瀏覽器端程式向 Shopify 要來再畫上去，
// 原始 HTML 沒有商品連結。這裡用雲端無頭瀏覽器打開、等商品畫出來再收集連結。
// 瀏覽器啟動方式比照 app/api/ai-office/matcha/howgowin.ts；用完一定關閉。

export const LIST_RENDER_FAILED = "這個列表頁打不開或沒有商品，可以改貼商品頁網址";

export type RenderedList = { urls: string[]; nextUrl?: string };

const WAIT_MS = 20_000;

async function launch(): Promise<Browser> {
  const { chromium } = await import("playwright-core");
  // 只給本機測試用：指到電腦上的 Chrome／Edge。雲端（Vercel）不用設。
  const localPath = process.env.HOWGOWIN_LOCAL_BROWSER?.trim();
  if (localPath && process.env.NODE_ENV !== "production") return chromium.launch({ executablePath: localPath, headless: true });
  const serverless = (await import("@sparticuz/chromium")).default;
  return chromium.launch({ executablePath: await serverless.executablePath(), args: serverless.args, headless: true });
}

export async function renderProductList(url: string): Promise<RenderedList> {
  let browser: Browser | undefined;
  try {
    browser = await launch();
    const page = await browser.newPage({ locale: "ja-JP" });
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: WAIT_MS });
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
  } catch {
    throw new Error(LIST_RENDER_FAILED);
  } finally {
    await browser?.close().catch(() => undefined);
  }
}
