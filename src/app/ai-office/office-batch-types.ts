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

export type OfficeSourceStatus = "pending" | "done" | "failed";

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
};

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
};

export type OfficePublishResult = { ok: boolean; error?: string; savedId?: string; images?: number };

// 糯糯在聊天框一題一題問的系列設定（預購）。每答一題就存回批次單，
// 重新整理或換電腦都能從還沒回答的那一題接著問。
export const SERIES_PLAN_STEPS = ["type", "series", "name", "ip", "deadline", "ship", "term", "discount", "active", "summary", "done"] as const;
export type SeriesPlanStep = (typeof SERIES_PLAN_STEPS)[number];

export type OfficeSeriesPlan = {
  step: SeriesPlanStep;
  productType: OfficeProductType | "";
  mode: "" | "existing" | "new";
  existingId: string;
  name: string;
  ipTagIds: string[];
  deadline: string;
  // next 下個月／next2 下下個月／custom 自己填／unknown 還不知道
  shipChoice: "" | "next" | "next2" | "custom" | "unknown";
  shipYear: number | null;
  shipMonth: number | null;
  preorderType: "" | "short_term" | "long_term";
  discountChoice: "" | "none" | "custom";
  discountRate: number | null;
  isActive: boolean | null;
};

export const emptySeriesPlan: OfficeSeriesPlan = {
  step: "type", productType: "", mode: "", existingId: "", name: "", ipTagIds: [], deadline: "",
  shipChoice: "", shipYear: null, shipMonth: null, preorderType: "", discountChoice: "", discountRate: null, isActive: null,
};

/** 這一題對目前的答案適不適用（選既有系列、現貨時，新系列的題目都跳過）。 */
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
