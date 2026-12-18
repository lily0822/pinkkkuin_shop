// 👓 糯糯「品名批次整理」：規則簡單的（刪字、換字、前後加字）用程式算，不靠 AI 逐字改，避免漏改或亂改。
// 只有「一般說法」（縮短、拿掉尺寸…）才由 AI 產生新品名（ai.ts 的 rewriteNames）。沒有任何外部匯入，方便單獨測。

export type RenameMode = "remove" | "replace" | "prefix" | "suffix" | "ai";
export type RenameRule = { mode: Exclude<RenameMode, "ai">; find?: string; text?: string };
export type RenameScope = { numbers?: number[]; contains?: string };
export type RenameRow = { productId: string; no: number; image: string; from: string; to: string };

export const NAME_LIMIT = 200;

/** 刪字之後留下的多餘空白（含全形空白）收掉。 */
export function tidyName(name: string) {
  return name.replace(/[ \t　]{2,}/g, " ").replace(/^[\s　]+|[\s　]+$/g, "");
}

/** 套一條規則：回傳新品名（沒有要改就原樣回傳）。 */
export function applyRule(name: string, rule: RenameRule) {
  const find = rule.find ?? "";
  const text = rule.text ?? "";
  switch (rule.mode) {
    case "remove":
      return find && name.includes(find) ? tidyName(name.split(find).join("")) : name;
    case "replace":
      return find && name.includes(find) ? tidyName(name.split(find).join(text)) : name;
    case "prefix":
      return text && !name.startsWith(text) ? `${text}${name}` : name;
    case "suffix":
      return text && !name.endsWith(text) ? `${name}${text}` : name;
  }
}

/** 範圍：第幾件（從 1 開始，跟商品表的 # 一樣）和「品名含某段字」。兩個都給＝兩個條件都要符合。 */
export function inScope(index: number, name: string, scope: RenameScope) {
  if (scope.numbers?.length && !scope.numbers.includes(index + 1)) return false;
  if (scope.contains && !name.includes(scope.contains)) return false;
  return true;
}
