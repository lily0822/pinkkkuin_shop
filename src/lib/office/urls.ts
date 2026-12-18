// 聊天訊息裡找商品網址（前端、伺服器共用；不可 import server-only）。
// - https:// 照收；http:// 一律改成 https://
// - 沒有 http(s):// 的「網域/路徑」也認得（例：chiikawamogumogu.shop/collections/xxx、
//   www.sanrio.co.jp/...），自動補 https://
// - 只認「看起來是網域」的字：每段都是英數字或 -、至少一段有英文字母、結尾是已知頂級網域；
//   「3.5 點出貨」「v1.2」「file.txt」、Email 都不會被當成網址

// 已知頂級網域（含常見二級，例如 co.jp）；長的排前面才不會先吃到短的
const TLDS = [
  "co.jp", "ne.jp", "or.jp", "ac.jp", "com.tw", "org.tw", "net.tw", "co.kr", "co.uk", "com.hk", "com.cn",
  "com", "net", "org", "jp", "tw", "kr", "hk", "cn", "us", "uk", "shop", "store", "online", "site", "info",
  "biz", "io", "me", "app", "dev", "tokyo", "asia", "co", "fr", "de", "it", "ca", "au", "sg",
];
const TLD = TLDS.map((tld) => tld.replace(".", "\\.")).join("|");
// 網址本體不能含的字（中文標點、引號、括號）
const STOP = "\\s<>\"'。，、；！？（）【】「」『』";
const PATTERN = new RegExp(
  `https?:\\/\\/[^${STOP}]+|(?<![A-Za-z0-9@._\\/-])(?:[A-Za-z0-9-]+\\.)+(?:${TLD})(?![A-Za-z0-9-])(?::\\d+)?(?:[/?#][^${STOP}]*)?`,
  "gi",
);

/** 一個網址字串 → 完整 https 網址；不像網址就回 null。 */
export function normalizeUrl(input: string): string | null {
  let raw = String(input ?? "").trim().replace(/[\])},.!?;:]+$/, "");
  if (!raw) return null;
  if (/^http:\/\//i.test(raw)) raw = `https://${raw.slice(7)}`;
  else if (!/^https:\/\//i.test(raw)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^[^/]+\.[a-z]{2,}(?::\d+)?(?:[/?#]|$)/i.test(raw)) return null;
    raw = `https://${raw.replace(/^\/+/, "")}`;
  }
  if (!URL.canParse(raw)) return null;
  const url = new URL(raw);
  if (url.username || url.password || !/[a-z]/i.test(url.hostname) || !url.hostname.includes(".")) return null;
  return url.href;
}

/** 從聊天文字找出所有網址（去重、補好 https://）。 */
export function findUrls(text: string): string[] {
  const found: string[] = [];
  for (const match of String(text ?? "").match(PATTERN) ?? []) {
    // 沒有 http(s):// 的：網域本身至少要有一個英文字母（排除 1.2.3 這類）
    if (!/^https?:\/\//i.test(match) && !/[a-z]/i.test(match.split(/[/:?#]/)[0].replace(new RegExp(`\\.(?:${TLD})$`, "i"), ""))) continue;
    const url = normalizeUrl(match);
    if (url && !found.includes(url)) found.push(url);
  }
  return found;
}
