export type WorkExample = { source: string; title: string; description: string };
export type WorkProfile = {
  name: string;
  rules: string;
  examples: WorkExample[];
  jobs: string[];
  skills: OfficeSkill[];
};

export type ProductDraft = {
  title: string;
  originalName: string;
  price: string;
  variants: string;
  description: string;
};

export const emptyProfile: WorkProfile = { name: "", rules: "", examples: [], jobs: [], skills: [] };
export const demoProduct = {
  url: "https://pinkkkuin-shop.vercel.app/products/1781777739235.67",
  source: "商品名：ポケモン ブラインドボックス\n種類：ブラインドボックス",
  title: "寶可夢盲盒",
  description: "寶可夢系列盲盒。",
  price: "400",
};
export const demoRules = [
  "商品名稱前綴：寶可夢商品｜",
  "描述補充：款式以實際商品標示為準。",
];

export function normalizePrice(input: string): string | null {
  const value = input.trim();
  if (!value) return "待定";
  if (!/^\d+$|^\d{1,3}(?:,\d{3})+$/.test(value)) return null;
  const amount = Number(value.replaceAll(",", ""));
  return Number.isSafeInteger(amount) ? String(amount) : null;
}

function readFields(source: string) {
  const fields = new Map<string, string>();
  const notes: string[] = [];
  for (const row of source.split(/\r?\n/)) {
    const line = row.trim();
    if (!line) continue;
    if (/^(?:価格|販売価格|税込価格|税抜価格|定価|售價|台幣售價|價格|日幣|進貨價)\s*[:：]/.test(line)
      || /^(?:NT\$|[¥￥])\s*[\d,.]+$/.test(line)) continue;
    const field = line.match(/^(商品名|商品名称|品名|日文品名|中文品名|種類|款式|バリエーション|規格|サイズ|商品説明|商品描述|描述)\s*[:：]\s*(.+)$/);
    if (field) fields.set(field[1], field[2].trim());
    else notes.push(line);
  }
  return { fields, notes };
}

function productName(fields: Map<string, string>) {
  return fields.get("商品名") ?? fields.get("日文品名") ?? fields.get("商品名称") ?? fields.get("品名");
}

export function makeProductDraft(source: string, price: string, profile: WorkProfile) {
  const normalizedPrice = normalizePrice(price);
  if (normalizedPrice === null) return null;

  const { fields, notes } = readFields(source);
  const labeledName = productName(fields);
  const originalName = labeledName ?? (notes.length > 0 && notes[0].length <= 120 ? notes.shift() ?? "" : "");
  const example = profile.examples.find((item) => {
    if (item.source.trim() === source.trim()) return true;
    return Boolean(originalName) && productName(readFields(item.source).fields) === originalName;
  });
  const ruleLines = profile.rules.split(/\r?\n/).map((line) => line.trim());
  const prefix = ruleLines.map((line) => line.match(/^商品名稱前綴\s*[:：]\s*(.+)$/)?.[1]).find(Boolean);
  const suffixes = ruleLines.flatMap((line) => {
    const match = line.match(/^描述補充\s*[:：]\s*(.+)$/);
    return match ? [match[1]] : [];
  });
  const name = fields.get("中文品名") ?? example?.title ?? originalName;
  const draft: ProductDraft = {
    title: name ? `${prefix ?? ""}${name}` : "",
    originalName,
    price: normalizedPrice,
    variants: fields.get("款式") ?? fields.get("種類") ?? fields.get("バリエーション") ?? "",
    description: [
      example?.description,
      fields.get("商品描述") ?? fields.get("商品説明") ?? fields.get("描述"),
      fields.get("規格") ?? fields.get("サイズ"),
      ...notes,
      ...suffixes,
    ].filter(Boolean).join("\n"),
  };
  return { draft, usedExample: Boolean(example), usedRules: Boolean(prefix || suffixes.length) };
}
import type { OfficeSkill } from "./skill-learning";

