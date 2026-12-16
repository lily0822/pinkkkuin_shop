import "server-only";

import { Converter } from "opencc-js/cn2t";

// AI 產生的文字一律經過這裡：簡體 → 台灣繁體＋台灣用語（OpenCC s2twp，例如 软件→軟體）。
// 模型有時不照提示詞寫繁體，所以不靠 AI，用固定規則轉。只載入簡轉繁的字典（cn2t，約 1 MB）。
// 日文原文（originalName 等）不要丟進來：日文漢字會被當成簡體字轉掉。

let convert: ((text: string) => string) | null = null;

export function toTraditional(text: string) {
  if (!text) return text;
  convert ??= Converter({ from: "cn", to: "twp" });
  return convert(text);
}
