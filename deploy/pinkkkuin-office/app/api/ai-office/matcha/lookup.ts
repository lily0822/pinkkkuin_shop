import "server-only";

// 📦 箱箱：用條碼（JAN）查商品網址和價格；吉伊卡哇注文頁的商品編號查商品網址。
// 只用官方 API（樂天商品搜尋 API、Yahoo!ショッピング 商品搜尋 API），不爬搜尋頁
// （兩邊的搜尋頁都會擋自動讀取）。金鑰沒設定就跳過，畫面上標黃色讓使用者自己補。
// 只送條碼／商品編號出去，不送任何其他資料。

export type Candidate = { site: string; shop: string; title: string; price: string; url: string };

const TIMEOUT = 8_000;

export function lookupConfigured() {
  return { rakuten: Boolean(process.env.RAKUTEN_APP_ID?.trim()), yahoo: Boolean(process.env.YAHOO_SHOPPING_APP_ID?.trim()) };
}

function cleanUrl(value: unknown) {
  const text = typeof value === "string" ? value : "";
  if (!URL.canParse(text)) return "";
  const url = new URL(text);
  if (url.protocol !== "https:" && url.protocol !== "http:") return "";
  return `${url.origin}${url.pathname}`;
}

async function rakuten(jan: string): Promise<Candidate[]> {
  const id = process.env.RAKUTEN_APP_ID?.trim();
  if (!id) return [];
  const url = new URL("https://app.rakuten.co.jp/services/api/IchibaItem/Search/20220601");
  url.search = new URLSearchParams({ format: "json", formatVersion: "2", applicationId: id, keyword: jan, hits: "3", availability: "0" }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), cache: "no-store" });
  if (!response.ok) return [];
  const body = await response.json().catch(() => null) as { Items?: { itemName?: string; itemPrice?: number; itemUrl?: string; shopName?: string }[] } | null;
  return (body?.Items ?? []).map((item) => ({
    site: "樂天", shop: String(item.shopName ?? ""), title: String(item.itemName ?? "").slice(0, 160),
    price: item.itemPrice ? String(item.itemPrice) : "", url: cleanUrl(item.itemUrl),
  })).filter((item) => item.url);
}

async function yahoo(jan: string): Promise<Candidate[]> {
  const id = process.env.YAHOO_SHOPPING_APP_ID?.trim();
  if (!id) return [];
  const url = new URL("https://shopping.yahooapis.jp/ShoppingWebService/V3/itemSearch");
  url.search = new URLSearchParams({ appid: id, jan_code: jan, results: "3" }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), cache: "no-store" });
  if (!response.ok) return [];
  const body = await response.json().catch(() => null) as { hits?: { name?: string; price?: number; url?: string; seller?: { name?: string } }[] } | null;
  return (body?.hits ?? []).map((item) => ({
    site: "Yahoo", shop: String(item.seller?.name ?? ""), title: String(item.name ?? "").slice(0, 160),
    price: item.price ? String(item.price) : "", url: cleanUrl(item.url),
  })).filter((item) => item.url);
}

/** 先查樂天，再查 Yahoo，最多回 5 個候選。 */
export async function lookupJan(jan: string) {
  if (!/^\d{8}$|^\d{13}$/.test(jan)) return [];
  const found = [...await rakuten(jan).catch(() => []), ...await yahoo(jan).catch(() => [])];
  const seen = new Set<string>();
  return found.filter((item) => !seen.has(item.url) && seen.add(item.url)).slice(0, 5);
}

const CHIIKAWA = "https://chiikawamarket.jp";

async function chiikawaGet(path: string) {
  // Node 的 fetch 預設會送 accept-language: *，吉伊卡哇 market 遇到任何 accept-language
  // 都可能把商品當成「這個語系不賣」回 404／417，所以送空字串（等於不指定語系）。
  return fetch(`${CHIIKAWA}${path}`, {
    signal: AbortSignal.timeout(6_000), cache: "no-store", redirect: "follow", headers: { "accept-language": "" },
  }).catch(() => null);
}

/** /products/{handle}.js 是 200 就是有這個商品。 */
async function chiikawaHandleExists(handle: string) {
  const response = await chiikawaGet(`/products/${encodeURIComponent(handle)}.js`);
  if (!response?.ok) return false;
  const body = await response.json().catch(() => null) as { handle?: unknown } | null;
  return typeof body?.handle === "string";
}

/**
 * 吉伊卡哇 market 的商品編號 → 商品網址（https://chiikawamarket.jp/products/{商品編號}）。
 * 1. 直接用編號（例 4571609413806-01）驗 /products/{編號}.js；
 * 2. 編號沒有 -01 這種尾巴就再試一次加 -01；
 * 3. 還是沒有：搜尋頁找 /products/ 連結、再看 products.json 比對 sku／handle。
 * 都找不到回空字串（畫面標黃色讓使用者自己貼）。
 * （search/suggest.json 在雲端一律回 417 Unsupported buyer locale，所以不用它。）
 */
export async function lookupChiikawaSku(sku: string) {
  if (!/^[A-Za-z0-9-]{4,40}$/.test(sku)) return "";
  const url = (handle: string) => `${CHIIKAWA}/products/${handle}`;
  if (await chiikawaHandleExists(sku)) return url(sku);
  if (!/-\d{2}$/.test(sku) && await chiikawaHandleExists(`${sku}-01`)) return url(`${sku}-01`);
  const lower = sku.toLowerCase();
  const search = await chiikawaGet(`/search?type=product&q=${encodeURIComponent(sku)}`);
  if (search?.ok) {
    const html = await search.text().catch(() => "");
    const handles = [...new Set([...html.matchAll(/\/products\/([A-Za-z0-9-]+)/g)].map((match) => match[1]))];
    const hit = handles.find((handle) => handle.toLowerCase().startsWith(lower));
    if (hit && await chiikawaHandleExists(hit)) return url(hit);
  }
  for (let page = 1; page <= 4; page += 1) {
    const response = await chiikawaGet(`/products.json?limit=250&page=${page}`);
    if (!response?.ok) break;
    const body = await response.json().catch(() => null) as { products?: { handle?: string; variants?: { sku?: string | null }[] }[] } | null;
    const products = body?.products ?? [];
    const hit = products.find((product) => (product.handle ?? "").toLowerCase().startsWith(lower)
      || (product.variants ?? []).some((variant) => (variant.sku ?? "").toLowerCase() === lower));
    if (hit?.handle) return url(hit.handle);
    if (products.length < 250) break;
  }
  return "";
}
