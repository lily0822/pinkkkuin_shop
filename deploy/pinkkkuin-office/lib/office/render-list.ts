import "server-only";

import type { Browser, Page, Response } from "playwright-core";
import { saveDebugShot } from "@/app/api/ai-office/matcha/debug-shot";

// 列表頁渲染（辦公室專用，蓋掉 src/lib/office/render-list.ts 的空殼）。
// 吉伊卡哇 pocket 的列表頁是 Next.js，商品由瀏覽器端程式向 Shopify 要來再畫上去，
// 原始 HTML 沒有商品連結。這裡用雲端無頭瀏覽器打開、等商品畫出來再收集連結。
// 瀏覽器啟動方式比照 app/api/ai-office/matcha/howgowin.ts；用完一定關閉。

export const LIST_RENDER_FAILED = "這個列表頁打不開或沒有商品，可以改貼商品頁網址";

// nextUrl：還沒抓的地方。整頁沒抓的是下一頁網址；停在某頁中途時是同一頁加 _skip=N（跳過前 N 個連結），
// 下一批從那裡接著抓，不漏不重複。leftover：停在中途時該頁剩下沒抓的件數。
export type RenderedList = { urls: string[]; nextUrl?: string; leftover?: number };

const PAGE_LIMIT = 80;
const MAX_PAGES = 10;
const TOTAL_MS = 200_000;
const SKIP_PARAM = "_skip";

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

type Found = { href: string; text: string; rel: string; label: string };

const PRODUCT_SELECTOR = 'a[href*="/products/"]:not([href*="/products/?"]):not([href$="/products/"]):not([href$="/products"])';

function productLinks(found: Found[], here: URL) {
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
  return urls;
}

function findNext(found: Found[], here: URL) {
  const cursorLinks: string[] = [];
  let nextUrl: string | undefined;
  for (const item of found) {
    let link: URL;
    try { link = new URL(item.href, here); } catch { continue; }
    if (link.hostname !== here.hostname || !/^\/products\/?$/.test(link.pathname) || link.href === here.href) continue;
    const cursor = link.searchParams.get("before") || link.searchParams.get("after");
    if (!cursor) continue;
    cursorLinks.push(`${(item.text || item.label || "").slice(0, 30)}|rel=${item.rel}|${link.search.slice(0, 80)}`);
    if (cursor === here.searchParams.get("before") || cursor === here.searchParams.get("after")) continue;
    if (!nextUrl && (/next/i.test(item.rel) || /次|next|›|»|>/i.test(`${item.text} ${item.label}`))) nextUrl = link.href;
  }
  return { nextUrl, cursorLinks };
}

export async function renderProductList(input: string, limit = PAGE_LIMIT): Promise<RenderedList> {
  const startedAt = Date.now();
  const start = new URL(input);
  const skip = Math.max(0, Number(start.searchParams.get(SKIP_PARAM)) || 0);
  start.searchParams.delete(SKIP_PARAM);
  let browser: Browser | undefined;
  let page: Page | undefined;
  let step = "啟動瀏覽器";
  let status: number | string = "?";
  let pageNo = 0;
  let current = start.href;
  const all: string[] = [];
  try {
    browser = await launch();
    step = "開新頁面";
    page = await browser.newPage({
      userAgent: USER_AGENT, viewport: { width: 1366, height: 900 }, locale: "ja-JP", timezoneId: "Asia/Tokyo",
      extraHTTPHeaders: { "Accept-Language": "ja,en;q=0.8" },
    });
    const visited = new Set<string>();
    while (true) {
      pageNo += 1;
      visited.add(current);
      step = `第 ${pageNo} 頁 goto`;
      try {
        const response: Response | null = await page.goto(current, { waitUntil: "networkidle", timeout: GOTO_MS });
        status = response?.status() ?? "?";
      } catch (error) {
        // networkidle 逾時不算失敗，繼續等商品
        console.error(TAG, "goto 未達 networkidle，繼續等商品", error instanceof Error ? error.message : String(error));
      }
      step = `第 ${pageNo} 頁檢查是否驗證頁`;
      const head = await pageSnapshot(page);
      if (BLOCK_PATTERN.test(`${head.title} ${head.text}`)) throw new Error("網站擋掉雲端瀏覽器");
      step = `第 ${pageNo} 頁等商品`;
      await page.waitForSelector(PRODUCT_SELECTOR, { timeout: WAIT_MS });
      // 商品卡片陸續畫出來：等連結數量穩定
      let last = -1;
      for (let i = 0; i < 6; i += 1) {
        const count = await page.evaluate(() => document.querySelectorAll('a[href*="/products/"]').length);
        if (count === last) break;
        last = count;
        await page.waitForTimeout(500);
      }
      const found: Found[] = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]")).map((a) => ({
        href: a.href, text: (a.textContent || "").trim(), rel: a.rel || "", label: a.getAttribute("aria-label") || "",
      })));
      const here = new URL(current);
      const raw = productLinks(found, here);
      const { nextUrl, cursorLinks } = findNext(found, here);
      if (!nextUrl) console.error(TAG, "找不到下一頁（可能是最後一頁）", JSON.stringify({ page: pageNo, url: current, productLinks: raw.length, cursorLinks }));
      // 第一頁用 _skip 跳過上一批已抓的連結
      let i = pageNo === 1 ? skip : 0;
      for (; i < raw.length && all.length < limit; i += 1) if (!all.includes(raw[i])) all.push(raw[i]);
      if (all.length >= limit && i < raw.length) {
        // 抓滿但這頁還有沒抓的：下一批從同一頁第 i 個接著
        const resume = new URL(current);
        resume.searchParams.set(SKIP_PARAM, String(i));
        return { urls: all, nextUrl: resume.href, leftover: raw.length - i };
      }
      if (!nextUrl) break;
      if (visited.has(nextUrl) || pageNo >= MAX_PAGES || Date.now() - startedAt > TOTAL_MS || all.length >= limit) {
        console.error(TAG, "停止翻頁，交給下一批", JSON.stringify({ page: pageNo, found: all.length, nextUrl, elapsedMs: Date.now() - startedAt }));
        return visited.has(nextUrl) ? { urls: all } : { urls: all, nextUrl };
      }
      current = nextUrl;
      step = `翻到第 ${pageNo + 1} 頁前等待`;
      await page.waitForTimeout(1000 + Math.floor(Math.random() * 1000));
    }
    if (!all.length) throw new Error(LIST_RENDER_FAILED);
    return { urls: all };
  } catch (error) {
    const snap = page ? await pageSnapshot(page) : { url: "", title: "", text: "" };
    const shot = page ? await page.screenshot({ type: "jpeg", quality: 60 }).then((buf) => saveDebugShot(buf)).catch(() => "") : "";
    console.error(TAG, JSON.stringify({
      error: error instanceof Error ? error.message : String(error), step, requestedUrl: input, finalUrl: snap.url,
      title: snap.title, httpStatus: status, text: snap.text, screenshot: shot, collected: all.length,
    }));
    // 翻到後面的頁失敗：已抓到的先交出去，下一批從失敗的那頁接著
    if (all.length && pageNo > 1) return { urls: all, nextUrl: current };
    throw new Error(LIST_RENDER_FAILED);
  } finally {
    await browser?.close().catch(() => undefined);
  }
}

// ---------- 箱箱：訂單商品名稱 → pocket 商品網址 ----------
// pocket 的搜尋頁是 /search/?q=<名稱>（/products/?q= 不會過濾）。同一個瀏覽器依序查，
// 每件間隔 1 秒；搜尋結果只當候選，進商品頁讀 JSON-LD 名稱，完全一致且只有一個才算找到。
export const POCKET_ORIGIN = "https://chiikawa-pocket-goods-store.com";
export const POCKET_NAME_LIMIT = 30;
export type PocketLookup = { url: string; reason: string };

const norm = (value: string) => value.normalize("NFKC").replace(/\s+/g, "").toLowerCase();

async function lookupOne(page: Page, name: string): Promise<PocketLookup> {
  const wanted = norm(name);
  const queries = [...new Set([name.replace(/^ちいかわぽけっと\s*/, ""), name].filter(Boolean))];
  const candidates: string[] = [];
  for (const query of queries) {
    await page.goto(`${POCKET_ORIGIN}/search/?q=${encodeURIComponent(query)}`, { waitUntil: "networkidle", timeout: GOTO_MS })
      .catch((error) => console.error(TAG, "搜尋 goto 未達 networkidle", error instanceof Error ? error.message : String(error)));
    const head = await pageSnapshot(page);
    if (BLOCK_PATTERN.test(`${head.title} ${head.text}`)) throw new Error("網站擋掉雲端瀏覽器");
    await page.waitForSelector(PRODUCT_SELECTOR, { timeout: 15_000 }).catch(() => undefined);
    await page.waitForTimeout(800);
    const found: Found[] = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]")).map((a) => ({
      href: a.href, text: (a.textContent || "").trim(), rel: "", label: "",
    })));
    const here = new URL(page.url());
    for (const item of found) {
      if (!norm(item.text).startsWith(wanted)) continue;
      for (const url of productLinks([item], here)) if (!candidates.includes(url)) candidates.push(url);
    }
    if (candidates.length) break;
  }
  if (!candidates.length) return { url: "", reason: "搜尋結果裡沒有同名商品" };
  const matched: string[] = [];
  for (const url of candidates.slice(0, 6)) {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: GOTO_MS }).catch(() => undefined);
    const names: string[] = await page.evaluate(() => {
      const out: string[] = [];
      const visit = (value: unknown, depth = 0) => {
        if (depth > 4 || !value) return;
        if (Array.isArray(value)) { value.forEach((entry) => visit(entry, depth + 1)); return; }
        if (typeof value !== "object") return;
        const node = value as Record<string, unknown>;
        if (typeof node.name === "string" && /Product/.test(String(node["@type"]))) out.push(node.name);
        visit(node["@graph"], depth + 1);
      };
      document.querySelectorAll('script[type="application/ld+json"]').forEach((script) => { try { visit(JSON.parse(script.textContent || "")); } catch {} });
      return out;
    }).catch(() => []);
    if (names.some((value) => norm(value) === wanted) && !matched.includes(url)) matched.push(url);
    await page.waitForTimeout(300);
  }
  if (matched.length === 1) return { url: matched[0], reason: "" };
  return { url: "", reason: matched.length ? "有好幾個一樣名稱的商品" : "商品頁名稱對不上" };
}

/** 一次最多 POCKET_NAME_LIMIT 個名稱；超過 budgetMs 就停，剩下的標「時間不夠」。 */
export async function findPocketProductUrls(names: string[], budgetMs = 80_000): Promise<Record<string, PocketLookup>> {
  const startedAt = Date.now();
  const list = [...new Set(names.map((name) => name.trim()).filter(Boolean))].slice(0, POCKET_NAME_LIMIT);
  const out: Record<string, PocketLookup> = {};
  if (!list.length) return out;
  let browser: Browser | undefined;
  let page: Page | undefined;
  let step = "啟動瀏覽器";
  try {
    browser = await launch();
    step = "開新頁面";
    page = await browser.newPage({
      userAgent: USER_AGENT, viewport: { width: 1366, height: 900 }, locale: "ja-JP", timezoneId: "Asia/Tokyo",
      extraHTTPHeaders: { "Accept-Language": "ja,en;q=0.8" },
    });
    for (const [index, name] of list.entries()) {
      if (Date.now() - startedAt > budgetMs) { out[name] = { url: "", reason: "查詢時間不夠" }; continue; }
      if (index) await page.waitForTimeout(1000);
      step = `查名稱 ${index + 1}/${list.length}`;
      out[name] = await lookupOne(page, name);
    }
    return out;
  } catch (error) {
    const snap = page ? await pageSnapshot(page) : { url: "", title: "", text: "" };
    const shot = page ? await page.screenshot({ type: "jpeg", quality: 60 }).then((buf) => saveDebugShot(buf)).catch(() => "") : "";
    console.error(TAG, JSON.stringify({
      error: error instanceof Error ? error.message : String(error), step, kind: "name-lookup", finalUrl: snap.url,
      title: snap.title, text: snap.text, screenshot: shot,
    }));
    const reason = error instanceof Error && error.message === "網站擋掉雲端瀏覽器" ? error.message : "網站打不開";
    for (const name of list) if (!out[name]) out[name] = { url: "", reason };
    return out;
  } finally {
    await browser?.close().catch(() => undefined);
  }
}
