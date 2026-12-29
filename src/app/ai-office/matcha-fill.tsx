"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import MatchaLogin from "./matcha-login";
import { containsCardNumber } from "./chat-input";
import { readSpreadsheet } from "./matcha-files";
import { CHIIKAWA_LABEL, checkParcel, newId, parseOrderText, readyToSend, withoutBarcodes, type Parcel, type ParcelItem } from "./matcha-parsers";
import { cancelQueue, clearResults, fillTitle, resumeFill, startFill, statusLabels, useFillRun, type FillResult } from "./matcha-fill-runner";
import { setPendingTable } from "./matcha-jobs";
import { TrashIcon } from "./office-batch-list";
import type { OfficeTask, OfficeTaskRequest } from "./office-tasks";
import { askBeforeNewWork, requestStop, scheduleWork, useWork } from "./office-work";

// 📦 箱箱 第 2 步：集運單確認表。貼上訂單文字（聊天框）或上傳廠商表格 → 用固定規則
// 整理成一張張包裹卡片 → 使用者核對、修改 → 按「確認送出」才交給雲端機器人填好購運。
// 按「確認送出」之前，機器人什麼都不做。

export type MatchaFillHandle = {
  /** 聊天框貼上的文字：看得懂就放進確認表、打開視窗並回一行摘要；看不懂回 null。 */
  load: (text: string) => string | null;
  /** 打開集運單確認表視窗。 */
  open: () => void;
};

// 同一個商品編號只查一次（這個分頁內）：查到的網址，查不到是空字串
const skuCache = new Map<string, string>();

// pocket 商品名稱 → 查到的網址（空字串 = 查不到，附原因）
const nameCache = new Map<string, { url: string; reason: string }>();

const STORE_KEY = "pinkkkuin_office_matcha_parcels_v1";
const TRY_KEY = "pinkkkuin_office_matcha_try_only_v1";
const API = "/api/ai-office/matcha/fill";

type LookupReply = {
  ok: boolean;
  configured?: { rakuten: boolean; yahoo: boolean };
  jans?: Record<string, NonNullable<ParcelItem["candidates"]>>;
  skus?: Record<string, string>;
  names?: Record<string, { url: string; reason: string }>;
};

function emptyItem(): ParcelItem {
  return { id: newId("i"), name: "", url: "", price: "", qty: "1" };
}

const pillTone: Record<FillResult["status"], string> = {
  success: "done", tried: "ready", skipped: "ready", notfound: "failed", failed: "failed",
};

function Shot({ src, alt }: { src: string; alt: string }) {
  const [zoomed, setZoomed] = useState(false);
  return (
    // 瀏覽器不讓 data: 圖片開新分頁，所以用點一下放大／縮小
    <button type="button" className={`office-matcha-shot${zoomed ? " is-zoomed" : ""}`} onClick={() => setZoomed((value) => !value)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} />
      <small>{zoomed ? "點一下縮小" : "點一下放大（可左右滑）"}</small>
    </button>
  );
}

/** 停止鍵：手上這個包裹填完（或試填完）就停。 */
function StopButton({ stopping }: { stopping: boolean }) {
  return (
    <button type="button" className="office-stop-button office-line-button" disabled={stopping} onClick={() => requestStop("matcha")}>
      {stopping ? "做完這一件就停…" : "停止"}
    </button>
  );
}

/** 停下來之後：還沒填的包裹可以「繼續」或「不做了」。 */
function StoppedActions({ count }: { count: number }) {
  return (
    <div className="office-work-stop">
      <p className="office-matcha-note is-warn">已停止：還有 {count} 個包裹沒填。</p>
      <button type="button" onClick={resumeFill}>繼續</button>
      <button type="button" className="is-quiet" onClick={cancelQueue}>不做了</button>
    </div>
  );
}

const MatchaFill = forwardRef<MatchaFillHandle, { onTask: (task?: OfficeTask) => void; taskRequest?: OfficeTaskRequest }>(function MatchaFill({ onTask, taskRequest }, ref) {
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [tryOnly, setTryOnly] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);
  const [looking, setLooking] = useState(false);
  const [open, setOpen] = useState(false);
  const [seenRequest, setSeenRequest] = useState(0);
  const fileBox = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const run = useFillRun();
  const work = useWork("matcha");

  // 點工位上的箱箱徽章：打開確認表
  if (taskRequest?.workstation === "matcha" && taskRequest.sequence !== seenRequest) {
    setSeenRequest(taskRequest.sequence);
    setOpen(true);
  }
  useEffect(() => {
    const element = dialog.current;
    if (open && element && !element.open) element.showModal();
  }, [open]);

  useEffect(() => {
    if (!loaded) return;
    try {
      if (parcels.length) localStorage.setItem(STORE_KEY, JSON.stringify(parcels));
      else localStorage.removeItem(STORE_KEY);
      localStorage.setItem(TRY_KEY, tryOnly ? "on" : "off");
    } catch {}
  }, [parcels, tryOnly, loaded]);

  // 工作框的「等待中」：確認表裡還沒送出過、也不在填寫佇列裡的包裹
  const sentIds = new Set([...run.results.map((result) => result.parcelId), ...run.queue.map((parcel) => parcel.id)]);
  const unsent = parcels.filter((parcel) => parcel.include && !sentIds.has(parcel.id));
  const unsentKey = unsent.map((parcel) => `${parcel.id}:${parcel.items.length}:${parcel.note}`).join("|");
  useEffect(() => {
    if (!loaded) return;
    // 包裹 id 裡有建立時間（newId）
    const at = Math.min(...unsent.map((parcel) => parseInt(parcel.id.split("-")[1] ?? "", 36) || Date.now()));
    setPendingTable(unsent.length ? { title: fillTitle(unsent), parcels: unsent.length, items: unsent.reduce((total, parcel) => total + parcel.items.length, 0), at } : null);
    // unsentKey 已經涵蓋 unsent 的變化
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unsentKey, loaded]);

  // 工位徽章：填寫中／等驗證碼／有失敗
  const parcelCount = parcels.length;
  const failedCount = run.results.filter((result) => result.status === "failed" || result.status === "notfound").length;
  useEffect(() => {
    if (run.running) onTask({ id: "matcha-fill", state: "working", kind: "import", title: "填集運單中", detail: run.label, sources: [], done: run.done, total: run.total });
    else if (run.stopped && run.queue.length) onTask({ id: "matcha-fill", state: "issue", kind: "import", title: "集運單停下來了", detail: `還有 ${run.queue.length} 個包裹沒填，點這裡選「繼續」或「不做了」`, sources: [] });
    else if (run.needLogin) onTask({ id: "matcha-fill", state: "waiting", kind: "question", title: "等你輸入驗證碼", detail: "好購運登入失效，登入後會接著填", sources: [] });
    else if (run.finishedAt && failedCount) onTask({ id: "matcha-fill", state: "issue", kind: "import", title: "集運單有沒填成功的", detail: `${failedCount} 個包裹要處理`, sources: [] });
    else if (run.finishedAt) onTask({ id: "matcha-fill", state: "review", kind: "import", title: "集運單填好了", detail: "點這裡看結果和截圖", sources: [] });
    else if (parcelCount) onTask({ id: "matcha-fill", state: "review", kind: "import", title: "集運單待確認", detail: `${parcelCount} 個包裹，點這裡打開確認表`, sources: [] });
    else onTask(undefined);
  }, [run.running, run.stopped, run.queue.length, run.needLogin, run.label, run.done, run.total, run.finishedAt, failedCount, parcelCount, onTask]);

  const lookup = useCallback(async (list: Parcel[]) => {
    const jans = [...new Set(list.flatMap((parcel) => parcel.items.filter((row) => row.jan && !row.url).map((row) => row.jan!)))];
    const wanted = [...new Set(list.flatMap((parcel) => parcel.items.filter((row) => row.sku && !row.url).map((row) => row.sku!)))];
    const skus = wanted.filter((sku) => !skuCache.has(sku));
    // 查過的編號直接套用
    const applySkus = (found: Record<string, string>, failed: boolean) => setParcels((current) => current.map((parcel) => checkParcel({
      ...parcel,
      items: parcel.items.map((row) => {
        if (!row.sku || row.url.trim() || row.lookup !== "pending") return row;
        const url = found[row.sku] ?? skuCache.get(row.sku);
        if (url) return { ...row, url, lookup: undefined };
        return failed || url === "" ? { ...row, lookup: "missing" as const } : row;
      }),
    })));
    if (!jans.length && !skus.length) {
      if (wanted.length) applySkus({}, true);
      return;
    }
    setLooking(true);
    try {
      let configured = { rakuten: false, yahoo: false };
      const janHits: NonNullable<LookupReply["jans"]> = {};
      const skuHits: NonNullable<LookupReply["skus"]> = {};
      // 一次最多查 12 個條碼（樂天 API 每秒 1 次），分批問
      for (let start = 0; start < Math.max(jans.length, skus.length); start += 12) {
        const response = await fetch(API, {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "lookup", jans: jans.slice(start, start + 12), skus: skus.slice(start, start + 12) }),
        });
        const reply = await response.json().catch(() => null) as LookupReply | null;
        if (!response.ok || !reply?.ok) throw new Error("lookup");
        configured = reply.configured ?? configured;
        Object.assign(janHits, reply.jans ?? {});
        Object.assign(skuHits, reply.skus ?? {});
      }
      for (const sku of skus) skuCache.set(sku, skuHits[sku] ?? "");
      applySkus(skuHits, true);
      setParcels((current) => current.map((parcel) => checkParcel({
        ...parcel,
        items: parcel.items.map((row) => {
          if (!row.jan || row.url) return row;
          const hits = janHits[row.jan] ?? [];
          if (!hits.length) return row;
          return { ...row, url: hits[0].url, price: row.price || hits[0].price, candidates: hits };
        }),
      })));
      if (jans.length && !configured.rakuten && !configured.yahoo) {
        setNotice({ tone: "warn", text: "伺服器還沒設定樂天／Yahoo 的商品查詢金鑰，條碼沒辦法自動查；黃色的請自己補網址和單價。" });
      }
    } catch {
      // 查不到不擋其他欄位：還在查的標成「找不到商品連結」讓使用者自己貼
      applySkus({}, true);
      setNotice({ tone: "warn", text: "查商品網址時連不上伺服器，黃色的請自己貼網址。" });
    } finally {
      setLooking(false);
    }
  }, []);

  // pocket 訂單頁：用商品名稱到 pocket 網站找網址（每次 5 個名稱，伺服器端依序查）
  const lookupPocket = useCallback(async (list: Parcel[]) => {
    const wanted = [...new Set(list.flatMap((parcel) => parcel.items.filter((row) => row.lookupName && !row.url.trim() && row.lookup === "pending").map((row) => row.lookupName!)))].slice(0, 30);
    if (!wanted.length) return;
    const apply = () => setParcels((current) => current.map((parcel) => checkParcel({
      ...parcel,
      items: parcel.items.map((row) => {
        if (!row.lookupName || row.url.trim() || row.lookup !== "pending") return row;
        const hit = nameCache.get(row.lookupName);
        if (!hit) return row;
        return hit.url ? { ...row, url: hit.url, lookup: undefined, lookupNote: undefined } : { ...row, lookup: "missing" as const, lookupNote: hit.reason };
      }),
    })));
    apply();
    const todo = wanted.filter((name) => !nameCache.has(name));
    setLooking(true);
    try {
      for (let start = 0; start < todo.length; start += 5) {
        const chunk = todo.slice(start, start + 5);
        try {
          const response = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "lookup-pocket", names: chunk }) });
          const reply = await response.json().catch(() => null) as LookupReply | null;
          if (!response.ok || !reply?.ok) throw new Error("lookup");
          for (const name of chunk) nameCache.set(name, reply.names?.[name] ?? { url: "", reason: "沒有查到" });
        } catch {
          for (const name of chunk) nameCache.set(name, { url: "", reason: "連不上伺服器" });
        }
        apply();
      }
    } finally {
      setLooking(false);
    }
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORE_KEY);
      if (saved) {
        const list = (JSON.parse(saved) as Parcel[]).map(checkParcel);
        // eslint-disable-next-line react-hooks/set-state-in-effect -- 只在第一次打開時讀回上次的確認表
        setParcels(list);
        // 上次還沒查完的商品連結：重新查
        void lookup(list);
        void lookupPocket(list);
      }
      setTryOnly(localStorage.getItem(TRY_KEY) !== "off");
    } catch {}
    setLoaded(true);
  }, [lookup, lookupPocket]);

  const addParsed = useCallback((text: string) => {
    const parsed = parseOrderText(text);
    if (!parsed) return null;
    setParcels((current) => {
      // 同一個單號再貼一次：用新的取代舊的
      const incoming = new Set(parsed.parcels.map((parcel) => parcel.tracking).filter(Boolean));
      return [...current.filter((parcel) => !parcel.tracking || !incoming.has(parcel.tracking)), ...parsed.parcels];
    });
    void lookup(parsed.parcels);
    void lookupPocket(parsed.parcels);
    setOpen(true);
    const yellow = parsed.parcels.filter((parcel) => !readyToSend(parcel)).length;
    const items = parsed.parcels.reduce((total, parcel) => total + parcel.items.length, 0);
    return `${parsed.label}：整理好 ${parsed.parcels.length} 個包裹，共 ${items} 件商品${yellow ? `，${yellow} 個要補資料` : ""}。`;
  }, [lookup, lookupPocket]);

  useImperativeHandle(ref, () => ({ load: addParsed, open: () => setOpen(true) }), [addParsed]);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setNotice(null);
    try {
      const text = await readSpreadsheet(file);
      if (containsCardNumber(withoutBarcodes(text))) {
        setNotice({ tone: "warn", text: "這個表格裡有像信用卡號的數字，箱箱不讀。請拿掉後再上傳。" });
        return;
      }
      if (!parseOrderText(text)) {
        setNotice({ tone: "warn", text: "這個表格看不懂：需要有條碼（条形码）欄，或照「集運倉填寫範本」的欄位。" });
        return;
      }
      // 箱箱正在填別的包裹：先問要停掉、排在後面還是取消
      const choice = await askBeforeNewWork("matcha", "箱箱", `整理廠商表格「${file.name}」`);
      if (!choice) return;
      const apply = () => {
        const reply = addParsed(text);
        setNotice(reply ? { tone: "ok", text: `${reply}核對沒問題再按最下面的「確認送出」。` } : null);
      };
      if (choice === "queue") {
        setNotice({ tone: "ok", text: "廠商表格排在後面：目前的包裹填完，會自動整理進確認表。" });
        scheduleWork("matcha", "queue", { summary: `整理廠商表格「${file.name}」`, start: apply });
      } else {
        if (choice === "replace") requestStop("matcha", false);
        apply();
      }
    } catch (error) {
      setNotice({ tone: "warn", text: error instanceof Error ? error.message : "檔案讀不出來。" });
    } finally {
      if (fileBox.current) fileBox.current.value = "";
    }
  }

  function updateParcel(id: string, change: (parcel: Parcel) => Parcel) {
    setParcels((current) => current.map((parcel) => parcel.id === id ? checkParcel(change(parcel)) : parcel));
  }
  function updateItem(parcelId: string, itemId: string, changes: Partial<ParcelItem>) {
    updateParcel(parcelId, (parcel) => ({ ...parcel, items: parcel.items.map((row) => row.id === itemId ? { ...row, ...changes } : row) }));
  }

  const byParcel = new Map(run.results.map((result) => [result.parcelId, result]));
  // 已經填成功的包裹不再送（好購運那邊已經有商品列）
  const included = parcels.filter((parcel) => parcel.include && byParcel.get(parcel.id)?.status !== "success");
  const ready = included.filter(readyToSend);
  const blocked = included.length - ready.length;
  const notFound = run.results.filter((result) => result.status === "notfound");

  /** 交給伺服器填：箱箱手上還有別的工作時，先問停掉舊的／排在後面／取消。 */
  async function sendFill(list: Parcel[]) {
    const choice = await askBeforeNewWork("matcha", "箱箱", `填集運單（${list.length} 個包裹）`);
    if (!choice) return;
    scheduleWork("matcha", choice, {
      summary: `填集運單（${list.length} 個包裹）`,
      start: () => startFill(list, tryOnly).catch((failure) => setNotice({ tone: "warn", text: failure instanceof Error ? failure.message : "沒有送出，請再按一次。" })),
    });
  }

  function submit() {
    if (!ready.length || blocked || run.running || looking) return;
    setNotice(null);
    void sendFill(ready);
  }

  function retry(results: FillResult[]) {
    const ids = new Set(results.map((result) => result.parcelId));
    const list = parcels.filter((parcel) => ids.has(parcel.id) && readyToSend({ ...parcel, include: true }));
    if (!list.length) {
      setNotice({ tone: "warn", text: "這些包裹已經不在確認表裡了，請重新貼上訂單。" });
      return;
    }
    void sendFill(list);
  }

  const items = parcels.reduce((total, parcel) => total + parcel.items.length, 0);
  const yellowCount = parcels.filter((parcel) => parcel.include && !readyToSend(parcel)).length;
  const status = run.running ? <span className="office-pill office-pill--publishing">{run.label || "處理中…"}</span>
    : run.needLogin ? <span className="office-pill office-pill--failed">等你輸入驗證碼</span>
      : parcels.length ? <span className="office-pill office-pill--ready">待確認</span> : null;

  return (
    <>
      {/* 箱箱填到一半要重新登入、確認表又開著：登入卡放進視窗裡，不用縮小 */}
      {!(open && run.needLogin) && <MatchaLogin refreshKey={run.loginRequest} onLoggedIn={resumeFill} />}
      <input ref={fileBox} type="file" hidden accept=".xlsx,.csv,.tsv,.txt" onChange={(event) => void onFile(event.target.files?.[0])} />
      {/* 聊天框上方只留一行摘要；確認表本身在下面的大視窗 */}
      <section className={`office-line office-fill-summary${run.stopped && !run.running && run.queue.length > 0 ? " is-open" : ""}`} aria-label="集運單">
        <div className="office-line-row">
          <strong>集運單</strong>
          <span className={`office-line-text${yellowCount && !run.running ? " is-warn" : ""}`}
            title={parcels.length ? undefined : "把吉伊卡哇「注文」頁、樂天「注文詳細」頁或範本表格的文字貼到下面的聊天框；廠商的 Excel／CSV 用上傳。只用固定規則整理，不用 AI。"}>
            {run.running ? run.label || "處理中…" : run.needLogin ? "等你輸入驗證碼"
              : parcels.length ? `${parcels.length} 包裹・${items} 件${yellowCount ? `・${yellowCount} 個要補` : ""}` : "把訂單貼到下面的聊天框"}
          </span>
          <span className="office-line-actions">
            {run.running && <StopButton stopping={work.stopping} />}
            {!!parcels.length && <button type="button" className="office-line-button" onClick={() => setOpen(true)}>打開確認表</button>}
            <button type="button" className="office-line-button is-quiet" onClick={() => fileBox.current?.click()}>上傳廠商表格</button>
          </span>
        </div>
        {run.stopped && !run.running && run.queue.length > 0 && <StoppedActions count={run.queue.length} />}
      </section>

      {open && (
      <dialog ref={dialog} className="office-publish-dialog office-fill-dialog" aria-labelledby="office-fill-title"
        onClose={() => setOpen(false)}>
        <header className="office-publish-head">
          <div>
            <h2 id="office-fill-title">📦 集運單確認表</h2>
            <small>{parcels.length} 個包裹｜{items} 件商品{yellowCount ? `｜${yellowCount} 個要補資料` : ""}</small>
          </div>
          {status}
          {/* 縮小：確認表和填寫進度都會留著，點箱箱或聊天裡的「打開確認表」再打開 */}
          <button type="button" className="office-minimize" onClick={() => dialog.current?.close()}>縮小</button>
          <button type="button" className="office-icon-button" aria-label="縮小確認表" onClick={() => dialog.current?.close()}>✕</button>
        </header>
      <section className="office-fill" aria-label="集運單確認表">
        <div className="office-matcha-actions">
          <button type="button" className="is-quiet" onClick={() => fileBox.current?.click()}>上傳廠商表格</button>
          {!!parcels.length && <button type="button" className="is-quiet" disabled={run.running} onClick={() => { setParcels([]); clearResults(); setNotice(null); }}>清空確認表</button>}
        </div>
        {looking && <p className="office-matcha-note" role="status">正在查商品連結…</p>}
        {notice && <p className={`office-matcha-note${notice.tone === "warn" ? " is-warn" : " is-ok"}`} role="status">{notice.text}</p>}
        {!parcels.length && <p className="office-matcha-meta">確認表是空的。把訂單文字貼到箱箱的聊天框，或上傳廠商表格。</p>}

        {parcels.map((parcel, index) => {
          const result = byParcel.get(parcel.id);
          const yellow = parcel.include && !readyToSend(parcel);
          return (
            <article key={parcel.id} className={`office-fill-card${parcel.include ? "" : " is-off"}${yellow ? " is-warn" : ""}`}>
              <div className="office-fill-top">
                <label className="office-fill-check">
                  <input type="checkbox" checked={parcel.include} disabled={run.running}
                    onChange={(event) => updateParcel(parcel.id, (current) => ({ ...current, include: event.target.checked }))} />
                  <span>包裹 {index + 1}</span>
                </label>
                <small className="office-fill-source">{parcel.source}</small>
                {result && <span className={`office-pill office-pill--${pillTone[result.status]}`}>{statusLabels[result.status]}</span>}
                <button type="button" className="office-trash" aria-label={`刪除包裹 ${index + 1}`} title="刪除這個包裹" disabled={run.running}
                  onClick={() => setParcels((current) => current.filter((item) => item.id !== parcel.id))}><TrashIcon /></button>
              </div>
              <div className="office-fill-fields">
                <label>快遞公司<input value={parcel.company} disabled={run.running} maxLength={60}
                  onChange={(event) => updateParcel(parcel.id, (current) => ({ ...current, company: event.target.value }))} /></label>
                <label>單號<input value={parcel.tracking} disabled={run.running} maxLength={40} inputMode="text"
                  onChange={(event) => updateParcel(parcel.id, (current) => ({ ...current, tracking: event.target.value.trim() }))} /></label>
                <label className={`is-wide${parcel.source === CHIIKAWA_LABEL && !parcel.note.trim() ? " is-yellow" : ""}`}>備註<input value={parcel.note} disabled={run.running} maxLength={200}
                  onChange={(event) => updateParcel(parcel.id, (current) => ({ ...current, note: event.target.value }))} /></label>
              </div>
              {parcel.include && !!parcel.warns.length && <p className="office-matcha-note is-warn">{parcel.warns.join(" ")}</p>}
              <div className="office-fill-items" role="table" aria-label={`包裹 ${index + 1} 的商品`}>
                <div className="office-fill-row is-head" role="row">
                  <span role="columnheader">名稱</span><span role="columnheader">網址</span><span role="columnheader">單價</span><span role="columnheader">數量</span><span role="columnheader" aria-label="刪除" />
                </div>
                {parcel.items.map((row) => (
                  <div key={row.id} className={`office-fill-row${parcel.include && row.warn ? " is-warn" : ""}`} role="row">
                    <label className="office-fill-cell is-name"><span>名稱</span>
                      <input aria-label="商品名稱" placeholder="商品名稱" value={row.name} disabled={run.running} maxLength={200}
                        onChange={(event) => updateItem(parcel.id, row.id, { name: event.target.value })} /></label>
                    <label className="office-fill-cell is-url"><span>網址</span>
                      <input aria-label="商品網址" placeholder="https://…" value={row.url} disabled={run.running} maxLength={500} inputMode="url"
                        onChange={(event) => updateItem(parcel.id, row.id, { url: event.target.value.trim() })} /></label>
                    <label className="office-fill-cell is-price"><span>單價</span>
                      <input aria-label="單價" placeholder="單價" value={row.price} disabled={run.running} inputMode="decimal" maxLength={10}
                        onChange={(event) => updateItem(parcel.id, row.id, { price: event.target.value.replace(/[^\d.]/g, "") })} /></label>
                    <label className="office-fill-cell is-qty"><span>數量</span>
                      <input aria-label="數量" placeholder="數量" value={row.qty} disabled={run.running} inputMode="numeric" maxLength={5}
                        onChange={(event) => updateItem(parcel.id, row.id, { qty: event.target.value.replace(/\D/g, "") })} /></label>
                    <button type="button" className="office-trash" aria-label="刪除這一列" title="刪除這一列" disabled={run.running}
                      onClick={() => updateParcel(parcel.id, (current) => ({ ...current, items: current.items.filter((item) => item.id !== row.id) }))}><TrashIcon /></button>
                    {(row.jan || (parcel.include && (row.warn || row.hint)) || (row.candidates?.length ?? 0) > 1) && (
                      <div className="office-fill-rownote">
                        {row.jan && <span>條碼 {row.jan}</span>}
                        {(row.candidates?.length ?? 0) > 1 && (
                          <select aria-label="其他查到的商品" value={row.url} disabled={run.running}
                            onChange={(event) => {
                              const pick = row.candidates?.find((item) => item.url === event.target.value);
                              if (pick) updateItem(parcel.id, row.id, { url: pick.url, price: pick.price || row.price });
                            }}>
                            {row.candidates!.map((item) => <option key={item.url} value={item.url}>{item.site}｜{item.shop}｜{item.price ? `${item.price} 円｜` : ""}{item.title.slice(0, 40)}</option>)}
                          </select>
                        )}
                        {row.url && /^https?:\/\//.test(row.url) && <a href={row.url} target="_blank" rel="noopener noreferrer">開商品頁核對</a>}
                        {parcel.include && row.warn && <b>{row.warn}</b>}
                        {parcel.include && !row.warn && row.hint && <span>{row.hint}</span>}
                      </div>
                    )}
                  </div>
                ))}
                <button type="button" className="office-matcha-link" disabled={run.running}
                  onClick={() => updateParcel(parcel.id, (current) => ({ ...current, items: [...current.items, emptyItem()] }))}>＋ 新增一列商品</button>
              </div>
              {result && (
                <div className="office-fill-result">
                  <p className={`office-matcha-note${result.status === "success" || result.status === "tried" ? " is-ok" : " is-warn"}`}>{statusLabels[result.status]}：{result.reason}</p>
                  {!!result.log.length && <details><summary>箱箱的填寫紀錄</summary><pre>{result.log.join("\n")}</pre></details>}
                  {result.screenshot && <Shot src={result.screenshot} alt={`單號 ${result.tracking} 的填寫畫面截圖`} />}
                  {(result.status === "failed" || result.status === "skipped" || result.status === "tried") && !run.running && (
                    <button type="button" className="office-matcha-link" onClick={() => retry([result])}>{result.status === "tried" ? "用目前的模式再跑一次" : "再試一次"}</button>
                  )}
                </div>
              )}
            </article>
          );
        })}

        {!!notFound.length && (
          <section className="office-fill-notfound" aria-label="找不到的單號">
            <strong>找不到的單號</strong>
            <p className="office-matcha-meta">可能還沒到倉庫，或還沒在好購運預報。到倉之後再按「再試一次」。</p>
            <ul>{notFound.map((result) => (
              <li key={result.parcelId}>
                <span>{result.tracking}</span>
                <button type="button" className="office-matcha-link" disabled={run.running} onClick={() => retry([result])}>再試一次</button>
              </li>
            ))}</ul>
            {notFound.length > 1 && <button type="button" className="office-matcha-link" disabled={run.running} onClick={() => retry(notFound)}>全部再試一次</button>}
          </section>
        )}

        {run.stopped && !run.running && run.queue.length > 0 && <StoppedActions count={run.queue.length} />}
        {run.needLogin && !run.running && (
          <div className="office-matcha-actions">
            <p className="office-matcha-note is-warn">好購運登入失效，還有 {run.queue.length} 個包裹沒填。請在下面輸入驗證碼登入，登入成功會自動接著填。</p>
            <button type="button" className="is-quiet" onClick={cancelQueue}>先不要填了</button>
          </div>
        )}
        {run.needLogin && !run.running && <MatchaLogin refreshKey={run.loginRequest} onLoggedIn={resumeFill} />}

        {!!parcels.length && (
          <footer className="office-publish-foot office-fill-foot">
            <label className="office-fill-check">
              <input type="checkbox" checked={tryOnly} disabled={run.running} onChange={(event) => setTryOnly(event.target.checked)} />
              <span>試填：填好、截圖，<b>不按 Ok</b>（好購運不會存）</span>
            </label>
            {blocked > 0 && <p className="office-matcha-note is-warn">還有 {blocked} 個勾選的包裹有黃色的地方，請補好或取消勾選。</p>}
            <div className="office-matcha-actions">
              {run.running && <StopButton stopping={work.stopping} />}
              <button type="button" disabled={run.running || run.needLogin || looking || !ready.length || blocked > 0} onClick={submit}>
                {run.running ? "箱箱填寫中…（可以縮小）" : looking ? "還在查商品連結…" : `確認送出（${ready.length} 個包裹${tryOnly ? "，試填" : ""}）`}
              </button>
            </div>
          </footer>
        )}
      </section>
      </dialog>
      )}
    </>
  );
});

export default MatchaFill;
