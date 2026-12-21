import "server-only";

import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { publicImportUrl, readPublicImportFile } from "@/lib/backend/import-public-file";
import { aiText, callGateway, estimateCost, type Usage } from "./ai";

// AI 辦公室企鵝的工具。三種：
// - 伺服器直接做（查詢類）：上網搜尋、讀網頁、查後台資料（唯讀）、看白板待辦。
// - 畫面做（client）：箱箱讀好購運「我的包裹」要用辦公室專用的雲端機器人；
//   打開上架表／確認表是畫面動作。
// - 要她確認（proposal）：新增待辦、標記完成、開始採集。AI 只列出要做什麼，
//   畫面出現確認按鈕，她按了才真的做。

export type Station = "strawberry" | "glasses" | "matcha";

type Field = "text" | "number" | "date" | "bool";
type Row = Record<string, unknown>;
type Source = {
  table: string;
  label: string;
  select: string;
  search?: string[];
  fields: Record<string, Field>;
  order: string;
  map?: (row: Row) => Row;
};

// 可以查的資料表與欄位（事先列好）。客人電話、地址、Email、LINE ID 一律不選。
const SOURCES: Record<string, Source> = {
  products: {
    table: "products", label: "商品（現貨＋預購）",
    select: "id,name,product_type,base_price,cost_price,original_price_jpy,stock_quantity,status,deadline,series_id,created_at,product_variants(spec,price,stock_quantity,status,is_visible)",
    search: ["name"], order: "created_at",
    fields: { product_type: "text", status: "text", series_id: "text", base_price: "number", stock_quantity: "number", deadline: "date", created_at: "date" },
  },
  preorder_series: {
    table: "product_series", label: "預購系列",
    select: "id,name,deadline,preorder_type,order_status,shipping_status,is_active,japan_ship_year,japan_ship_month,japan_ship_period,discount_percent,created_at",
    search: ["name"], order: "created_at",
    fields: { order_status: "text", shipping_status: "text", is_active: "bool", deadline: "date", created_at: "date" },
  },
  web_orders: {
    table: "orders", label: "網站訂單",
    select: "order_no,customer_name,status,payment_status,payment_method,shipping_status,delivery_method,order_type,subtotal,shipping_fee,discount_amount,total,notes,created_at,paid_at,cancelled_at,order_items(product_name,variant_spec,unit_price,quantity,subtotal,product_type)",
    search: ["order_no", "customer_name"], order: "created_at",
    fields: { status: "text", payment_status: "text", shipping_status: "text", payment_method: "text", order_type: "text", total: "number", created_at: "date", paid_at: "date" },
  },
  preorder_remittances: {
    table: "preorder_remittances", label: "預購匯款回報",
    select: "id,bank_name,account_last5,reported_amount,expected_amount_at_submit,status,reviewed_at,created_at,order_item_ids",
    search: ["account_last5", "bank_name"], order: "created_at",
    fields: { status: "text", account_last5: "text", reported_amount: "number", reviewed_at: "date", created_at: "date" },
  },
  livestream_orders: {
    table: "community_livestream_orders", label: "連線訂單",
    select: "id,nickname,product_name,product_category,quantity,unit_price,total_price,purchase_status,payment_status,order_status,paid_amount,refunded_amount,notes,created_at,session_id",
    search: ["nickname", "product_name"], order: "created_at",
    fields: { payment_status: "text", purchase_status: "text", order_status: "text", session_id: "text", total_price: "number", created_at: "date" },
  },
  livestream_remittances: {
    table: "community_livestream_remittances", label: "連線匯款回報",
    select: "id,nickname,bank_name,account_last5,amount,expected_amount_at_submit,kind,reviewed_at,submitted_at,session_id",
    search: ["nickname", "account_last5"], order: "submitted_at",
    fields: { kind: "text", account_last5: "text", amount: "number", session_id: "text", reviewed_at: "date", submitted_at: "date" },
  },
  livestream_sessions: {
    table: "community_livestream_sessions", label: "連線場次",
    select: "id,name,starts_at,ends_at,is_active,created_at",
    search: ["name"], order: "starts_at",
    fields: { is_active: "bool", starts_at: "date" },
  },
  purchase_orders: {
    table: "backend_orders", label: "叫貨單",
    select: "legacy_id,date,vendor_id,order_no,tracking_no,shipped,shipped_date,items,updated_at",
    search: ["order_no", "tracking_no"], order: "updated_at",
    fields: { shipped: "text", vendor_id: "text", date: "text", updated_at: "date" },
  },
  office_batches: {
    table: "office_import_batches", label: "AI 辦公室批次單",
    select: "id,batch_no,status,product_type,source_urls,products,error,created_at,completed_at",
    order: "created_at",
    fields: { batch_no: "number", status: "text", product_type: "text", created_at: "date" },
    map: (row) => {
      const products = Array.isArray(row.products) ? row.products as Row[] : [];
      return { ...row, products: undefined, product_count: products.length, product_names: products.slice(0, 12).map((item) => item.name || item.originalName) };
    },
  },
  fill_jobs: {
    table: "office_fill_jobs", label: "箱箱填集運單紀錄",
    select: "order_nos,source,parcels,items,try_only,status,success,tried,skipped,notfound,failed,created_at,finished_at",
    order: "created_at",
    fields: { status: "text", try_only: "bool", created_at: "date" },
  },
};

const SOURCE_HELP = Object.entries(SOURCES)
  .map(([key, source]) => `${key}＝${source.label}（欄位：${source.select.replace(/\(.*?\)/g, "(…)")}）`).join("；");

const tool = (name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = []) => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties, required, additionalProperties: false } },
});

const COMMON_TOOLS = [
  tool("web_search", "上網搜尋最新資訊（新聞、商品發售日、價格、一般知識不確定時）。回傳摘要和來源網址。", {
    query: { type: "string", description: "搜尋字詞，可以用日文或英文搜日本商品" },
  }, ["query"]),
  tool("read_webpage", "讀一個公開網頁的文字內容，只用來回答問題；她要抓／採集商品時不可以用這個代替（只讀得到第一頁）。", { url: { type: "string" } }, ["url"]),
  tool("query_data", `唯讀查 Pinkkkuin 後台資料。可查：${SOURCE_HELP}。用 filters 篩選、search 關鍵字搜尋，回傳筆數和資料。`, {
    source: { type: "string", enum: Object.keys(SOURCES) },
    search: { type: "string", description: "關鍵字（名稱、暱稱、訂單編號、末五碼…）" },
    filters: {
      type: "array",
      items: {
        type: "object",
        properties: {
          field: { type: "string" },
          op: { type: "string", enum: ["eq", "neq", "gte", "lte", "empty", "not_empty"] },
          value: { type: "string" },
        },
        required: ["field", "op"],
        additionalProperties: false,
      },
    },
    order: { type: "string", enum: ["newest", "oldest"] },
    limit: { type: "integer", description: "1～50，預設 20" },
  }, ["source"]),
  tool("ask_choices", "要她在幾個選項裡選一個時一定要呼叫（例如「重新抓這頁／只抓某一款／其他」）：畫面會在泡泡下方顯示可以點的按鈕，點了就等於她回覆那個選項。不要只用文字列 1. 2. 3.。呼叫後這一輪就結束，等她點。", {
    question: { type: "string", description: "要問她的問題，一句話" },
    options: { type: "array", items: { type: "string" }, description: "2～5 個選項，每個簡短（20 字內），用她看得懂的完整說法" },
    allow_other: { type: "boolean", description: "是否多一個「其他，我自己打」按鈕" },
  }, ["question", "options"]),
  tool("list_batch_products", "列出某張批次單裡的商品（序號、品名、日圓、定價、規格數）。她問「批次 #N 有哪些商品／所有品名」時用這個（query_data 的 office_batches 只給前 12 個品名）。一次最多 40 件，回傳 next_from 不是 null 就要接著用 from=next_from 再呼叫，直到列完；不可以說只有 12 件。", {
    batch_no: { type: "integer", description: "批次號碼（她說的 #23 就是 23）" },
    from: { type: "integer", description: "從第幾件開始（預設 1）" },
    to: { type: "integer", description: "到第幾件（預設 from+39，一次最多 40 件）" },
  }, ["batch_no"]),
  tool("propose_memory", "她解釋了規則、偏好或做法（例如「ちいかわ 一律翻吉伊卡哇」「樂天的單備註要填注文番号」）時呼叫：畫面會出現［記給我自己］［三隻都記］［不用］按鈕，她選了才會記住。text 用一句完整、獨立看得懂的話寫。不要自己說「我記住了」。", {
    text: { type: "string", description: "要記住的規則，一句話" },
  }, ["text"]),
  tool("propose_forget_memory", "她說「忘掉 OO」「不要再照 OO 做了」時呼叫：找出相關記憶，畫面出確認卡，她按確認才刪。", {
    query: { type: "string", description: "要忘掉的記憶裡的關鍵字" },
  }, ["query"]),
  tool("read_todos", "看辦公室白板上的待辦事項（含 id、緊急程度、日期、負責企鵝、是否完成）。"),
  tool("propose_todo", "她說「加到白板」「新增待辦」「提醒我…」時一定要呼叫：在畫面列出這件待辦和確認按鈕，她按了才會新增。只用文字回答的話畫面不會有按鈕。", {
    title: { type: "string" },
    priority: { type: "string", enum: ["urgent", "important", "normal", "later"], description: "urgent🔴緊急 important🟠重要 normal🔵一般 later⚪有空再做" },
    due: { type: "string", description: "截止日 YYYY-MM-DD，可省略" },
    owner: { type: "string", enum: ["strawberry", "glasses", "matcha", "me"], description: "負責的企鵝，me＝她自己" },
    note: { type: "string" },
  }, ["title", "priority"]),
  tool("propose_complete_todo", "提議把白板上的一件待辦標記完成（先用 read_todos 找 id）。她按確認才會改。", { id: { type: "string" } }, ["id"]),
];

const STATION_TOOLS: Record<Station, ReturnType<typeof tool>[]> = {
  strawberry: [
    tool("propose_collect", "提議開一張批次單，採集（抓商品名、價格、圖片）這些商品網址。她按確認才會開始。", {
      urls: { type: "array", items: { type: "string" }, description: "商品或分類頁網址（沒有 https:// 也可以，會自動補），一次最多 24 個；分類頁貼一個網址就會抓整頁（一批最多 80 件商品）" },
    }, ["urls"]),
  ],
  glasses: [
    tool("propose_create_series", "她要「新建一個系列」時呼叫（預購系列，跟後台「預購系列」同一套，建好預設不啟用）。缺的欄位先一次問完（系列名稱、預購類型短期／長期、收單截止、日本出貨年月與上中下旬、折數），選擇題用 ask_choices；其他欄位照後台預設不用問。欄位齊了才呼叫，畫面會出確認卡，她按確認才建。", {
      name: { type: "string", description: "系列名稱（不能含「｜」）" },
      preorder_type: { type: "string", enum: ["short_term", "long_term"], description: "short_term 短期預購；long_term 長期預購" },
      deadline: { type: "string", description: "收單截止（台北時間）YYYY-MM-DD HH:mm 或 YYYY-MM-DD（沒說時間＝23:59）" },
      ship_year: { type: "integer", description: "日本出貨年" },
      ship_month: { type: "integer", description: "日本出貨月 1～12" },
      ship_period: { type: "string", enum: ["early", "mid", "late"], description: "上旬／中旬／下旬" },
      discount_rate: { type: "integer", description: "折數 1～100，85 代表 ×0.85；沒說可省略" },
    }, ["name", "preorder_type", "deadline"]),
    tool("open_publish", "在畫面打開某張批次單的上架設定或上架表（用 query_data 的 office_batches 查批次號碼和狀態）。", {
      batch_no: { type: "integer" },
    }, ["batch_no"]),
    tool("propose_rename_products", "她要批次整理某張批次單的商品品名時一定要呼叫（刪掉某些字、換字、每個品名前面／後面加字、或一般說法如縮短、拿掉尺寸）。畫面會列出改前／改後，她按確認才會改；已上架的批次不能改。只改商品品名，不改規格名稱。只用文字回答的話畫面不會有確認視窗。", {
      batch_no: { type: "integer", description: "批次號碼（她說的 #13 就是 13）" },
      mode: { type: "string", enum: ["remove", "replace", "prefix", "suffix", "ai"], description: "remove 刪掉 find 這段字；replace 把 find 換成 text；prefix／suffix 在品名前面／後面加 text；其他一般說法（縮短、拿掉尺寸、整理格式…）用 ai" },
      find: { type: "string", description: "remove／replace 要處理的字（照她打的原字，不要改寫）" },
      text: { type: "string", description: "replace 換成的字；prefix／suffix 要加的字" },
      instruction: { type: "string", description: "mode=ai 時，她的原話" },
      numbers: { type: "array", items: { type: "integer" }, description: "只改第幾件（從 1 開始，跟上架表的 # 一樣）；省略＝整批" },
      contains: { type: "string", description: "只改品名含這段字的商品" },
    }, ["batch_no", "mode"]),
  ],
  matcha: [
    tool("list_warehouse_parcels", "用保存的好購運登入，讀「我的包裹」列表（單號、快遞公司、到倉日、狀態、商品資料欄）。登入失效時會請她輸入驗證碼。"),
    tool("open_fill_table", "在畫面打開集運單確認表。"),
  ],
};

export function toolsFor(station: Station) {
  return [...COMMON_TOOLS, ...STATION_TOOLS[station]];
}

/** 工具在跑時，畫面上的小字。 */
export const TOOL_STATUS: Record<string, string> = {
  web_search: "正在上網搜尋…",
  read_webpage: "正在讀網頁…",
  query_data: "正在查後台資料…",
  read_todos: "正在看白板…",
  propose_todo: "正在整理待辦…",
  propose_complete_todo: "正在整理待辦…",
  propose_collect: "正在整理網址…",
  open_publish: "正在打開上架表…",
  propose_rename_products: "正在整理品名…",
  list_batch_products: "正在列批次單的商品…",
  propose_memory: "正在整理要記的事…",
  propose_forget_memory: "正在找相關的記憶…",
  propose_create_series: "正在整理系列欄位…",
  ask_choices: "正在準備選項…",
  list_warehouse_parcels: "正在讀好購運的包裹…",
  open_fill_table: "正在打開確認表…",
};

export const CLIENT_TOOLS = new Set(["list_warehouse_parcels"]);

const clip = (value: unknown, max: number) => {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > max ? `${text.slice(0, max)}…（後面省略）` : text;
};

const cleanSearch = (value: string) => value.replace(/[,()%*\\"'`]/g, " ").trim().slice(0, 60);

export async function queryData(args: Record<string, unknown>) {
  const source = SOURCES[String(args.source)];
  if (!source) return { error: `沒有這種資料，可查：${Object.keys(SOURCES).join("、")}` };
  const limit = Math.min(50, Math.max(1, Number.isInteger(args.limit) ? Number(args.limit) : 20));
  let query = createSupabaseServiceClient().from(source.table).select(source.select, { count: "exact" });
  const search = typeof args.search === "string" ? cleanSearch(args.search) : "";
  if (search && source.search?.length) query = query.or(source.search.map((column) => `${column}.ilike.*${search}*`).join(","));
  for (const filter of Array.isArray(args.filters) ? args.filters.slice(0, 6) : []) {
    const { field, op, value } = (filter ?? {}) as Record<string, unknown>;
    const type = typeof field === "string" ? source.fields[field] : undefined;
    if (!type || typeof field !== "string") return { error: `「${String(field)}」不能篩選，可以用：${Object.keys(source.fields).join("、")}` };
    if (op === "empty") { query = query.is(field, null); continue; }
    if (op === "not_empty") { query = query.not(field, "is", null); continue; }
    const raw = String(value ?? "").trim().slice(0, 80);
    const typed = type === "number" ? Number(raw) : type === "bool" ? raw === "true" : raw;
    if (type === "number" && !Number.isFinite(typed)) return { error: `${field} 要填數字` };
    if (op === "eq") query = query.eq(field, typed);
    else if (op === "neq") query = query.neq(field, typed);
    else if (op === "gte") query = query.gte(field, typed);
    else if (op === "lte") query = query.lte(field, typed);
    else return { error: "op 只能用 eq、neq、gte、lte、empty、not_empty" };
  }
  const { data, error, count } = await query.order(source.order, { ascending: args.order === "oldest", nullsFirst: false }).limit(limit);
  if (error) return { error: `查詢失敗：${error.message.slice(0, 160)}` };
  const rows = ((data ?? []) as unknown as Row[]).map((row) => source.map ? source.map(row) : row);
  return { source: source.label, total: count ?? rows.length, shown: rows.length, rows };
}

function htmlText(html: string) {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? "";
  const body = html
    .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'")
    .replace(/[ \t\r\f\v]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
  return { title, text: body };
}

export async function readWebpage(input: unknown) {
  try {
    const url = publicImportUrl(String(input ?? "").trim());
    const file = await readPublicImportFile(url.href, 2_000_000, "text/html,text/plain,application/json;q=0.9");
    const charset = file.type.match(/charset=([\w-]+)/i)?.[1] ?? "utf-8";
    const raw = new TextDecoder(charset).decode(file.bytes);
    const { title, text } = /html/i.test(file.type) ? htmlText(raw) : { title: "", text: raw };
    return { url: file.url.href, title, text: clip(text, 9_000) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "網頁讀不到。" };
  }
}

/** 上網搜尋：交給 Perplexity Sonar（AI Gateway 上的搜尋模型），回摘要＋來源。 */
export async function webSearch(token: string, query: unknown) {
  const text = String(query ?? "").trim().slice(0, 300);
  if (!text) return { result: { error: "沒有搜尋字詞。" }, cost: 0 };
  const model = process.env.OFFICE_SEARCH_MODEL?.trim() || "perplexity/sonar";
  try {
    const response = await callGateway(token, {
      model,
      max_completion_tokens: 900,
      messages: [
        { role: "system", content: "根據搜尋結果，用台灣繁體中文簡潔整理重點（日期、價格、名稱要準確），不確定的要說不確定。" },
        { role: "user", content: text },
      ],
    }, 25_000);
    if (!response.ok) return { result: { error: response.status === 402 ? "AI 額度不足，搜尋不了。" : `搜尋服務回應失敗（${response.status}）。` }, cost: 0 };
    const json = await response.json();
    const sources = (Array.isArray(json.citations) ? json.citations : Array.isArray(json.search_results) ? json.search_results.map((item: { url?: string }) => item.url) : [])
      .filter((url: unknown) => typeof url === "string").slice(0, 6);
    const cost = await estimateCost(model, json.usage as Usage, 1);
    return { result: { summary: clip(aiText(json.choices?.[0]?.message), 3_500), sources }, cost };
  } catch {
    return { result: { error: "搜尋服務暫時連不上。" }, cost: 0 };
  }
}

export function clipResult(value: unknown) {
  return clip(value, 12_000);
}
