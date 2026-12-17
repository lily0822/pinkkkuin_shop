// 信用卡號檢查（AGENTS.md 安全規則：網站不收卡號）。
// 只有「發卡機構開頭＋長度＋Luhn 檢查碼」三個都對才算卡號，避免把
// 日本商品條碼（JAN 13 碼，45／49 開頭）、快遞單號、訂單編號誤判成卡號。

const CANDIDATE = /(?<![\dA-Za-z])(?:\d[ \t-]?){13,18}\d(?![\dA-Za-z])/g;

function luhn(digits: string) {
  const total = [...digits].reverse().reduce((sum, digit, index) => {
    const value = Number(digit) * (index % 2 ? 2 : 1);
    return sum + (value > 9 ? value - 9 : value);
  }, 0);
  return total % 10 === 0;
}

/** 發卡機構開頭與長度（13 碼的舊 Visa 已停發，不收 13 碼，條碼就不會誤判）。 */
function looksIssued(digits: string) {
  const n = digits.length;
  const p2 = Number(digits.slice(0, 2));
  const p3 = Number(digits.slice(0, 3));
  const p4 = Number(digits.slice(0, 4));
  if (digits[0] === "4") return n === 16 || n === 19; // Visa
  if ((p2 >= 51 && p2 <= 55) || (p4 >= 2221 && p4 <= 2720)) return n === 16; // Mastercard
  if (p2 === 34 || p2 === 37) return n === 15; // American Express
  if (p4 >= 3528 && p4 <= 3589) return n >= 16 && n <= 19; // JCB
  if (p2 === 36 || p2 === 38 || p2 === 39 || (p3 >= 300 && p3 <= 305)) return n >= 14 && n <= 19; // Diners
  if (p4 === 6011 || p2 === 65 || (p3 >= 644 && p3 <= 649)) return n >= 16 && n <= 19; // Discover
  if (p2 === 62) return n >= 16 && n <= 19; // 銀聯
  return false;
}

function cardMatches(text: string) {
  return [...text.normalize("NFKC").matchAll(CANDIDATE)].filter(([match]) => {
    const digits = match.replace(/\D/g, "");
    return digits.length >= 14 && digits.length <= 19 && looksIssued(digits) && luhn(digits);
  }).map(([match]) => match);
}

export function containsCardNumber(text: string) {
  return cardMatches(text).length > 0;
}

/** AI 的回覆萬一出現像卡號的數字：只把那一串遮掉，其他內容照常顯示（不再整則變空白）。 */
export function redactCardNumbers(text: string) {
  if (!containsCardNumber(text)) return text;
  // 有疑似卡號才轉半形（全形數字也要抓到）；平常不動原文的全形標點
  let out = text.normalize("NFKC");
  for (const match of cardMatches(out)) out = out.split(match).join("（已隱藏疑似卡號）");
  return out;
}
