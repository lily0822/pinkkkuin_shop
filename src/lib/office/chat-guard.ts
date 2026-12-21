// 聊天回覆的保險用的純函式（沒有外部相依，方便單獨測）。

// 回覆裡說「請按確認」之類的話
export const ASKS_CONFIRM = /請(你)?按(下)?.{0,8}確認|按下.{0,6}確認|按「?確認|確認後(就)?(會)?(開始|執行)|等你按確認|點(下)?確認/;
// 回覆裡的「1. … 2. …」選項清單
const LIST_LINE = /^\s*(?:[1-5][.、)）]|[①②③④⑤]|[・•*-])\s*(.+?)\s*$/;

/** 把「問題＋1. 2. 3. 清單」拆成問題和選項；不是選項清單就回 null。 */
export function listToChoices(text: string) {
  const lines = text.split(/\r?\n/);
  const first = lines.findIndex((line) => LIST_LINE.test(line));
  if (first < 0) return null;
  const options: string[] = [];
  let end = first;
  for (let at = first; at < lines.length; at += 1) {
    const match = lines[at].match(LIST_LINE);
    if (match) { options.push(match[1].replace(/\*\*/g, "")); end = at; } else if (lines[at].trim()) break;
  }
  // 「・」「-」這種沒編號的條列，只有整段話最後是在問她才當選項
  const bullets = /^\s*[・•*-]/.test(lines[first]);
  if (bullets && !/[？?]\s*$/.test(text.trim())) return null;
  if (options.length < 2 || options.length > 5 || options.some((item) => item.length > 80)) return null;
  const before = lines.slice(0, first).join("\n").trim();
  const after = lines.slice(end + 1).join("\n").trim();
  const question = [before, after].filter(Boolean).join("\n");
  // 要是在問她才變按鈕（純條列說明不動）
  if (!/[？?：:]\s*$|[？?]|請選|選一|要哪|哪一|是要|想要|要不要/.test(`${question}\n${options.at(-1)}`)) return null;
  return { question: question.replace(/\*\*/g, "").slice(0, 300), options };
}
