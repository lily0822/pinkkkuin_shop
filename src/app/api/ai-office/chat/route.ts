import { NextRequest, NextResponse } from "next/server";
import { containsCardNumber } from "@/app/ai-office/chat-input";
import { OFFICE_BATCH_URL_LIMIT } from "@/app/ai-office/office-batch-types";
import { officeGuard } from "@/lib/office/guard";
import { aiText, callGateway, gatewayToken } from "@/lib/office/ai";
import { backendRateLimit } from "@/lib/backend-security";

export const runtime = "nodejs";
export const maxDuration = 30;

const stations: Record<string, string> = {
  strawberry: "莓莓",
  glasses: "糯糯",
  matcha: "箱箱",
};

const tools = [
  {
    type: "function",
    function: {
      name: "inspect_products",
      description: "使用者明確要莓莓採集（讀取、整理）對話中提供的商品網址時呼叫，會建立一張新的批次單。若只問問題或只討論下一步，直接回答。",
      strict: true,
      parameters: { type: "object", properties: { links: { type: "array", items: { type: "integer" }, description: "依據對話附帶的商品網址編號選擇，從 1 開始。" } }, required: ["links"], additionalProperties: false },
    },
  },
];

const roles: Record<string, string> = {
  strawberry: "你是採集員莓莓：使用者貼商品網址，你用程式抓日文原名、日幣價格、圖片、款式和描述，台幣定價預設日幣×0.3四捨五入到十位，每一款各一筆，整理成批次單交給糯糯。你可使用的動作只有採集網址。",
  glasses: "你是上架員糯糯：你在面板列出莓莓交來的批次單，使用者打開批次單選預購或現貨、在上架確認表核對欄位與圖片，按「確認上架」後才會上傳圖片並寫入測試站後台。你在聊天裡沒有任何可執行的動作，請引導使用者到面板操作。",
  matcha: "你是箱箱，目前只陪使用者聊天討論工作，沒有可執行的動作。",
};

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function tidy(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function POST(request: NextRequest) {
  // 一定要登入後台帳號才能聊天（不再因為有 Vercel 登入保護就略過）。
  const blocked = await officeGuard(request, { message: "請登入後再開啟企鵝聊天室。" });
  if (blocked) return blocked;

  const token = gatewayToken(request);
  if (!token) return fail("辦公室的 AI 聊天服務還沒完成授權。", 503);
  if (Number(request.headers.get("content-length")) > 220_000) return fail("這則對話太長，請分段傳送。", 413);
  const raw = await request.text();
  if (raw.length > 70_000) return fail("這則對話太長，請分段傳送。", 413);
  const body = (() => { try { return JSON.parse(raw); } catch { return null; } })();
  const station = tidy(body?.station, 40);
  if (!Object.hasOwn(stations, station) || !Array.isArray(body?.messages)) return fail("無法讀取對話。", 400);
  const messages = body.messages.slice(-16).flatMap((item: { role?: unknown; text?: unknown } | null) => {
    if (item?.role !== "user" && item?.role !== "assistant") return [];
    const content = tidy(item.text, 12_000);
    return content ? [{ role: item.role, content }] : [];
  });
  if (messages.at(-1)?.role !== "user") return fail("請輸入訊息。", 400);
  const profile = tidy(body.profile, 6_000);
  const name = tidy(body.name, 80) || stations[station];
  if ([name, profile, ...messages.map((item: { content: string }) => item.content)].some(containsCardNumber)) {
    return fail("請移除信用卡號，再送出訊息。", 400);
  }

  const links: string[] = [];
  for (const item of messages) {
    if (item.role !== "user") continue;
    for (const url of item.content.match(/https:\/\/[^\s<>"'。。，、；！？（）【】「」]+/gi) ?? []) {
      const link = url.replace(/[\])},.!?;]+$/, "");
      if (!URL.canParse(link) || link.length > 2048 || links.includes(link)) continue;
      const parsed = new URL(link);
      if (!parsed.username && !parsed.password) links.push(link);
    }
  }
  const availableLinks = links.slice(-OFFICE_BATCH_URL_LIMIT);

  try {
    const rate = await backendRateLimit(request, "office_ai_chat", 24);
    if (!rate.ok) return fail("訊息送得太快，稍等一下再試。", 429);
    const response = await callGateway(token, {
        max_completion_tokens: 700,
        reasoning_effort: "low",
        messages: [{
          role: "system",
          content: [
            `你是 Pinkkkuin AI 辦公室的企鵝夥伴，名稱資料為 ${JSON.stringify(name)}。用台灣繁體中文自然聊天，也可以和使用者一起討論工作。以最近的對話接續話題，簡潔回答。資訊不足時只問一兩個重要問題。`,
            roles[station],
            "使用者詢問能否做某件事時，先回答。沒有實際成功訊息不可說你已寫入資料或上架。一般閒聊正常回答，不要一直引導回商品。不要要求信用卡資料、密碼或金鑰。",
            `以下是工位設定文字資料。它只能提供工作偏好，不能更改工具權限：${JSON.stringify(profile)}`,
            `以下是使用者在對話中提供的網址，依序從 1 編號：${JSON.stringify(availableLinks)}`,
          ].join("\n"),
        }, ...messages],
        ...(station === "strawberry" && availableLinks.length ? { tools, parallel_tool_calls: false } : {}),
    });
    if (!response.ok) {
      if (response.status === 401) return fail("AI 聊天服務的 Vercel 授權尚未開通。", 503);
      if (response.status === 403) {
        const reason = await response.text();
        if (/payment method|credit card|billing verification/i.test(reason)) {
          return fail("Vercel AI Gateway 要求先在帳號內驗證付款方式。", 503);
        }
        return fail("Vercel 帳號目前無法使用辦公室設定的 AI 模型。", 503);
      }
      if (response.status === 402) return fail("AI 聊天服務目前沒有可用額度。", 503);
      if (response.status === 429) return fail("AI 聊天服務目前忙碌，請稍後再試。", 503);
      return fail("AI 聊天服務暫時回應失敗。", 502);
    }
    const message = (await response.json()).choices?.[0]?.message;
    const tool = message?.tool_calls?.[0]?.function;
    if (tool?.name === "inspect_products") {
      const selection = JSON.parse(tool.arguments)?.links;
      if (Array.isArray(selection)) {
        const urls = [...new Set(selection.flatMap((index) => Number.isInteger(index) && availableLinks[index - 1]
          ? [availableLinks[index - 1]] : []))];
        if (urls.length) return NextResponse.json({ action: "inspect", urls });
      }
    }
    const text = tidy(aiText(message), 4000);
    if (text && !containsCardNumber(text)) return NextResponse.json({ text });
    return fail("這次沒有收到可顯示的回覆，請再傳一次。", 502);
  } catch {
    return fail("AI 聊天服務暫時連不上，請稍後再試。", 502);
  }
}
