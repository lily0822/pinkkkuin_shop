"use client";

import { useSyncExternalStore } from "react";
import { batchAction } from "./office-batches-client";
import { batchLabel, type OfficeBatch } from "./office-batch-types";
import { postToChat } from "./office-chat-bus";
import { listLeft, registerStopper, releaseQueue, reportWork } from "./office-work";

// 糯糯的上架迴圈（一筆一筆呼叫 publish-item）。放在模組層級、不綁在商品表
// 元件上：商品表縮小／關掉、切到其他企鵝都會繼續跑；只有整個辦公室分頁
// 關掉或重新整理才會停，下次打開由糯糯問「要繼續嗎？」。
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

const idle: PublishRun = { running: false, stopping: false, stopped: false, queued: false, label: "", message: "", finishedAt: 0, done: 0, total: 0, batchNo: "" };
let runs: Record<string, PublishRun> = {};
const listeners = new Set<() => void>();

function report() {
  const active = Object.values(runs).find((run) => run.running);
  reportWork("glasses", {
    busy: Boolean(active),
    stopping: Boolean(active?.stopping),
    summary: active ? `${active.batchNo} 上架中，${active.total} 件剩 ${active.total - active.done} 件` : "",
  });
}

function set(id: string, changes: Partial<PublishRun>) {
  runs = { ...runs, [id]: { ...(runs[id] ?? idle), ...changes } };
  listeners.forEach((listener) => listener());
  report();
}

registerStopper("glasses", () => {
  for (const [id, run] of Object.entries(runs)) {
    if (run.running && !run.stopping) set(id, { stopping: true });
  }
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePublishRuns() {
  return useSyncExternalStore(subscribe, () => runs, () => runs);
}

export function isRunningHere(id: string) {
  return Boolean(runs[id]?.running);
}

function warnBeforeLeave(event: BeforeUnloadEvent) {
  if (Object.values(runs).some((run) => run.running)) event.preventDefault();
}

/** 排在別張後面：先標成排隊中，輪到時再由 office-work 呼叫 runPublish。 */
export function markQueued(batch: OfficeBatch) {
  set(batch.id, { queued: true, stopped: false, message: "", label: "", batchNo: batchLabel(batch) });
}

/** 跑完這張批次單還沒成功的商品，最後整理結果。重複呼叫同一張不會跑兩份。 */
export async function runPublish(batch: OfficeBatch) {
  if (runs[batch.id]?.running) return;
  const total = batch.publish?.items.length ?? 0;
  const pendingItems = (batch.publish?.items ?? []).filter((item) => !batch.publish?.results[item.productId]?.ok);
  const alreadyDone = total - pendingItems.length;
  set(batch.id, {
    running: true, stopping: false, stopped: false, queued: false, label: "準備上架…", message: "",
    done: alreadyDone, total, batchNo: batchLabel(batch),
  });
  releaseQueue("glasses");
  window.addEventListener("beforeunload", warnBeforeLeave);
  let stopped = false;
  try {
    let latest = batch;
    for (let index = 0; index < pendingItems.length; index += 1) {
      // 按了停止：上一個商品已經整個寫完，剩下的不做
      if (runs[batch.id]?.stopping) {
        stopped = true;
        const left = pendingItems.slice(index).map((item) => item.name);
        set(batch.id, {
          stopped: true,
          message: `已停止：這次上架了 ${index} 件，還有 ${left.length} 件沒上架：\n${listLeft(left)}\n按「繼續」接著上架剩下的，或按「不做了」丟掉剩下的。`,
        });
        break;
      }
      set(batch.id, { label: `上架中 ${alreadyDone + index + 1}／${total}：${pendingItems[index].name}`, done: alreadyDone + index });
      latest = (await batchAction({ action: "publish-item", id: latest.id, productId: pendingItems[index].productId })).batch;
    }
    if (!stopped) {
      set(batch.id, { label: "整理結果…", done: total });
      latest = (await batchAction({ action: "publish-finish", id: latest.id })).batch;
      const all = latest.publish?.items ?? [];
      const okCount = all.filter((item) => latest.publish?.results[item.productId]?.ok).length;
      set(batch.id, {
        message: `上架結果：成功 ${okCount} 筆，失敗 ${all.length - okCount} 筆。${all.length - okCount ? "失敗的可以修改後再按「確認上架」重試。" : ""}`,
      });
    }
  } catch (error) {
    set(batch.id, { message: error instanceof Error ? `上架中斷：${error.message}` : "上架中斷，請再按「繼續上架」。" });
  } finally {
    // 結果也放進糯糯的聊天紀錄，跟其他訊息照時間排
    postToChat("glasses", { text: `${batchLabel(batch)} ${runs[batch.id]?.message ?? ""}`.trim() });
    set(batch.id, { running: false, stopping: false, label: "", finishedAt: Date.now() });
    if (!Object.values(runs).some((run) => run.running)) window.removeEventListener("beforeunload", warnBeforeLeave);
  }
}

/** 停下來（或上次中斷）的批次單按「不做了」：沒上架的商品丟掉，已經上架的照常留著。 */
export async function dropRest(batch: OfficeBatch) {
  if (runs[batch.id]?.running) return;
  try {
    const { batch: saved } = await batchAction({ action: "publish-drop", id: batch.id });
    const items = saved.publish?.items ?? [];
    const okCount = items.filter((item) => saved.publish?.results[item.productId]?.ok).length;
    const message = !items.length
      ? "剩下的不做了：這批一件都還沒上架，批次單回到「待上架」，之後可以重新按「確認上架」。"
      : `剩下的不做了：上架成功 ${okCount} 件${items.length - okCount ? `，失敗 ${items.length - okCount} 件` : ""}。`;
    set(batch.id, { stopped: false, queued: false, message });
    postToChat("glasses", { text: `${batchLabel(batch)} ${message}` });
  } catch (error) {
    set(batch.id, { message: error instanceof Error ? error.message : "沒有成功，請再按一次「不做了」。" });
  } finally {
    releaseQueue("glasses");
  }
}
