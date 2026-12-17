// 莓莓（採集）→ 糯糯（上架）批次單的共用型別與小工具。
// 前端面板和伺服器端 API（/api/ai-office/batches）都會用到，這支檔案不能
// 引用任何 server-only 的東西。

export type OfficeBatchStatus = "collecting" | "ready" | "publishing" | "done" | "failed";
export type OfficeProductType = "stock" | "preorder";

export const batchStatusLabels: Record<OfficeBatchStatus, string> = {
  collecting: "採集中",
  ready: "待上架",
  publishing: "上架中",
  done: "已完成",
  failed: "失敗",
};

// skipped：採集停下來後按「不做了」，這個網址沒有抓
export type OfficeSourceStatus = "pending" | "done" | "failed" | "skipped";

export type OfficeSource = {
  url: string;
  status: OfficeSourceStatus;
  // 失敗原因，或「清單頁，已展開 N 個網址」這類說明
  reason?: string;
  // 這個網址抓到幾筆商品
  count?: number;
  // 網站擋自動讀取，請使用者另存網頁 HTML 上傳
  needsHtml?: boolean;
  // 從清單頁展開出來的網址，記下是哪一頁
  from?: string;
  // 分類頁超過一批上限：剩下的件數、下一批要用的網址（pk_from=第幾件起）
  more?: { count: number; nextUrl: string; atLeast?: boolean };
};

export type OfficeProduct = {
  id: string;
  // 同一個網址可能拆成好幾筆（三麗鷗新聞頁、款式拆開），sourceKey 用來分辨
  // 也用來判斷「這個來源已經上架過」。
  sourceKey: string;
  sourceUrl: string;
  originalName: string;
  // AI 翻譯的中文品名；翻譯失敗時是空字串（畫面上標黃色）
  name: string;
  translated: boolean;
  jpy: number | null;
  twd: number | null;
  images: string[];
  // 款式拆開時，這筆商品自己的那張圖（預設勾選）
  coverImage?: string;
  description: string;
  variantLabel?: string;
  seriesName?: string;
  // 價格有疑慮的原因（例如網站回的不是日圓），糯糯的表格標黃色
  priceNote?: string;
  // 規格（同一個商品的尺寸、盲盒單抽／整盒）：有值就上架成一個商品＋多個規格
  variants?: OfficeVariant[];
  // 從有規格的商品「拆開」出來的：原本那筆的 sourceKey（查「已上架過」時也要比對）
  parentKey?: string;
};

export type OfficeVariant = {
  // 在這個商品裡唯一（官網的款式名稱，或合併前那一列的 sourceKey）
  key: string;
  // 規格名稱（預設值，糯糯表格可以改）
  name: string;
  jpy: number | null;
  // 這個規格自己的圖（官網款式圖，或合併前那一列的主圖）
  image?: string;
  // 盲盒整盒：定價留空，請使用者自己填
  box?: boolean;
  // 在糯糯「合併成規格」合起來的：合併前那一列，按「拆開」時原樣還原
  origin?: OfficeProduct;
};

export const BOX_PRICE_NOTE = "整盒定價請自己填";

/** 規格的預設定價：整盒留空，其他照日幣 × 0.3。 */
export function variantTwd(variant: Pick<OfficeVariant, "jpy" | "box">) {
  return variant.box ? null : twdFromYen(variant.jpy);
}

/** 有規格的商品按「拆開」：每個規格回到各自一筆商品。 */
export function splitProduct(product: OfficeProduct): OfficeProduct[] {
  return (product.variants ?? []).map((variant, index) => {
    if (variant.origin) return variant.origin;
    const images = variant.image ? [variant.image, ...product.images.filter((image) => image !== variant.image)] : product.images;
    return {
      id: `${product.id}-${index + 1}`,
      // 跟以前「款式拆成各自一筆」用一樣的 sourceKey（網址#官網款式名稱）
      sourceKey: `${product.sourceUrl}#${variant.key}`,
      sourceUrl: product.sourceUrl,
      originalName: `${product.originalName}（${product.variantLabel ? variant.name : variant.key}）`,
      name: product.name ? `${product.name} ${variant.name}` : "",
      translated: product.translated,
      jpy: variant.jpy,
      twd: variantTwd(variant),
      images,
      coverImage: variant.image || product.coverImage || images[0],
      description: product.description,
      variantLabel: variant.key,
      seriesName: product.seriesName,
      parentKey: product.sourceKey,
      ...(product.priceNote ? { priceNote: product.priceNote } : {}),
    };
  });
}

/** 這筆商品（含合併前的每一列）對應到的所有來源 sourceKey。 */
export function productSourceKeys(product: OfficeProduct): string[] {
  const merged = (product.variants ?? []).flatMap((variant) => variant.origin ? productSourceKeys(variant.origin) : []);
  return merged.length ? merged : [product.sourceKey];
}

/**
 * 合併時的預設名稱：拿掉共同的前後文字，剩下不一樣的部分當規格名稱。
 * 「T 恤 S」「T 恤 M」→ 商品「T 恤」、規格「S」「M」。沒有共同部分就用第一列的名稱。
 */
export function mergedNames(names: string[]) {
  const list = names.map((name) => name.trim());
  const first = list[0] ?? "";
  let prefix = 0;
  while (prefix < first.length && list.every((name) => name[prefix] === first[prefix])) prefix += 1;
  let suffix = 0;
  const shortest = Math.min(...list.map((name) => name.length));
  while (suffix < shortest - prefix && list.every((name) => name[name.length - 1 - suffix] === first[first.length - 1 - suffix])) suffix += 1;
  const trimEdge = (value: string) => value.replace(/^[\s　・／/\-_（(【「]+|[\s　・／/\-_（(【「]+$/g, "");
  const parts = list.map((name) => trimEdge(name.slice(prefix, name.length - suffix)).replace(/^[）)】」]+|[）)】」]+$/g, "").trim());
  // 商品名稱＝共同的開頭＋共同的結尾，只修掉跟規格相接的那一邊（開頭的「不能拿掉）
  const head = first.slice(0, prefix).replace(/[\s　・／/\-_（(【「]+$/, "");
  const tail = suffix ? first.slice(first.length - suffix).replace(/^[\s　・／/\-_）)】」]+/, "") : "";
  const product = [head, tail].filter(Boolean).join(" ").replace(/[\s　]+/g, " ").replace(/（\s*）|\(\s*\)/g, "").trim();
  if (!prefix || !product || parts.some((part) => !part) || new Set(parts).size !== parts.length) {
    return { name: first, variants: list };
  }
  return { name: product, variants: parts };
}

// 吉伊卡哇等網站把「【予約・数量限定】」「【キャンペーン対象外】」這類說明寫在品名裡：
// 翻成中文品名前拿掉，改放進商品描述。
const NAME_NOTES = /【[^】]*】/g;

export function nameNotes(name: string) {
  return name.match(NAME_NOTES) ?? [];
}

export function nameWithoutNotes(name: string) {
  const cleaned = name.replace(NAME_NOTES, " ").replace(/[\s　]+/g, " ").trim();
  return cleaned || name;
}

/** 價格要不要標黃色：幣別有問題，或日本網站的價格低於 ¥100。 */
export function priceWarning(product: Pick<OfficeProduct, "priceNote">, jpy: number | null) {
  if (product.priceNote) return product.priceNote;
  if (jpy !== null && jpy < 100) return "價格可能不對（低於 ¥100），請到官網確認。";
  return "";
}

export type OfficeSeriesDraft =
  | { mode: "existing"; id: string }
  | {
    mode: "new";
    name: string;
    ipTagIds: string[];
    sortOrder: number | null;
    deadline: string;
    japanShipYear: number | null;
    japanShipMonth: number | null;
    preorderType: "short_term" | "long_term";
    discountRate: number | null;
    isActive: boolean;
  };

export type OfficePublishItem = {
  productId: string;
  legacyId: string;
  name: string;
  jpy: number | null;
  cost: number | null;
  twd: number;
  limit: number | null;
  quantity: number | null;
  ipTagIds: string[];
  categoryTagIds: string[];
  description: string;
  images: string[];
  // 有規格時：每個規格一列（商品層級的 jpy／cost／twd／quantity 是代表值）
  variants?: OfficePublishVariant[];
};

export type OfficePublishVariant = {
  key: string;
  name: string;
  jpy: number | null;
  cost: number | null;
  twd: number;
  quantity: number | null;
  image: string;
  link: string;
};

export type OfficePublishResult = { ok: boolean; error?: string; savedId?: string; images?: number };

// 糯糯在聊天框問的系列設定（預購）：先用按鈕問「預購／現貨」「既有／新開」，
// 新開系列再給一張「系列設定卡」一次填完。卡片內容一改就存回批次單，
// 重新整理或換電腦都能接著改。折數一律沒有、啟用一律先不啟用（卡片不問）。
export const SERIES_PLAN_STEPS = ["type", "series", "card", "done"] as const;
export type SeriesPlanStep = (typeof SERIES_PLAN_STEPS)[number];

// 系列主圖：auto＝第一個勾選商品的主圖（上架時才決定）、scraped＝莓莓抓到的
// 某一張（上架時才上傳）、upload＝使用者自己上傳（按卡片「確定」時已上傳，
// publicId 用來在換圖或移除批次單時清掉）。
export type OfficeSeriesCover = { source: "auto" | "scraped" | "upload"; url: string; publicId?: string };

export type OfficeSeriesPlan = {
  step: SeriesPlanStep;
  productType: OfficeProductType | "";
  mode: "" | "existing" | "new";
  existingId: string;
  name: string;
  ipTagIds: string[];
  // 解讀後的收單時間（台北，YYYY-MM-DDTHH:mm）和使用者手打的原文
  deadline: string;
  deadlineInput: string;
  shipYear: number | null;
  shipMonth: number | null;
  shipUnknown: boolean;
  preorderType: "short_term" | "long_term";
  cover: OfficeSeriesCover;
};

export const emptySeriesPlan: OfficeSeriesPlan = {
  step: "type", productType: "", mode: "", existingId: "", name: "", ipTagIds: [], deadline: "", deadlineInput: "",
  shipYear: null, shipMonth: null, shipUnknown: false, preorderType: "short_term", cover: { source: "auto", url: "" },
};

/** 這一步對目前的答案適不適用（選既有系列、現貨時，系列設定卡跳過）。 */
export function planStepApplies(plan: OfficeSeriesPlan, step: SeriesPlanStep) {
  if (step === "type" || step === "done") return true;
  if (plan.productType !== "preorder") return false;
  if (step === "series") return true;
  return plan.mode === "new";
}

export function nextPlanStep(plan: OfficeSeriesPlan, from: SeriesPlanStep): SeriesPlanStep {
  for (let index = SERIES_PLAN_STEPS.indexOf(from) + 1; index < SERIES_PLAN_STEPS.length; index += 1) {
    const step = SERIES_PLAN_STEPS[index];
    if (planStepApplies(plan, step)) return step;
  }
  return "done";
}

export function previousPlanStep(plan: OfficeSeriesPlan, from: SeriesPlanStep): SeriesPlanStep {
  for (let index = SERIES_PLAN_STEPS.indexOf(from) - 1; index >= 0; index -= 1) {
    const step = SERIES_PLAN_STEPS[index];
    if (planStepApplies(plan, step)) return step;
  }
  return "type";
}

// ---------- 收單時間：手打解讀（台北時間） ----------

type TaipeiNow = { year: number; month: number; day: number; hour: number; minute: number };

export function taipeiNow(date = new Date()): TaipeiNow {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Taipei", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute") };
}

const pad = (value: number) => String(value).padStart(2, "0");
const stamp = (y: number, m: number, d: number, h: number, min: number) => `${y}-${pad(m)}-${pad(d)}T${pad(h)}:${pad(min)}`;
const validDate = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
const nowStamp = (now: TaipeiNow) => stamp(now.year, now.month, now.day, now.hour, now.minute);

/**
 * 認得：12/31 2359、12/31 23:59、2026/12/31 23:59、2026-12-31 23:59、1231 2359、12月31日 23:59。
 * 沒寫年份＝最近一個還沒過的日期；沒寫時間＝23:59。認不得回傳 null。
 */
export function parseDeadlineInput(raw: string, now: TaipeiNow = taipeiNow()): string | null {
  const text = raw.normalize("NFKC").trim().replace(/\s+/g, " ").replace(/日/g, "").replace(/[年月.]/g, "/").replace(/-/g, "/");
  if (!text) return null;
  const match = text.match(/^(?:(\d{4})\/)?(\d{1,2})\/(\d{1,2})(?:\s*(\d{1,2}):?(\d{2}))?$/)
    ?? text.match(/^()(\d{2})(\d{2})(?:\s+(\d{1,2}):?(\d{2}))?$/)
    ?? text.match(/^(\d{4})(\d{2})(\d{2})(?:\s+(\d{1,2}):?(\d{2}))?$/);
  if (!match) return null;
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = match[4] !== undefined ? Number(match[4]) : 23;
  const minute = match[5] !== undefined ? Number(match[5]) : 59;
  if (hour > 23 || minute > 59) return null;
  if (match[1]) {
    const year = Number(match[1]);
    return validDate(year, month, day) ? stamp(year, month, day, hour, minute) : null;
  }
  for (const year of [now.year, now.year + 1]) {
    if (!validDate(year, month, day)) continue;
    const value = stamp(year, month, day, hour, minute);
    if (value >= nowStamp(now)) return value;
  }
  return null;
}

const WEEKDAYS = "日一二三四五六";

/** 「2026/12/31（四）23:59」 */
export function formatDeadline(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) return "";
  const weekday = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay();
  return `${match[1]}/${match[2]}/${match[3]}（${WEEKDAYS[weekday]}）${match[4]}:${match[5]}`;
}

export function deadlinePassed(value: string, now: TaipeiNow = taipeiNow()) {
  return Boolean(value) && value < nowStamp(now);
}

/** 快捷按鈕：今天／明天／週日／月底，都是 23:59。 */
export function deadlineShortcut(kind: "today" | "tomorrow" | "sunday" | "monthEnd", now: TaipeiNow = taipeiNow()) {
  const base = Date.UTC(now.year, now.month - 1, now.day);
  const weekday = new Date(base).getUTCDay();
  const offset = kind === "today" ? 0 : kind === "tomorrow" ? 1 : kind === "sunday" ? (7 - weekday) % 7
    : new Date(Date.UTC(now.year, now.month, 0)).getUTCDate() - now.day;
  const date = new Date(base + offset * 86_400_000);
  return stamp(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), 23, 59);
}

export type OfficePublishState = {
  productType: OfficeProductType;
  // 糯糯問答的系列設定；suggestedSeriesName 是莓莓翻譯品名時順便請 AI 想的系列名
  plan?: OfficeSeriesPlan;
  suggestedSeriesName?: string;
  series?: OfficeSeriesDraft;
  seriesId?: string;
  seriesName?: string;
  exchangeRate: number | null;
  items: OfficePublishItem[];
  results: Record<string, OfficePublishResult>;
};

export type OfficeBatch = {
  id: string;
  batchNo: number;
  status: OfficeBatchStatus;
  productType: OfficeProductType | null;
  sourceUrls: string[];
  sources: OfficeSource[];
  products: OfficeProduct[];
  publish: OfficePublishState | null;
  error: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string;
};

// 一批最多幾個網址（含清單頁展開出來的）、最多幾筆商品
export const OFFICE_BATCH_URL_LIMIT = 24;
export const OFFICE_BATCH_PRODUCT_LIMIT = 80;
// 預購匯率（只用來算成本價：日幣 × 系列折數 × 匯率）。沒有上一批可沿用時的預設值。
export const OFFICE_DEFAULT_RATE = 0.215;

// 台幣定價：日幣 × 0.3，四捨五入到十位。用整數運算避免 1650 × 0.3 =
// 494.99999… 這種浮點誤差（¥1,650 → 495 → 500）。
export function twdFromYen(jpy: number | null | undefined) {
  if (jpy == null || !Number.isFinite(jpy) || jpy <= 0) return null;
  return Math.round((Math.round(jpy) * 3) / 100) * 10;
}

// 後台的成本價算法（lily-backend.html computePreorderCost）：
// 日圓 × 折數/100 × 匯率；折數沒設定就以原價計算。
export function costFromYen(jpy: number | null | undefined, rate: number | null | undefined, discountRate?: number | null) {
  if (!jpy || !rate) return null;
  const discount = discountRate != null ? discountRate : 100;
  return Math.round(jpy * (discount / 100) * rate);
}

export function batchLabel(batch: Pick<OfficeBatch, "batchNo">) {
  return `批次 #${batch.batchNo}`;
}
