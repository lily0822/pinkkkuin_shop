"use client";

import { useSyncExternalStore } from "react";

// 📦 箱箱 填集運單的工作紀錄（存資料庫 office_fill_jobs，換電腦也看得到），給辦公室下方的工作框用。
// 只送訂單編號、來源、包裹數、件數、各結果數量；不送單號、商品明細、截圖。
// 另外記「確認表裡還沒送出的包裹」摘要（只在這台電腦，給工作框的「等待中」用）。

export type FillJob = {
  id: string;
  orderNos: string[];
  source: string;
  parcels: number;
  items: number;
  tryOnly: boolean;
  status: "running" | "stopped" | "waiting" | "done";
  success: number;
  tried: number;
  skipped: number;
  notfound: number;
  failed: number;
  finishedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type FillCounts = Pick<FillJob, "success" | "tried" | "skipped" | "notfound" | "failed">;
// 確認表裡還沒送出的包裹（訂單編號或來源、包裹數、件數）
export type PendingTable = { title: string; parcels: number; items: number; at: number } | null;

type Store = { jobs: FillJob[]; loaded: boolean; error: string; pending: PendingTable };

const API = "/api/ai-office/matcha/jobs";
let store: Store = { jobs: [], loaded: false, error: "", pending: null };
const listeners = new Set<() => void>();
let timer: number | undefined;

function emit(changes: Partial<Store>) {
  store = { ...store, ...changes };
  listeners.forEach((listener) => listener());
}

function upsert(job: FillJob) {
  emit({ jobs: [job, ...store.jobs.filter((item) => item.id !== job.id)].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
}

export async function refreshFillJobs() {
  try {
    const response = await fetch(API, { cache: "no-store" });
    const reply = await response.json().catch(() => null) as { ok: boolean; jobs?: FillJob[]; error?: string } | null;
    // 主站（不是辦公室網站）沒有這支 API：當作沒有紀錄
    if (response.status === 404) emit({ loaded: true, error: "" });
    else if (!response.ok || !reply?.ok) emit({ loaded: true, error: reply?.error || "箱箱的工作紀錄讀不到。" });
    else emit({ loaded: true, error: "", jobs: reply.jobs ?? [] });
  } catch {
    emit({ loaded: true, error: "連不上辦公室伺服器。" });
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    void refreshFillJobs();
    timer = window.setInterval(() => { if (document.visibilityState === "visible") void refreshFillJobs(); }, 30_000);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.clearInterval(timer);
  };
}

const serverSnapshot: Store = { jobs: [], loaded: false, error: "", pending: null };

export function useFillJobs() {
  return useSyncExternalStore(subscribe, () => store, () => serverSnapshot);
}

export function setPendingTable(pending: PendingTable) {
  const current = store.pending;
  if (current?.title === pending?.title && current?.parcels === pending?.parcels && current?.items === pending?.items) return;
  emit({ pending });
}

async function post(body: Record<string, unknown>) {
  const response = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const reply = await response.json().catch(() => null) as { ok: boolean; job?: FillJob } | null;
  if (!response.ok || !reply?.ok || !reply.job) return null;
  upsert(reply.job);
  return reply.job;
}

/** 按「確認送出」時開一筆紀錄；存不進去也不影響填寫（回傳 null）。 */
export async function startFillJob(info: { orderNos: string[]; source: string; parcels: number; items: number; tryOnly: boolean }) {
  try {
    return (await post({ action: "start", ...info }))?.id ?? null;
  } catch {
    return null;
  }
}

/** 更新紀錄的狀態和數量；失敗就算了（不影響填寫）。 */
export async function updateFillJob(id: string, status: FillJob["status"], counts: FillCounts) {
  try {
    await post({ action: "update", id, status, ...counts });
  } catch {
    // 不影響填寫
  }
}
