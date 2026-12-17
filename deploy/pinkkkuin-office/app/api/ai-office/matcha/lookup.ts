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

/** 吉伊卡哇 market 的商品編號 → 商品網址（商店公開的搜尋建議）。 */
export async function lookupChiikawaSku(sku: string) {
  if (!/^[A-Za-z0-9-]{4,40}$/.test(sku)) return "";
  const url = new URL("https://chiikawamarket.jp/search/suggest.json");
  url.search = new URLSearchParams({ q: sku, "resources[type]": "product", "resources[limit]": "3" }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), cache: "no-store", headers: { accept: "application/json" } }).catch(() => null);
  if (!response?.ok) return "";
  const body = await response.json().catch(() => null) as { resources?: { results?: { products?: { url?: string; handle?: string }[] } } } | null;
  const products = body?.resources?.results?.products ?? [];
  // 商品網址的 handle 通常就是商品編號（或編號加 -01）：對得上才用
  const hit = products.find((product) => (product.handle ?? "").toLowerCase().startsWith(sku.toLowerCase()));
  if (!hit?.url) return "";
  return cleanUrl(new URL(hit.url, "https://chiikawamarket.jp").href);
}
