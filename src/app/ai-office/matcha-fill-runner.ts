"use client";

import { useSyncExternalStore } from "react";
import { postToChat } from "./office-chat-bus";
import type { Parcel } from "./matcha-parsers";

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
  tryOnly: boolean;
  label: string;
  done: number;
  total: number;
  queue: Parcel[];
  results: FillResult[];
  finishedAt: number;
  // 每次需要重新登入就加 1，讓登入卡片重新讀狀態
  loginRequest: number;
};

const API = "/api/ai-office/matcha/fill";

let run: FillRun = {
  running: false, needLogin: false, tryOnly: true, label: "", done: 0, total: 0, queue: [], results: [], finishedAt: 0, loginRequest: 0,
};
const listeners = new Set<() => void>();

function set(changes: Partial<FillRun>) {
  run = { ...run, ...changes };
  listeners.forEach((listener) => listener());
}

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

async function loop() {
  set({ running: true, needLogin: false });
  window.addEventListener("beforeunload", warnBeforeLeave);
  try {
    while (run.queue.length) {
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
        postToChat("matcha", { text: `好購運的登入失效了。請在上面的「好購運登入」輸入驗證碼，登入後我會接著填剩下的 ${run.queue.length} 個包裹。` });
        return;
      }
      record({ parcelId: parcel.id, tracking: parcel.tracking, status: outcome.status, reason: outcome.reason, log: outcome.log, screenshot: outcome.screenshot, at: Date.now() });
      set({ queue: rest, done: run.done + 1 });
    }
    const counts = summary(run.results);
    const text = [
      counts.success && `成功 ${counts.success}`, counts.tried && `試填 ${counts.tried}`, counts.skipped && `跳過 ${counts.skipped}`,
      counts.notfound && `找不到單號 ${counts.notfound}`, counts.failed && `失敗 ${counts.failed}`,
    ].filter(Boolean).join("、");
    postToChat("matcha", { kind: "fill", text: `集運單${run.tryOnly ? "試填" : "填寫"}完成：${text || "沒有包裹"}。結果和截圖在確認表裡。` });
    await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "notify", ...counts }) }).catch(() => undefined);
    set({ finishedAt: Date.now() });
  } finally {
    set({ running: false, label: "" });
    window.removeEventListener("beforeunload", warnBeforeLeave);
  }
}

/** 按下「確認送出」：依序填這些包裹。正在跑的時候不會重複開始。 */
export function startFill(parcels: Parcel[], tryOnly: boolean) {
  if (run.running || !parcels.length) return;
  const ids = new Set(parcels.map((parcel) => parcel.id));
  set({
    tryOnly, queue: parcels, done: 0, total: parcels.length, needLogin: false,
    results: run.results.filter((result) => !ids.has(result.parcelId)),
  });
  void loop();
}

/** 重新登入好購運之後，接著填剩下的包裹。 */
export function resumeFill() {
  if (run.running || !run.needLogin || !run.queue.length) return;
  void loop();
}

export function cancelQueue() {
  if (run.running) return;
  set({ queue: [], needLogin: false, total: run.done });
}

export function clearResults() {
  if (run.running) return;
  set({ results: [], done: 0, total: 0, queue: [], needLogin: false, finishedAt: 0 });
}
