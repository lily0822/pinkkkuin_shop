import { makeProductDraft, type WorkProfile } from "./work-profile";

export type OfficeSkill = {
  id: string;
  name: string;
  steps: string;
  rules: string;
  deliverable: string;
  workflow: "product" | "manual";
};

export const skillFields = [
  { key: "steps", label: "操作步驟", aliases: "操作步驟|步驟|流程", question: "收到資料後，要依序做哪些步驟？" },
  { key: "rules", label: "工作規則", aliases: "工作規則|規則", question: "商品名稱、款式與台幣售價要遵守哪些規則？" },
  { key: "deliverable", label: "交付內容", aliases: "交付內容|交付|產出", question: "完成後要交付什麼？" },
] as const;

export const practiceInput = [
  "商品名：ねこのティースプーン",
  "中文品名：貓咪茶匙",
  "種類：白貓、虎斑貓",
  "商品説明：ステンレス製のティースプーン。",
  "台幣售價：180",
].join("\n");

export function isOfficeSkill(value: unknown): value is OfficeSkill {
  if (!value || typeof value !== "object") return false;
  const skill = value as Partial<OfficeSkill>;
  return [skill.id, skill.name, skill.steps, skill.rules, skill.deliverable].every((item) => typeof item === "string")
    && (skill.workflow === "product" || skill.workflow === "manual");
}

export function newSkill(name: string): OfficeSkill {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { id, name: name.trim(), steps: "", rules: "", deliverable: "", workflow: /商品|新品|上架/.test(name) ? "product" : "manual" };
}

export function missingFields(skill: OfficeSkill) {
  return skillFields.filter(({ key }) => !skill[key].trim());
}

export function learnFromReply(skill: OfficeSkill, message: string, expecting?: typeof skillFields[number]["key"]) {
  const next = { ...skill };
  const headings = new RegExp(`(?:^|\\n|[；;])\\s*(${skillFields.map(({ aliases }) => aliases).join("|")})\\s*[:：]\\s*`, "g");
  const matches = [...message.matchAll(headings)];
  if (matches.length === 0) {
    const fallback = expecting ?? missingFields(skill)[0]?.key ?? "rules";
    for (const line of message.split(/[\n。；]+/).map((part) => part.trim()).filter(Boolean)) {
      const field = /^(?:最後)?(?:交付|輸出|給我|提供給我)/.test(line) ? "deliverable"
        : /^(?:先|收到|第一步|接著|然後)/.test(line) ? "steps"
        : /^(?:商品名稱前綴|描述補充)|(?:售價|品名|商品名|款式).*(?:為準|待定|保留|照抄|不可|不要)/.test(line) ? "rules"
        : fallback;
      next[field] = [next[field], line].filter(Boolean).join("\n");
    }
    return next;
  }
  const preface = message.slice(0, matches[0].index).trim();
  if (preface) {
    const field = expecting ?? missingFields(skill)[0]?.key ?? "rules";
    next[field] = [next[field], preface].filter(Boolean).join("\n");
  }
  matches.forEach((match, index) => {
    const field = skillFields.find(({ aliases }) => aliases.split("|").includes(match[1]));
    if (!field) return;
    const value = message.slice(match.index + match[0].length, matches[index + 1]?.index).trim();
    if (value) next[field.key] = [next[field.key], value].filter(Boolean).join("\n");
  });
  return next;
}

export function runSkill(skill: OfficeSkill, input: string, profile: WorkProfile) {
  if (skill.workflow !== "product") return { error: "這個技能需要人工或外部工具執行，目前可以查看已儲存的步驟。" };

  const priceLines = [...input.matchAll(/^(?:台幣售價|台幣|NT\$|TWD)\s*[:：]?\s*(.*)$/gim)]
    .map((match) => match[1].trim().replace(/^NT\$\s*/i, "")).filter(Boolean);
  if (new Set(priceLines).size > 1) return { error: "這筆資料有多個台幣售價，請先確認要採用哪一個。" };
  const source = input.replace(/^(?:台幣售價|台幣|NT\$|TWD)\s*[:：]?[^\r\n]*$/gim, "").trim();
  if (!source) return { error: "請再貼上商品資料，例如商品名、款式和商品説明。" };
  const result = makeProductDraft(source, priceLines[0] === "待定" ? "" : priceLines[0] ?? "", {
    ...profile,
    rules: [skill.rules, profile.rules].filter(Boolean).join("\n"),
  });
  return result ? { draft: result.draft }
    : { error: "台幣售價請填整數，或略過以標為待定。" };
}

export function connectionStatus(skill: OfficeSkill) {
  const items = [
    skill.workflow === "product" ? "商品欄位整理與草稿：本機可執行" : "技能步驟：供人工執行",
  ];
  if (/網站|網址|抓取|爬|查詢|來源頁/.test(skill.steps)) items.push("網站查詢與擷取：尚未串接");
  if (/翻譯|日文|模型|理解/.test(`${skill.steps}\n${skill.rules}`)) items.push("模型翻譯與自由格式規則：尚未串接");
  if (/上架|發布|寫入|庫存/.test(`${skill.name}\n${skill.steps}\n${skill.deliverable}`)) items.push("商城發布與寫入：尚未串接，交由你確認");
  return items;
}
