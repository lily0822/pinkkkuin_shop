"use client";

import { useSyncExternalStore } from "react";
import { batchAction } from "./office-batches-client";
import { batchLabel, OFFICE_BATCH_PRODUCT_LIMIT, OFFICE_BATCH_URL_LIMIT, type OfficeBatch } from "./office-batch-types";
import { postToChat } from "./office-chat-bus";
import { listLeft, registerStopper, releaseQueue, reportWork } from "./office-work";

// 🍓 莓莓的採集迴圈（一個網址一個請求）。放在模組層級：莓莓的面板、工位徽章、
// 聊天說「停」都看得到同一份狀態。按停止：手上這個網址抓完就停，剩下的網址留在
// 批次單裡（排隊中），可以按「繼續」接著抓，或按「不做了」把已抓到的交給糯糯。

export type CollectRun = {
  // 正在跑的批次單：值是目前在抓的網址，"finish" 是在翻譯品名、整理批次單，"create" 是還在開批次單
  running: Record<string, string>;
  // 按了停止，手上這個網址抓完就停
  stopping: boolean;
  // 使用者按停止停下來的批次單 id
  stopped: string[];
  // 這次工作的摘要用
  summary: string;
};

let run: CollectRun = { running: {}, stopping: false, stopped: [], summary: "" };
const listeners = new Set<() => void>();

function set(changes: Partial<CollectRun>) {
  run = { ...run, ...changes };
  listeners.forEach((listener) => listener());
  const busy = Object.keys(run.running).length > 0;
  reportWork("strawberry", { busy, stopping: busy && run.stopping, summary: busy ? run.summary : "" });
}

function setRunning(id: string, value: string | null) {
  const running = { ...run.running };
  if (value === null) delete running[id];
  else running[id] = value;
  set({ running, ...(Object.keys(running).length ? {} : { stopping: false }) });
}

registerStopper("strawberry", () => {
  if (Object.keys(run.running).length && !run.stopping) set({ stopping: true });
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useCollectRun() {
  return useSyncExternalStore(subscribe, () => run, () => run);
}

const pause = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

function shortUrl(url: string) {
  try {
    const parsed = new URL(url);
    const path = decodeURIComponent(parsed.pathname + parsed.search).replace(/\/$/, "");
    return `${parsed.hostname.replace(/^www\./, "")}${path.length > 42 ? `${path.slice(0, 40)}…` : path}`;
  } catch {
    return url;
  }
}

function summaryOf(batch: OfficeBatch) {
  const left = batch.sources.filter((source) => source.status === "pending").length;
  return `${batchLabel(batch)}，${batch.sources.length} 個網址剩 ${left} 個`;
}

/** 交給糯糯時，糯糯的聊天紀錄也記一筆（跟其他訊息照時間排）。 */
export function handOver(batch: OfficeBatch) {
  if (!batch.products.length) return;
  postToChat("glasses", { text: `莓莓交來 ${batchLabel(batch)}：${batch.products.length} 件商品。點上面的批次單開始設定。` });
}

export type CollectOutcome = { batch: OfficeBatch; stopped: boolean };

/** 抓完這張批次單還在排隊的網址，再翻譯品名、交給糯糯。同一張不會跑兩份。 */
export async function runCollect(start: OfficeBatch): Promise<CollectOutcome> {
  if (run.running[start.id]) return { batch: start, stopped: false };
  let batch = start;
  set({ stopped: run.stopped.filter((id) => id !== start.id), summary: summaryOf(batch) });
  setRunning(batch.id, "start");
  releaseQueue("strawberry");
  try {
    for (let step = 0; step < OFFICE_BATCH_URL_LIMIT + OFFICE_BATCH_PRODUCT_LIMIT + 4; step += 1) {
      const next = batch.sources.find((source) => source.status === "pending");
      if (!next) break;
      // 按了停止：上一個網址已經抓完，剩下的不抓
      if (run.stopping) {
        const done = batch.sources.filter((source) => source.status !== "pending").length;
        const left = batch.sources.filter((source) => source.status === "pending").map((source) => shortUrl(source.url));
        set({ stopped: [...run.stopped, batch.id] });
        postToChat("strawberry", {
          text: `${batchLabel(batch)} 已停止：抓完 ${done} 個網址（${batch.products.length} 件商品），還有 ${left.length} 個網址沒抓：\n${listLeft(left)}\n在上面的批次單按「繼續」接著抓，或按「不做了」把已抓到的商品交給糯糯。`,
        });
        return { batch, stopped: true };
      }
      setRunning(batch.id, next.url);
      if (step > 0) await pause(700);
      batch = (await batchAction({ action: "extract", id: batch.id, url: next.url })).batch;
      set({ summary: summaryOf(batch) });
    }
    setRunning(batch.id, "finish");
    if (batch.status === "collecting") {
      batch = (await batchAction({ action: "finish", id: batch.id })).batch;
      if (batch.status === "ready") handOver(batch);
    }
    // 分類頁超過一批上限：問要不要再開一批抓剩下的（出確認卡，她按了才開）
    // 等「採集完成」那則先出現，再問（完成訊息是呼叫的地方在抓完後才發）
    for (const source of batch.sources) {
      if (!source.more) continue;
      const more = source.more;
      window.setTimeout(() => postToChat("strawberry", {
        text: `這個分類頁還有 ${more.count} 件${more.atLeast ? "以上" : ""}沒抓（一批最多 ${OFFICE_BATCH_PRODUCT_LIMIT} 件）。要再開一批抓剩下的嗎？`,
        collectUrls: [more.nextUrl],
      }), 400);
    }
    return { batch, stopped: false };
  } finally {
    setRunning(start.id, null);
  }
}

/** 先開好批次單但不抓（排在後面時用：重新整理後批次單還在，可以按「繼續」）。 */
export async function createCollect(urls: string[]) {
  return (await batchAction({ action: "create", urls })).batch;
}

/** 聊天貼網址：開一張新的批次單開始抓。 */
export async function startCollect(urls: string[]): Promise<CollectOutcome> {
  // 開批次單也算在工作中，才不會同時開始兩件
  const key = `create:${Date.now()}`;
  set({ summary: `新批次單，${urls.length} 個網址` });
  setRunning(key, "create");
  let batch: OfficeBatch;
  try {
    batch = (await batchAction({ action: "create", urls })).batch;
  } catch (error) {
    setRunning(key, null);
    throw error;
  }
  // runCollect 一呼叫就會登記這張批次單在跑，之後才拿掉「開批次單」，中間不會被當成閒著
  const outcome = runCollect(batch);
  setRunning(key, null);
  return outcome;
}

/** 停下來的批次單按「不做了」：還沒抓的網址不抓了，已抓到的商品照常交給糯糯。 */
export async function skipRest(batch: OfficeBatch) {
  if (run.running[batch.id]) return batch;
  setRunning(batch.id, "finish");
  try {
    const saved = (await batchAction({ action: "collect-skip", id: batch.id })).batch;
    if (saved.status === "ready") handOver(saved);
    return saved;
  } finally {
    set({ stopped: run.stopped.filter((id) => id !== batch.id) });
    setRunning(batch.id, null);
    releaseQueue("strawberry");
  }
}
