"use client";

import { useSyncExternalStore } from "react";
import { postToChat } from "./office-chat-bus";
import type { Parcel } from "./matcha-parsers";
import { listLeft, registerStopper, releaseQueue, reportWork } from "./office-work";
import { startFillJob, updateFillJob, type FillCounts, type FillJob } from "./matcha-jobs";

// 📦 箱箱的填集運單迴圈（一個包裹一個請求）。放在模組層級：箱箱的視窗縮小、
// 切到其他企鵝都會繼續跑；只有整個辦公室分頁關掉或重新整理才會停。
// 好購運登入失效時先停下來（剩下的包裹留著），使用者輸入驗證碼登入後接著填。
// 截圖只留在這個分頁的記憶體裡給畫面看，不存任何地方。

export type FillStatus = "success" | "tried" | "skipped" | "notfound" | "failed";

export type FillResult = {
  parcelId: string;
  tracking: string;
  status: FillStatus;
  reason: string;
  log: string[];
  screenshot: string | null;
  at: number;
};

export type FillRun = {
  running: boolean;
  // 等使用者輸入驗證碼重新登入
  needLogin: boolean;
  // 按了停止：手上這個包裹填完（或試填完）就停
  stopping: boolean;
  // 使用者按停止停下來的（queue 裡是沒填的包裹，等「繼續」或「不做了」）
  stopped: boolean;
  tryOnly: boolean;
  label: string;
  done: number;
  total: number;
  queue: Parcel[];
  results: FillResult[];
  finishedAt: number;
  // 每次需要重新登入就加 1，讓登入卡片重新讀狀態
  loginRequest: number;
  // 這次「確認送出」的工作紀錄（存資料庫給工作框用）：紀錄 id、標題、包含的包裹
  jobId: string | null;
  jobTitle: string;
  jobParcelIds: string[];
  jobStartedAt: number;
};

const API = "/api/ai-office/matcha/fill";

let run: FillRun = {
  running: false, needLogin: false, stopping: false, stopped: false, tryOnly: true, label: "", done: 0, total: 0, queue: [], results: [], finishedAt: 0, loginRequest: 0,
  jobId: null, jobTitle: "", jobParcelIds: [], jobStartedAt: 0,
};
const listeners = new Set<() => void>();

function set(changes: Partial<FillRun>) {
  run = { ...run, ...changes };
  listeners.forEach((listener) => listener());
  reportWork("matcha", {
    busy: run.running,
    stopping: run.running && run.stopping,
    summary: run.running ? `集運單${run.tryOnly ? "試填" : "填寫"}，${run.total} 個包裹剩 ${run.queue.length} 個` : "",
  });
}

registerStopper("matcha", () => {
  if (run.running && !run.stopping) set({ stopping: true });
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useFillRun() {
  return useSyncExternalStore(subscribe, () => run, () => run);
}

function warnBeforeLeave(event: BeforeUnloadEvent) {
  if (run.running) event.preventDefault();
}

export const statusLabels: Record<FillStatus, string> = {
  success: "成功", tried: "試填完成", skipped: "跳過", notfound: "找不到單號", failed: "失敗",
};

function payload(parcel: Parcel) {
  return {
    company: parcel.company, tracking: parcel.tracking.trim(), note: parcel.note,
    items: parcel.items.map(({ name, url, price, qty }) => ({ name, url, price, qty })),
  };
}

async function fillOne(parcel: Parcel, tryOnly: boolean) {
  const response = await fetch(API, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "fill", parcel: payload(parcel), tryOnly }),
    signal: AbortSignal.timeout(75_000),
  });
  const reply = await response.json().catch(() => null) as
    | { ok: boolean; error?: string; status?: FillStatus | "expired"; reason?: string; log?: string[]; screenshot?: string | null }
    | null;
  if (!response.ok || !reply?.ok) return { status: "failed" as const, reason: reply?.error || "辦公室伺服器沒有正常回應。", log: [], screenshot: null };
  return { status: reply.status ?? "failed", reason: reply.reason ?? "", log: reply.log ?? [], screenshot: reply.screenshot ?? null };
}

function summary(results: FillResult[]) {
  const count = (status: FillStatus) => results.filter((result) => result.status === status).length;
  return { success: count("success"), tried: count("tried"), skipped: count("skipped"), notfound: count("notfound"), failed: count("failed") };
}

function record(result: FillResult) {
  // 同一個包裹重試時取代舊結果
  set({ results: [...run.results.filter((item) => item.parcelId !== result.parcelId), result] });
}

// 工作紀錄的更新照順序送（紀錄 id 要等「開紀錄」回來才知道）
let jobChain: Promise<string | null> = Promise.resolve(null);

function jobCounts(): FillCounts {
  const ids = new Set(run.jobParcelIds);
  const mine = run.results.filter((result) => ids.has(result.parcelId));
  const count = (status: FillStatus) => mine.filter((result) => result.status === status).length;
  return { success: count("success"), tried: count("tried"), skipped: count("skipped"), notfound: count("notfound"), failed: count("failed") };
}

function syncJob(status: FillJob["status"]) {
  const counts = jobCounts();
  jobChain = jobChain.then(async (id) => {
    if (id) await updateFillJob(id, status, counts);
    return id;
  });
}

/** 工作框用的標題：訂單編號（讀得到的話），否則訂單來源。 */
export function fillTitle(parcels: Parcel[]) {
  const orderNos = orderNosOf(parcels);
  const items = parcels.reduce((total, parcel) => total + parcel.items.length, 0);
  const name = orderNos.length ? orderNos.slice(0, 2).join("、") + (orderNos.length > 2 ? ` 等 ${orderNos.length} 張` : "") : parcels[0]?.source || "集運單";
  return `${name}（${parcels.length} 包裹 ${items} 件）`;
}

export function orderNosOf(parcels: Parcel[]) {
  return [...new Set(parcels.map((parcel) => parcel.orderNo || (/^CHIIKAWA-\d+$/i.test(parcel.note.trim()) ? parcel.note.trim().toUpperCase() : ""))
    .filter((value) => /^[A-Za-z0-9-]{3,40}$/.test(value)))];
}

async function loop() {
  set({ running: true, needLogin: false, stopping: false, stopped: false });
  releaseQueue("matcha");
  window.addEventListener("beforeunload", warnBeforeLeave);
  try {
    let doneThisTime = 0;
    while (run.queue.length) {
      // 按了停止：上一個包裹已經填完（或試填完），剩下的不填
      if (run.stopping) {
        const left = run.queue.map((parcel) => parcel.tracking || "（沒有單號）");
        set({ stopped: true, label: "" });
        syncJob("stopped");
        postToChat("matcha", {
          kind: "fill",
          text: `集運單${run.tryOnly ? "試填" : "填寫"}已停止：這次做完 ${doneThisTime} 個包裹，還有 ${left.length} 個沒填：\n${listLeft(left)}\n在確認表裡按「繼續」接著填，或按「不做了」丟掉剩下的。`,
        });
        return;
      }
      const [parcel, ...rest] = run.queue;
      set({ label: `${run.tryOnly ? "試填" : "填寫"}中 ${run.done + 1}／${run.total}：${parcel.tracking}` });
      let outcome: Awaited<ReturnType<typeof fillOne>>;
      try {
        outcome = await fillOne(parcel, run.tryOnly);
      } catch {
        outcome = { status: "failed", reason: "連不上辦公室伺服器（或等太久），可以再試一次。", log: [], screenshot: null };
      }
      if (outcome.status === "expired") {
        // 這個包裹還沒填：留在佇列最前面，等重新登入
        set({ needLogin: true, label: "", loginRequest: run.loginRequest + 1 });
        syncJob("waiting");
        postToChat("matcha", { text: `好購運的登入失效了。請在上面的「好購運登入」輸入驗證碼，登入後我會接著填剩下的 ${run.queue.length} 個包裹。` });
        return;
      }
      record({ parcelId: parcel.id, tracking: parcel.tracking, status: outcome.status, reason: outcome.reason, log: outcome.log, screenshot: outcome.screenshot, at: Date.now() });
      doneThisTime += 1;
      set({ queue: rest, done: run.done + 1 });
      syncJob("running");
    }
    const counts = summary(run.results);
    const text = [
      counts.success && `成功 ${counts.success}`, counts.tried && `試填 ${counts.tried}`, counts.skipped && `跳過 ${counts.skipped}`,
      counts.notfound && `找不到單號 ${counts.notfound}`, counts.failed && `失敗 ${counts.failed}`,
    ].filter(Boolean).join("、");
    postToChat("matcha", { kind: "fill", text: `集運單${run.tryOnly ? "試填" : "填寫"}完成：${text || "沒有包裹"}。結果和截圖在確認表裡。` });
    syncJob("done");
    await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "notify", ...counts }) }).catch(() => undefined);
    set({ finishedAt: Date.now() });
  } finally {
    set({ running: false, stopping: false, label: "" });
    window.removeEventListener("beforeunload", warnBeforeLeave);
  }
}

/**
 * 按下「確認送出」：依序填這些包裹。正在跑的時候不會重複開始。
 * 之前停下來還沒填的包裹如果也在裡面，排在新的後面（先做新的）。
 */
export function startFill(parcels: Parcel[], tryOnly: boolean) {
  if (run.running || !parcels.length) return;
  const leftover = new Set(run.stopped || run.needLogin ? run.queue.map((parcel) => parcel.id) : []);
  const ordered = [...parcels.filter((parcel) => !leftover.has(parcel.id)), ...parcels.filter((parcel) => leftover.has(parcel.id))];
  const ids = new Set(parcels.map((parcel) => parcel.id));
  set({
    tryOnly, queue: ordered, done: 0, total: ordered.length, needLogin: false, stopped: false,
    results: run.results.filter((result) => !ids.has(result.parcelId)),
    jobId: null, jobTitle: fillTitle(ordered), jobParcelIds: ordered.map((parcel) => parcel.id), jobStartedAt: Date.now(),
  });
  // 工作紀錄存不進去也照常填（例如資料庫還沒套用 migration）
  jobChain = startFillJob({
    orderNos: orderNosOf(ordered), source: ordered[0]?.source ?? "", parcels: ordered.length,
    items: ordered.reduce((total, parcel) => total + parcel.items.length, 0), tryOnly,
  }).then((id) => { set({ jobId: id }); return id; });
  void loop();
}

/** 停下來（或重新登入好購運）之後，接著填剩下的包裹。 */
export function resumeFill() {
  if (run.running || !(run.needLogin || run.stopped) || !run.queue.length) return;
  syncJob("running");
  void loop();
}

/** 「不做了」／「先不要填了」：丟掉還沒填的包裹（確認表裡的包裹還在）。 */
export function cancelQueue() {
  if (run.running) return;
  const dropped = run.queue.length;
  const wasStopped = run.stopped;
  set({ queue: [], needLogin: false, stopped: false, total: run.done });
  syncJob("done");
  if (wasStopped && dropped) postToChat("matcha", { text: `剩下的 ${dropped} 個包裹不填了（確認表裡的資料還在，之後可以再按「確認送出」）。` });
  releaseQueue("matcha");
}

export function clearResults() {
  if (run.running) return;
  set({ results: [], done: 0, total: 0, queue: [], needLogin: false, stopped: false, finishedAt: 0 });
}

/** 聊天裡箱箱發現好購運登入失效：讓上方的登入列重新讀狀態（會展開請她輸入驗證碼）。 */
export function refreshLogin() {
  set({ loginRequest: run.loginRequest + 1 });
}
