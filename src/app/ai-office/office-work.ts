"use client";

import { useSyncExternalStore } from "react";

// 三隻企鵝共用的「工作狀態」：
// - 每隻企鵝的工作迴圈（莓莓採集、糯糯上架、箱箱填集運單）把「正在做什麼」報到這裡
// - 停止鍵（工作視窗、工位徽章、聊天說「停」）都呼叫 requestStop：手上這一件做完才停
// - 做到一半又交代新工作：先問「停掉舊的／排在後面／取消」，排隊的工作等舊的做完自動接著做
// 只放在這個分頁的記憶體裡；重新整理後排隊的工作就沒了（舊的工作各自有「繼續」）。

export type WorkStatus = {
  busy: boolean;
  // 按了停止，做完手上這一件就停
  stopping: boolean;
  // 目前的工作摘要，例如「批次 #12，3 個網址剩 1 個」
  summary: string;
};

// id：排隊的是哪一張批次單（莓莓、糯糯），畫面用來顯示「排隊中」
export type QueuedWork = { summary: string; start: () => void | Promise<unknown>; id?: string; at?: number };

export type StationWork = WorkStatus & {
  queue: QueuedWork[];
  // 使用者自己按停止時，排隊的工作先等著；按「繼續」或「不做了」之後才接著做
  held: boolean;
};

export type NewWorkChoice = "now" | "replace" | "queue";

const idle: StationWork = { busy: false, stopping: false, summary: "", queue: [], held: false };
let works: Record<string, StationWork> = {};
const listeners = new Set<() => void>();
const stoppers = new Map<string, () => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function patch(station: string, changes: Partial<StationWork>) {
  works = { ...works, [station]: { ...(works[station] ?? idle), ...changes } };
  emit();
}

export function getWork(station: string): StationWork {
  return works[station] ?? idle;
}

export function useWork(station: string) {
  return useSyncExternalStore(subscribe, () => works[station] ?? idle, () => idle);
}

/** 工作迴圈開始的時候登記怎麼停（每隻企鵝一個）。 */
export function registerStopper(station: string, stop: () => void) {
  stoppers.set(station, stop);
}

/** 工作迴圈的狀態有變化就報一次；閒下來時自動接著做排隊的工作。 */
export function reportWork(station: string, status: WorkStatus) {
  const current = getWork(station);
  if (current.busy !== status.busy || current.stopping !== status.stopping || current.summary !== status.summary) {
    patch(station, status);
  }
  if (!status.busy) pump(station);
}

/** 按停止：手上這一件做完才停。hold＝使用者自己停的，排隊的工作也先等著。 */
export function requestStop(station: string, hold = true) {
  const work = getWork(station);
  if (!work.busy || work.stopping) return false;
  if (hold && work.queue.length) patch(station, { held: true });
  stoppers.get(station)?.();
  return true;
}

/** 停下來的工作按了「繼續」或「不做了」：排隊的工作可以接著做了。 */
export function releaseQueue(station: string) {
  if (!getWork(station).held) return;
  patch(station, { held: false });
  pump(station);
}

/** 丟掉排隊的工作。 */
export function clearQueue(station: string) {
  patch(station, { queue: [], held: false });
}

// 正在開始下一件（還沒報 busy）的企鵝，避免同時開始兩件
const starting = new Set<string>();

function pump(station: string) {
  const work = getWork(station);
  if (starting.has(station) || work.busy || work.held || !work.queue.length) return;
  const [next, ...rest] = work.queue;
  patch(station, { queue: rest });
  starting.add(station);
  // 讓目前的狀態更新先跑完，再開始下一件（工作迴圈開始時會同步報 busy）
  window.setTimeout(() => {
    let result: void | Promise<unknown>;
    try {
      result = next.start();
    } catch {
      result = undefined;
    } finally {
      starting.delete(station);
    }
    void Promise.resolve(result).catch(() => undefined).finally(() => pump(station));
  }, 0);
}

/**
 * 交代新工作：沒在忙就直接做；正在忙就照使用者的選擇
 * now：馬上做；replace：停掉舊的（做完手上這一件），先做新的；queue：排在後面。
 */
export function scheduleWork(station: string, choice: NewWorkChoice, work: QueuedWork) {
  if (choice === "now") {
    void Promise.resolve(work.start()).catch(() => undefined);
    return;
  }
  const current = getWork(station);
  if (choice === "replace") {
    requestStop(station, false);
    patch(station, { queue: [{ at: Date.now(), ...work }, ...current.queue], held: false });
  } else {
    patch(station, { queue: [...current.queue, { at: Date.now(), ...work }] });
  }
  pump(station);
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
