"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ProductDraftTool, WorkSettings } from "./work-tools";
import { getJobs } from "./office-jobs-client";
import StrawberryCollect from "./strawberry-collect";
import { createCollect, runCollect, startCollect } from "./strawberry-runner";
import { askBeforeNewWork, askChoice, getWork, isStopWords, requestStop, scheduleWork } from "./office-work";
import GlassesPublish, { GlassesWizard } from "./glasses-publish";
import { listenChat, postToChat, type ChatPost } from "./office-chat-bus";
import MatchaFill, { type MatchaFillHandle } from "./matcha-fill";
import { findUrls } from "@/lib/office/urls";
import OrdersSummary, { summaryRequest, type OrdersSummaryHandle } from "./orders-summary";
import { detectSource, withoutBarcodes } from "./matcha-parsers";
import { batchLabel, OFFICE_BATCH_URL_LIMIT } from "./office-batch-types";
import { containsCardNumber } from "./chat-input";
import RenameDialog from "./rename-dialog";
import type { RenameRow } from "@/lib/office/rename-products";
import { refreshLogin } from "./matcha-fill-runner";
import { batchAction, useOfficeBatches } from "./office-batches-client";
import { addTodo, completeTodo, OWNER_LABELS, PRIORITY_LABELS, todosForAi, type TodoOwner, type TodoPriority } from "./todo-store";
import { resumeOfficeTask, taskLabels, type OfficeTask, type OfficeTaskRequest } from "./office-tasks";
import type { ProductDraft, WorkProfile } from "./work-profile";
import {
  connectionStatus, learnFromReply, missingFields, newSkill, practiceInput,
  runSkill, skillFields, type OfficeSkill,
} from "./skill-learning";

type Teaching = { draft: OfficeSkill; original?: OfficeSkill; review: boolean };
// 聊天紀錄只有這一條：使用者打的字、企鵝的回覆、糯糯的設定卡、批次單通知、上架結果
// 都是其中一筆，照發生時間（at）接在最後面，一起存進 sessionStorage。
// 企鵝提議、要她按確認才做的事（新增待辦、標記完成、開始採集）
type Proposal =
  | { kind: "todo"; title: string; priority: TodoPriority; due: string; owner: TodoOwner; note: string }
  | { kind: "todo-done"; id: string; title: string }
  | { kind: "collect"; urls: string[]; pid?: string; counting?: boolean; previews?: CollectPreview[] }
  | { kind: "rename"; batchId: string; batchNo: number; rows: RenameRow[] }
  | { kind: "memory"; text: string }
  | { kind: "memory-forget"; items: { id: string; scope: string; text: string }[] }
  | { kind: "series"; series: SeriesDraft };
// 糯糯「新建系列」確認卡上的欄位（跟 /api/ai-office/series 收的一樣）
type SeriesDraft = {
  name: string; preorderType: "short_term" | "long_term"; deadline: string;
  japanShipYear: number | null; japanShipMonth: number | null; japanShipPeriod: "early" | "mid" | "late" | null; discountRate: number | null;
};
const PERIOD_LABELS = { early: "上旬", mid: "中旬", late: "下旬" } as const;
// 採集前先數件數：分類頁共幾件、這批從第幾件起抓幾件（不是分類頁就只有 url）
type CollectPreview = { url: string; total?: number; take?: number; from?: number; capped?: boolean };
type Message = {
  // 資料庫裡這則訊息的編號（重送、更新同一則靠它）
  cid?: string;
  role: "user" | "assistant"; text: string; draft?: ProductDraft; taskId?: string;
  at?: number; kind?: "wizard" | "fill" | "proposal"; batchId?: string;
  proposal?: Proposal; decided?: "done" | "cancelled";
  // 企鵝問她選擇：泡泡下方的選項按鈕；picked＝她點了哪個（點過就全部變灰）
  choices?: { options: string[]; allowOther: boolean; picked?: string };
};
type StreamEvent =
  | { type: "status"; text: string }
  | ({ type: "proposal" } & Proposal)
  | { type: "choices"; question: string; options: string[]; allowOther: boolean }
  | { type: "action"; name: "open_publish"; batchNo: number }
  | { type: "action"; name: "open_fill_table" }
  | { type: "client"; calls: { id: string; name: string; args: Record<string, unknown> }[]; state: unknown[]; steps: number; cost: number }
  | { type: "done"; text: string; cost: number; model: string }
  | { type: "error"; error: string };
type ChatSession = { messages: Message[]; teaching?: Teaching; pendingSkill?: string; tasks?: OfficeTask[] };

const initialSession: ChatSession = { messages: [] };

function reply(text: string): Message { return { role: "assistant", text }; }

const AVATAR_LABELS: Record<string, string> = { strawberry: "莓莓", glasses: "糯糯", matcha: "箱箱" };

/** 訊息下面的小字時間：今天 15:18，其他天 12/17 15:18。 */
function stamp(at?: number) {
  if (!at) return "";
  const date = new Date(at);
  const time = date.toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit", hour12: false });
  return date.toDateString() === new Date().toDateString() ? time : `${date.getMonth() + 1}/${date.getDate()} ${time}`;
}

/** 幫新訊息蓋上時間（放在元件外面：只在事件裡呼叫）。 */
function stampNow(messages: Message[]) {
  const at = Date.now();
  return messages.map((message) => ({ at, cid: crypto.randomUUID(), ...message }));
}

// ---------- 聊天紀錄存資料庫（office_chat_messages） ----------

type ServerMessage = { id: number; cid: string; role: "user" | "assistant"; text: string; data: Record<string, unknown>; createdAt: string };

/** 要存資料庫的樣子：文字＋卡片資料（確認卡、選項、決定結果）。 */
function toRow(message: Message) {
  const { cid, role, text, ...rest } = message;
  return { cid, role, text, data: rest };
}

function fromRow(row: ServerMessage): Message {
  const data = row.data as Partial<Message>;
  return { ...data, cid: row.cid, role: row.role, text: row.text, at: data.at ?? (Date.parse(row.createdAt) || undefined) };
}

async function fetchChat(station: string, after = 0) {
  try {
    const response = await fetch(`/api/ai-office/chat-history?station=${station}${after ? `&after=${after}` : ""}`, { cache: "no-store" });
    const reply = await response.json().catch(() => null) as { ok: boolean; messages?: ServerMessage[] } | null;
    return response.ok && reply?.ok ? reply.messages ?? [] : null;
  } catch {
    return null;
  }
}

/** 讀串流回應：一行一個 JSON。 */
async function* readEvents(response: Response): AsyncGenerator<StreamEvent> {
  const reader = response.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split("\n");
    buffer = done ? "" : lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      try { yield JSON.parse(line) as StreamEvent; } catch {}
    }
    if (done) return;
  }
}

/** 箱箱：請辦公室的雲端機器人讀好購運「我的包裹」，結果交回給 AI。 */
async function runClientTool(name: string) {
  if (name !== "list_warehouse_parcels") return JSON.stringify({ error: "畫面沒有這個工具。" });
  try {
    const response = await fetch("/api/ai-office/matcha", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "parcels" }), signal: AbortSignal.timeout(65_000),
    });
    if (response.status === 404) return JSON.stringify({ error: "讀好購運只在辦公室網站（pinkkkuin-office.vercel.app）可以用。" });
    const result = await response.json().catch(() => null);
    if (result?.expired) refreshLogin();
    if (!response.ok || !result?.ok) return JSON.stringify({ error: result?.error || "好購運這次沒有讀成功。" });
    return JSON.stringify(result.parcels).slice(0, 13_000);
  } catch {
    return JSON.stringify({ error: "好購運太久沒有回應，請稍後再試。" });
  }
}

function CollectSummary({ proposal }: { proposal: Extract<Proposal, { kind: "collect" }> }) {
  const previews = new Map((proposal.previews ?? []).map((item) => [item.url, item]));
  const counted = (proposal.previews ?? []).filter((item) => typeof item.total === "number");
  const take = counted.reduce((sum, item) => sum + (item.take ?? 0), 0);
  const others = proposal.urls.length - counted.length;
  return (
    <>
      <p className="office-proposal-title">開始採集 {proposal.urls.length} 個網址{proposal.counting ? "（正在數件數…）"
        : counted.length ? `，預估 ${take + others} 件${others ? "以上" : ""}` : ""}</p>
      <ul>{proposal.urls.map((url) => {
        const item = previews.get(url);
        const over = item?.total !== undefined && item.take !== undefined && (item.from ?? 1) - 1 + item.take < item.total;
        return <li key={url}>
          {url}
          {item?.total !== undefined && <strong className="office-proposal-count">
            {(item.from ?? 1) > 1 ? `分類頁共 ${item.total} 件${item.capped ? "以上" : ""}，這批抓第 ${item.from}～${(item.from ?? 1) + (item.take ?? 0) - 1} 件` : `分類頁共 ${item.total} 件${item.capped ? "以上" : ""}`}
            {over ? `（一批最多 80 件，先抓 ${item.take} 件，剩下的抓完會問你要不要再開一批）` : ""}
          </strong>}
        </li>;
      })}</ul>
    </>
  );
}

/** 糯糯上架表草稿裡的品名（瀏覽器暫存）：整理品名時以她在表格上改過的名字為準。 */
function draftNamesFor(batches: { id: string; status: string }[]) {
  const result: Record<string, Record<string, string>> = {};
  for (const batch of batches.filter((item) => item.status === "ready" || item.status === "failed").slice(0, 10)) {
    try {
      const saved = JSON.parse(localStorage.getItem(`pinkkkuin_office_publish_form_v2_${batch.id}`) || "null") as { items?: Record<string, { name?: unknown }> } | null;
      const names = Object.entries(saved?.items ?? {}).flatMap(([productId, item]) => typeof item?.name === "string" ? [[productId, item.name]] : []);
      if (names.length) result[batch.id] = Object.fromEntries(names);
    } catch { /* 讀不到就用批次單上的品名 */ }
  }
  return result;
}

/** 打伺服器 API；成功回 null，失敗回要顯示的原因。 */
async function callApi(url: string, body: Record<string, unknown>) {
  try {
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => null) as { ok?: boolean; error?: string } | null;
    return response.ok && result?.ok ? null : result?.error || "沒有成功，請稍後再試。";
  } catch {
    return "連不上辦公室伺服器，請稍後再試。";
  }
}

function ProposalCard({ proposal, decided, onDecide }: { proposal: Proposal; decided?: Message["decided"]; onDecide: (ok: boolean, option?: string) => void }) {
  const [label, cancel] = proposal.kind === "todo" ? ["新增到白板", "不用了"]
    : proposal.kind === "todo-done" ? ["標記完成", "不用了"] : proposal.kind === "rename" ? ["檢視並確認", "不用了"]
      : proposal.kind === "memory-forget" ? ["確認忘掉", "不用了"] : proposal.kind === "series" ? ["建立系列", "不用了"] : ["開始採集", "不用了"];
  return (
    <div className="office-proposal">
      {proposal.kind === "todo" && <dl>
        <dt>事項</dt><dd>{proposal.title}</dd>
        <dt>緊急</dt><dd>{PRIORITY_LABELS[proposal.priority] ?? PRIORITY_LABELS.normal}</dd>
        {proposal.due && <><dt>截止</dt><dd>{proposal.due}</dd></>}
        {proposal.owner && <><dt>負責</dt><dd>{OWNER_LABELS[proposal.owner as Exclude<TodoOwner, "">]}</dd></>}
        {proposal.note && <><dt>備註</dt><dd>{proposal.note}</dd></>}
      </dl>}
      {proposal.kind === "todo-done" && <p>把「{proposal.title}」標記完成</p>}
      {proposal.kind === "collect" && <CollectSummary proposal={proposal} />}
      {proposal.kind === "rename" && <>
        <p className="office-proposal-title">批次 #{proposal.batchNo} 品名整理，共 {proposal.rows.length} 件會變動</p>
        <ul>{proposal.rows.slice(0, 3).map((row) => <li key={row.productId}>{row.from} → {row.to}</li>)}{proposal.rows.length > 3 && <li>…還有 {proposal.rows.length - 3} 件</li>}</ul>
      </>}
      {proposal.kind === "memory" && <p className="office-proposal-title">要記住嗎？「{proposal.text}」</p>}
      {proposal.kind === "memory-forget" && <>
        <p className="office-proposal-title">要忘掉這 {proposal.items.length} 則記憶嗎？</p>
        <ul>{proposal.items.map((item) => <li key={item.id}>{item.scope === "shared" ? "[共用] " : ""}{item.text}</li>)}</ul>
      </>}
      {proposal.kind === "series" && <dl>
        <dt>新系列</dt><dd>{proposal.series.name}</dd>
        <dt>預購類型</dt><dd>{proposal.series.preorderType === "long_term" ? "長期預購" : "短期預購"}</dd>
        <dt>收單截止</dt><dd>{proposal.series.deadline.replace("T", " ")}</dd>
        <dt>日本出貨</dt><dd>{proposal.series.japanShipYear ? `${proposal.series.japanShipYear} 年${proposal.series.japanShipMonth ? ` ${proposal.series.japanShipMonth} 月` : ""}${proposal.series.japanShipPeriod ? PERIOD_LABELS[proposal.series.japanShipPeriod] : ""}` : "未填"}</dd>
        <dt>折數</dt><dd>{proposal.series.discountRate ? `${proposal.series.discountRate}（×${(proposal.series.discountRate / 100).toFixed(2).replace(/0$/, "")}）` : "未填"}</dd>
        <dt>狀態</dt><dd>建好預設「不啟用」，到後台打開才會上線</dd>
      </dl>}
      {decided ? <p className="office-proposal-state">{decided === "done" ? "✓ 已完成" : "已取消"}</p> : proposal.kind === "memory" ? (
        <div className="office-proposal-buttons">
          <button type="button" className="is-primary" onClick={() => onDecide(true, "self")}>記給我自己</button>
          <button type="button" className="is-primary" onClick={() => onDecide(true, "shared")}>三隻都記</button>
          <button type="button" onClick={() => onDecide(false)}>不用</button>
        </div>
      ) : (
        <div className="office-proposal-buttons">
          <button type="button" className="is-primary" onClick={() => onDecide(true)}>{label}</button>
          <button type="button" onClick={() => onDecide(false)}>{cancel}</button>
        </div>
      )}
    </div>
  );
}

// 離最底下這麼近，就當作使用者在看最新訊息，有新訊息時自動捲下去
const NEAR_BOTTOM_PX = 48;


function nextQuestion(skill: OfficeSkill) {
  const missing = missingFields(skill);
  if (missing.length === 0) return "我已整理成技能草稿。你可以修改內容、補充細節、試做或儲存。";
  const questions = missing.slice(0, 1).map(({ key, question }) =>
    key === "rules" && skill.workflow === "manual" ? "執行時有哪些工作規則要遵守？" : question);
  return questions[0];
}

function DraftResult({ draft }: { draft: ProductDraft }) {
  const [edited, setEdited] = useState(draft);
  return (
    <fieldset className="office-skill-card">
      <legend>可編輯商品草稿</legend>
      {([["title", "商品名稱"], ["originalName", "原文名稱"], ["variants", "款式"], ["price", "草稿售價 (NT$)"]] as const).map(([key, label]) => (
        <label key={key}>{label}<input value={edited[key]} onChange={(event) => setEdited({ ...edited, [key]: event.target.value })} /></label>
      ))}
      <label>商品描述<textarea rows={3} value={edited.description} onChange={(event) => setEdited({ ...edited, description: event.target.value })} /></label>
    </fieldset>
  );
}

export default function SkillChat({ id, name, profile, onSave, onTaskChange, taskRequest }: {
  id: string;
  name: string;
  profile: WorkProfile;
  onSave: (profile: WorkProfile) => boolean;
  onTaskChange: (workstation: string, task?: OfficeTask) => void;
  taskRequest?: OfficeTaskRequest;
}) {
  const [session, setSession] = useState<ChatSession>(initialSession);
  const [input, setInput] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [chatPending, setChatPending] = useState(false);
  const [chatStatus, setChatStatus] = useState("");
  const [ownRequest, setOwnRequest] = useState<OfficeTaskRequest>();
  const ownCount = useRef(0);
  const { batches } = useOfficeBatches();
  const [renameOpen, setRenameOpen] = useState<Proposal | null>(null);
  // 聊天紀錄已經從資料庫讀回來（讀不到就只用這個分頁的暫存）
  const [historyReady, setHistoryReady] = useState(false);
  // 已經存進資料庫的訊息（cid → 內容指紋），沒變的不重送
  const savedHash = useRef(new Map<string, string>());
  const lastServerId = useRef(0);
  // 企鵝在聊天裡要打開某張批次單：序號接在辦公室最新的請求後面（辦公室下一次請求一定比較新）
  const request = ownRequest && (!taskRequest || ownRequest.sequence > taskRequest.sequence) ? ownRequest : taskRequest;
  const [inputNotice, setInputNotice] = useState("");
  const textBox = useRef<HTMLTextAreaElement>(null);
  const feed = useRef<HTMLDivElement>(null);
  const feedContent = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const [unseen, setUnseen] = useState(false);
  const fillTable = useRef<MatchaFillHandle>(null);
  const ordersSummary = useRef<OrdersSummaryHandle>(null);
  // 莓莓、糯糯的工位徽章由各自的面板依批次單狀態決定；箱箱由集運單確認表決定
  const panelOwnsTasks = id === "strawberry" || id === "glasses" || id === "matcha";
  const panelTask = useCallback((task?: OfficeTask) => onTaskChange(id, task), [id, onTaskChange]);
  const openedRequest = useRef(0);
  const teaching = session.teaching;
  let lastWizard = -1;
  session.messages.forEach((message, index) => { if (message.kind === "wizard") lastWizard = index; });
  const tasks = session.tasks ?? [];
  const activeTask = tasks.find((task) => task.state === "working" && !task.acknowledged) ?? tasks.find((task) => !task.acknowledged);
  const storeKey = `pinkkkuin_ai_office_lesson_v1_${id}`;

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(storeKey);
      if (saved) {
        const prior = JSON.parse(saved) as ChatSession;
        setSession({ ...prior, tasks: (prior.tasks ?? []).map(resumeOfficeTask) });
      }
    } catch {}
    setLoaded(true);
  }, [storeKey]);

  useEffect(() => {
    if (!loaded) return;
    try { sessionStorage.setItem(storeKey, JSON.stringify({ ...session, messages: session.messages.slice(-60) })); } catch {}
  }, [session, storeKey, loaded]);

  // 打開時從資料庫讀回完整聊天紀錄（換電腦、關網頁都還在）；這個分頁先有的訊息接在後面
  useEffect(() => {
    if (!loaded) return;
    let alive = true;
    void fetchChat(id).then((rows) => {
      if (!alive) return;
      if (rows) {
        for (const row of rows) savedHash.current.set(row.cid, JSON.stringify(toRow(fromRow(row))));
        lastServerId.current = rows.at(-1)?.id ?? 0;
        setSession((current) => {
          const known = new Set(rows.map((row) => row.cid));
          const mine = current.messages.filter((item) => !item.cid || !known.has(item.cid)).map((item) => item.cid ? item : { ...item, cid: crypto.randomUUID() });
          return { ...current, messages: [...rows.map(fromRow), ...mine].slice(-300) };
        });
      }
      setHistoryReady(true);
    });
    return () => { alive = false; };
  }, [id, loaded]);

  // 新的或變過的訊息存進資料庫（等半秒一起送）
  useEffect(() => {
    if (!historyReady) return;
    const timer = window.setTimeout(() => {
      const changed = session.messages.filter((item) => item.cid && savedHash.current.get(item.cid) !== JSON.stringify(toRow(item))).slice(-40);
      if (!changed.length) return;
      for (const item of changed) savedHash.current.set(item.cid as string, JSON.stringify(toRow(item)));
      void fetch("/api/ai-office/chat-history", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ station: id, messages: changed.map(toRow) }),
      }).then((response) => {
        // 存失敗就清掉指紋，下一次會再送
        if (!response.ok) for (const item of changed) savedHash.current.delete(item.cid as string);
      }).catch(() => { for (const item of changed) savedHash.current.delete(item.cid as string); });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [session.messages, historyReady, id]);

  // 伺服器自己寫進來的訊息（工作做完的通知、別的視窗送的）每幾秒收一次
  useEffect(() => {
    if (!historyReady) return;
    // 有工作在做才每 4 秒收；閒置 20 秒一次（三隻企鵝各一個聊天框，不要一直打）
    let tick = 0;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      tick += 1;
      if (tick % 5 !== 0 && !getJobs().active.some((job) => job.station === id)) return;
      void fetchChat(id, lastServerId.current).then((rows) => {
        if (!rows?.length) return;
        lastServerId.current = rows.at(-1)?.id ?? lastServerId.current;
        setSession((current) => {
          const known = new Set(current.messages.map((item) => item.cid));
          const fresh = rows.filter((row) => !known.has(row.cid));
          for (const row of rows) savedHash.current.set(row.cid, JSON.stringify(toRow(fromRow(row))));
          return fresh.length ? { ...current, messages: [...current.messages, ...fresh.map(fromRow)].slice(-300) } : current;
        });
      });
    }, 4_000);
    return () => window.clearInterval(timer);
  }, [id, historyReady]);

  // 聊天框以外發生的事（設定卡、上架結果、批次單通知）也接在聊天紀錄最後面
  useEffect(() => {
    if (!loaded) return;
    return listenChat(id, (posts: ChatPost[]) => setSession((current) => {
      let messages = current.messages;
      for (const post of posts) {
        const last = messages[messages.length - 1];
        // 同一張批次單的設定卡已經在最下面，就不用再放一張
        if (post.kind === "wizard" && last?.kind === "wizard" && last.batchId === post.batchId) continue;
        messages = [...messages, { cid: crypto.randomUUID(), role: "assistant", text: post.text, kind: post.kind, batchId: post.batchId, at: Date.now() }];
        if (post.collectUrls?.length) {
          messages = [...messages, { cid: crypto.randomUUID(), role: "assistant", text: "", kind: "proposal", at: Date.now(), proposal: { kind: "collect", urls: post.collectUrls } }];
        }
      }
      return messages === current.messages ? current : { ...current, messages: messages.slice(-300) };
    }));
  }, [id, loaded]);

  // 內容變多時：使用者在看最底下就自動捲下去；正在往上看舊訊息就不打擾，改顯示「有新訊息 ↓」
  function scrollToBottom() {
    const box = feed.current;
    if (!box) return;
    box.scrollTop = box.scrollHeight;
    atBottom.current = true;
    setUnseen(false);
  }
  useEffect(() => {
    const box = feed.current;
    const content = feedContent.current;
    if (!box || !content || typeof ResizeObserver === "undefined") return;
    let lastHeight = content.offsetHeight;
    const observer = new ResizeObserver(() => {
      const height = content.offsetHeight;
      const grew = height > lastHeight;
      lastHeight = height;
      if (!grew) return;
      if (atBottom.current) box.scrollTop = box.scrollHeight;
      else setUnseen(true);
    });
    observer.observe(content);
    box.scrollTop = box.scrollHeight;
    return () => observer.disconnect();
  }, []);
  function onFeedScroll() {
    const box = feed.current;
    if (!box) return;
    atBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight <= NEAR_BOTTOM_PX;
    if (atBottom.current) setUnseen(false);
  }

  useEffect(() => { if (!panelOwnsTasks) onTaskChange(id, activeTask); }, [activeTask, id, onTaskChange, panelOwnsTasks]);

  useEffect(() => {
    if (taskRequest?.workstation !== id || openedRequest.current === taskRequest.sequence) return;
    const task = session.tasks?.find((item) => item.id === taskRequest.id);
    if (!task) return;
    openedRequest.current = taskRequest.sequence;
    scrollToBottom();
    textBox.current?.focus();
  }, [id, session.tasks, taskRequest]);

  function openResult(taskId?: string) {
    if (tasks.some((item) => item.id === taskId)) textBox.current?.focus();
  }

  function append(messages: Message[], changes: Partial<ChatSession> = {}) {
    const stamped = stampNow(messages);
    setSession((current) => ({ ...current, ...changes, messages: [...current.messages, ...stamped].slice(-300) }));
  }

  /** 清除這隻企鵝的對話（資料庫和畫面都清掉）；要先確認。 */
  async function clearConversation() {
    const value = await askChoice(`清除${name}的對話？`, "清掉之後，這隻企鵝的聊天紀錄（包含別台電腦上看到的）就沒有了，不能復原。工作和批次單不受影響。", [
      { value: "clear", label: "清除對話", tone: "danger" },
      { value: "keep", label: "不要清除", tone: "quiet" },
    ]);
    if (value !== "clear") return;
    try {
      const response = await fetch("/api/ai-office/chat-history", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ station: id }) });
      if (!response.ok) throw new Error("fail");
    } catch {
      setInputNotice("沒有清掉，請再試一次。");
      return;
    }
    savedHash.current.clear();
    lastServerId.current = 0;
    setSession((current) => ({ ...current, messages: [] }));
  }

  function editSkill(skill: OfficeSkill) {
    append([reply(`正在編輯「${skill.name}」。卡片下方會列出變更，儲存後才會更新原技能。`)], {
      teaching: { draft: { ...skill }, original: skill, review: true },
    });
  }

  function perform(skill: OfficeSkill, payload: string, practice = false) {
    const result = runSkill(skill, payload, profile);
    if (result.draft) return {
      ...reply(`${practice ? "範例試做" : `已載入「${skill.name}」`}。草稿已整理，請核對後再發布。`),
      draft: result.draft,
    };
    return reply(result.error ?? "目前無法執行這個技能。");
  }

  async function collectFromChat(messages: Message[], urls: string[]) {
    if (urls.length > OFFICE_BATCH_URL_LIMIT) {
      append([...messages, reply(`我一次最多讀 ${OFFICE_BATCH_URL_LIMIT} 個網址，請分批貼給我。`)]);
      return;
    }
    if (messages.length) append(messages);
    // 莓莓正在抓別的批次：先問要停掉舊的、排在後面還是取消
    const choice = await askBeforeNewWork("strawberry", name, `新批次單，${urls.length} 個網址`);
    if (!choice) {
      append([reply("好，這次的網址先不交代，手上的工作照常做。")]);
      return;
    }
    const report = (promise: ReturnType<typeof startCollect>) => promise
      .then(() => undefined)
      .catch((error) => postToChat(id, { text: error instanceof Error ? error.message : "採集中斷了，請再貼一次網址。" }));
    if (choice === "now") {
      append([reply(`收到 ${urls.length} 個網址，開一張新的批次單開始採集。進度在上面的卡片，抓完會自動交給糯糯。`)]);
      scheduleWork("strawberry", "now", { summary: `新批次單，${urls.length} 個網址`, start: () => report(startCollect(urls)) });
      return;
    }
    // 排在後面／停掉舊的：先把批次單開好（重新整理也不會不見），輪到時才開始抓
    let batch;
    try {
      batch = await createCollect(urls);
    } catch (error) {
      append([reply(error instanceof Error ? error.message : "批次單開不起來，請再貼一次網址。")]);
      return;
    }
    append([reply(choice === "replace"
      ? `好，手上這個網址抓完就停，接著抓 ${batchLabel(batch)} 的 ${urls.length} 個網址。舊的批次單留著，之後可以按「繼續」。`
      : `好，開了 ${batchLabel(batch)} 排在後面：手上的批次抓完，會自動接著抓這 ${urls.length} 個網址。`)]);
    const queued = batch;
    scheduleWork("strawberry", choice, { id: queued.id, summary: `${batchLabel(queued)}，${urls.length} 個網址`, start: () => report(runCollect(queued)) });
  }

  /** 箱箱：貼上訂單文字。正在填別的包裹時先問要停掉、排在後面還是取消。 */
  async function loadOrder(text: string, label: string) {
    // 整理進確認表不會影響手上的工作（填寫在伺服器做），所以直接整理；按「確認送出」時才問要停掉舊的還是排隊
    void label;
    const answer = fillTable.current?.load(text);
    append([answer
      ? { ...reply(answer), kind: "fill" }
      : reply("這段文字的格式我讀不出包裹，請確認是完整的注文頁或範本表格。")]);
  }

  /** 聊天說「停」：正在工作時先確認，按「停止」才停（做完手上這一件）。 */
  async function confirmStop() {
    const work = getWork(id);
    if (work.stopping) {
      append([reply("已經在停了：做完手上這一件就停。")]);
      return;
    }
    const value = await askChoice(`要停掉${name}的工作嗎？`, `要停掉「${work.summary}」嗎？\n會做完手上這一件才停；沒做的會留著，之後可以「繼續」或「不做了」。`, [
      { value: "stop", label: "停止", tone: "danger" },
      { value: "keep", label: "不要停，繼續做", tone: "quiet" },
    ]);
    if (value !== "stop") append([reply("好，我繼續做。")]);
    else if (requestStop(id)) append([reply("好，做完手上這一件就停，停下來會告訴你做到哪裡。")]);
    else append([reply(getWork(id).stopping ? "已經在停了：做完手上這一件就停。" : "手上的工作剛好做完了，不用停。")]);
  }

  /** 莓莓的「開始採集」確認卡：先放卡片，再去數分類頁有幾件，數好補上。 */
  function proposeCollect(urls: string[]) {
    if (urls.length > OFFICE_BATCH_URL_LIMIT) {
      append([reply(`我一次最多讀 ${OFFICE_BATCH_URL_LIMIT} 個網址，請分批貼給我。`)]);
      return;
    }
    const pid = `${urls.join("|")}:${Math.random().toString(36).slice(2)}`;
    append([{ role: "assistant", kind: "proposal", text: "", proposal: { kind: "collect", urls, pid, counting: true } }]);
    const update = (change: Partial<Extract<Proposal, { kind: "collect" }>>) => setSession((current) => ({
      ...current,
      messages: current.messages.map((message) => message.proposal?.kind === "collect" && message.proposal.pid === pid
        ? { ...message, proposal: { ...message.proposal, ...change } } : message),
    }));
    batchAction<{ previews: CollectPreview[] }>({ action: "preview", urls })
      .then((result) => update({ counting: false, previews: result.previews }))
      .catch(() => update({ counting: false }));
  }

  function decide(index: number, ok: boolean, option?: string) {
    const message = session.messages[index];
    const proposal = message?.proposal;
    if (!proposal || message.decided) return;
    const mark = (decided: Message["decided"], extra: Message[] = []) => setSession((current) => ({
      ...current,
      messages: [...current.messages.map((item, at) => at === index ? { ...item, decided } : item), ...stampNow(extra)].slice(-300),
    }));
    if (!ok) { mark("cancelled", [reply("好，這件先不做。")]); return; }
    if (proposal.kind === "todo") {
      const saved = addTodo({ title: proposal.title, note: proposal.note, due: proposal.due, priority: proposal.priority, owner: proposal.owner });
      mark(saved ? "done" : undefined, [reply(saved ? `已新增到白板：${proposal.title}` : "瀏覽器存不了白板，請稍後再試。")]);
    } else if (proposal.kind === "todo-done") {
      const saved = completeTodo(proposal.id);
      mark(saved ? "done" : undefined, [reply(saved ? `已把「${proposal.title}」標記完成。` : "白板上找不到這件事了，可能已經刪掉。")]);
    } else if (proposal.kind === "rename") {
      setRenameOpen(proposal);
    } else if (proposal.kind === "memory") {
      const scope = option === "shared" ? "shared" : id;
      void callApi("/api/ai-office/memories", { action: "add", scope, text: proposal.text }).then((error) => {
        mark(error ? undefined : "done", [reply(error ?? (scope === "shared" ? "好，三隻企鵝都記住了。" : `好，${name}記住了。`))]);
      });
    } else if (proposal.kind === "memory-forget") {
      void callApi("/api/ai-office/memories", { action: "delete", id: proposal.items.map((item) => item.id) }).then((error) => {
        mark(error ? undefined : "done", [reply(error ?? `好，已經忘掉了（${proposal.items.length} 則）。`)]);
      });
    } else if (proposal.kind === "series") {
      void callApi("/api/ai-office/series", proposal.series).then((error) => {
        mark(error ? undefined : "done", [reply(error ?? `已建立系列「${proposal.series.name}」（預設不啟用）。上架時選「既有系列」就找得到；要上線請到後台打開。`)]);
      });
    } else {
      mark("done");
      void collectFromChat([], proposal.urls);
    }
  }

  /** 品名整理視窗關掉：改了 count 件（0＝取消，什麼都沒改）。 */
  function closeRename(count: number) {
    const proposal = renameOpen;
    setRenameOpen(null);
    if (!proposal || proposal.kind !== "rename") return;
    setSession((current) => {
      const at = current.messages.findIndex((item) => item.proposal === proposal);
      if (at < 0 || current.messages[at].decided) return current;
      const extra = stampNow([reply(count ? `已修改批次 #${proposal.batchNo} 的 ${count} 件品名，打開上架表就會看到新品名。` : "好，品名沒有改。")]);
      return { ...current, messages: [...current.messages.map((item, index) => index === at ? { ...item, decided: count ? "done" as const : "cancelled" as const } : item), ...extra].slice(-300) };
    });
  }

  function doAction(event: Extract<StreamEvent, { type: "action" }>) {
    if (event.name === "open_fill_table") { fillTable.current?.open(); return; }
    const batch = batches.find((item) => item.batchNo === event.batchNo);
    if (!batch) { append([reply(`畫面上找不到批次 #${event.batchNo}，可能已經上架完或刪掉了。`)]); return; }
    ownCount.current += 1;
    setOwnRequest({ workstation: id, id: batch.id, sequence: (taskRequest?.sequence ?? 0) + ownCount.current / 1000 });
  }

  /** 點選項按鈕：等於她送出那個選項的文字；點過的那一組變灰。 */
  function pickChoice(index: number, option: string) {
    if (chatPending || session.messages[index]?.choices?.picked !== undefined) return;
    setSession((current) => ({
      ...current,
      messages: current.messages.map((item, at) => at === index && item.choices ? { ...item, choices: { ...item.choices, picked: option } } : item),
    }));
    atBottom.current = true;
    const [message] = stampNow([{ role: "user" as const, text: option }]);
    void respond(message);
  }

  async function respond(message: Message) {
    append([message]);
    setChatPending(true);
    setChatStatus("");
    const base = {
      station: id, name,
      messages: [...session.messages.filter((item) => !item.kind).slice(-15), message].map(({ role, text, choices }, index, items) => ({
        role, text: index === items.length - 1 ? text : `${text}${choices ? `\n（選項：${choices.options.join("／")}）` : ""}`.slice(0, 2400),
      })).filter(({ text }) => !containsCardNumber(text)),
      todos: todosForAi(),
      drafts: id === "glasses" ? draftNamesFor(batches) : undefined,
      profile: JSON.stringify({
        rules: profile.rules,
        examples: profile.examples.slice(0, 4),
        jobs: profile.jobs,
        skills: profile.skills.map(({ name, steps, rules, deliverable }) => ({ name, steps, rules, deliverable })),
      }).slice(0, 6000),
    };
    let resume: Record<string, unknown> | undefined;
    try {
      // 最多 4 次來回（中間是畫面幫忙做的工具，例如箱箱讀好購運）
      for (let round = 0; round < 4; round += 1) {
        const response = await fetch("/api/ai-office/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(resume ? { ...base, resume } : base),
          signal: AbortSignal.timeout(90_000),
        });
        if (!response.ok) {
          const result = await response.json().catch(() => null);
          append([reply(result?.error || "AI 聊天服務暫時無法回應，請稍後再試。")]);
          return;
        }
        let next: Extract<StreamEvent, { type: "client" }> | null = null;
        let finished = false;
        for await (const event of readEvents(response)) {
          if (event.type === "status") setChatStatus(event.text);
          else if (event.type === "proposal") {
            const { type: _type, ...proposal } = event;
            void _type;
            if (proposal.kind === "collect") proposeCollect(proposal.urls);
            else {
              append([{ role: "assistant", kind: "proposal", text: "", proposal: proposal as Proposal }]);
              if (proposal.kind === "rename") setRenameOpen(proposal as Proposal);
            }
          } else if (event.type === "action") doAction(event);
          else if (event.type === "client") next = event;
          else if (event.type === "choices") append([{ role: "assistant", text: event.question, choices: { options: event.options, allowOther: event.allowOther } }]);
          else if (event.type === "done") { if (event.text) append([reply(event.text)]); finished = true; }
          else if (event.type === "error") { append([reply(event.error)]); finished = true; }
        }
        if (finished) return;
        if (!next) { append([reply("連線中斷了，這次沒有收到完整的回覆，請再傳一次。")]); return; }
        const results = [];
        for (const call of next.calls) results.push({ id: call.id, content: await runClientTool(call.name) });
        setChatStatus("正在整理…");
        resume = { state: next.state, steps: next.steps, cost: next.cost, results };
      }
      append([reply("這題查了太多步，我先停下來。可以把問題縮小一點再問我嗎？")]);
    } catch {
      append([reply("剛才連不上 AI 聊天服務（或等太久），請稍後再試。")]);
    } finally {
      setChatPending(false);
      setChatStatus("");
    }
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = input.trim();
    if (!text || !loaded || chatPending) return;
    // 箱箱收的訂單／廠商表格有日本商品條碼（13 碼），先拿掉條碼再檢查卡號
    if (containsCardNumber(id === "matcha" ? withoutBarcodes(text) : text)) {
      setInputNotice("請移除信用卡號，再送出訊息。");
      return;
    }
    setInputNotice("");
    setInput("");
    // 自己送出的訊息一定要看得到：捲回最下面
    atBottom.current = true;
    setUnseen(false);
    // 「停」「不要做了」這類話：企鵝正在工作時用固定關鍵字判斷，不送 AI
    if (isStopWords(text) && getWork(id).busy) {
      append([{ role: "user", text }]);
      void confirmStop();
      return;
    }
    // 箱箱：看得懂的訂單文字用固定規則整理成集運單，不送給 AI；聊天紀錄只留一行摘要
    const source = id === "matcha" ? detectSource(text) : null;
    if (source) {
      append([{ role: "user", text: `（貼上${source.label}，${text.split(/\r?\n/).length} 行）` }]);
      void loadOrder(text, source.label);
      return;
    }
    // 箱箱：貼了一大段（帶 Tab 或很多行）卻認不出來源：只提示，不送 AI、不新增包裹
    if (id === "matcha" && !source && (text.includes("\t") || text.split(/\r?\n/).length >= 8)) {
      append([{ role: "user", text: `（貼上文字，${text.split(/\r?\n/).length} 行）` }, reply("箱箱認不出這是哪裡的訂單（目前認得：樂天、吉伊卡哇、吉伊卡哇 pocket、Nagano、廠商條碼表、範本表格）")]);
      return;
    }
    // 箱箱：「統整訂單」「幫我統整 OO 系列的訂單」用固定關鍵字直接打開訂單統整，不送 AI（客人資料不經過 AI）
    const summaryHint = id === "matcha" ? summaryRequest(text) : null;
    if (summaryHint !== null) {
      append([{ role: "user", text }, reply(summaryHint ? `好，打開訂單統整，先幫你勾「${summaryHint}」。` : "好，打開訂單統整，先勾要統整的系列。")]);
      ordersSummary.current?.open(summaryHint);
      return;
    }
    const messages: Message[] = [{ role: "user", text }];
    const start = text.match(/^現在教你一個新技能\s*[:：]\s*([^\n]+)(?:\n([\s\S]*))?$/);
    const edit = text.match(/^修改(?:技能)?\s*[:：]?\s*(.+)$/);
    const run = text.match(/^用\s*(.+?)\s*處理這筆資料(?:\s*[:：]\s*|[ \t]*\r?\n|\s*$)([\s\S]*)$/);
    // 沒有 https:// 的網域/路徑也認得，自動補成 https://（http:// 一律改 https://）
    const urls = findUrls(text);

    if (start) {
      if (profile.skills.some((skill) => skill.name === start[1].trim())) {
        append([...messages, reply("這個名稱已有技能。請用「修改技能：技能名稱」開啟變更確認。")]);
        return;
      }
      let draft = newSkill(start[1]);
      if (start[2]?.trim()) draft = learnFromReply(draft, start[2]);
      append([...messages, reply(nextQuestion(draft))], { teaching: { draft, review: missingFields(draft).length === 0 }, pendingSkill: undefined });
      return;
    }
    if (edit || run) {
      const skill = profile.skills.find((item) => item.name === (edit?.[1] ?? run?.[1])?.trim());
      if (!skill) {
        append([...messages, reply("這個工位沒有這個名稱的已儲存技能。")]);
      } else if (edit) {
        append([...messages, reply("請對照原有內容，確認後再儲存變更。")], {
          teaching: { draft: { ...skill }, original: skill, review: true },
          pendingSkill: undefined,
        });
      } else {
        const payload = run?.[2]?.trim() ?? "";
        append([...messages, payload ? perform(skill, payload) : reply(`已載入「${skill.name}」，請貼上要處理的資料。`)], {
          pendingSkill: payload ? undefined : skill.id,
        });
      }
      return;
    }
    if (session.pendingSkill) {
      const skill = profile.skills.find((item) => item.id === session.pendingSkill);
      const result = skill ? perform(skill, text) : reply("找不到這個技能，請重新選擇。");
      append([...messages, result], { pendingSkill: result.draft || !skill ? undefined : skill.id });
      return;
    }
    if (teaching) {
      const draft = learnFromReply(teaching.draft, text);
      append([...messages, reply(nextQuestion(draft))], { teaching: { ...teaching, draft, review: missingFields(draft).length === 0 } });
      return;
    }
    // 莓莓：訊息裡有網址就由程式處理（不交給 AI 決定）：出「開始採集」確認卡，按了才開批次單
    if (id === "strawberry" && urls.length) {
      append(messages);
      proposeCollect(urls);
      return;
    }
    void respond(messages[0]);
  }

  function saveSkill() {
    if (!teaching) return;
    const nameToSave = teaching.draft.name.trim();
    if (!nameToSave || missingFields(teaching.draft).length) {
      append([reply("請填好技能名稱、操作步驟、工作規則和交付內容再儲存。")]);
      return;
    }
    const skill = { ...teaching.draft, name: nameToSave };
    if (profile.skills.some((item) => item.id !== skill.id && item.name === skill.name)) {
      append([reply("已有同名技能，請換一個名稱。")]);
      return;
    }
    const index = profile.skills.findIndex((item) => item.id === skill.id);
    const skills = index < 0 ? [...profile.skills, skill] : profile.skills.map((item) => item.id === skill.id ? skill : item);
    if (onSave({ ...profile, skills })) {
      append([reply(`「${skill.name}」已儲存。下次可以說「用 ${skill.name} 處理這筆資料」。`)], { teaching: undefined });
    } else append([reply("瀏覽器無法儲存技能，草稿仍保留在聊天室。")]);
  }

  return (
    <>
      <div className="office-work-toolbar">
        <div className="office-work-buttons">
          <WorkSettings station={id} name={name} profile={profile} onSave={onSave} onEditSkill={editSkill} />
          <button type="button" className="office-small-button is-quiet" onClick={() => void clearConversation()} disabled={!session.messages.length}>清除對話</button>
          {(id === "strawberry" || profile.jobs.length > 0) && <details className="office-quick-jobs">
            <summary>常用工作</summary>
            {id === "strawberry" && <div className="office-quick-jobs-list">
              <ProductDraftTool profile={profile} />
              <button type="button" onClick={() => {
                setInput("現在教你一個新技能：日本新品上架");
                textBox.current?.focus();
              }}>帶入教學指令</button>
            </div>}
            {profile.jobs.length > 0 && <ul aria-label="已設定的常用工作">{profile.jobs.map((job) => <li key={job}>{job}</li>)}</ul>}
          </details>}
        </div>
      </div>
      {id === "strawberry" && <StrawberryCollect onTask={panelTask} taskRequest={request} />}
      {id === "glasses" && <GlassesPublish onTask={panelTask} taskRequest={request} />}
      {id === "matcha" && <MatchaFill ref={fillTable} onTask={panelTask} taskRequest={request} />}
      {id === "matcha" && <OrdersSummary ref={ordersSummary} />}
      <div className="office-feed-wrap">
      <div ref={feed} className="office-skill-feed" role="log" aria-label="聊天紀錄" onScroll={onFeedScroll}>
      <div ref={feedContent} className="office-feed-content">
        {!panelOwnsTasks && !!tasks.length && <details className="office-task-history">
          <summary>任務紀錄</summary>
          <ul>{tasks.map((task) => <li key={task.id}>
            <button type="button" onClick={() => openResult(task.id)}>{task.title}</button>
            <span>{task.acknowledged ? "已核對" : taskLabels[task.state]}</span>
          </li>)}</ul>
        </details>}
        {session.messages.length === 0 && <p className="office-chat-intro">{id === "strawberry" ? `嗨，我是${name}。把商品網址貼給我（一次 3 個以內最順），我抓好會整理成批次單交給糯糯。`
          : id === "glasses" ? `嗨，我是${name}。莓莓交來的批次單會排在上面，點一張，我會在這裡給你一張上架設定卡，填好就打開商品表。`
            : id === "matcha" ? `嗨，我是${name}。把吉伊卡哇「注文」頁、樂天「注文詳細」頁或範本表格的文字整頁複製貼給我，我整理成集運單給你核對；廠商的 Excel 用上面的「上傳廠商表格」。`
              : `嗨，我是${name}。想聊聊，或一起處理什麼工作？`}</p>}
        {session.messages.map((message, index) => {
          const key = `${message.at ?? 0}:${index}:${message.kind ?? ""}${message.batchId ?? ""}`;
          // 同一個人連續好幾則：頭像只在第一則出現
          const first = index === 0 || session.messages[index - 1].role !== message.role;
          // 最新的一張設定卡可以操作；更早的只留一行文字
          const wizard = message.kind === "wizard" && id === "glasses" && index === lastWizard;
          return (
            <article className={`office-chat-message ${message.role}${first ? " is-first" : ""}${wizard || message.kind === "proposal" ? " is-card" : ""}`} key={key}>
              {first ? <span className={`office-chat-face office-chat-face--${message.role === "user" ? "me" : id}`} role="img"
                aria-label={message.role === "user" ? "我" : AVATAR_LABELS[id] ?? name} /> : <span className="office-chat-face-gap" aria-hidden="true" />}
              <div className="office-chat-stack">
                <div className="office-chat-bubble">
                  {wizard ? <GlassesWizard batchId={message.batchId ?? ""} fallback={message.text} /> : <>
                    {message.text && <p className="office-preserve-lines">{message.text}</p>}
                    {message.choices && <div className="office-choices" role="group" aria-label="選項">
                      {message.choices.options.map((option) => (
                        <button type="button" key={option} disabled={message.choices?.picked !== undefined || chatPending}
                          className={message.choices?.picked === option ? "is-picked" : ""} onClick={() => pickChoice(index, option)}>{option}</button>
                      ))}
                      {message.choices.allowOther && <button type="button" disabled={message.choices.picked !== undefined || chatPending}
                        onClick={() => textBox.current?.focus()}>其他，我自己打</button>}
                    </div>}
                    {message.proposal && <ProposalCard proposal={message.proposal} decided={message.decided} onDecide={(ok, option) => decide(index, ok, option)} />}
                    {message.kind === "fill" && id === "matcha" && (
                      <button type="button" className="office-chat-action" onClick={() => fillTable.current?.open()}>打開確認表</button>
                    )}
                    {message.draft && <DraftResult draft={message.draft} />}
                  </>}
                </div>
                {message.at && <time className="office-chat-time">{stamp(message.at)}</time>}
              </div>
            </article>
          );
        })}
        {chatPending && <article className="office-chat-message assistant is-first is-typing" role="status">
          <span className={`office-chat-face office-chat-face--${id}`} aria-hidden="true" />
          <div className="office-chat-stack"><div className="office-chat-bubble">
            <span className="office-typing" aria-hidden="true"><i /><i /><i /></span>
            <small>{chatStatus || "正在輸入…"}</small>
          </div></div>
        </article>}
        {inputNotice && <p className="office-chat-notice" role="alert">{inputNotice}</p>}
        {teaching?.review && (
          <section className="office-skill-card" aria-label="技能草稿">
            <h3>技能草稿</h3>
            <label>技能名稱<input value={teaching.draft.name} maxLength={80}
              onChange={(event) => setSession({ ...session, teaching: { ...teaching, draft: { ...teaching.draft, name: event.target.value } } })} /></label>
            {skillFields.map(({ key, label }) => (
              <label key={key}>{label}<textarea rows={3} maxLength={4000} value={teaching.draft[key]}
                onChange={(event) => setSession({ ...session, teaching: { ...teaching, draft: { ...teaching.draft, [key]: event.target.value } } })} /></label>
            ))}
            {teaching.original && (
              <div aria-label="變更確認">
                <strong>變更確認</strong>
                {([{ key: "name", label: "技能名稱" }, ...skillFields] as const)
                  .filter(({ key }) => teaching.original?.[key] !== teaching.draft[key])
                  .map(({ key, label }) => <p key={key} className="office-preserve-lines">{label} 原為「{teaching.original?.[key]}」<br />改為「{teaching.draft[key]}」</p>)}
                {["name", "steps", "rules", "deliverable"].every((key) => teaching.original?.[key as keyof OfficeSkill] === teaching.draft[key as keyof OfficeSkill]) && <p>目前沒有變更。</p>}
              </div>
            )}
            <ul aria-label="串接狀態">{connectionStatus(teaching.draft).map((status) => <li key={status}>{status}</li>)}</ul>
            <div className="office-work-buttons">
              <button type="button" onClick={() => {
                append([reply("請補充想修改的內容，可用「操作步驟：…」「工作規則：…」或「交付內容：…」。")], {
                  teaching: { ...teaching, review: false },
                });
                textBox.current?.focus();
              }}>繼續補充</button>
              <button type="button" onClick={() => append([perform(teaching.draft, practiceInput, true)])}>用範例試做</button>
              <button type="button" onClick={saveSkill}>{teaching.original ? "確認儲存變更" : "儲存技能"}</button>
            </div>
          </section>
        )}
      </div>
      </div>
      {renameOpen?.kind === "rename" && <RenameDialog proposal={renameOpen} onClose={() => closeRename(0)} onDone={closeRename} />}
      {unseen && <button type="button" className="office-new-messages" onClick={scrollToBottom}>有新訊息 ↓</button>}
      </div>
      <form className="office-skill-composer" onSubmit={send}>
        <textarea aria-label="聊天訊息" placeholder={id === "matcha" ? "貼上注文頁文字，或跟我聊聊…" : "跟我聊聊，或告訴我想做什麼…"} rows={2} maxLength={id === "matcha" ? 60000 : 12000}
          value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }} ref={textBox} />
        <button type="submit" disabled={!loaded || chatPending || !input.trim()}>送出</button>
      </form>
    </>
  );
}
