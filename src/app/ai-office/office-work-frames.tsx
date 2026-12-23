"use client";

import { useEffect, useRef, useState } from "react";
import { useOfficeBatches } from "./office-batches-client";
import { batchLabel, type OfficeBatch } from "./office-batch-types";
import { useCollectRun } from "./strawberry-runner";
import { usePublishRuns } from "./office-publish-runner";
import { statusLabels, type FillStatus } from "./matcha-fill-runner";
import { fetchHistory, fetchJob, jobAction, useJobs, type JobView } from "./office-jobs-client";
import { useFillPending } from "./matcha-jobs";
import { requestStop, useWork } from "./office-work";

// 辦公室插圖下面的三個像素風工作框：一隻企鵝一個框，分「進行中／等待中／已完成」。
// 進行中／等待中：莓莓、糯糯由批次單＋伺服器工作算出來，箱箱直接用伺服器工作（office_jobs）；
// 已完成只留最新 2 件，旁邊的「歷史紀錄」打開這隻企鵝所有做完的工作（可搜尋）。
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

const KIND_ICON: Record<JobView["kind"], string> = { collect: "採集", publish: "上架", fill: "填集運單" };

function fillCounts(job: JobView) {
  const results = job.parcelResults ?? [];
  const count = (status: string) => results.filter((result) => result.status === status).length;
  return [
    count("success") && `成功 ${count("success")}`, count("tried") && `試填 ${count("tried")}`, count("skipped") && `跳過 ${count("skipped")}`,
    count("notfound") && `找不到 ${count("notfound")}`, count("failed") && `失敗 ${count("failed")}`,
  ].filter(Boolean).join("・");
}

/** 一件做完的工作的結果摘要（歷史紀錄和已完成的小字）。 */
function summaryOf(job: JobView) {
  if (job.kind === "fill") return fillCounts(job) || (job.status === "stopped" ? "停下來" : job.status === "failed" ? "失敗" : "");
  if (job.status === "failed") return "失敗";
  if (job.status === "stopped") return "停下來";
  return job.message.replace(/^批次 #\d+\s*/, "").slice(0, 40);
}

function clockFull(value: string | null) {
  return value ? new Date(value).toLocaleString("zh-TW", { hour12: false, month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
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

function StuckRow({ job }: { job: JobView }) {
  const [busy, setBusy] = useState(false);
  const run = (action: "retry" | "stop") => {
    setBusy(true);
    void jobAction({ action, id: job.id }).catch(() => undefined).finally(() => setBusy(false));
  };
  return (
    <div className="office-frame-stuck" role="alert">
      <span>卡住了：{job.title}（{job.stuck}）</span>
      <button type="button" disabled={busy} onClick={() => run("retry")}>重試</button>
      <button type="button" disabled={busy} onClick={() => run("stop")}>停止</button>
    </div>
  );
}

function Frame({ station, name, working, waiting, done, onHistory, stuck }: {
  station: Station; name: string; working: Item[]; waiting: Item[]; done: Item[]; onHistory: () => void; stuck: JobView[];
}) {
  return (
    <section className={`office-frame office-frame--${station}`} aria-label={`${name}的工作`}>
      <header className="office-frame-head">
        <span className={`office-frame-avatar office-frame-avatar--${station}`} aria-hidden="true" />
        <strong>{name}</strong>
        <small>{working.length ? "工作中" : waiting.length ? `等待 ${waiting.length}` : "休息中"}</small>
      </header>
      <div className="office-frame-section is-working">
        <h3>進行中</h3>
        {stuck.map((job) => <StuckRow key={job.id} job={job} />)}
        {working.length ? <ul>{working.map((item) => <ItemRow key={item.key} item={item} station={station} />)}</ul> : <p>目前沒有</p>}
      </div>
      <div className="office-frame-section is-waiting">
        <h3>等待中</h3>
        {waiting.length ? <ul>{waiting.map((item) => <ItemRow key={item.key} item={item} station={station} />)}</ul> : <p>目前沒有</p>}
      </div>
      <div className="office-frame-section is-done">
        <h3>已完成<button type="button" className="office-frame-history" onClick={onHistory}>歷史紀錄</button></h3>
        {done.length ? <ul>{done.slice(0, 2).map((item) => <ItemRow key={item.key} item={item} station={station} />)}</ul> : <p>還沒有</p>}
      </div>
    </section>
  );
}

/** 填集運單的每個包裹明細（存在資料庫，重新整理後還在；截圖不存）。 */
function FillDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [job, setJob] = useState<JobView | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    let alive = true;
    fetchJob(id).then((value) => { if (alive) setJob(value); }).catch((failure) => { if (alive) setError(failure instanceof Error ? failure.message : "讀不到。"); });
    return () => { alive = false; };
  }, [id]);
  const results = job?.parcelResults ?? [];
  return (
    <dialog ref={dialog} className="office-ask office-frame-result" aria-labelledby="office-frame-result-title" onClose={onClose}>
      <h2 id="office-frame-result-title">📦 填集運單結果</h2>
      {error && <p role="alert">{error}</p>}
      {!job && !error && <p>讀取中…</p>}
      {job && <>
        <p>{job.title}</p>
        <dl>
          <dt>時間</dt><dd>{clockFull(job.finishedAt || job.updatedAt)}</dd>
          <dt>方式</dt><dd>{job.tryOnly ? "試填" : "實際送出"}</dd>
          <dt>狀態</dt><dd>{job.status === "done" ? "做完" : job.status === "stopped" ? "停下來（沒填完）" : job.status === "failed" ? "中斷" : "進行中"}</dd>
        </dl>
        <ul className="office-frame-parcels">
          {results.map((result) => (
            <li key={result.parcelId}>
              <strong>{result.tracking || "（沒有單號）"}</strong>
              <span className={`office-pill office-pill--${result.status === "success" || result.status === "tried" ? "done" : result.status === "skipped" ? "ready" : "failed"}`}>{statusLabels[result.status as FillStatus] ?? result.status}</span>
              {result.reason && <small>{result.reason}</small>}
              {result.shot && <a href={result.shot} target="_blank" rel="noreferrer">看失敗當下的畫面</a>}
              {!!result.log?.length && <details><summary>填寫紀錄</summary><pre>{result.log.join("\n")}</pre></details>}
            </li>
          ))}
          {!results.length && <li>還沒有包裹結果。</li>}
        </ul>
        <p className="office-frame-result-note">只有失敗的包裹會留當下畫面（最近 20 張）。</p>
      </>}
      <div className="office-ask-actions">
        <button type="button" className="office-ask-button is-quiet" onClick={() => dialog.current?.close()}>關閉</button>
      </div>
    </dialog>
  );
}

/** 歷史紀錄：這隻企鵝所有做完的工作，新的在上；一次 20 筆；可以用訂單號、批次號碼、網址搜尋。 */
function HistoryDialog({ station, name, onClose, onPick }: { station: Station; name: string; onClose: () => void; onPick: (job: JobView) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [jobs, setJobs] = useState<JobView[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    let alive = true;
    fetchHistory(station, { q: query })
      .then((out) => { if (alive) { setJobs(out.jobs); setMore(out.more); setError(""); setLoading(false); } })
      .catch((failure) => { if (alive) { setError(failure instanceof Error ? failure.message : "讀不到。"); setLoading(false); } });
    return () => { alive = false; };
  }, [station, query]);
  async function loadMore() {
    const last = jobs.at(-1);
    if (!last?.finishedAt) return;
    setLoading(true);
    try {
      const out = await fetchHistory(station, { q: query, before: last.finishedAt });
      setJobs((current) => [...current, ...out.jobs]);
      setMore(out.more);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "讀不到。");
    } finally {
      setLoading(false);
    }
  }
  return (
    <dialog ref={dialog} className="office-hist" aria-label={`${name}的歷史紀錄`} onClose={onClose}>
      <header className="office-hist-top">
        <h2>{name}的歷史紀錄</h2>
        <form onSubmit={(event) => { event.preventDefault(); setLoading(true); setQuery(input.trim()); }}>
          <input value={input} onChange={(event) => setInput(event.target.value)} placeholder="搜尋訂單號、批次號碼、網址" aria-label="搜尋歷史紀錄" maxLength={60} />
          <button type="submit">搜尋</button>
        </form>
        <button type="button" className="office-hist-close" onClick={() => dialog.current?.close()} aria-label="關閉">✕</button>
      </header>
      <div className="office-hist-list">
        {error && <p role="alert" className="office-hist-note">{error}</p>}
        {!error && !loading && !jobs.length && <p className="office-hist-note">{query ? "找不到符合的紀錄。" : "還沒有做完的工作。"}</p>}
        <ul>
          {jobs.map((job) => (
            <li key={job.id}>
              <button type="button" onClick={() => { dialog.current?.close(); onPick(job); }}>
                <span className="office-hist-title">{job.title || KIND_ICON[job.kind]}</span>
                <span className="office-hist-meta"><time>{clockFull(job.finishedAt || job.updatedAt)}</time><small>{summaryOf(job)}</small></span>
              </button>
            </li>
          ))}
        </ul>
        {loading && <p className="office-hist-note">讀取中…</p>}
        {more && !loading && <button type="button" className="office-hist-more" onClick={() => void loadMore()}>再多一點</button>}
      </div>
    </dialog>
  );
}

export default function OfficeWorkFrames({ names, onOpen }: { names: Record<Station, string>; onOpen: (station: Station, id: string) => void }) {
  const { batches } = useOfficeBatches();
  const collect = useCollectRun();
  const runs = usePublishRuns();
  const { active, recent } = useJobs();
  const stuckOf = (station: Station) => active.filter((job) => job.station === station && job.stuck);
  const pending = useFillPending();
  const mogu = useWork("strawberry");
  const glasses = useWork("glasses");
  const matcha = useWork("matcha");
  const [detail, setDetail] = useState("");
  const [history, setHistory] = useState<Station | null>(null);
  // 每分鐘更新一次，讓「今天／其他天」的時間顯示跟著換
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const doneOf = (batch: OfficeBatch) => batch.sources.filter((source) => source.status !== "pending").length;
  const okOf = (batch: OfficeBatch) => (batch.publish?.items ?? []).filter((item) => batch.publish?.results[item.productId]?.ok).length;

  // 已完成：伺服器工作紀錄裡最新的（每隻 2 件），點開看詳細
  function doneItems(station: Station): Item[] {
    return recent.filter((job) => job.station === station)
      .sort((a, b) => time(b.finishedAt) - time(a.finishedAt))
      .map((job) => ({
        key: job.id, title: job.title, at: time(job.finishedAt || job.updatedAt), note: summaryOf(job),
        tone: job.status === "done" && !/失敗/.test(summaryOf(job)) ? "ok" : "warn", open: () => openJob(job),
      }));
  }
  function openJob(job: JobView) {
    if (job.kind === "fill") { setDetail(job.id); return; }
    if (job.kind === "publish" && job.batchId) { onOpen("glasses", job.batchId); return; }
    const batch = batches.find((item) => item.id === job.batchId);
    if (batch?.products.length) onOpen("glasses", batch.id);
    else if (job.batchId) onOpen("strawberry", job.batchId);
  }

  // ---------- 🍓 莓莓 ----------
  const moguQueued = new Set(mogu.queue.map((item) => item.id).filter(Boolean));
  const moguWorking: Item[] = batches.filter((batch) => collect.running[batch.id]).map((batch) => ({
    key: batch.id, title: `抓取 ${collectTitle(batch)}`, at: time(batch.createdAt),
    progress: { done: doneOf(batch), total: batch.sources.length }, stop: collect.running[batch.id] !== "finish", stopping: mogu.stopping,
    note: collect.running[batch.id] === "finish" ? "整理中" : undefined, open: () => onOpen("strawberry", batch.id),
  }));
  const moguWaiting: Item[] = [
    ...batches.filter((batch) => batch.status === "collecting" && !collect.running[batch.id]).map((batch): Item => {
      const queued = moguQueued.has(batch.id);
      const left = batch.sources.length - doneOf(batch);
      return {
        key: batch.id, title: `${queued ? "排隊中" : "已停止"}：抓取 ${collectTitle(batch)}`, at: time(batch.createdAt),
        note: queued ? undefined : `剩 ${left} 個網址`, tone: queued ? undefined : "warn", open: () => onOpen("strawberry", batch.id),
      };
    }),
    ...batches.filter((batch) => batch.status !== "collecting" && !batch.publish?.items.length
      && batch.sources.some((source) => source.status === "failed" && source.needsHtml)).map((batch): Item => ({
      key: `html-${batch.id}`, title: `要補網頁：抓取 ${collectTitle(batch)}`, at: time(batch.createdAt), tone: "warn",
      open: () => onOpen("strawberry", batch.id),
    })),
  ];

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

  // ---------- 📦 箱箱（直接用伺服器工作） ----------
  const openTable = () => onOpen("matcha", "matcha-fill");
  const fills = active.filter((job) => job.kind === "fill");
  const matchaWorking: Item[] = fills.filter((job) => job.status === "running").map((job) => ({
    key: job.id, title: job.title, at: time(job.startedAt || job.createdAt), progress: { done: job.progress.done ?? 0, total: job.progress.total ?? job.parcelCount },
    note: job.tryOnly ? "試填" : undefined, stop: true, stopping: matcha.stopping, open: openTable,
  }));
  const matchaWaiting: Item[] = [
    ...fills.filter((job) => job.status !== "running").map((job): Item => ({
      key: job.id, title: `${job.status === "waiting" ? "等你輸入驗證碼" : job.status === "queued" ? "排隊中" : "已停止"}：${job.title}`, at: time(job.queuedAt),
      note: job.status === "queued" ? undefined : `剩 ${Math.max(0, job.parcelCount - (job.progress.done ?? 0))} 包裹`,
      tone: job.status === "queued" ? undefined : "warn", open: openTable,
    })),
    ...(pending ? [{ key: "table", title: `待確認：${pending.title}`, at: pending.at, open: openTable }] : []),
  ];

  return (
    <div className="office-frames" aria-label="三隻企鵝的工作">
      <Frame station="strawberry" name={names.strawberry} working={moguWorking} waiting={moguWaiting} done={doneItems("strawberry")} onHistory={() => setHistory("strawberry")} stuck={stuckOf("strawberry")} />
      <Frame station="glasses" name={names.glasses} working={glassesWorking} waiting={glassesWaiting} done={doneItems("glasses")} onHistory={() => setHistory("glasses")} stuck={stuckOf("glasses")} />
      <Frame station="matcha" name={names.matcha} working={matchaWorking} waiting={matchaWaiting} done={doneItems("matcha")} onHistory={() => setHistory("matcha")} stuck={stuckOf("matcha")} />
      {detail && <FillDetail id={detail} onClose={() => setDetail("")} />}
      {history && <HistoryDialog station={history} name={names[history]} onClose={() => setHistory(null)} onPick={openJob} />}
    </div>
  );
}
