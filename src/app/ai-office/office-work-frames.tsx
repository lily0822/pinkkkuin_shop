"use client";

import { useEffect, useRef, useState } from "react";
import { useOfficeBatches } from "./office-batches-client";
import { batchLabel, type OfficeBatch } from "./office-batch-types";
import { useCollectRun } from "./strawberry-runner";
import { usePublishRuns } from "./office-publish-runner";
import { useFillRun } from "./matcha-fill-runner";
import { useFillJobs, type FillJob } from "./matcha-jobs";
import { requestStop, useWork } from "./office-work";

// 辦公室插圖下面的三個像素風工作框：一隻企鵝一個框，分「進行中／等待中／已完成」。
// 莓莓、糯糯的事項由批次單（office_import_batches）算出來；箱箱的已完成來自 office_fill_jobs。
// 點一件事 → 打開那件事的視窗（onOpen 交給 office.tsx 開對應企鵝的面板）。

type Station = "strawberry" | "glasses" | "matcha";
type Item = {
  key: string;
  title: string;
  // 事項的時間（毫秒）
  at: number;
  progress?: { done: number; total: number };
  // 結果摘要，例如「8 件商品」「試填 1」
  note?: string;
  tone?: "ok" | "warn";
  stop?: boolean;
  stopping?: boolean;
  open?: () => void;
};

const SITE_NAMES: Record<string, string> = {
  "chiikawamarket.jp": "吉伊卡哇 market",
  "nagano-market.jp": "Nagano market",
  "chiikawamogumogu.shop": "吉伊卡哇 mogumogu",
  "chiikawa-pocket-goods-store.com": "吉伊卡哇 pocket",
  "www.sanrio.co.jp": "三麗鷗",
  "shopdisney.disney.co.jp": "Disney Store",
};

function siteNames(batch: OfficeBatch) {
  const names = [...new Set(batch.sourceUrls.map((url) => {
    try {
      const host = new URL(url).hostname;
      return SITE_NAMES[host] ?? host.replace(/^www\./, "");
    } catch {
      return "";
    }
  }).filter(Boolean))];
  return names.length > 2 ? `${names.slice(0, 2).join("、")} 等` : names.join("、");
}

/** 系列名稱（糯糯設定的，或莓莓翻譯時 AI 想的）；沒有就空字串。 */
function seriesOf(batch: OfficeBatch) {
  return (batch.publish?.seriesName || batch.publish?.plan?.name || batch.publish?.suggestedSeriesName || "").trim();
}

/** 莓莓：「吉伊卡哇 market 3 個網址」「三麗鷗 冬季天使系列」；系列名稱已經有網站名（例如「三麗鷗冬季天使」）就不重複 */
function collectTitle(batch: OfficeBatch) {
  const series = seriesOf(batch);
  const sites = siteNames(batch);
  if (!series) return `${sites} ${batch.sources.length || batch.sourceUrls.length} 個網址`.trim();
  const brand = sites.split(/[ 、]/)[0];
  return brand && series.includes(brand) ? series : `${sites} ${series}`.trim();
}

/** 糯糯：系列名稱；現貨沒有系列時用「批次 #12 吉伊卡哇 market」 */
function publishName(batch: OfficeBatch) {
  return seriesOf(batch) || `${batchLabel(batch)} ${siteNames(batch)}`.trim();
}

const time = (value: string | null | undefined) => (value ? new Date(value).getTime() : 0) || 0;

function clock(at: number) {
  if (!at) return "";
  const date = new Date(at);
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  return sameDay
    ? date.toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit", hour12: false })
    : `${date.getMonth() + 1}/${date.getDate()}`;
}

function fillResult(job: Pick<FillJob, "success" | "tried" | "skipped" | "notfound" | "failed">) {
  return [
    job.success && `成功 ${job.success}`, job.tried && `試填 ${job.tried}`, job.skipped && `跳過 ${job.skipped}`,
    job.notfound && `找不到 ${job.notfound}`, job.failed && `失敗 ${job.failed}`,
  ].filter(Boolean).join("・");
}

function jobName(job: FillJob) {
  const name = job.orderNos.length ? job.orderNos.slice(0, 2).join("、") + (job.orderNos.length > 2 ? ` 等 ${job.orderNos.length} 張` : "") : job.source || "集運單";
  return `${name}（${job.parcels} 包裹 ${job.items} 件）`;
}

function ItemRow({ item, station }: { item: Item; station: Station }) {
  const percent = item.progress && item.progress.total ? Math.round((item.progress.done / item.progress.total) * 100) : 0;
  return (
    <li className={`office-frame-item${item.tone ? ` is-${item.tone}` : ""}`}>
      <button type="button" className="office-frame-open" onClick={item.open} disabled={!item.open}>
        <span className="office-frame-title">{item.title}</span>
        <span className="office-frame-meta">
          {item.progress && <b className="office-frame-progress">{item.progress.done}/{item.progress.total}</b>}
          {item.note && <small>{item.note}</small>}
          <time>{clock(item.at)}</time>
        </span>
        {item.progress && (
          <span className="office-frame-bar" aria-hidden="true"><i style={{ width: `${Math.max(6, percent)}%` }} /></span>
        )}
      </button>
      {item.stop && (
        <button type="button" className="office-frame-stop" disabled={item.stopping} onClick={() => requestStop(station)}
          aria-label={item.stopping ? "做完這一件就停" : `停止：${item.title}`} title={item.stopping ? "做完這一件就停…" : "停止（做完手上這一件才停）"}>
          {item.stopping ? "停止中" : "停"}
        </button>
      )}
    </li>
  );
}

function Frame({ station, name, working, waiting, done }: { station: Station; name: string; working: Item[]; waiting: Item[]; done: Item[] }) {
  const [more, setMore] = useState(false);
  const shownDone = more ? done.slice(0, 30) : done.slice(0, 5);
  return (
    <section className={`office-frame office-frame--${station}`} aria-label={`${name}的工作`}>
      <header className="office-frame-head">
        <span className={`office-frame-avatar office-frame-avatar--${station}`} aria-hidden="true" />
        <strong>{name}</strong>
        <small>{working.length ? "工作中" : waiting.length ? `等待 ${waiting.length}` : "休息中"}</small>
      </header>
      <div className="office-frame-section is-working">
        <h3>進行中</h3>
        {working.length ? <ul>{working.map((item) => <ItemRow key={item.key} item={item} station={station} />)}</ul> : <p>目前沒有</p>}
      </div>
      <div className="office-frame-section is-waiting">
        <h3>等待中</h3>
        {waiting.length ? <ul>{waiting.map((item) => <ItemRow key={item.key} item={item} station={station} />)}</ul> : <p>目前沒有</p>}
      </div>
      <div className="office-frame-section is-done">
        <h3>已完成</h3>
        {shownDone.length ? <ul>{shownDone.map((item) => <ItemRow key={item.key} item={item} station={station} />)}</ul> : <p>還沒有</p>}
        {done.length > 5 && (
          <button type="button" className="office-frame-more" onClick={() => setMore((value) => !value)}>
            {more ? "收起" : `更多（${done.length}）`}
          </button>
        )}
      </div>
    </section>
  );
}

/** 箱箱已完成的工作：重新整理後截圖和明細不在了，只看得到數量。 */
function JobResult({ job, onClose }: { job: FillJob; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const rows: [string, number][] = [["成功", job.success], ["試填（沒有按 Ok）", job.tried], ["跳過", job.skipped], ["找不到單號", job.notfound], ["失敗", job.failed]];
  return (
    <dialog ref={dialog} className="office-ask office-frame-result" aria-labelledby="office-frame-result-title" onClose={onClose}>
      <h2 id="office-frame-result-title">📦 填集運單結果</h2>
      <p>{jobName(job)}</p>
      <dl>
        <dt>時間</dt><dd>{new Date(job.finishedAt || job.updatedAt).toLocaleString("zh-TW", { hour12: false })}</dd>
        <dt>方式</dt><dd>{job.tryOnly ? "試填" : "實際送出"}</dd>
        <dt>狀態</dt><dd>{job.status === "done" ? "做完" : job.status === "stopped" ? "停下來（沒填完）" : job.status === "waiting" ? "等驗證碼時中斷" : "填寫中斷"}</dd>
        {rows.filter(([, value]) => value).map(([label, value]) => <div key={label} className="office-frame-result-row"><dt>{label}</dt><dd>{value} 個包裹</dd></div>)}
      </dl>
      <p className="office-frame-result-note">截圖和每個包裹的明細只在當時的視窗裡，不另外保存。</p>
      <div className="office-ask-actions">
        <button type="button" className="office-ask-button is-quiet" onClick={() => dialog.current?.close()}>關閉</button>
      </div>
    </dialog>
  );
}

export default function OfficeWorkFrames({ names, onOpen }: { names: Record<Station, string>; onOpen: (station: Station, id: string) => void }) {
  const { batches } = useOfficeBatches();
  const collect = useCollectRun();
  const runs = usePublishRuns();
  const fill = useFillRun();
  const { jobs, pending } = useFillJobs();
  const mogu = useWork("strawberry");
  const glasses = useWork("glasses");
  const matcha = useWork("matcha");
  const [result, setResult] = useState<FillJob | null>(null);
  // 每分鐘更新一次，讓「今天／其他天」的時間顯示跟著換
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const doneOf = (batch: OfficeBatch) => batch.sources.filter((source) => source.status !== "pending").length;
  const okOf = (batch: OfficeBatch) => (batch.publish?.items ?? []).filter((item) => batch.publish?.results[item.productId]?.ok).length;

  // ---------- 🍓 莓莓 ----------
  const moguQueued = new Set(mogu.queue.map((item) => item.id).filter(Boolean));
  const moguWorking: Item[] = batches.filter((batch) => collect.running[batch.id]).map((batch) => ({
    key: batch.id, title: `抓取 ${collectTitle(batch)}`, at: time(batch.createdAt),
    progress: { done: doneOf(batch), total: batch.sources.length }, stop: collect.running[batch.id] !== "finish", stopping: mogu.stopping,
    note: collect.running[batch.id] === "finish" ? "整理中" : undefined, open: () => onOpen("strawberry", batch.id),
  }));
  if (Object.keys(collect.running).some((key) => key.startsWith("create:"))) {
    moguWorking.push({ key: "create", title: "開新的批次單…", at: 0 });
  }
  const moguWaiting: Item[] = [
    ...batches.filter((batch) => batch.status === "collecting" && !collect.running[batch.id]).map((batch): Item => {
      const queued = moguQueued.has(batch.id);
      const left = batch.sources.length - doneOf(batch);
      return {
        key: batch.id, title: `${queued ? "排隊中" : "已停止"}：抓取 ${collectTitle(batch)}`, at: time(batch.createdAt),
        note: queued ? undefined : `剩 ${left} 個網址`, tone: queued ? undefined : "warn", open: () => onOpen("strawberry", batch.id),
      };
    }),
    ...mogu.queue.filter((item) => !item.id).map((item, index): Item => ({ key: `q${index}`, title: `排隊中：${item.summary}`, at: item.at ?? 0 })),
    ...batches.filter((batch) => batch.status !== "collecting" && !batch.publish?.items.length
      && batch.sources.some((source) => source.status === "failed" && source.needsHtml)).map((batch): Item => ({
      key: `html-${batch.id}`, title: `要補網頁：抓取 ${collectTitle(batch)}`, at: time(batch.createdAt), tone: "warn",
      open: () => onOpen("strawberry", batch.id),
    })),
  ];
  const moguDone: Item[] = batches.filter((batch) => batch.status !== "collecting")
    .sort((a, b) => time(b.createdAt) - time(a.createdAt))
    .map((batch) => ({
      key: batch.id, title: `抓取 ${collectTitle(batch)}`, at: time(batch.createdAt),
      note: batch.products.length ? `${batch.products.length} 件商品` : "沒抓到", tone: batch.products.length ? "ok" : "warn",
      // 已交給糯糯的打開糯糯的上架表；沒抓到的打開莓莓的批次單
      open: () => batch.products.length ? onOpen("glasses", batch.id) : onOpen("strawberry", batch.id),
    }));

  // ---------- 👓 糯糯 ----------
  const pubBatches = batches.filter((batch) => batch.products.length > 0 && batch.status !== "collecting");
  const glassesWorking: Item[] = pubBatches.filter((batch) => runs[batch.id]?.running).map((batch) => ({
    key: batch.id, title: `上架中：${publishName(batch)}`, at: time(batch.updatedAt),
    progress: { done: okOf(batch), total: batch.publish?.items.length ?? 0 }, stop: true, stopping: glasses.stopping,
    open: () => onOpen("glasses", batch.id),
  }));
  const glassesWaiting: Item[] = [
    ...pubBatches.filter((batch) => batch.status === "publishing" && !runs[batch.id]?.running).map((batch): Item => {
      const queued = runs[batch.id]?.queued;
      return {
        key: batch.id, title: `${queued ? "排隊中" : "已停止"}：${publishName(batch)}`, at: time(batch.updatedAt),
        note: `${okOf(batch)}/${batch.publish?.items.length ?? 0}`, tone: queued ? undefined : "warn", open: () => onOpen("glasses", batch.id),
      };
    }),
    ...pubBatches.filter((batch) => batch.status === "ready").map((batch): Item => ({
      key: batch.id, title: `等待上架：${batchLabel(batch)} ${seriesOf(batch) || siteNames(batch)} ${batch.products.length} 件`,
      at: time(batch.updatedAt), open: () => onOpen("glasses", batch.id),
    })),
  ];
  const glassesDone: Item[] = pubBatches.filter((batch) => (batch.status === "done" || batch.status === "failed") && batch.publish?.items.length)
    .sort((a, b) => time(b.completedAt || b.updatedAt) - time(a.completedAt || a.updatedAt))
    .map((batch) => {
      const total = batch.publish?.items.length ?? 0;
      const ok = okOf(batch);
      return {
        key: batch.id, title: `已上架：${publishName(batch)} ${ok} 件`, at: time(batch.completedAt || batch.updatedAt),
        note: ok < total ? `失敗 ${total - ok}` : undefined, tone: ok < total ? "warn" : "ok", open: () => onOpen("glasses", batch.id),
      };
    });

  // ---------- 📦 箱箱 ----------
  const openTable = () => onOpen("matcha", "matcha-fill");
  const current = fill.running || fill.stopped || fill.needLogin ? fill.jobId : null;
  const matchaWorking: Item[] = fill.running ? [{
    key: "fill", title: `填集運單 ${fill.jobTitle}`, at: fill.jobStartedAt, progress: { done: fill.done, total: fill.total },
    note: fill.tryOnly ? "試填" : undefined, stop: true, stopping: matcha.stopping, open: openTable,
  }] : [];
  const matchaWaiting: Item[] = [
    ...(!fill.running && (fill.stopped || fill.needLogin) && fill.queue.length ? [{
      key: "fill-left", title: `${fill.needLogin ? "等你輸入驗證碼" : "已停止"}：${fill.jobTitle}`, at: fill.jobStartedAt,
      note: `剩 ${fill.queue.length} 包裹`, tone: "warn" as const, open: openTable,
    }] : []),
    ...(pending ? [{ key: "table", title: `待確認：${pending.title}`, at: pending.at, open: openTable }] : []),
    ...matcha.queue.map((item, index): Item => ({ key: `q${index}`, title: `排隊中：${item.summary}`, at: item.at ?? 0 })),
  ];
  const matchaDone: Item[] = jobs.filter((job) => job.id !== current && !(job.id === fill.jobId && fill.running))
    .map((job) => ({
      key: job.id, title: `填集運單 ${jobName(job)}`, at: time(job.finishedAt || job.updatedAt),
      note: fillResult(job) || (job.status === "stopped" ? "停下來" : undefined),
      tone: job.failed || job.notfound || job.status !== "done" ? "warn" : "ok",
      // 這個分頁剛填完的：打開確認表看截圖；更早的：看存下來的數量
      open: () => (job.id === fill.jobId && fill.results.length ? openTable() : setResult(job)),
    }));

  return (
    <div className="office-frames" aria-label="三隻企鵝的工作">
      <Frame station="strawberry" name={names.strawberry} working={moguWorking} waiting={moguWaiting} done={moguDone} />
      <Frame station="glasses" name={names.glasses} working={glassesWorking} waiting={glassesWaiting} done={glassesDone} />
      <Frame station="matcha" name={names.matcha} working={matchaWorking} waiting={matchaWaiting} done={matchaDone} />
      {result && <JobResult job={result} onClose={() => setResult(null)} />}
    </div>
  );
}
