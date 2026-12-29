"use client";

import { useEffect, useRef, useState } from "react";
import { batchAction, useOfficeBatches } from "./office-batches-client";
import { batchLabel, batchStatusLabels, type OfficeBatch, type OfficeSource } from "./office-batch-types";
import type { OfficeTask, OfficeTaskRequest } from "./office-tasks";
import OfficeBatchList, { revealBatch } from "./office-batch-list";
import { postToChat } from "./office-chat-bus";
import { handOver, resumeCollect, skipRest, useCollectRun } from "./strawberry-runner";
import { askBeforeNewWork, requestStop, scheduleWork, useWork } from "./office-work";

// 🍓 莓莓：採集員。聊天框貼網址 → 建一張批次單 → 一個網址一個網址用程式抓
// → 品名一次整批翻譯 → 交給糯糯。交出去之後馬上可以接下一批。
// 採集迴圈在 strawberry-runner.ts（模組層級），這裡只負責畫批次單和按鈕。

function shortUrl(url: string) {
  try {
    const parsed = new URL(url);
    const path = decodeURIComponent(parsed.pathname + parsed.search).replace(/\/$/, "");
    return `${parsed.hostname.replace(/^www\./, "")}${path.length > 42 ? `${path.slice(0, 40)}…` : path}`;
  } catch {
    return url;
  }
}

function sourceLabel(source: OfficeSource, working: boolean) {
  if (working) return "處理中";
  if (source.status === "pending") return "排隊中";
  if (source.status === "failed") return "失敗";
  if (source.status === "skipped") return "沒抓";
  return source.count ? `完成 ${source.count} 筆` : "完成";
}

export function summarize(batch: OfficeBatch) {
  const failed = batch.sources.filter((source) => source.status === "failed");
  const skipped = batch.sources.filter((source) => source.status === "skipped").length;
  const lines = [
    batch.products.length
      ? `${batchLabel(batch)} 採集完成：${batch.products.length} 件商品，已交給糯糯。`
      : `${batchLabel(batch)} 沒有抓到商品。`,
    skipped ? `停止後不做了：${skipped} 個網址沒抓。` : "",
    ...failed.slice(0, 4).map((source) => `✗ ${shortUrl(source.url)}：${source.reason}`),
    failed.some((source) => source.needsHtml) ? "抓不到的網址，可以在上面的進度卡片按「上傳另存的網頁」補抓。" : "",
    batch.products.some((product) => !product.translated) ? "有品名沒翻譯成功，先保留日文，糯糯那邊會標黃色。" : "",
  ];
  return lines.filter(Boolean).join("\n");
}

export default function StrawberryCollect({ onTask, taskRequest }: { onTask: (task?: OfficeTask) => void; taskRequest?: OfficeTaskRequest }) {
  const { batches } = useOfficeBatches();
  const collect = useCollectRun();
  const work = useWork("strawberry");
  const [uploading, setUploading] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  // 工作框或工位徽章點進來：展開並捲到那張批次單
  const seenRequest = useRef(0);
  useEffect(() => {
    if (taskRequest?.workstation !== "strawberry" || taskRequest.sequence === seenRequest.current) return;
    seenRequest.current = taskRequest.sequence;
    revealBatch(taskRequest.id);
  }, [taskRequest]);
  const running: Record<string, string> = { ...collect.running, ...uploading };
  // 排在別的批次後面、還沒開始抓的批次單
  const queuedIds = new Set(work.queue.map((item) => item.id).filter(Boolean));

  // 還沒處理完的（採集中／待上架／上架中／失敗）列在清單；已完成的收進「已完成」
  const pending = batches.filter((batch) => batch.status !== "done");
  const finished = batches.filter((batch) => batch.status === "done");
  const doneOf = (batch: OfficeBatch) => batch.sources.filter((source) => source.status !== "pending").length;

  /** 繼續抓停下來的批次單：別的批次單正在抓時，先問要怎麼做。 */
  async function resume(batch: OfficeBatch) {
    const left = batch.sources.length - doneOf(batch);
    const choice = await askBeforeNewWork("strawberry", "莓莓", `繼續${batchLabel(batch)}（剩 ${left} 個網址）`);
    if (!choice) return;
    setNotice("");
    scheduleWork("strawberry", choice, {
      summary: `繼續${batchLabel(batch)}，剩 ${left} 個網址`,
      start: () => resumeCollect(batch).catch((error) => setNotice(error instanceof Error ? error.message : "採集中斷。")),
    });
  }

  async function giveUp(batch: OfficeBatch) {
    setNotice("");
    try {
      const text = summarize(await skipRest(batch));
      setNotice(text);
      postToChat("strawberry", { text });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "沒有成功，請再按一次「不做了」。");
    }
  }

  async function uploadHtml(batch: OfficeBatch, source: OfficeSource, file: File | undefined) {
    if (!file) return;
    if (file.size > 3_000_000) { setNotice("網頁檔不能超過 3 MB。"); return; }
    setNotice("");
    setUploading((current) => ({ ...current, [batch.id]: source.url }));
    let continueWith: OfficeBatch | null = null;
    try {
      const { batch: updated } = await batchAction({ action: "extract", id: batch.id, url: source.url, html: await file.text() });
      const result = updated.sources.find((item) => item.url === source.url);
      if (result?.status === "failed") setNotice(`還是讀不到：${result.reason}`);
      else if (updated.status === "collecting" && !collect.running[updated.id]) continueWith = updated;
      else {
        setNotice(`已補抓 ${result?.count ?? 0} 筆，${updated.status === "ready" ? "已交給糯糯" : "批次還在採集中"}。`);
        if (updated.status === "ready" && batch.status !== "ready") handOver(updated);
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "上傳失敗，請再試一次。");
    } finally {
      setUploading((current) => {
        const next = { ...current };
        delete next[batch.id];
        return next;
      });
    }
    // 補完這個網址後批次還在採集中：照「繼續」的方式接著抓剩下的
    if (continueWith) await resume(continueWith);
  }

  // 工位上的小徽章：這個分頁正在採集時顯示進度；停下來（或上次中斷）、有網址等你補 HTML 時顯示「需要處理」
  const collecting = batches.find((batch) => batch.status === "collecting" && collect.running[batch.id]);
  const paused = batches.find((batch) => batch.status === "collecting" && !running[batch.id] && !queuedIds.has(batch.id));
  const stuck = batches.find((batch) => !batch.publish && batch.sources.some((source) => source.status === "failed" && source.needsHtml));
  const badgeKey = collecting ? `w:${collecting.id}:${doneOf(collecting)}:${collecting.sources.length}`
    : paused ? `p:${paused.id}:${doneOf(paused)}` : stuck ? `i:${stuck.id}` : "";
  useEffect(() => {
    if (collecting) {
      onTask({
        id: collecting.id, state: "working", kind: "import", title: `${batchLabel(collecting)} 採集中`, detail: collecting.sources.some((source) => source.status === "pending" && !source.from && /^https:\/\/chiikawa-pocket-goods-store\.com\/products\/?(\?|$)/.test(source.url)) ? "打開列表頁中，會自動翻頁（比較慢是正常的）" : "正在讀取商品網址",
        sources: collecting.sourceUrls, done: doneOf(collecting), total: collecting.sources.length,
      });
    } else if (paused) {
      onTask({ id: paused.id, state: "issue", kind: "import", title: `${batchLabel(paused)} 採集停下來了`,
        detail: `還有 ${paused.sources.length - doneOf(paused)} 個網址沒抓，點這裡選「繼續」或「不做了」`, sources: paused.sourceUrls });
    } else if (stuck) {
      onTask({ id: stuck.id, state: "issue", kind: "import", title: `${batchLabel(stuck)} 有網址抓不到`, detail: "請上傳另存的網頁 HTML", sources: stuck.sourceUrls });
    } else onTask(undefined);
    // badgeKey 已經涵蓋需要更新的狀態
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [badgeKey, onTask]);

  return (
    <OfficeBatchList station="strawberry" className="office-collect" label="莓莓的批次單" pending={pending} done={finished}
      empty="目前沒有批次單。在下面貼商品網址就會開一張。"
      status={collecting ? `採集中 ${batchLabel(collecting)} ${doneOf(collecting)}／${collecting.sources.length}` : paused ? `已停止 ${batchLabel(paused)}・待處理 ${pending.length} 張` : undefined}
      renderItem={(batch) => {
        const active = running[batch.id];
        const mine = Boolean(collect.running[batch.id]);
        const done = doneOf(batch);
        const left = batch.sources.length - done;
        const queued = batch.status === "collecting" && !active && queuedIds.has(batch.id);
        const isPaused = batch.status === "collecting" && !active && !queued;
        return (
          <details key={batch.id} className="office-collect-card" open={batch.status === "collecting" || batch.sources.some((s) => s.status === "failed" && s.needsHtml) || undefined}>
            <summary>
              <strong>{batchLabel(batch)}</strong>
              <span className={`office-pill office-pill--${isPaused ? "failed" : batch.status}`}>{batch.status === "collecting" ? `${queued ? "排隊中" : isPaused ? "已停止" : "採集中"} ${done}／${batch.sources.length}` : batch.publish ? batchStatusLabels[batch.status] : batch.status === "ready" ? "已交給糯糯" : batchStatusLabels[batch.status]}</span>
              <small>{batch.products.length} 件商品</small>
            </summary>
            <ul className="office-collect-sources">
              {batch.sources.map((source) => {
                const working = active === source.url;
                return (
                  <li key={source.url} className={`is-${working ? "working" : source.status}`}>
                    <span className="office-collect-state">{sourceLabel(source, working)}</span>
                    <a href={source.url} target="_blank" rel="noreferrer" title={source.url}>{shortUrl(source.url)}</a>
                    {source.reason && <small>{source.reason}</small>}
                    {source.status === "failed" && source.needsHtml && !batch.publish && (
                      <label className="office-file-button">
                        上傳另存的網頁
                        <input type="file" accept=".html,.htm,text/html" disabled={Boolean(active)}
                          onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; void uploadHtml(batch, source, file); }} />
                      </label>
                    )}
                  </li>
                );
              })}
            </ul>
            {active === "finish" && <p className="office-collect-hint" role="status">正在翻譯品名、整理批次單…</p>}
            {mine && active !== "finish" && left > 0 && (
              <div className="office-work-stop">
                <button type="button" className="office-stop-button" disabled={work.stopping} onClick={() => requestStop("strawberry")}>
                  {work.stopping ? "做完這一件就停…" : "停止"}
                </button>
                {work.stopping && <small>這個網址抓完就停，剩下的網址留著</small>}
              </div>
            )}
            {isPaused && (
              <div className="office-work-stop">
                <p className="office-collect-hint">已停止：抓完 {done} 個網址，還有 {left} 個沒抓；已抓到的 {batch.products.length} 件商品留著。</p>
                <button type="button" className="office-small-button" onClick={() => void resume(batch)}>繼續</button>
                <button type="button" className="office-small-button is-quiet" onClick={() => void giveUp(batch)}>不做了</button>
              </div>
            )}
          </details>
        );
      }}>
      {notice && <p className="office-collect-notice office-preserve-lines" role="status">{notice}</p>}
    </OfficeBatchList>
  );
}
