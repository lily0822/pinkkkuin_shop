// 列表頁渲染（吉伊卡哇 pocket 的商品列表是瀏覽器端才畫出來的）。
// 這是購物網站用的空殼：購物網站沒有無頭瀏覽器，也不能 import playwright。
// 辦公室部署包用 deploy/pinkkkuin-office/lib/office/render-list.ts 蓋掉這個檔案
// （prepare.ps1 會在複製 src 檔案之後再複製）。兩邊匯出的名稱與型別要保持一致。

export const LIST_RENDER_FAILED = "這個列表頁打不開或沒有商品，可以改貼商品頁網址";

export type RenderedList = { urls: string[]; nextUrl?: string; leftover?: number };

export async function renderProductList(_url: string, _limit?: number): Promise<RenderedList> {
  throw new Error(LIST_RENDER_FAILED);
}

export const POCKET_NAME_LIMIT = 30;
export type PocketLookup = { url: string; reason: string };

export async function findPocketProductUrls(names: string[], _budgetMs?: number): Promise<Record<string, PocketLookup>> {
  return Object.fromEntries(names.map((name) => [name, { url: "", reason: "這個環境沒有瀏覽器" }]));
}
