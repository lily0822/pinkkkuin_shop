"use client";

import { useSyncExternalStore } from "react";

// 辦公室工作的畫面端：工作在伺服器做（office_jobs），這裡只負責讀現況、下指令（建立、停止、繼續）。
// 重新整理、關網頁都不影響工作；回來時讀到的就是現況。

export type JobView = {
  id: string;
  station: "strawberry" | "glasses" | "matcha";
  kind: "collect" | "publish" | "fill";
  title: string;
  status: "queued" | "running" | "waiting" | "done" | "stopped" | "failed";
  batchId: string | null;
  progress: { done?: number; total?: number; label?: string; url?: string };
  error: string;
  stopRequested: boolean;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  // 使用者按停止停下來、還在等「繼續」或「不做了」
  held: boolean;
  // 卡住了的原因（空字串＝沒卡住）
  stuck: string;
  message: string;
  tryOnly: boolean;
  parcelIds: string[];
  parcelCount: number;
  parcelResults?: FillParcelResult[];
};

export type FillParcelResult = { parcelId: string; tracking: string; status: string; reason: string; log: string[]; shot?: string };

type Store = { active: JobView[]; recent: JobView[]; loaded: boolean; error: string };
const API = "/api/ai-office/jobs";
let store: Store = { active: [], recent: [], loaded: false, error: "" };
const listeners = new Set<() => void>();
let timer: number | undefined;
let inflight: Promise<void> | null = null;

function emit(changes: Partial<Store>) {
  store = { ...store, ...changes };
  listeners.forEach((listener) => listener());
}

export async function refreshJobs() {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const response = await fetch(API, { cache: "no-store" });
      const reply = await response.json().catch(() => null) as { ok: boolean; active?: JobView[]; recent?: JobView[]; error?: string } | null;
      // 主站（不是辦公室網站）沒有這支 API
      if (response.status === 404) emit({ loaded: true, error: "" });
      else if (!response.ok || !reply?.ok) emit({ loaded: true, error: reply?.error || "工作紀錄讀不到。" });
      else emit({ loaded: true, error: "", active: reply.active ?? [], recent: reply.recent ?? [] });
    } catch {
      emit({ loaded: true, error: "連不上辦公室伺服器。" });
    }
  })().finally(() => { inflight = null; });
  return inflight;
}

function schedule() {
  window.clearTimeout(timer);
  const busy = store.active.some((job) => job.status === "running" || job.status === "queued");
  timer = window.setTimeout(() => {
    if (document.visibilityState === "visible") void refreshJobs().finally(schedule);
    else schedule();
  }, busy ? 2_500 : 10_000);
}

let subscribers = 0;

function subscribe(listener: () => void) {
  listeners.add(listener);
  subscribers += 1;
  if (subscribers === 1) {
    void refreshJobs().finally(schedule);
    document.addEventListener("visibilitychange", onVisible);
  }
  return () => {
    listeners.delete(listener);
    subscribers -= 1;
    if (subscribers === 0) {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    }
  };
}

function onVisible() {
  if (document.visibilityState === "visible") void refreshJobs();
}

const serverSnapshot: Store = { active: [], recent: [], loaded: false, error: "" };

export function useJobs() {
  return useSyncExternalStore(subscribe, () => store, () => serverSnapshot);
}

export function getJobs() {
  return store;
}

export class JobRequestError extends Error {}

export async function jobAction(body: Record<string, unknown>): Promise<JobView> {
  const response = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const reply = await response.json().catch(() => null) as { ok: boolean; job?: JobView; error?: string } | null;
  if (!response.ok || !reply?.ok) throw new JobRequestError(reply?.error || "工作操作失敗，請稍後再試。");
  void refreshJobs();
  return reply.job as JobView;
}

/** 辦公室自我檢查：回傳要顯示在最上方的問題（空陣列＝正常）。主站沒有這支 API 就當沒問題。 */
export async function fetchHealth(): Promise<string[]> {
  try {
    const response = await fetch("/api/ai-office/health", { cache: "no-store" });
    if (response.status === 404) return [];
    const reply = await response.json().catch(() => null) as { ok?: boolean; problems?: string[] } | null;
    if (!reply) return [`伺服器連不到自己，工作會卡住：自我檢查沒有回應（HTTP ${response.status}）`];
    return (reply.problems ?? []).map((text) => text.startsWith("伺服器連不到自己") ? `伺服器連不到自己，工作會卡住：${text.replace(/^伺服器連不到自己：/, "")}` : text);
  } catch {
    return ["伺服器連不到自己，工作會卡住：自我檢查連不上辦公室伺服器"];
  }
}

/** 歷史紀錄／單件詳細（不放進輪詢的 store）。 */
export async function fetchHistory(station: string, options: { before?: string; q?: string; limit?: number }) {
  const params = new URLSearchParams({ history: "1", station, limit: String(options.limit ?? 20) });
  if (options.before) params.set("before", options.before);
  if (options.q) params.set("q", options.q);
  const response = await fetch(`${API}?${params}`, { cache: "no-store" });
  const reply = await response.json().catch(() => null) as { ok: boolean; jobs?: JobView[]; more?: boolean; error?: string } | null;
  if (!response.ok || !reply?.ok) throw new JobRequestError(reply?.error || "歷史紀錄讀不到。");
  return { jobs: reply.jobs ?? [], more: Boolean(reply.more) };
}

export async function fetchJob(id: string) {
  const response = await fetch(`${API}?id=${encodeURIComponent(id)}`, { cache: "no-store" });
  const reply = await response.json().catch(() => null) as { ok: boolean; job?: JobView; error?: string } | null;
  if (!response.ok || !reply?.ok || !reply.job) throw new JobRequestError(reply?.error || "這件工作讀不到。");
  return reply.job;
}
