"use client";

import { batchAction } from "./office-batches-client";
import { batchLabel, type OfficeBatch } from "./office-batch-types";
import { postToChat } from "./office-chat-bus";
import { consumeFront, releaseQueue } from "./office-work";
import { getJobs, jobAction, useJobs, type JobView } from "./office-jobs-client";

// 糯糯的上架：現在由伺服器一筆一筆做（office_jobs，kind=publish），重新整理、關網頁都不影響。
// 這裡負責「建立工作」和把工作現況整理成畫面要的樣子。
// 按停止：手上這個商品（含圖片、規格）寫完才停；系列在「確認上架」時就整個建好，不會建一半。

export type PublishRun = {
  running: boolean;
  // 按了停止，這個商品寫完就停
  stopping: boolean;
  // 使用者按停止停下來的（還有沒上架的商品，等「繼續」或「不做了」）
  stopped: boolean;
  // 排在別張批次單後面，還沒開始
  queued: boolean;
  // 目前進度說明，例如「上架中 3／8：…」
  label: string;
  // 跑完的結果或中斷原因
  message: string;
  finishedAt: number;
  done: number;
  total: number;
  batchNo: string;
};

function runOf(job: JobView): PublishRun {
  const finished = job.status === "done" || job.status === "failed" || job.status === "stopped";
  return {
    running: job.status === "running",
    stopping: job.status === "running" && job.stopRequested,
    stopped: job.held,
    queued: job.status === "queued",
    label: job.status === "running" ? job.progress.label ?? "" : "",
    message: finished ? job.message || job.error : "",
    finishedAt: job.finishedAt ? Date.parse(job.finishedAt) : 0,
    done: job.progress.done ?? 0,
    total: job.progress.total ?? 0,
    batchNo: job.title.match(/批次 #\d+/)?.[0] ?? "",
  };
}

// 同一份工作現況只轉換一次（useSyncExternalStore 的快照要穩定）
let cacheKey: unknown = null;
let cache: Record<string, PublishRun> = {};

function runsFrom(store: { active: JobView[]; recent: JobView[] }) {
  const key = [store.active, store.recent];
  if (Array.isArray(cacheKey) && cacheKey[0] === key[0] && cacheKey[1] === key[1]) return cache;
  const runs: Record<string, PublishRun> = {};
  // 最近完成的先放，進行中的蓋過去（同一張批次單以進行中的為準）
  for (const job of [...store.recent, ...store.active].filter((item) => item.kind === "publish" && item.batchId)) {
    const previous = runs[job.batchId as string];
    if (previous && job.status === "done" && previous.finishedAt > Date.parse(job.finishedAt ?? "")) continue;
    runs[job.batchId as string] = runOf(job);
  }
  cacheKey = key;
  cache = runs;
  return runs;
}

export function usePublishRuns() {
  return runsFrom(useJobs());
}

export function isRunningHere(id: string) {
  return Boolean(runsFrom(getJobs())[id]?.running);
}

/** 排在別張後面：伺服器會自己排隊，這裡不用做事。 */
export function markQueued(batch: OfficeBatch) {
  void batch;
}

/** 建立這張批次單的上架工作（沒別的在做就馬上開始，不然排隊）。同一張不會建兩份。 */
export async function runPublish(batch: OfficeBatch) {
  const job = await jobAction({ action: "create", kind: "publish", batchId: batch.id, front: consumeFront() });
  return job;
}

/** 停下來（或上次中斷）的批次單按「不做了」：沒上架的商品丟掉，已經上架的照常留著。 */
export async function dropRest(batch: OfficeBatch) {
  try {
    const { batch: saved } = await batchAction({ action: "publish-drop", id: batch.id });
    const held = getJobs().active.find((job) => job.kind === "publish" && job.batchId === batch.id && (job.held || job.status === "waiting"));
    if (held) await jobAction({ action: "drop", id: held.id, message: "剩下的不做了。" }).catch(() => undefined);
    const items = saved.publish?.items ?? [];
    const okCount = items.filter((item) => saved.publish?.results[item.productId]?.ok).length;
    const message = !items.length
      ? "剩下的不做了：這批一件都還沒上架，批次單回到「待上架」，之後可以重新按「確認上架」。"
      : `剩下的不做了：上架成功 ${okCount} 件${items.length - okCount ? `，失敗 ${items.length - okCount} 件` : ""}。`;
    postToChat("glasses", { text: `${batchLabel(batch)} ${message}` });
  } finally {
    releaseQueue("glasses");
  }
}
