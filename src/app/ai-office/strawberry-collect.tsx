"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { batchAction, useOfficeBatches } from "./office-batches-client";
import { batchLabel, batchStatusLabels, OFFICE_BATCH_URL_LIMIT, type OfficeBatch, type OfficeSource } from "./office-batch-types";
import type { OfficeTask } from "./office-tasks";
import { postToChat } from "./office-chat-bus";

// 🍓 莓莓：採集員。聊天框貼網址 → 建一張批次單 → 一個網址一個網址用程式抓
// → 品名一次整批翻譯 → 交給糯糯。交出去之後馬上可以接下一批。

export type CollectReport = { batch: OfficeBatch | null; text: string };
export type CollectHandle = { collect: (urls: string[]) => Promise<CollectReport> };

const pause = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

/** 交給糯糯時，糯糯的聊天紀錄也記一筆（跟其他訊息照時間排）。 */
function handOver(batch: OfficeBatch) {
  if (!batch.products.length) return;
  postToChat("glasses", { text: `莓莓交來 ${batchLabel(batch)}：${batch.products.length} 件商品。點上面的批次單開始設定。` });
}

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
  return source.count ? `完成 ${source.count} 筆` : "完成";
}

export function summarize(batch: OfficeBatch) {
  const failed = batch.sources.filter((source) => source.status === "failed");
  const lines = [
    batch.products.length
      ? `${batchLabel(batch)} 採集完成：${batch.products.length} 件商品，已交給糯糯。`
      : `${batchLabel(batch)} 沒有抓到商品。`,
    ...failed.slice(0, 4).map((source) => `✗ ${shortUrl(source.url)}：${source.reason}`),
    failed.some((source) => source.needsHtml) ? "抓不到的網址，可以在上面的進度卡片按「上傳另存的網頁」補抓。" : "",
    batch.products.some((product) => !product.translated) ? "有品名沒翻譯成功，先保留日文，糯糯那邊會標黃色。" : "",
  ];
  return lines.filter(Boolean).join("\n");
}

export default function StrawberryCollect({ ref, onTask }: { ref?: Ref<CollectHandle>; onTask: (task?: OfficeTask) => void }) {
  const { batches } = useOfficeBatches();
  const [running, setRunning] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const runningRef = useRef(new Set<string>());
  // 最近 6 小時的批次單都列出來，方便看剛交出去的進度
  const [shownSince] = useState(() => Date.now() - 6 * 3600_000);

  const mine = batches.filter((batch) => batch.status === "collecting"
    || (!batch.publish && batch.sources.some((source) => source.status === "failed"))
    || new Date(batch.createdAt).getTime() > shownSince).slice(0, 6);

  async function run(start: OfficeBatch) {
    if (runningRef.current.has(start.id)) return start;
    runningRef.current.add(start.id);
    let batch = start;
    try {
      for (let step = 0; step < OFFICE_BATCH_URL_LIMIT + 4; step += 1) {
        const next = batch.sources.find((source) => source.status === "pending");
        if (!next) break;
        setRunning((current) => ({ ...current, [batch.id]: next.url }));
        if (step > 0) await pause(700);
        batch = (await batchAction({ action: "extract", id: batch.id, url: next.url })).batch;
      }
      setRunning((current) => ({ ...current, [batch.id]: "finish" }));
      if (batch.status === "collecting") {
        batch = (await batchAction({ action: "finish", id: batch.id })).batch;
        if (batch.status === "ready") handOver(batch);
      }
      return batch;
    } finally {
      runningRef.current.delete(start.id);
      setRunning((current) => {
        const next = { ...current };
        delete next[start.id];
        return next;
      });
    }
  }

  useImperativeHandle(ref, () => ({
    collect: async (urls) => {
      const { batch } = await batchAction({ action: "create", urls });
      const done = await run(batch);
      return { batch: done, text: summarize(done) };
    },
  }));

  async function uploadHtml(batch: OfficeBatch, source: OfficeSource, file: File | undefined) {
    if (!file) return;
    if (file.size > 3_000_000) { setNotice("網頁檔不能超過 3 MB。"); return; }
    setNotice("");
    setRunning((current) => ({ ...current, [batch.id]: source.url }));
    try {
      const { batch: updated } = await batchAction({ action: "extract", id: batch.id, url: source.url, html: await file.text() });
      const result = updated.sources.find((item) => item.url === source.url);
      if (result?.status === "failed") setNotice(`還是讀不到：${result.reason}`);
      else if (updated.status === "collecting" && !runningRef.current.has(updated.id)) await run(updated);
      else {
        setNotice(`已補抓 ${result?.count ?? 0} 筆，${updated.status === "ready" ? "已交給糯糯" : "批次還在採集中"}。`);
        if (updated.status === "ready" && batch.status !== "ready") handOver(updated);
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "上傳失敗，請再試一次。");
    } finally {
      setRunning((current) => {
        const next = { ...current };
        delete next[batch.id];
        return next;
      });
    }
  }

  // 工位上的小徽章：採集中顯示進度；有網址等你補 HTML 時顯示「需要處理」
  const collecting = batches.find((batch) => batch.status === "collecting");
  const stuck = batches.find((batch) => !batch.publish && batch.sources.some((source) => source.status === "failed" && source.needsHtml));
  const badgeKey = collecting ? `w:${collecting.id}:${collecting.sources.filter((s) => s.status !== "pending").length}:${collecting.sources.length}`
    : stuck ? `i:${stuck.id}` : "";
  useEffect(() => {
    if (collecting) {
      onTask({
        id: collecting.id, state: "working", kind: "import", title: `${batchLabel(collecting)} 採集中`, detail: "正在讀取商品網址",
        sources: collecting.sourceUrls, done: collecting.sources.filter((source) => source.status !== "pending").length, total: collecting.sources.length,
      });
    } else if (stuck) {
      onTask({ id: stuck.id, state: "issue", kind: "import", title: `${batchLabel(stuck)} 有網址抓不到`, detail: "請上傳另存的網頁 HTML", sources: stuck.sourceUrls });
    } else onTask(undefined);
    // badgeKey 已經涵蓋需要更新的狀態
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [badgeKey, onTask]);

  if (!mine.length && !notice) return null;
  return (
    <section className="office-collect" aria-label="莓莓的採集進度">
      {notice && <p className="office-collect-notice" role="status">{notice}</p>}
      {mine.map((batch) => {
        const active = running[batch.id];
        const done = batch.sources.filter((source) => source.status !== "pending").length;
        const paused = batch.status === "collecting" && !active;
        return (
          <details key={batch.id} className="office-collect-card" open={batch.status === "collecting" || batch.sources.some((s) => s.status === "failed" && s.needsHtml) || undefined}>
            <summary>
              <strong>{batchLabel(batch)}</strong>
              <span className={`office-pill office-pill--${batch.status}`}>{batch.status === "collecting" ? `採集中 ${done}／${batch.sources.length}` : batch.publish ? batchStatusLabels[batch.status] : batch.status === "ready" ? "已交給糯糯" : batchStatusLabels[batch.status]}</span>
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
            {paused && <button type="button" className="office-small-button" onClick={() => void run(batch).then((result) => setNotice(summarize(result))).catch((error) => setNotice(error instanceof Error ? error.message : "採集中斷。"))}>繼續採集</button>}
          </details>
        );
      })}
    </section>
  );
}
