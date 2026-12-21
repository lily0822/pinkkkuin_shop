"use client";

import { useSyncExternalStore } from "react";
import { getJobs, jobAction, refreshJobs, useJobs, type JobView } from "./office-jobs-client";

// 三隻企鵝共用的「工作狀態」：現在由伺服器的工作（office_jobs）決定，這裡只是把它整理成畫面好用的樣子。
// - 停止鍵（工作視窗、工位徽章、聊天說「停」）都呼叫 requestStop：寫一筆停止要求，伺服器做完手上那一件就停
// - 做到一半又交代新工作：先問「停掉舊的／排在後面／取消」，排隊的工作存在資料庫，照順序自動接著做
// 重新整理、關網頁都不影響。

export type WorkStatus = {
  busy: boolean;
  // 按了停止，做完手上這一件就停
  stopping: boolean;
  // 目前的工作摘要，例如「上架 批次 #12（8 件）」
  summary: string;
};

// id：排隊的是哪一張批次單（莓莓、糯糯），畫面用來顯示「排隊中」
export type QueuedWork = { summary: string; start: () => void | Promise<unknown>; id?: string; at?: number };

export type StationWork = WorkStatus & {
  queue: QueuedWork[];
  // 使用者自己按停止停下來，排隊的工作先等著；按「繼續」或「不做了」之後才接著做
  held: boolean;
};

export type NewWorkChoice = "now" | "replace" | "queue";

const idle: StationWork = { busy: false, stopping: false, summary: "", queue: [], held: false };

function workOf(station: string, active: JobView[]): StationWork {
  const mine = active.filter((job) => job.station === station);
  const running = mine.find((job) => job.status === "running");
  const queued = mine.filter((job) => job.status === "queued");
  if (!running && !queued.length && !mine.some((job) => job.held)) return idle;
  const label = running ? (running.progress.total ? ` ${running.progress.done ?? 0}／${running.progress.total}` : "") : "";
  return {
    busy: Boolean(running),
    stopping: Boolean(running?.stopRequested),
    summary: running ? `${running.title}${label}` : "",
    queue: queued.map((job) => ({ summary: job.title, start: () => undefined, id: job.batchId ?? undefined, at: Date.parse(job.queuedAt) || undefined })),
    held: mine.some((job) => job.held),
  };
}

// 同一份工作現況只算一次（useSyncExternalStore 要求同樣的資料回同一個物件）
let cacheSource: JobView[] | null = null;
let cache: Record<string, StationWork> = {};

function snapshot(station: string) {
  const { active } = getJobs();
  if (cacheSource !== active) { cacheSource = active; cache = {}; }
  return cache[station] ?? (cache[station] = workOf(station, active));
}

export function getWork(station: string): StationWork {
  return snapshot(station);
}

export function useWork(station: string) {
  useJobs();
  return useSyncExternalStore(() => () => undefined, () => snapshot(station), () => idle);
}

/** 按停止：手上這一件做完才停。hold＝使用者自己停的，排隊的工作也先等著。 */
export function requestStop(station: string, hold = true) {
  const running = getJobs().active.find((job) => job.station === station && job.status === "running" && !job.stopRequested);
  if (!running) return false;
  void jobAction({ action: "stop", id: running.id, hold }).catch(() => undefined);
  return true;
}

/** 停下來的工作按了「繼續」或「不做了」：伺服器自己會讓排隊的接著做。 */
export function releaseQueue(station: string) {
  void station;
  void refreshJobs();
}

/** 丟掉排隊的工作。 */
export function clearQueue(station: string) {
  for (const job of getJobs().active) {
    if (job.station === station && job.status === "queued") void jobAction({ action: "stop", id: job.id }).catch(() => undefined);
  }
}

// 「停掉舊的，先做新的」：下一件建立的工作插到最前面
let frontNext = false;
export function consumeFront() {
  const value = frontNext;
  frontNext = false;
  return value;
}

/**
 * 交代新工作：沒在忙就直接做；正在忙就照使用者的選擇
 * now：馬上做；replace：停掉舊的（做完手上這一件），先做新的；queue：排在後面。
 * work.start 要在裡面建立伺服器的工作（建立時伺服器自己決定馬上做還是排隊）。
 */
export function scheduleWork(station: string, choice: NewWorkChoice, work: QueuedWork) {
  if (choice === "replace") {
    requestStop(station, false);
    frontNext = true;
  }
  try {
    void Promise.resolve(work.start()).catch(() => undefined);
  } finally {
    frontNext = false;
  }
}

// ---------- 詢問視窗（OfficeAsk 元件負責畫出來） ----------

export type AskOption = { value: string; label: string; tone?: "primary" | "danger" | "quiet" };
export type AskRequest = { id: number; title: string; message: string; options: AskOption[]; resolve: (value: string | null) => void };

let asking: AskRequest | null = null;
let askSequence = 0;
const askListeners = new Set<() => void>();

function subscribeAsk(listener: () => void) {
  askListeners.add(listener);
  return () => askListeners.delete(listener);
}

export function useAsk() {
  return useSyncExternalStore(subscribeAsk, () => asking, () => null);
}

/** 跳一個選擇視窗；按選項回傳它的 value，關掉視窗回傳 null。 */
export function askChoice(title: string, message: string, options: AskOption[]): Promise<string | null> {
  // 同時只問一個：前一個還沒回答就當作取消
  asking?.resolve(null);
  return new Promise((resolve) => {
    const id = ++askSequence;
    asking = {
      id, title, message, options,
      resolve: (value) => {
        if (asking?.id === id) asking = null;
        askListeners.forEach((listener) => listener());
        resolve(value);
      },
    };
    askListeners.forEach((listener) => listener());
  });
}

/** 企鵝正在工作時又收到新工作，先問要怎麼做；沒在工作就直接回 now。 */
export async function askBeforeNewWork(station: string, name: string, newSummary: string): Promise<NewWorkChoice | null> {
  const work = getWork(station);
  if (!work.busy) return "now";
  const value = await askChoice(
    `${name}手上還有工作`,
    `手上還有「${work.summary}」，要怎麼做？\n新工作：${newSummary}`,
    [
      { value: "replace", label: "停掉舊的，先做新的", tone: "danger" },
      { value: "queue", label: "排在後面，做完再做新的", tone: "primary" },
      { value: "cancel", label: "取消，不交代新工作", tone: "quiet" },
    ],
  );
  return value === "replace" || value === "queue" ? value : null;
}

/** 聊天裡說「停」「不要做了」這類話（整句只有這些字才算，不送 AI）。 */
export function isStopWords(text: string) {
  const plain = text.trim().replace(/[\s!！。.,，~～…]+/g, "");
  return /^(?:請|那|好)?(?:先)?(?:停|停止|停下|停下來|停掉|暫停|不要做了|不要做|別做了|不做了|不用做了|取消|不要了|先不要|算了)(?:了|吧|啦|喔|哦|囉|一下|好了)?$/.test(plain);
}

/** 停下來後列出沒做的項目：最多列 6 個，其他用「等 N 個」帶過。 */
export function listLeft(items: string[], limit = 6) {
  if (!items.length) return "";
  const shown = items.slice(0, limit).map((item) => `・${item}`).join("\n");
  return items.length > limit ? `${shown}\n・等 ${items.length - limit} 個` : shown;
}
