import "server-only";

import type { NextRequest } from "next/server";
import { toTraditional } from "./to-traditional";

// AI 辦公室的 Vercel AI Gateway 呼叫（聊天、翻譯品名共用）。
// 規格：AI 只用在翻譯品名和聊天；抓資料、算價格、拆款式都用程式做。

export function gatewayToken(request: NextRequest) {
  const deployedToken = process.env.VERCEL === "1" ? request.headers.get("x-vercel-oidc-token") : null;
  return process.env.AI_GATEWAY_API_KEY?.trim() || deployedToken || process.env.VERCEL_OIDC_TOKEN?.trim() || "";
}

// 預設 alibaba/qwen3.5-flash：AI Gateway 免費額度可以用、會用工具、中文好，
// 每百萬 token 輸入 $0.10／輸出 $0.40。（Claude、GPT-6 這類要先加值才能用。）
// 要換模型時設 OFFICE_CHAT_MODEL，不用改程式。
export const DEFAULT_OFFICE_MODEL = "alibaba/qwen3.5-flash";
// 免費額度每個模型每分鐘只能呼叫 5 次：被限流（429）就換下一個備用模型，不在原地重試
// （重試會讓那個模型的一分鐘重新計算）。可以用 OFFICE_CHAT_FALLBACK_MODELS（逗號分隔）改。
const DEFAULT_FALLBACK_MODELS = ["google/gemini-2.5-flash-lite", "alibaba/qwen3.7-flash"];

export function officeModel() {
  return process.env.OFFICE_CHAT_MODEL?.trim() || DEFAULT_OFFICE_MODEL;
}

function modelChain() {
  const fallbacks = process.env.OFFICE_CHAT_FALLBACK_MODELS?.split(",").map((item) => item.trim()).filter(Boolean) ?? DEFAULT_FALLBACK_MODELS;
  return [...new Set([officeModel(), ...fallbacks])];
}

// 哪個模型被限流到什麼時候（同一台伺服器記得，避開正在冷卻的模型）
const coolingUntil = new Map<string, number>();

type Price = { input: number; output: number; cacheRead: number; search: number };
let priceCache: { at: number; prices: Map<string, Price> } | null = null;

/** AI Gateway 公開的價目表（不用金鑰），一小時抓一次；用來算每題大約花多少。 */
export async function modelPrices() {
  if (priceCache && Date.now() - priceCache.at < 3_600_000) return priceCache.prices;
  const prices = new Map<string, Price>();
  try {
    const response = await fetch("https://ai-gateway.vercel.sh/v1/models", { signal: AbortSignal.timeout(6_000) });
    const list = (await response.json())?.data;
    for (const model of Array.isArray(list) ? list : []) {
      const pricing = model?.pricing ?? {};
      prices.set(String(model?.id), {
        input: Number(pricing.input) || 0,
        output: Number(pricing.output) || 0,
        cacheRead: Number(pricing.input_cache_read) || Number(pricing.input) || 0,
        // web_search 是每 1000 次的美元
        search: (Number(pricing.web_search) || 0) / 1000,
      });
    }
    priceCache = { at: Date.now(), prices };
  } catch {
    // 價目表抓不到不影響聊天，只是算不出費用
  }
  return prices;
}

export type Usage = { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };

/** 依 token 數估這一次呼叫的美元費用（估算，實際以 Vercel 後台為準）。 */
export async function estimateCost(model: string, usage: Usage | undefined, searches = 0) {
  const price = (await modelPrices()).get(model);
  if (!price || !usage) return 0;
  const cached = usage.prompt_tokens_details?.cached_tokens ?? 0;
  const fresh = Math.max(0, (usage.prompt_tokens ?? 0) - cached);
  return fresh * price.input + cached * price.cacheRead + (usage.completion_tokens ?? 0) * price.output + searches * price.search;
}

function post(token: string, body: Record<string, unknown>, timeout: number) {
  return fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(timeout),
    body: JSON.stringify({ store: false, ...body }),
  });
}

/**
 * 呼叫 AI Gateway。body 有指定 model（例如搜尋用的 perplexity/sonar）就只用那個；
 * 沒指定就照「主要模型 → 備用模型」的順序，被限流（429）時換下一個。
 * 回應 JSON 的 model 欄位是實際用到的模型。
 */
export async function callGateway(token: string, body: Record<string, unknown>, timeout = 24_000) {
  if (typeof body.model === "string") return post(token, body, timeout);
  const now = Date.now();
  const chain = modelChain();
  const ready = chain.filter((model) => (coolingUntil.get(model) ?? 0) <= now);
  let last: Response | null = null;
  for (const model of ready.length ? ready : chain) {
    const response = await post(token, { ...body, model }, timeout);
    if (response.status !== 429) return response;
    const wait = Number(response.headers.get("retry-after")) || 60;
    coolingUntil.set(model, Date.now() + wait * 1000);
    last = response;
  }
  return last as Response;
}

/**
 * 讀 AI 回覆的文字。所有 AI 產生、會顯示給使用者或寫進後台的文字都要從這裡拿：
 * 先轉成台灣繁體（模型有時會回簡體），不要直接讀 choices[0].message.content。
 */
export function aiText(message: { content?: unknown } | null | undefined) {
  return toTraditional(typeof message?.content === "string" ? message.content : "");
}

const glossary = [
  "ちいかわ→吉伊卡哇", "ハチワレ→小八", "（吉伊卡哇角色的）うさぎ→兔兔", "モモンガ→小桃", "くりまんじゅう→栗子饅頭", "ラッコ→海獺",
  "シーサー→獅薩", "ナガノ→Nagano", "自分ツッコミくま→自嘲熊",
  "ハローキティ→Hello Kitty", "マイメロディ→美樂蒂", "クロミ→酷洛米", "シナモロール→大耳狗", "ポムポムプリン→布丁狗",
  "ポチャッコ→帕恰狗", "リトルツインスターズ→雙子星", "けろけろけろっぴ→大眼蛙", "バッドばつ丸→酷企鵝", "タキシードサム→山姆企鵝",
  "ハンギョドン→人魚漢頓", "こぎみゅん→小麥粉", "ぐでたま→蛋黃哥", "サンリオキャラクターズ→三麗鷗明星",
  "ミッキー→米奇", "ミニー→米妮", "ドナルド→唐老鴨", "デイジー→黛西", "プーさん→小熊維尼", "スティッチ→史迪奇",
  "ぬいぐるみ→娃娃", "マスコット→吊飾", "キーホルダー→鑰匙圈", "アクリルスタンド→壓克力立牌", "缶バッジ→徽章",
  "トレーディング→盲抽", "（全N種）→（全N款）",
];

// 一次送一整批品名，只打一次 AI（超過 40 個才分段）。withSeries 時第一段
// 順便請 AI 依這批品名想一個預購系列名稱（糯糯問系列名稱時當預設值）。
// AI 額度用完或失敗時品名回傳 null（保留日文、畫面標黃色）、系列名回傳
// 空字串，其他功能照常。
/** AI 回的 JSON 有時把字串寫成「…」（沒有引號），先修成正常的 JSON 字串再讀。 */
function parseLooseJson(content: string) {
  const body = content.slice(content.indexOf("{"), content.lastIndexOf("}") + 1);
  try {
    return JSON.parse(body);
  } catch {
    return JSON.parse(body.replace(/([:,[]\s*)「([^」"]*)」/g, (_, lead: string, value: string) => `${lead}${JSON.stringify(value)}`));
  }
}

async function translateChunk(token: string, chunk: string[], askSeries: boolean) {
  const response = await callGateway(token, {
    max_completion_tokens: 3000,
    reasoning_effort: "low",
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content: [
          "你是日本周邊商品的翻譯。把每個日文商品名翻成台灣繁體中文商品名，簡潔自然，保留角色名、尺寸、「（全N款）」這類資訊。",
          `常用譯名：${glossary.join("、")}。`,
          askSeries
            ? "另外依這批商品想一個台灣繁體中文的預購系列名稱（例如「三麗鷗冬日天使設計系列」），不超過 30 字，不可以有「｜」。只輸出 JSON 物件：{\"series\":\"系列名稱\",\"names\":[\"翻好的品名\",…]}，每個值都要用英文雙引號，names 的順序、數量和輸入完全一樣，不要任何說明。"
            : "只輸出 JSON 物件：{\"names\":[\"翻好的品名\",…]}，每個值都要用英文雙引號，順序、數量和輸入完全一樣，不要任何說明。",
        ].join("\n"),
      },
      { role: "user", content: JSON.stringify(chunk) },
    ],
  }, 40_000);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  // 品名和系列名稱都在這段文字裡，讀出來就先轉成台灣繁體
  const parsed = parseLooseJson(aiText((await response.json()).choices?.[0]?.message)) as { series?: unknown; names?: unknown };
  if (!Array.isArray(parsed.names) || parsed.names.length !== chunk.length) throw new Error("數量不符");
  return {
    names: parsed.names.map((item) => typeof item === "string" && item.trim() ? item.trim().slice(0, 200) : null),
    series: typeof parsed.series === "string" ? parsed.series.replace(/｜/g, " ").trim().slice(0, 60) : "",
  };
}

export async function translateBatch(token: string, names: string[], withSeries = false): Promise<{ names: (string | null)[]; seriesName: string }> {
  const fallback = { names: names.map(() => null), seriesName: "" };
  if (!token || !names.length) return fallback;
  const results: (string | null)[] = [];
  let seriesName = "";
  for (let start = 0; start < names.length; start += 40) {
    const chunk = names.slice(start, start + 40);
    const askSeries = withSeries && start === 0;
    let done: Awaited<ReturnType<typeof translateChunk>> | null = null;
    // 失敗（格式不對、被限流）再試一次；還是失敗，這一段之後都保留日文
    for (let attempt = 0; attempt < 2 && !done; attempt += 1) {
      try {
        done = await translateChunk(token, chunk, askSeries);
      } catch (error) {
        console.error("office translate failed", error instanceof Error ? error.message.slice(0, 160) : "unknown");
      }
    }
    if (!done) return { names: [...results, ...names.slice(start).map(() => null)], seriesName };
    results.push(...done.names);
    if (askSeries) seriesName = done.series;
  }
  return { names: results, seriesName };
}

export async function translateProductNames(token: string, names: string[]) {
  return (await translateBatch(token, names)).names;
}

/**
 * 糯糯「品名批次整理」的一般說法（縮短、拿掉尺寸…）：AI 依她的話改每個品名。
 * 回傳的陣列和輸入一樣長；不需要改的原樣回傳；失敗的那一件是 null。
 */
export async function rewriteNames(token: string, names: string[], instruction: string): Promise<{ names: (string | null)[]; cost: number }> {
  const out: (string | null)[] = [];
  let cost = 0;
  for (let start = 0; start < names.length; start += 40) {
    const chunk = names.slice(start, start + 40);
    let done: (string | null)[] | null = null;
    for (let attempt = 0; attempt < 2 && !done; attempt += 1) {
      try {
        const response = await callGateway(token, {
          max_completion_tokens: 3000,
          reasoning_effort: "low",
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content: [
                "你是商品品名整理員。依「指示」改下面每個商品品名。",
                "只改指示要改的部分，其他字完全不動；不需要改的品名一字不改原樣回傳；不要自己加新資訊；日文原文保留，其餘用台灣繁體中文。",
                "只輸出 JSON 物件：{\"names\":[\"改好的品名\",…]}，每個值都要用英文雙引號，順序、數量和輸入的 names 完全一樣，不要任何說明。",
              ].join("\n"),
            },
            { role: "user", content: JSON.stringify({ instruction: instruction.slice(0, 300), names: chunk }) },
          ],
        }, 40_000);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const json = await response.json();
        cost += await estimateCost(typeof json.model === "string" ? json.model : DEFAULT_OFFICE_MODEL, json.usage as Usage);
        const parsed = parseLooseJson(aiText(json.choices?.[0]?.message)) as { names?: unknown };
        if (!Array.isArray(parsed.names) || parsed.names.length !== chunk.length) throw new Error("數量不符");
        done = parsed.names.map((item) => typeof item === "string" && item.trim() ? item.trim().slice(0, 200) : null);
      } catch { /* 再試一次 */ }
    }
    out.push(...(done ?? chunk.map(() => null)));
  }
  return { names: out, cost };
}
