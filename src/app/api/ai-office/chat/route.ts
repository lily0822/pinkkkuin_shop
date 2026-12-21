import { NextRequest, NextResponse } from "next/server";
import { containsCardNumber, redactCardNumbers } from "@/app/ai-office/chat-input";
import { OFFICE_BATCH_URL_LIMIT } from "@/app/ai-office/office-batch-types";
import { officeGuard } from "@/lib/office/guard";
import { aiText, callGateway, estimateCost, gatewayToken, officeModel, rewriteNames, type Usage } from "@/lib/office/ai";
import {
  CLIENT_TOOLS, clipResult, queryData, readWebpage, TOOL_STATUS, toolsFor, webSearch, type Station,
} from "@/lib/office/chat-tools";
import { publicImportUrl } from "@/lib/backend/import-public-file";
import { findUrls, normalizeUrl } from "@/lib/office/urls";
import { listBatches } from "@/lib/office/batches";
import { cleanMemory, findMemories, isScope, listMemories } from "@/lib/office/memory-store";
import { parseSeriesInput, SeriesInputError } from "@/lib/office/series-create";
import { listBackendSeries } from "@/lib/backend/product-series-sync";
import { ASKS_CONFIRM, listToChoices } from "@/lib/office/chat-guard";
import { nameWithoutNotes } from "@/app/ai-office/office-batch-types";
import { applyRule, inScope, NAME_LIMIT, type RenameRow, type RenameRule } from "@/lib/office/rename-products";
import { backendRateLimit } from "@/lib/backend-security";

// AI 辦公室聊天：企鵝是通用 AI 助理，自己決定要用哪些工具（最多 MAX_STEPS 輪）。
// 回應用一行一個 JSON 的串流（NDJSON），工具在跑時先送「正在搜尋…」這類小字：
//   {type:"status",text} → 進行中的小字
//   {type:"proposal",...} → 要她按確認才做的事（新增待辦、開始採集…）
//   {type:"action",...}   → 畫面動作（打開上架表、確認表）
//   {type:"client",calls,state,steps,cost} → 要畫面幫忙做的工具（箱箱讀好購運），做完帶結果再送回來
//   {type:"done",text,cost,model} / {type:"error",error}

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_STEPS = 6;

const stations: Record<Station, string> = { strawberry: "莓莓", glasses: "糯糯", matcha: "箱箱" };

const roles: Record<Station, string> = {
  strawberry: "採集員：她貼商品網址，你（用程式）抓日文原名、日幣價格、圖片、款式，台幣定價預設日幣×0.3 四捨五入到十位，整理成批次單交給糯糯。她要你抓網址時用 propose_collect。",
  glasses: "上架員：莓莓交來的批次單由你整理成上架表，她核對後按「確認上架」才寫進商品後台。上架一定要她在上架表上按確認，你可以用 open_publish 幫她打開。她要批次改某張批次單的品名（刪字、換字、前後加字、縮短…）時一定要呼叫 propose_rename_products，畫面會列改前／改後等她按確認；你不能說「已經改好了」，只能說「請按確認」。",
  matcha: "集運與匯款：你幫她把吉伊卡哇／樂天訂單整理成集運單，在好購運（集運倉）幫包裹填商品資料（她核對後才送出）。好購運「我的包裹」用 list_warehouse_parcels 讀；集運單確認表用 open_fill_table 打開。",
};

type ApiMessage = { role: string; content?: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[]; tool_call_id?: string };

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function tidy(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function taipeiNow() {
  return new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", dateStyle: "full", timeStyle: "short", hour12: false }).format(new Date());
}

/** 上一段（要畫面幫忙做工具之前）的對話：只收 assistant／tool 兩種，長度都先擋好。 */
function stateOf(value: unknown): ApiMessage[] | null {
  if (!Array.isArray(value) || value.length > 40) return null;
  const out: ApiMessage[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const message = item as Record<string, unknown>;
    if (message.role === "tool") {
      const id = tidy(message.tool_call_id, 120);
      if (!id) return null;
      out.push({ role: "tool", tool_call_id: id, content: tidy(message.content, 14_000) });
    } else if (message.role === "assistant") {
      const calls = Array.isArray(message.tool_calls) ? message.tool_calls.slice(0, 8).map((call) => {
        const fn = (call as { id?: unknown; function?: { name?: unknown; arguments?: unknown } });
        return { id: tidy(fn.id, 120), type: "function" as const, function: { name: tidy(fn.function?.name, 60), arguments: tidy(fn.function?.arguments, 4_000) || "{}" } };
      }) : [];
      out.push({ role: "assistant", content: tidy(message.content, 4_000) || null, ...(calls.length ? { tool_calls: calls } : {}) });
    } else return null;
  }
  return out;
}

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const value = JSON.parse(raw || "{}");
    return value && typeof value === "object" ? value as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

const PRIORITIES = new Set(["urgent", "important", "normal", "later"]);
const OWNERS = new Set(["strawberry", "glasses", "matcha", "me"]);

export async function POST(request: NextRequest) {
  // 一定要登入後台帳號才能聊天
  const blocked = await officeGuard(request, { message: "請登入後再開啟企鵝聊天室。" });
  if (blocked) return blocked;

  const token = gatewayToken(request);
  if (!token) return fail("辦公室的 AI 聊天服務還沒完成授權。", 503);
  if (Number(request.headers.get("content-length")) > 260_000) return fail("這則對話太長，請分段傳送。", 413);
  const raw = await request.text();
  if (raw.length > 120_000) return fail("這則對話太長，請分段傳送。", 413);
  const body = (() => { try { return JSON.parse(raw); } catch { return null; } })();
  const station = tidy(body?.station, 40) as Station;
  if (!Object.hasOwn(stations, station) || !Array.isArray(body?.messages)) return fail("無法讀取對話。", 400);
  const messages: ApiMessage[] = body.messages.slice(-16).flatMap((item: { role?: unknown; text?: unknown } | null) => {
    if (item?.role !== "user" && item?.role !== "assistant") return [];
    const content = tidy(item.text, 12_000);
    return content ? [{ role: item.role, content }] : [];
  });
  if (messages.at(-1)?.role !== "user") return fail("請輸入訊息。", 400);
  // 她這句話是要「抓／採集」商品（而且有網址）→ read_webpage 不能拿來代替採集
  const lastText = messages.at(-1)?.content ?? "";
  const wantsCollect = /抓|採集|爬|蒐集|收集/.test(lastText) && findUrls(lastText).length > 0;
  const profile = tidy(body.profile, 6_000);
  const name = tidy(body.name, 80) || stations[station];
  const todos = Array.isArray(body.todos) ? body.todos.slice(0, 60) : [];
  const drafts = draftNames(body.drafts);
  if ([name, profile, ...messages.map((item) => item.content ?? "")].some(containsCardNumber)) {
    return fail("請移除信用卡號，再送出訊息。", 400);
  }
  const resume = body.resume && typeof body.resume === "object" ? body.resume as Record<string, unknown> : null;
  const state = resume ? stateOf(resume.state) : [];
  if (!state) return fail("無法讀取對話。", 400);
  const resumeResults = resume && Array.isArray(resume.results) ? resume.results.slice(0, 8) : [];
  for (const result of resumeResults) {
    const id = tidy(result?.id, 120);
    if (id) state.push({ role: "tool", tool_call_id: id, content: tidy(result?.content, 14_000) });
  }
  const startStep = resume ? Math.min(MAX_STEPS, Math.max(0, Number(resume.steps) || 0)) : 0;
  const startCost = resume ? Math.max(0, Number(resume.cost) || 0) : 0;

  const rate = await backendRateLimit(request, "office_ai_chat", 30).catch(() => ({ ok: true }));
  if (!rate.ok) return fail("訊息送得太快，稍等一下再試。", 429);

  const model = officeModel();
  // 她教過的規則（這隻企鵝自己的＋三隻共用的）；讀不到（資料庫還沒套用 migration）就當作沒有
  const memories = await listMemories([station, "shared"]).catch(() => []);
  const memoryBlock = memories.length
    ? `記憶（她教過的規則，照做；跟她這次說的衝突或不確定就問她）：\n${memories.slice(-40).map((row) => `- ${row.scope === "shared" ? "[共用] " : ""}${row.text}`).join("\n")}`
    : "記憶：目前沒有。";
  const system = [
    `你是 Pinkkkuin（日本周邊代購／預購小店）AI 辦公室的企鵝員工，名字是 ${JSON.stringify(name)}，也是老闆（她）的通用 AI 助理。現在是台北時間 ${taipeiNow()}。`,
    "1. 用台灣繁體中文，直接稱呼她「你」，口氣自然友善、簡潔。任何問題都正常回答：閒聊、一般知識、算數、建議、寫文案都可以，不要說「我只會…」。",
    "2. 需要資料就先用工具查：後台資料用 query_data，最新資訊用 web_search，網頁內容用 read_webpage，白板用 read_todos。可以連續用好幾個工具再回答。不可以編造查不到的資料。",
    "3. 查不到、或不確定她的意思 → 直接問她，最多一兩個問題。",
    "4. 真的做不到的事（例如登入新網站、付款）→ 說清楚做不到什麼、可以怎麼替代。",
    "5. 她要你「抓／採集」商品時，不可以用 read_webpage 代替採集（那只讀得到第一頁）；莓莓一定要用 propose_collect 或請她確認；其他企鵝請她到莓莓的聊天框貼網址。read_webpage 只用來回答問題。沒有 https:// 的網址（例如 chiikawamogumogu.shop/collections/xxx）也是網址，照樣交給 propose_collect。",
    "6. 會改資料的事（新增、修改、刪除、上架、送出）只能用 propose_ 開頭的工具：她要你新增待辦、標記完成、開始採集時，一定要真的呼叫那個工具（只用文字描述，畫面不會出現確認按鈕）。呼叫後簡短說「請按確認」就好；沒有成功訊息不可以說已經做好。",
    "6a. 要她在幾個選項裡選的時候，一定要呼叫 ask_choices（畫面會出現按鈕），不要只用文字列「1. 2. 3.」。她回很短的答案（「1」「好」「對」）時，接著上一則你問的選項做事。",
    "6b. 你說「請按確認」之前，這一輪一定要真的呼叫了 propose_ 開頭的工具；沒呼叫就不可以叫她按確認，先呼叫工具。",
    "6c. 不可以編造進度：「已經抓過幾頁」「已經交給糯糯」「批次 #N 已經…」這類話，只能根據這一輪用 query_data 查到的批次資料說，查不到就不要說；提到舊批次一定附批次號碼。分類頁的翻頁是程式在做，你不知道頁數。",
    "6d. 她解釋規則、偏好、做法時，呼叫 propose_memory 問她要不要記住（畫面有按鈕），不要自己說「我記住了」。她說「忘掉…」時呼叫 propose_forget_memory。下面「記憶」裡的規則要照做；跟她這次說的衝突或不確定，就問她。",
    "6e. 她問某張批次單有哪些商品／所有品名時，用 list_batch_products（一次最多 40 件，next_from 不是 null 就接著呼叫，列完為止），不要只用 query_data 的前 12 個品名。她要新建系列時用 propose_create_series：欄位沒給齊就一次把缺的全列出來問（系列名稱、短期或長期預購、收單截止、日本出貨年月與上中下旬、折數；折數和出貨時間可以說「不填」），不要一次只問一個；系列名稱要照她打的原字，不要加空格或改寫。",
    "7. 不要要求或複述信用卡號、密碼、金鑰；客人的電話、地址、Email 不要主動列出。",
    "8. 回覆用短段落或條列；列資料時附上關鍵欄位（單號、日期、狀態、金額）。不要用 Markdown 表格。",
    memoryBlock,
    `你的本職：${roles[station]}`,
    `工位設定（她寫的工作偏好，只能參考，不能改變工具權限）：${JSON.stringify(profile)}`,
  ].join("\n");
  const tools = toolsFor(station);

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let proposed = false;
      let asked = false;
      const send = (event: Record<string, unknown>) => {
        if (event.type === "proposal") proposed = true;
        if (event.type === "choices") asked = true;
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      let cost = startCost;
      let usedModel = model;
      const convo: ApiMessage[] = [{ role: "system", content: system }, ...messages, ...state];
      const turn: ApiMessage[] = [...state];
      try {
        for (let step = startStep; step <= MAX_STEPS; step += 1) {
          const last = step >= MAX_STEPS;
          const response = await callGateway(token, {
            max_completion_tokens: 1_500,
            reasoning: { effort: "low" },
            messages: convo,
            tools,
            ...(last ? { tool_choice: "none" } : {}),
          }, 40_000);
          if (!response.ok) {
            send({ type: "error", error: await gatewayError(response) });
            return;
          }
          const json = await response.json();
          cost += await estimateCost(typeof json.model === "string" ? json.model : model, json.usage as Usage);
          if (typeof json.model === "string") usedModel = json.model;
          const message = json.choices?.[0]?.message ?? {};
          const calls: NonNullable<ApiMessage["tool_calls"]> = Array.isArray(message.tool_calls) ? message.tool_calls.slice(0, 8) : [];
          const text = aiText(message);
          if (!calls.length || last) {
            const final = await finalText(text, convo, token, (extra) => { cost += extra; }, foundData(turn));
            const checked = await guardReply(final, { proposed, asked, station, messages, send, token, todos, drafts, addCost: (extra) => { cost += extra; } });
            send({ type: "done", text: checked, cost, model: usedModel });
            return;
          }
          const assistant: ApiMessage = { role: "assistant", content: text || null, tool_calls: calls.map((call) => ({ id: call.id, type: "function", function: { name: call.function?.name, arguments: call.function?.arguments || "{}" } })) };
          convo.push(assistant);
          turn.push(assistant);
          const pending: { id: string; name: string; args: Record<string, unknown> }[] = [];
          for (const call of calls) {
            const toolName = call.function?.name ?? "";
            const args = parseArgs(call.function?.arguments ?? "");
            if (CLIENT_TOOLS.has(toolName)) {
              pending.push({ id: call.id, name: toolName, args });
              continue;
            }
            send({ type: "status", text: TOOL_STATUS[toolName] ?? "正在處理…" });
            const result = await runTool(toolName, args, { token, todos, send, station, wantsCollect, drafts, addCost: (extra) => { cost += extra; } });
            const toolMessage: ApiMessage = { role: "tool", tool_call_id: call.id, content: clipResult(result) };
            convo.push(toolMessage);
            turn.push(toolMessage);
          }
          // 問她選擇：按鈕已經在畫面上，這一輪到此結束（等她點，不要再多說一遍選項）
          if (asked) {
            send({ type: "done", text: "", cost, model: usedModel });
            return;
          }
          if (pending.length) {
            send({ type: "status", text: TOOL_STATUS[pending[0].name] ?? "正在處理…" });
            send({ type: "client", calls: pending, state: turn, steps: step + 1, cost });
            return;
          }
        }
      } catch (error) {
        console.error("office chat failed", error instanceof Error ? error.name : "unknown");
        send({ type: "error", error: "AI 聊天服務暫時連不上，請稍後再試。" });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}

type ToolContext = {
  token: string;
  todos: unknown[];
  send: (event: Record<string, unknown>) => void;
  addCost: (value: number) => void;
  // 糯糯上架表草稿裡的品名（批次單 id → 商品 id → 品名）：整理品名時以草稿目前的名字為準
  drafts: Record<string, Record<string, string>>;
  station: Station;
  wantsCollect: boolean;
};

/** 前端送來的上架表草稿品名：只收字串，限制批次數和件數。 */
function draftNames(value: unknown) {
  const result: Record<string, Record<string, string>> = {};
  if (!value || typeof value !== "object") return result;
  for (const [batchId, names] of Object.entries(value as Record<string, unknown>).slice(0, 10)) {
    if (!names || typeof names !== "object" || !/^[0-9a-f-]{36}$/i.test(batchId)) continue;
    result[batchId] = Object.fromEntries(Object.entries(names as Record<string, unknown>).slice(0, 200)
      .flatMap(([productId, name]) => typeof name === "string" ? [[tidy(productId, 60), name.slice(0, NAME_LIMIT)]] : []));
  }
  return result;
}

/** 糯糯：整批改品名。規則簡單的用程式算；一般說法才叫 AI。這裡只列「改前／改後」，她在畫面按確認才會真的改。 */
async function proposeRename(args: Record<string, unknown>, context: ToolContext) {
  const batchNo = Number(args.batch_no);
  if (!Number.isInteger(batchNo) || batchNo < 1) return { error: "批次號碼不對。" };
  const mode = String(args.mode);
  if (!["remove", "replace", "prefix", "suffix", "ai"].includes(mode)) return { error: "不支援這種整理方式。" };
  const find = tidy(args.find, 100);
  const text = tidy(args.text, 100);
  const instruction = tidy(args.instruction, 300);
  if ((mode === "remove" || mode === "replace") && !find) return { error: "要刪掉或換掉哪一段字？請她再說一次。" };
  if ((mode === "prefix" || mode === "suffix") && !text) return { error: "要加什麼字？請她再說一次。" };
  if (mode === "ai" && !instruction) return { error: "要怎麼整理？請她再說一次。" };
  const batch = (await listBatches(200).catch(() => [])).find((item) => item.batchNo === batchNo);
  if (!batch) return { error: `找不到批次 #${batchNo}。` };
  if (batch.status === "done") return { error: "這批已經上架，已上架的要到後台改。" };
  if (batch.status === "publishing") return { error: "這批正在上架，已上架的要到後台改。" };
  if (batch.status === "collecting") return { error: "這批還在採集，採集完才能整理品名。" };
  if (batch.publish?.items.length) return { error: "這批已經開始上架，已上架的要到後台改。" };
  const numbers = (Array.isArray(args.numbers) ? args.numbers : []).map(Number).filter((value) => Number.isInteger(value) && value > 0).slice(0, 200);
  const contains = tidy(args.contains, 100);
  const draft = context.drafts[batch.id] ?? {};
  // 目前的品名＝上架表草稿裡的；沒有草稿就用批次單上的（跟上架表預設一樣）
  const candidates = batch.products.flatMap((product, index) => {
    const from = draft[product.id] ?? (product.name || nameWithoutNotes(product.originalName));
    return inScope(index, from, { numbers, contains }) ? [{ product, no: index + 1, from }] : [];
  });
  if (!candidates.length) return { error: numbers.length || contains ? "她指定的範圍內沒有商品。" : "這批沒有商品。" };
  let results: (string | null)[];
  if (mode === "ai") {
    const out = await rewriteNames(context.token, candidates.map((item) => item.from), instruction);
    context.addCost(out.cost);
    results = out.names;
    if (results.every((item) => item === null)) return { error: "AI 暫時整理不出來，請稍後再試。" };
  } else {
    const rule: RenameRule = { mode: mode as RenameRule["mode"], find, text };
    results = candidates.map((item) => applyRule(item.from, rule));
  }
  const rows: RenameRow[] = [];
  candidates.forEach((item, index) => {
    const to = (results[index] ?? "").trim().slice(0, NAME_LIMIT);
    if (!to || to === item.from || containsCardNumber(to)) return;
    rows.push({ productId: item.product.id, no: item.no, image: item.product.coverImage || item.product.images[0] || "", from: item.from, to });
  });
  if (!rows.length) return { error: mode === "ai" ? "AI 覺得這些品名不用改。" : "沒有任何品名會變動（可能品名裡沒有那段字）。" };
  context.send({ type: "proposal", kind: "rename", batchId: batch.id, batchNo, rows });
  return { ok: true, note: `已在畫面列出 ${rows.length} 件品名的改前／改後，等她按確認（還沒改）。你只要回一兩句：「已列出 N 件改前／改後，請在視窗按『確認修改』才會真的改」，不要說已經改好。範圍內共 ${candidates.length} 件，其餘沒變動。` };
}

// 她要「抓／採集」商品：不准用讀網頁／搜尋代替採集（只拿得到第一頁、也不會建批次單）
function collectOnly(station: Station) {
  return { error: station === "strawberry"
    ? "她要採集商品：不可以讀網頁或搜尋代替。請呼叫 propose_collect（網址照她給的），或問她要不要開始採集。"
    : "她要採集商品：這是莓莓的工作，你不能代替。直接告訴她：請到莓莓的聊天框貼這個網址，莓莓會出確認卡、整頁抓下來。不要自己讀網頁或搜尋。" };
}

async function runTool(name: string, args: Record<string, unknown>, context: ToolContext): Promise<unknown> {
  switch (name) {
    case "web_search": {
      if (context.wantsCollect) return collectOnly(context.station);
      const { result, cost } = await webSearch(context.token, args.query);
      context.addCost(cost);
      return result;
    }
    case "read_webpage":
      // 採集只能走 propose_collect（確認卡 → 批次單 → 分類頁翻頁抓全部）；read_webpage 只用來回答問題
      if (context.wantsCollect) return collectOnly(context.station);
      return readWebpage(normalizeUrl(String(args.url ?? "")) ?? args.url);
    case "query_data":
      try {
        return await queryData(args);
      } catch {
        return { error: "後台資料暫時查不到。" };
      }
    case "read_todos":
      return { todos: context.todos };
    case "propose_todo": {
      const title = tidy(args.title, 120);
      if (!title) return { error: "待辦沒有標題。" };
      const priority = PRIORITIES.has(String(args.priority)) ? String(args.priority) : "normal";
      const due = /^\d{4}-\d{2}-\d{2}$/.test(String(args.due ?? "")) ? String(args.due) : "";
      const owner = OWNERS.has(String(args.owner)) ? String(args.owner) : "";
      context.send({ type: "proposal", kind: "todo", title, priority, due, owner, note: tidy(args.note, 500) });
      return { ok: true, note: "已列在畫面上等她按「新增」（還沒新增）。" };
    }
    case "propose_complete_todo": {
      const id = tidy(args.id, 64);
      const found = context.todos.find((item) => (item as { id?: unknown })?.id === id) as { title?: unknown } | undefined;
      if (!found) return { error: "白板上沒有這個 id，請先用 read_todos 查。" };
      context.send({ type: "proposal", kind: "todo-done", id, title: tidy(found.title, 120) });
      return { ok: true, note: "已列在畫面上等她按「標記完成」（還沒改）。" };
    }
    case "propose_collect": {
      const urls = [...new Set((Array.isArray(args.urls) ? args.urls : []).flatMap((url) => {
        try { return [publicImportUrl(normalizeUrl(String(url)) ?? String(url).trim()).href]; } catch { return []; }
      }))].slice(0, OFFICE_BATCH_URL_LIMIT);
      if (!urls.length) return { error: "沒有可以採集的公開網址。" };
      context.send({ type: "proposal", kind: "collect", urls });
      return { ok: true, note: `已列出 ${urls.length} 個網址等她按「開始採集」（還沒開始）。` };
    }
    case "ask_choices": {
      const question = tidy(args.question, 200);
      const options = [...new Set((Array.isArray(args.options) ? args.options : []).map((item) => tidy(item, 60)).filter(Boolean))].slice(0, 5);
      if (!question || options.length < 2) return { error: "要有問題和至少 2 個選項。" };
      context.send({ type: "choices", question, options, allowOther: args.allow_other === true });
      return { ok: true, note: "選項按鈕已經顯示在畫面上，等她點，這一輪不要再多說。" };
    }
    case "list_batch_products": {
      const batchNo = Number(args.batch_no);
      if (!Number.isInteger(batchNo) || batchNo < 1) return { error: "批次號碼不對。" };
      const batch = (await listBatches(200).catch(() => [])).find((item) => item.batchNo === batchNo);
      if (!batch) return { error: `找不到批次 #${batchNo}。` };
      const total = batch.products.length;
      const from = Math.max(1, Math.floor(Number(args.from) || 1));
      const to = Math.min(total, from + 39, Math.max(from, Math.floor(Number(args.to) || from + 39)));
      const rows = batch.products.slice(from - 1, to).map((product, index) => ({
        n: from + index, name: product.name || nameWithoutNotes(product.originalName), jpy: product.jpy, twd: product.twd, variants: product.variants?.length ?? 0,
      }));
      return { batch_no: batchNo, status: batch.status, total, from, to: rows.length ? to : from - 1, next_from: to < total ? to + 1 : null, products: rows };
    }
    case "propose_memory": {
      const text = cleanMemory(args.text);
      if (!text) return { error: "要記什麼？請她再說一次。" };
      context.send({ type: "proposal", kind: "memory", text });
      return { ok: true, note: "畫面已出現［記給我自己］［三隻都記］［不用］按鈕，等她選（還沒記）。你只要回一句「要記住嗎？請按按鈕」，不要說已經記住。" };
    }
    case "propose_forget_memory": {
      const query = tidy(args.query, 100);
      if (!query) return { error: "要忘掉什麼？請她再說一次。" };
      const found = (await findMemories(isScope(context.station) ? context.station : "shared", query).catch(() => [])).slice(0, 10);
      if (!found.length) return { error: "沒有找到相關的記憶。" };
      context.send({ type: "proposal", kind: "memory-forget", items: found.map((row) => ({ id: row.id, scope: row.scope, text: row.text })) });
      return { ok: true, note: `找到 ${found.length} 則相關記憶，已出確認卡等她按確認（還沒刪）。不要說已經忘掉。` };
    }
    case "propose_create_series": {
      try {
        const input = parseSeriesInput({
          name: args.name, preorderType: args.preorder_type, deadline: args.deadline, japanShipYear: args.ship_year,
          japanShipMonth: args.ship_month, japanShipPeriod: args.ship_period, discountRate: args.discount_rate,
        });
        if ((await listBackendSeries().catch(() => [])).some((series) => series.name === input.name)) return { error: "這個系列名稱已經存在，請她換一個名稱。" };
        context.send({ type: "proposal", kind: "series", series: input });
        return { ok: true, note: "已出確認卡等她按「建立系列」（還沒建，建好預設不啟用）。你只要回「請按確認」，不要說已經建好。" };
      } catch (error) {
        if (error instanceof SeriesInputError) return { error: `${error.message}請她補齊（選擇題用 ask_choices，一次問完）。` };
        return { error: "系列欄位檢查失敗，請稍後再試。" };
      }
    }
    case "open_publish": {
      const batchNo = Number(args.batch_no);
      if (!Number.isInteger(batchNo) || batchNo < 1) return { error: "批次號碼不對。" };
      context.send({ type: "action", name: "open_publish", batchNo });
      return { ok: true, note: "已請畫面打開這張批次單（找不到時畫面會提示）。" };
    }
    case "propose_rename_products":
      return proposeRename(args, context);
    case "open_fill_table":
      context.send({ type: "action", name: "open_fill_table" });
      return { ok: true, note: "已在畫面打開集運單確認表。" };
    default:
      return { error: "沒有這個工具。" };
  }
}

/**
 * 回覆送出前的保險：
 * - 沒呼叫 ask_choices 卻列了「1. 2. 3.」又在問她 → 程式自己變成按鈕
 * - 說「請按確認」但這一輪沒有任何確認卡 → 莓莓有網址就自己補採集確認卡，其他情況換成「還沒準備好」，不留假的「請按確認」
 */
async function guardReply(text: string, ctx: {
  proposed: boolean; asked: boolean; station: Station; messages: ApiMessage[];
  send: (event: Record<string, unknown>) => void; token: string; todos: unknown[];
  drafts: Record<string, Record<string, string>>; addCost: (value: number) => void;
}) {
  if (!ctx.asked && !ctx.proposed) {
    const choices = listToChoices(text);
    if (choices) {
      ctx.send({ type: "choices", question: choices.question, options: choices.options, allowOther: false });
      return "";
    }
  }
  if (ctx.proposed || !ASKS_CONFIRM.test(text)) return text;
  if (ctx.station === "strawberry" && /採集|抓|爬/.test(text)) {
    const url = [...ctx.messages].reverse().filter((item) => item.role === "user").flatMap((item) => findUrls(item.content ?? "")).at(0);
    if (url) {
      const out = await runTool("propose_collect", { urls: [url] }, {
        token: ctx.token, todos: ctx.todos, send: ctx.send, addCost: ctx.addCost, drafts: ctx.drafts, station: ctx.station, wantsCollect: true,
      }) as { ok?: boolean };
      if (out.ok) return "已列出採集確認卡，請按「開始採集」。";
    }
  }
  return "我還沒準備好確認按鈕，請再說一次要做什麼。";
}

// 查資料的工具：這一輪有成功查到東西，AI 才可以描述批次、狀態
const DATA_TOOLS = new Set(["query_data", "list_batch_products", "read_todos", "web_search", "read_webpage", "list_warehouse_parcels"]);

/** 這一輪有沒有成功查到資料（工具結果不是 error）。 */
function foundData(turn: ApiMessage[]) {
  const names = new Map<string, string>();
  for (const message of turn) for (const call of message.tool_calls ?? []) names.set(call.id, call.function.name);
  return turn.some((message) => message.role === "tool" && DATA_TOOLS.has(names.get(message.tool_call_id ?? "") ?? "")
    && !/^\{"error"/.test(message.content ?? ""));
}

// AI 自己不會做任何寫入（都要她按確認卡），所以「正在採集」「已新增」「批次 #16」這類話，
// 沒有查到資料時一定是編的
const FAKE_WORK = /批次\s*[#＃]\s*\d+|正在(採集|抓取?|上架|新增|寫入|填寫|建立)|(採集|上架|填寫)中|(我|幫你|馬上)(已經?|先)?開始(採集|抓|上架)|已(經)?(幫你)?(採集|抓(取|好|下來)|新增|加入白板|加到白板|上架(?!的)|寫入|送出|建立|開(了|好)(一張)?批次|標記完成|改(好|完|成)|修改(好|完)|更名|刪(掉|除)了|換(好|成)了|記(住|好|下來)了?|忘(掉|記)了|建(好|立好|立了))|進度會自動|(已經?|剛才)抓過\s*\d+\s*頁|已經?交給(了)?糯糯/;

async function askAgain(convo: ApiMessage[], token: string, addCost: (value: number) => void, hint: string) {
  try {
    const response = await callGateway(token, {
      max_completion_tokens: 1_000,
      reasoning: { effort: "low" },
      messages: [...convo, { role: "user", content: `（系統提示：${hint}）` }],
    }, 30_000);
    if (!response.ok) return "";
    const json = await response.json();
    addCost(await estimateCost(typeof json.model === "string" ? json.model : officeModel(), json.usage as Usage));
    return aiText(json.choices?.[0]?.message).trim();
  } catch {
    return "";
  }
}

/**
 * 最後的文字：轉繁體、遮卡號。
 * - 模型回空白：再要一次，還是空就給固定的說明，絕不回空白。
 * - 沒查到資料卻說「正在採集／已新增／批次 #數字」：重問一次，還是這樣就換成固定說明。
 */
async function finalText(text: string, convo: ApiMessage[], token: string, addCost: (value: number) => void, hasData: boolean) {
  let out = text.trim();
  if (!out) out = await askAgain(convo, token, addCost, "請直接用文字回覆她剛才的問題，根據上面已經查到的資料整理；資料不夠就說明缺什麼並問她。");
  if (!out) out = "我這次沒整理出回覆（AI 回了空白）。可以換個說法再問我一次，或告訴我要查哪一種資料嗎？";
  if (!hasData && FAKE_WORK.test(out)) {
    const retry = await askAgain([...convo, { role: "assistant", content: out }], token, addCost,
      "你這一輪沒有執行任何動作，也沒有查到資料，剛才的回覆說了沒發生的事。不可以說正在採集、已新增、已上架、已完成，也不可以提批次編號。請重新回覆：只說明你能怎麼幫忙；要做的事需要她按畫面上的確認卡才會開始。");
    out = retry && !FAKE_WORK.test(retry) ? retry
      : "這件事我還沒有做。要採集請直接把網址貼給我，我會出「開始採集」確認卡；其他要新增或修改的事，也會先出確認卡讓你按了才做。";
  }
  return redactCardNumbers(plainText(out)).slice(0, 6_000);
}

/**
 * 聊天泡泡顯示純文字：把模型常用的 Markdown 記號整理掉（粗體、標題、表格線、引用），
 * 條列改成「・」。OpenCC 會把「台」轉成「臺」，改回她習慣的「台」。
 */
function plainText(text: string) {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1").replace(/`([^`\n]+)`/g, "$1")
    .replace(/^#{1,6}\s+/gm, "").replace(/^>\s?/gm, "")
    .replace(/^[ \t]*[-*•][ \t]+/gm, "・").replace(/^[ \t]*\|?[ \t]*:?-{3,}.*$/gm, "").replace(/^-{3,}\s*$/gm, "")
    .replace(/^\|(.+)\|\s*$/gm, (_, row: string) => row.split("|").map((cell) => cell.trim()).filter(Boolean).join("｜"))
    .replace(/臺/g, "台")
    .replace(/\n{3,}/g, "\n\n").trim();
}

async function gatewayError(response: Response) {
  if (response.status === 401) return "AI 聊天服務的 Vercel 授權尚未開通。";
  if (response.status === 402) return "AI 免費額度用完了（Vercel AI Gateway 沒有餘額）。要繼續用請到 Vercel 後台決定是否加值。";
  if (response.status === 403) {
    const reason = await response.text().catch(() => "");
    if (/payment method|credit card|billing verification/i.test(reason)) return "Vercel AI Gateway 要求先在帳號內驗證付款方式。";
    return "Vercel 帳號目前無法使用辦公室設定的 AI 模型。";
  }
  if (response.status === 404 || response.status === 400) return `辦公室設定的 AI 模型（${officeModel()}）目前不能用，請檢查 OFFICE_CHAT_MODEL。`;
  if (response.status === 429) return "免費額度每個模型每分鐘只能問幾次，三個模型都在冷卻中，請等一分鐘再問。";
  return "AI 聊天服務暫時回應失敗。";
}
