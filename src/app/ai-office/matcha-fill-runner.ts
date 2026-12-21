"use client";

import type { Parcel } from "./matcha-parsers";
import { consumeFront } from "./office-work";
import { getJobs, jobAction, refreshJobs, useJobs, type JobView } from "./office-jobs-client";

// 📦 箱箱的填集運單：現在由伺服器一個包裹一個包裹做（office_jobs，kind=fill），
// 重新整理、關網頁都不影響；好購運登入失效時工作停在「等驗證碼」，下次打開辦公室輸入後接著填。
// 這裡負責「建立工作」和把工作現況整理成畫面要的樣子。
// 每個包裹的結果（成功／試填／跳過／找不到／失敗＋原因＋填寫紀錄）存在資料庫；截圖不存，所以重新整理後看不到截圖。

export type FillStatus = "success" | "tried" | "skipped" | "notfound" | "failed";

export type FillResult = {
  parcelId: string;
  tracking: string;
  status: FillStatus;
  reason: string;
  log: string[];
  // 截圖只在填的當下給畫面看，不存任何地方：伺服器做的工作沒有截圖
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
  queue: { id: string }[];
  results: FillResult[];
  finishedAt: number;
  // 每次需要重新登入就加 1，讓登入卡片重新讀狀態
  loginRequest: number;
  jobId: string | null;
};

export const statusLabels: Record<FillStatus, string> = {
  success: "成功", tried: "試填完成", skipped: "跳過", notfound: "找不到單號", failed: "失敗",
};

const idle: FillRun = {
  running: false, needLogin: false, stopping: false, stopped: false, tryOnly: true, label: "", done: 0, total: 0,
  queue: [], results: [], finishedAt: 0, loginRequest: 0, jobId: null,
};

let loginBump = 0;
// 使用者按「清空確認表」：這件工作的結果不再顯示
let dismissedJob = "";

function runOf(job: JobView): FillRun {
  const results: FillResult[] = (job.parcelResults ?? []).map((result) => ({
    parcelId: result.parcelId, tracking: result.tracking, status: (result.status as FillStatus) ?? "failed",
    reason: result.reason, log: result.log ?? [], screenshot: null, at: job.finishedAt ? Date.parse(job.finishedAt) : Date.parse(job.updatedAt),
  }));
  const done = new Set(results.map((result) => result.parcelId));
  const pending = job.status === "running" || job.status === "waiting" || job.held;
  return {
    running: job.status === "running",
    needLogin: job.status === "waiting",
    stopping: job.status === "running" && job.stopRequested,
    stopped: job.held,
    tryOnly: job.tryOnly,
    label: job.status === "running" ? job.progress.label ?? "" : "",
    done: job.progress.done ?? results.length,
    total: job.parcelCount,
    queue: pending ? job.parcelIds.filter((id) => !done.has(id)).map((id) => ({ id })) : [],
    results,
    finishedAt: job.status === "done" && job.finishedAt ? Date.parse(job.finishedAt) : 0,
    loginRequest: loginBump + (job.status === "waiting" ? Date.parse(job.updatedAt) || 1 : 0),
    jobId: job.id,
  };
}

let cacheKey: unknown[] | null = null;
let cache: FillRun = idle;

function fillFrom(store: { active: JobView[]; recent: JobView[] }) {
  const key = [store.active, store.recent, loginBump, dismissedJob];
  if (cacheKey && cacheKey.every((item, index) => item === key[index])) return cache;
  const fills = [...store.active.filter((job) => job.kind === "fill"), ...store.recent.filter((job) => job.kind === "fill")]
    .filter((job) => job.id !== dismissedJob);
  // 進行中／等驗證碼／停住的優先，其次最近完成的
  const job = fills.find((item) => item.status === "running") ?? fills.find((item) => item.status === "waiting")
    ?? fills.find((item) => item.held) ?? fills.find((item) => item.status === "queued")
    ?? [...fills].sort((a, b) => Date.parse(b.finishedAt ?? b.updatedAt) - Date.parse(a.finishedAt ?? a.updatedAt))[0];
  cacheKey = key;
  cache = job ? runOf(job) : idle;
  return cache;
}

export function useFillRun(): FillRun {
  return fillFrom(useJobs());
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

/** 按下「確認送出」：建立填集運單的工作（沒別的在做就馬上開始，不然排隊）。 */
export async function startFill(parcels: Parcel[], tryOnly: boolean) {
  if (!parcels.length) return null;
  dismissedJob = "";
  return jobAction({
    action: "create", kind: "fill", tryOnly, front: consumeFront(),
    title: `填集運單 ${fillTitle(parcels)}${tryOnly ? "（試填）" : ""}`, orderNos: orderNosOf(parcels),
    parcels: parcels.map((parcel) => ({
      id: parcel.id, tracking: parcel.tracking.trim(), company: parcel.company, note: parcel.note,
      items: parcel.items.map(({ name, url, price, qty }) => ({ name, url, price, qty })),
    })),
  });
}

function heldOrWaiting() {
  return getJobs().active.find((job) => job.kind === "fill" && (job.held || job.status === "waiting"));
}

/** 停下來（或重新登入好購運）之後，接著填剩下的包裹。 */
export async function resumeFill() {
  const job = heldOrWaiting();
  if (job) await jobAction({ action: "resume", id: job.id });
}

/** 「不做了」／「先不要填了」：丟掉還沒填的包裹（確認表裡的包裹還在）。 */
export async function cancelQueue() {
  const job = heldOrWaiting();
  if (job) await jobAction({ action: "drop", id: job.id, message: "剩下的包裹不填了。" });
}

export function clearResults() {
  const job = getJobs().recent.find((item) => item.kind === "fill") ?? getJobs().active.find((item) => item.kind === "fill" && item.status === "done");
  if (job && job.status !== "running") dismissedJob = job.id;
  void refreshJobs();
}

/** 聊天裡箱箱發現好購運登入失效：讓上方的登入列重新讀狀態（會展開請她輸入驗證碼）。 */
export function refreshLogin() {
  loginBump += 1;
  void refreshJobs();
}
