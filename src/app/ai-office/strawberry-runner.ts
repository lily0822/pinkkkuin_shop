"use client";

import { batchAction } from "./office-batches-client";
import { batchLabel, type OfficeBatch } from "./office-batch-types";
import { postToChat } from "./office-chat-bus";
import { consumeFront } from "./office-work";
import { jobAction, useJobs, type JobView } from "./office-jobs-client";

// 🍓 莓莓的採集：現在由伺服器做（office_jobs，kind=collect），這裡只負責
// 「開批次單、建立工作」和把工作現況整理成畫面要的樣子。重新整理、關網頁都不影響採集。
// 按停止：手上這個網址抓完就停，剩下的網址留在批次單裡，可以按「繼續」接著抓，或按「不做了」把已抓到的交給糯糯。

export type CollectRun = {
  // 正在跑的批次單：值是目前在抓的網址（或進度文字），"finish" 是在翻譯品名、整理批次單
  running: Record<string, string>;
  // 按了停止，手上這個網址抓完就停
  stopping: boolean;
  // 停下來、等「繼續」或「不做了」的批次單 id
  stopped: string[];
  summary: string;
};

function labelOf(job: JobView) {
  if (/^翻譯|整理/.test(job.progress.label ?? "")) return "finish";
  return job.progress.url ?? "start";
}

/** 工作現況 → 畫面用的樣子（url 比對靠進度文字，所以只認得顯示用的短網址，批次單卡片會自己比對）。 */
export function useCollectRun(): CollectRun {
  const { active } = useJobs();
  const jobs = active.filter((job) => job.kind === "collect");
  const running: Record<string, string> = {};
  for (const job of jobs) if (job.status === "running" && job.batchId) running[job.batchId] = labelOf(job);
  return {
    running,
    stopping: jobs.some((job) => job.status === "running" && job.stopRequested),
    stopped: jobs.filter((job) => job.held && job.batchId).map((job) => job.batchId as string),
    summary: jobs.find((job) => job.status === "running")?.title ?? "",
  };
}

/** 採集完成時伺服器會自己通知糯糯；這裡給「不做了」「補抓 HTML」這類畫面動作用。 */
export function handOver(batch: OfficeBatch) {
  if (!batch.products.length) return;
  postToChat("glasses", { text: `莓莓交來 ${batchLabel(batch)}：${batch.products.length} 件商品。點上面的批次單開始設定。` });
}

export type CollectOutcome = { batch: OfficeBatch; stopped: boolean };

/** 建立這張批次單的採集工作（沒別的在做就馬上開始，不然排隊）。同一張不會建兩份。 */
export async function runCollect(batch: OfficeBatch): Promise<CollectOutcome> {
  await jobAction({ action: "create", kind: "collect", batchId: batch.id, front: consumeFront() });
  return { batch, stopped: false };
}

/** 先開好批次單但不抓。 */
export async function createCollect(urls: string[]) {
  return (await batchAction({ action: "create", urls })).batch;
}

/** 聊天貼網址：開一張新的批次單，建立採集工作。 */
export async function startCollect(urls: string[]): Promise<CollectOutcome> {
  const front = consumeFront();
  const batch = (await batchAction({ action: "create", urls })).batch;
  await jobAction({ action: "create", kind: "collect", batchId: batch.id, front });
  return { batch, stopped: false };
}

/** 停下來的批次單按「不做了」：還沒抓的網址不抓了，已抓到的商品照常交給糯糯。 */
export async function skipRest(batch: OfficeBatch) {
  const saved = (await batchAction({ action: "collect-skip", id: batch.id })).batch;
  const held = (await import("./office-jobs-client")).getJobs().active.find((job) => job.kind === "collect" && job.batchId === batch.id && job.held);
  if (held) await jobAction({ action: "drop", id: held.id, message: "剩下的網址不抓了。" }).catch(() => undefined);
  if (saved.status === "ready") handOver(saved);
  return saved;
}

/** 停下來的批次單按「繼續」：叫伺服器接著抓。 */
export async function resumeCollect(batch: OfficeBatch) {
  const held = (await import("./office-jobs-client")).getJobs().active.find((job) => job.kind === "collect" && job.batchId === batch.id && job.held);
  if (held) { await jobAction({ action: "resume", id: held.id }); return; }
  await jobAction({ action: "create", kind: "collect", batchId: batch.id, front: consumeFront() });
}
