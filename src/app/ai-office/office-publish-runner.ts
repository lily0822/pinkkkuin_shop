"use client";

import { useSyncExternalStore } from "react";
import { batchAction } from "./office-batches-client";
import { batchLabel, type OfficeBatch } from "./office-batch-types";
import { postToChat } from "./office-chat-bus";

// 糯糯的上架迴圈（一筆一筆呼叫 publish-item）。放在模組層級、不綁在商品表
// 元件上：商品表縮小／關掉、切到其他企鵝都會繼續跑；只有整個辦公室分頁
// 關掉或重新整理才會停，下次打開由糯糯問「要繼續嗎？」。

export type PublishRun = {
  running: boolean;
  // 目前進度說明，例如「上架中 3／8：…」
  label: string;
  // 跑完的結果或中斷原因
  message: string;
  finishedAt: number;
};

const idle: PublishRun = { running: false, label: "", message: "", finishedAt: 0 };
let runs: Record<string, PublishRun> = {};
const listeners = new Set<() => void>();

function set(id: string, changes: Partial<PublishRun>) {
  runs = { ...runs, [id]: { ...(runs[id] ?? idle), ...changes } };
  listeners.forEach((listener) => listener());
}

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

/** 跑完這張批次單還沒成功的商品，最後整理結果。重複呼叫同一張不會跑兩份。 */
export async function runPublish(batch: OfficeBatch) {
  if (runs[batch.id]?.running) return;
  set(batch.id, { running: true, label: "準備上架…", message: "" });
  window.addEventListener("beforeunload", warnBeforeLeave);
  try {
    let latest = batch;
    const pending = (latest.publish?.items ?? []).filter((item) => !latest.publish?.results[item.productId]?.ok);
    const total = latest.publish?.items.length ?? 0;
    const alreadyDone = total - pending.length;
    for (let index = 0; index < pending.length; index += 1) {
      set(batch.id, { label: `上架中 ${alreadyDone + index + 1}／${total}：${pending[index].name}` });
      latest = (await batchAction({ action: "publish-item", id: latest.id, productId: pending[index].productId })).batch;
    }
    set(batch.id, { label: "整理結果…" });
    latest = (await batchAction({ action: "publish-finish", id: latest.id })).batch;
    const all = latest.publish?.items ?? [];
    const okCount = all.filter((item) => latest.publish?.results[item.productId]?.ok).length;
    set(batch.id, {
      message: `上架結果：成功 ${okCount} 筆，失敗 ${all.length - okCount} 筆。${all.length - okCount ? "失敗的可以修改後再按「確認上架」重試。" : ""}`,
    });
  } catch (error) {
    set(batch.id, { message: error instanceof Error ? `上架中斷：${error.message}` : "上架中斷，請再按「繼續上架」。" });
  } finally {
    // 結果也放進糯糯的聊天紀錄，跟其他訊息照時間排
    postToChat("glasses", { text: `${batchLabel(batch)} ${runs[batch.id]?.message ?? ""}`.trim() });
    set(batch.id, { running: false, label: "", finishedAt: Date.now() });
    if (!Object.values(runs).some((run) => run.running)) window.removeEventListener("beforeunload", warnBeforeLeave);
  }
}
