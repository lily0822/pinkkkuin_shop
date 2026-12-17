"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { batchAction, proxiedImage, useOfficeBatches } from "./office-batches-client";
import {
  batchLabel, batchStatusLabels, BOX_PRICE_NOTE, costFromYen, deadlinePassed, deadlineShortcut, emptySeriesPlan, formatDeadline,
  mergedNames, nameWithoutNotes, OFFICE_DEFAULT_RATE, parseDeadlineInput, priceWarning, taipeiNow, twdFromYen, variantTwd,
  type OfficeBatch, type OfficeProduct, type OfficeProductType, type OfficeSeriesCover, type OfficeSeriesPlan,
} from "./office-batch-types";
import { postToChat } from "./office-chat-bus";
import { OFFICE_BACKEND_URL, officeBackendName, useOfficeEnvironment } from "./office-environment";
import OfficeBatchList, { deleteOfficeBatch } from "./office-batch-list";
import type { OfficeTask, OfficeTaskRequest } from "./office-tasks";
import { dropRest, markQueued, runPublish, usePublishRuns } from "./office-publish-runner";
import { askBeforeNewWork, requestStop, scheduleWork, useWork } from "./office-work";

// 👓 糯糯：上架員。
// 1. 列出莓莓交來的批次單（聊天框上方）。
// 2. 點開後，糯糯在聊天紀錄最下面放一張「上架設定卡」：類型、系列、新開系列的欄位
//    一次填完（固定流程，不用 AI）。內容一改就存回批次單，重新整理或換電腦都能接著改。
// 3. 設定好打開商品確認表（預購：一列一個商品的表格；現貨：維持卡片），
//    按「確認上架」後才上傳圖片並寫入商品後台（連 Staging 或正式站看環境變數）。上架迴圈在
//    office-publish-runner.ts，商品表縮小或關掉都會繼續跑。

type Series = { id: string; name: string; sortOrder: number; deadline: string; discountRate: number | null; japanShipDisplay: string; preorderType: string; ipTagIds: string[] };
type Tag = { id: string; name: string; type: "ip" | "category" };
type Meta = { series: Series[]; categories: Tag[]; duplicates: string[]; lastRate: number | null };

type ItemForm = {
  include: boolean; allowDuplicate: boolean; name: string; jpy: string; cost: string; costTouched: boolean;
  twd: string; limit: string; quantity: string; ipTagIds: string[]; categoryTagIds: string[]; description: string;
  // 勾選的圖片，第一張是主圖
  images: string[];
  // 有規格的商品：每個規格一列（價格、庫存都填在規格上）
  variants?: VariantForm[];
};
type VariantForm = { key: string; name: string; jpy: string; cost: string; costTouched: boolean; twd: string; quantity: string; image: string };
type FormState = { rate: string; items: Record<string, ItemForm> };

const formKey = (id: string) => `pinkkkuin_office_publish_form_v2_${id}`;
const ACK_KEY = "pinkkkuin_office_publish_seen_v1";
const digits = (value: string) => value.replace(/[^\d]/g, "");
const isInt = (value: string, min = 0) => /^\d+$/.test(value.trim()) && Number(value) >= min;
// 上架中的批次單超過這麼久沒有進度、這個分頁也沒在跑，就當作上次中斷了
const STALE_MS = 45_000;

/**
 * 開始（或繼續）上架一張批次單。糯糯正在上架別張時先問：停掉舊的先做新的／排在後面／取消。
 * prepare：真的要做時才跑的準備（例如按「確認上架」時先建好系列、存上架清單），回傳要上架的批次單。
 * 取消時回傳 false，什麼都不做。
 */
async function publishWithAsk(batch: OfficeBatch, newSummary: string, prepare?: () => Promise<OfficeBatch>) {
  const choice = await askBeforeNewWork("glasses", "糯糯", newSummary);
  if (!choice) return false;
  const target = prepare ? await prepare() : batch;
  if (choice !== "now") markQueued(target);
  scheduleWork("glasses", choice, { summary: `${batchLabel(target)} 上架`, start: () => runPublish(target) });
  return true;
}

/** 上架停下來的批次單：「繼續」「不做了」兩個按鈕。 */
function ResumeButtons({ batch, left }: { batch: OfficeBatch; left: number }) {
  const [busy, setBusy] = useState(false);
  return <>
    <button type="button" className="office-primary" disabled={busy}
      onClick={() => void publishWithAsk(batch, `繼續${batchLabel(batch)}（剩 ${left} 件）`)}>繼續</button>
    <button type="button" className="office-text-button" disabled={busy}
      onClick={() => { setBusy(true); void dropRest(batch).finally(() => setBusy(false)); }}>不做了</button>
  </>;
}

// ---------- 畫面狀態：商品表開著哪張、看過哪些結果 ----------

type Ui = { tableId: string; seen: string[] };
function readSeen() {
  try { return (JSON.parse(localStorage.getItem(ACK_KEY) || "[]") as string[]).slice(-50); } catch { return []; }
}
let ui: Ui = { tableId: "", seen: [] };
let seenLoaded = false;
const uiListeners = new Set<() => void>();
function setUi(changes: Partial<Ui>) {
  ui = { ...ui, ...changes };
  if (changes.seen) try { localStorage.setItem(ACK_KEY, JSON.stringify(changes.seen)); } catch { /* 存不了就算了 */ }
  uiListeners.forEach((listener) => listener());
}
function useUi() {
  return useSyncExternalStore((listener) => {
    if (!seenLoaded) { seenLoaded = true; ui = { ...ui, seen: readSeen() }; }
    uiListeners.add(listener);
    return () => uiListeners.delete(listener);
  }, () => ui, () => ui);
}

// 商品表的編輯內容存在這台電腦（localStorage）；一改就通知系列主圖預覽重畫，
// 預設主圖才會跟著「第一個勾選商品的主圖」變。
let formVersion = 0;
const formListeners = new Set<() => void>();
function formChanged() {
  formVersion += 1;
  formListeners.forEach((listener) => listener());
}
function useFormVersion() {
  return useSyncExternalStore((listener) => {
    formListeners.add(listener);
    return () => formListeners.delete(listener);
  }, () => formVersion, () => 0);
}

function planOf(batch: OfficeBatch): OfficeSeriesPlan {
  const plan = batch.publish?.plan;
  if (plan) {
    const merged = { ...emptySeriesPlan, ...plan } as OfficeSeriesPlan;
    // 舊版一題一題問的批次單：還沒設定完的，一律回到上架設定卡
    if (merged.step !== "done") merged.step = "card";
    if (merged.preorderType !== "long_term") merged.preorderType = "short_term";
    if (!merged.cover?.source) merged.cover = { source: "auto", url: "" };
    return merged;
  }
  // 舊的批次單（改版前已經按過確認上架）：直接當作設定完了
  if (batch.publish?.items.length) return { ...emptySeriesPlan, productType: batch.publish.productType, step: "done" };
  return emptySeriesPlan;
}

function publishStarted(batch: OfficeBatch) {
  return Boolean(batch.publish?.items.length);
}

/** 批次單刪掉後，清掉這台電腦上的商品表暫存，開著的商品表也關掉。 */
function forgetBatch(batch: OfficeBatch) {
  try { localStorage.removeItem(formKey(batch.id)); } catch { /* 無妨 */ }
  if (ui.tableId === batch.id) setUi({ tableId: "" });
}

function markSeen(id: string) {
  if (!ui.seen.includes(id)) setUi({ seen: [...ui.seen, id].slice(-50) });
}

/** 在糯糯的聊天紀錄最下面放這張批次單的上架設定卡（已經在最下面就不重複放）。 */
function showSetup(batch: OfficeBatch) {
  postToChat("glasses", { kind: "wizard", batchId: batch.id, text: `打開 ${batchLabel(batch)}：${batch.products.length} 件商品。` });
}

/** 點批次單：設定完了就打開商品表，還沒就在聊天框給設定卡。 */
function openBatch(batch: OfficeBatch) {
  markSeen(batch.id);
  showSetup(batch);
  setUi({ tableId: planOf(batch).step === "done" || publishStarted(batch) ? batch.id : "" });
}

function useMeta(batchId: string, productsKey: string) {
  const [state, setState] = useState<{ id: string; meta: Meta | null; error: string }>({ id: "", meta: null, error: "" });
  // 合併／拆開規格後商品換了，重新查一次「已上架過」（查的時候先沿用上一次的結果）
  useEffect(() => {
    if (!batchId) return;
    let cancelled = false;
    batchAction<Meta & { ok: true }>({ action: "meta", id: batchId })
      .then((meta) => { if (!cancelled) setState({ id: batchId, meta, error: "" }); })
      .catch((error) => { if (!cancelled) setState({ id: batchId, meta: null, error: error instanceof Error ? error.message : "讀不到後台的系列和標籤。" }); });
    return () => { cancelled = true; };
  }, [batchId, productsKey]);
  return state.id === batchId ? state : { id: batchId, meta: null, error: "" };
}

// ---------- 系列設定用的小工具 ----------

function nextMonth() {
  const now = taipeiNow();
  return now.month === 12 ? { year: now.year + 1, month: 1 } : { year: now.year, month: now.month + 1 };
}

const IP_HINTS: Array<{ hosts: RegExp; keywords: string[] }> = [
  { hosts: /(^|\.)sanrio\.co\.jp$/, keywords: ["三麗鷗", "sanrio", "サンリオ"] },
  { hosts: /(^|\.)shopdisney\.disney\.co\.jp$/, keywords: ["迪士尼", "disney", "ディズニー"] },
  { hosts: /(^|\.)(chiikawamarket\.jp|nagano-market\.jp|chiikawamogumogu\.shop|chiikawa-pocket-goods-store\.com)$/, keywords: ["吉伊卡哇", "chiikawa", "ちいかわ"] },
];

/** 依來源網站猜 IP，回傳後台對得上的 IP 標籤（對不上就是 null）。 */
function guessIp(batch: OfficeBatch, ipTags: Tag[]) {
  const votes = new Map<(typeof IP_HINTS)[number], number>();
  for (const product of batch.products) {
    let host = "";
    try { host = new URL(product.sourceUrl).hostname; } catch { continue; }
    const hint = IP_HINTS.find((item) => item.hosts.test(host));
    if (hint) votes.set(hint, (votes.get(hint) ?? 0) + 1);
  }
  const best = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!best) return null;
  return ipTags.find((item) => best.keywords.some((keyword) => item.name.toLowerCase().includes(keyword.toLowerCase()))) ?? null;
}

function suggestedName(batch: OfficeBatch) {
  const first = batch.products[0];
  return (batch.publish?.suggestedSeriesName || first?.seriesName || first?.name || first?.originalName || "").replace(/｜/g, " ").trim().slice(0, 100);
}

function shipText(plan: OfficeSeriesPlan) {
  if (plan.shipUnknown || (!plan.shipYear && !plan.shipMonth)) return "還不知道";
  return plan.shipMonth ? `${plan.shipYear} 年 ${plan.shipMonth} 月` : `${plan.shipYear} 年`;
}

function defaultCover(product: OfficeProduct) {
  return (product.coverImage && product.images.includes(product.coverImage) ? product.coverImage : product.images[0]) ?? "";
}

/** 預設的系列主圖：商品表裡第一個勾選商品目前的主圖（跟上架時伺服器用的同一張）。 */
function autoCover(batch: OfficeBatch) {
  if (publishStarted(batch)) return batch.publish?.items[0]?.images[0] ?? "";
  let saved: FormState | null = null;
  try { saved = JSON.parse(localStorage.getItem(formKey(batch.id)) || "null") as FormState | null; } catch { /* 讀不到就用預設 */ }
  for (const product of batch.products) {
    const item = saved?.items?.[product.id];
    if (item && !item.include) continue;
    const image = item ? item.images?.[0] : defaultCover(product);
    if (image) return image;
  }
  return "";
}

/** 系列主圖預覽：自己選的那張，或預設第一個勾選商品的主圖。 */
function coverPreview(batch: OfficeBatch, cover: OfficeSeriesCover) {
  if (cover.source !== "auto" && cover.url) return cover.url;
  return autoCover(batch);
}

function SeriesSummary({ batch, plan, meta }: { batch: OfficeBatch; plan: OfficeSeriesPlan; meta: Meta | null }) {
  useFormVersion();
  if (plan.mode === "existing") {
    const series = meta?.series.find((item) => item.id === plan.existingId);
    return <dl className="office-plan-summary"><dt>類型</dt><dd>預購</dd><dt>系列</dt><dd>{series?.name ?? "（既有系列）"}</dd>
      {series && <><dt>收單</dt><dd>{formatDeadline(series.deadline.slice(0, 16)) || "未設定"}</dd><dt>日本出貨</dt><dd>{series.japanShipDisplay || "未定"}</dd></>}
    </dl>;
  }
  const ip = meta?.categories.filter((tag) => plan.ipTagIds.includes(tag.id)).map((tag) => tag.name).join("、");
  const preview = coverPreview(batch, plan.cover);
  return (
    <dl className="office-plan-summary">
      <dt>類型</dt><dd>預購</dd>
      <dt>系列名稱</dt><dd>{plan.name}（新開・先不啟用・無折扣）</dd>
      <dt>IP</dt><dd>{ip || "不設定"}</dd>
      <dt>收單</dt><dd>{formatDeadline(plan.deadline)}</dd>
      <dt>日本出貨</dt><dd>{shipText(plan)}</dd>
      <dt>預購類型</dt><dd>{plan.preorderType === "long_term" ? "長期" : "短期"}</dd>
      <dt>系列主圖</dt><dd>{preview ? <span className="office-plan-cover"><Thumb url={preview} alt="系列主圖" />{plan.cover.source === "auto" ? "第一個勾選商品的主圖" : plan.cover.source === "upload" ? "自己上傳" : "從抓到的圖選"}</span> : "沒有圖"}</dd>
    </dl>
  );
}

// ---------- 聊天框裡的上架設定卡 ----------

/** 聊天紀錄裡最新的那張設定卡。批次單已經移除時，只留當時的文字。 */
export function GlassesWizard({ batchId, fallback }: { batchId: string; fallback: string }) {
  const { batches } = useOfficeBatches();
  const batch = batches.find((item) => item.id === batchId);
  if (!batch) return <article className="office-chat-message assistant"><p className="office-preserve-lines">{fallback}</p></article>;
  return <Wizard key={batch.id} batch={batch} />;
}

function Wizard({ batch }: { batch: OfficeBatch }) {
  const { meta, error: metaError } = useMeta(batch.id, "");
  const plan = planOf(batch);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const locked = Boolean(batch.publish?.seriesId);

  async function save(next: OfficeSeriesPlan, quiet = false) {
    if (!quiet) { setSaving(true); setError(""); }
    try {
      await batchAction({ action: "plan", id: batch.id, plan: next });
      if (next.step === "done") setUi({ tableId: batch.id });
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "沒有存到，請再按一次。");
      return false;
    } finally {
      if (!quiet) setSaving(false);
    }
  }

  return (
    <section className="office-wizard" aria-label={`${batchLabel(batch)} 的上架設定`}>
      <article className="office-chat-message assistant">
        <p>打開 {batchLabel(batch)}：{batch.products.length} 件商品。{plan.step === "done" || locked ? "" : "填好這張卡就打開商品表。"}</p>
      </article>
      {metaError && <p className="office-import-warning" role="alert">{metaError}</p>}
      {!meta && !metaError && <p role="status">讀取後台的系列和標籤…</p>}
      {meta && (locked ? (
        <article className="office-chat-message assistant office-wizard-question">
          <p>這批的系列已經建立了（{batch.publish?.seriesName ?? "已建立"}），不能再改設定。</p>
          <div className="office-wizard-buttons"><button type="button" className="is-main" onClick={() => setUi({ tableId: batch.id })}>打開商品表</button></div>
        </article>
      ) : plan.step === "done" ? (
        <article className="office-chat-message assistant office-wizard-question">
          {plan.productType === "preorder" ? <SeriesSummary batch={batch} plan={plan} meta={meta} /> : <p>這批上架成現貨。</p>}
          <div className="office-wizard-buttons">
            <button type="button" className="is-main" onClick={() => setUi({ tableId: batch.id })}>打開商品表</button>
            <button type="button" disabled={saving} onClick={() => void save({ ...plan, step: "card" })}>修改上架設定</button>
          </div>
        </article>
      ) : (
        <SetupCard batch={batch} plan={plan} meta={meta} onSave={save} />
      ))}
      {error && <p className="office-import-warning" role="alert">{error}</p>}
    </section>
  );
}

/** 系列主圖選擇：從莓莓抓到的圖挑一張，或上傳自己的圖。 */
function CoverPicker({ batch, cover, onPick, onFile, onClose }: {
  batch: OfficeBatch; cover: OfficeSeriesCover;
  onPick: (cover: OfficeSeriesCover) => void; onFile: (file: File) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const images = [...new Set(batch.products.flatMap((product) => product.images))];
  const current = coverPreview(batch, cover);
  return (
    <dialog ref={dialog} className="office-image-picker" aria-label="選系列主圖" onClose={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <header><strong>選系列主圖</strong><button type="button" className="office-icon-button" aria-label="關閉" onClick={() => dialog.current?.close()}>✕</button></header>
      <div className="office-cover-upload">
        <label className="office-primary">上傳自己的圖片
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) { onFile(file); dialog.current?.close(); }
          }} />
        </label>
        <button type="button" className="office-text-button" onClick={() => { onPick({ source: "auto", url: "" }); dialog.current?.close(); }}>用預設（第一個勾選商品的主圖）</button>
      </div>
      <p className="office-image-picker-hint">或從莓莓抓到的 {images.length} 張圖裡點一張：</p>
      <ul>
        {images.map((image, index) => (
          <li key={image} className={image === current ? "is-on is-primary" : ""}>
            <button type="button" aria-pressed={image === current} onClick={() => { onPick({ source: "scraped", url: image }); dialog.current?.close(); }}>
              <Thumb url={image} alt={`圖片 ${index + 1}`} />
              {image === current && <span className="office-strip-mark">主圖</span>}
            </button>
          </li>
        ))}
      </ul>
    </dialog>
  );
}

async function fileToBase64(file: File) {
  // 太大的圖先在瀏覽器縮小成 2000px 內的 JPEG，再送到伺服器上傳（不存 Base64）
  let blob: Blob = file;
  if (file.size > 2_500_000) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((result) => result ? resolve(result) : reject(new Error("圖片縮小失敗")), "image/jpeg", 0.9));
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

type CardForm = {
  productType: OfficeProductType; mode: "existing" | "new"; existingId: string;
  name: string; ipTagId: string; deadlineInput: string; shipYear: string; shipMonth: string; shipUnknown: boolean;
  preorderType: "short_term" | "long_term"; cover: OfficeSeriesCover;
};

/**
 * 上架設定卡：類型（預購／現貨）、系列（既有／新開）、新開系列的欄位全部在同一張卡，
 * 能猜的先填好，按一次「確定，打開商品表」。內容一改就存回批次單。
 */
function SetupCard({ batch, plan, meta, onSave }: { batch: OfficeBatch; plan: OfficeSeriesPlan; meta: Meta; onSave: (plan: OfficeSeriesPlan, quiet?: boolean) => Promise<boolean> }) {
  useFormVersion();
  const ipTags = meta.categories.filter((tag) => tag.type === "ip");
  const [form, setForm] = useState<CardForm>(() => {
    const ship = nextMonth();
    const guess = guessIp(batch, ipTags);
    return {
      productType: plan.productType || "preorder",
      mode: plan.mode || "new",
      existingId: plan.existingId,
      name: plan.name || suggestedName(batch),
      ipTagId: plan.ipTagIds[0] ?? guess?.id ?? "",
      deadlineInput: plan.deadlineInput || (plan.deadline ? formatDeadline(plan.deadline).replace(/（.）/, " ") : ""),
      shipYear: plan.shipYear ? String(plan.shipYear) : plan.shipUnknown ? "" : String(ship.year),
      shipMonth: plan.shipMonth ? String(plan.shipMonth) : plan.shipUnknown ? "" : String(ship.month),
      shipUnknown: plan.shipUnknown,
      preorderType: plan.preorderType,
      cover: plan.cover,
    };
  });
  const [file, setFile] = useState<{ file: File; url: string } | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [tried, setTried] = useState(false);
  const preorder = form.productType === "preorder";
  const isNew = preorder && form.mode === "new";
  const isExisting = preorder && form.mode === "existing";
  const deadline = parseDeadlineInput(form.deadlineInput);
  const trimmed = form.name.trim();
  const nameProblem = !trimmed ? "請填系列名稱" : trimmed.includes("｜") ? "不能有「｜」" : meta.series.some((item) => item.name === trimmed) ? "這個名稱已經有了" : "";
  const yearOk = /^\d{4}$/.test(form.shipYear) && Number(form.shipYear) >= 2020 && Number(form.shipYear) <= 2100;
  const monthOk = /^\d{1,2}$/.test(form.shipMonth) && Number(form.shipMonth) >= 1 && Number(form.shipMonth) <= 12;
  const shipOk = form.shipUnknown || (yearOk && monthOk);
  const existingMissing = isExisting && !meta.series.some((item) => item.id === form.existingId);
  const missing = [
    existingMissing && "既有系列", isNew && nameProblem && "系列名稱", isNew && !deadline && "收單時間", isNew && !shipOk && "日本出貨",
  ].filter(Boolean) as string[];

  function toPlan(changes: Partial<OfficeSeriesPlan> = {}): OfficeSeriesPlan {
    return {
      ...plan, productType: form.productType, mode: preorder ? form.mode : "", existingId: form.existingId,
      name: trimmed, ipTagIds: form.ipTagId ? [form.ipTagId] : [], deadline: deadline ?? "", deadlineInput: form.deadlineInput.trim(),
      shipYear: form.shipUnknown ? null : yearOk ? Number(form.shipYear) : null,
      shipMonth: form.shipUnknown ? null : monthOk ? Number(form.shipMonth) : null,
      shipUnknown: form.shipUnknown, preorderType: form.preorderType, cover: form.cover, step: "card", ...changes,
    };
  }

  // 卡片內容一改就（稍等一下）存回批次單，重新整理後能接著改。
  // 按了確定之後就不再自動存，免得把步驟蓋回卡片。
  const firstRender = useRef(true);
  const leaving = useRef(false);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    const next = toPlan();
    const timer = window.setTimeout(() => { if (!leaving.current) void onSave(next, true); }, 900);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);

  function patch(changes: Partial<CardForm>) { setForm((current) => ({ ...current, ...changes })); }

  async function confirm() {
    setTried(true);
    if (missing.length || busy) return;
    setError("");
    leaving.current = true;
    try {
      let cover = form.cover;
      if (isNew && file) {
        setBusy("上傳系列主圖…");
        const { batch: updated } = await batchAction({ action: "series-cover", id: batch.id, data: await fileToBase64(file.file) });
        cover = updated.publish?.plan?.cover ?? cover;
        URL.revokeObjectURL(file.url);
        setFile(null);
        patch({ cover });
      }
      setBusy("儲存中…");
      if (!await onSave(toPlan({ cover, step: "done" }))) leaving.current = false;
    } catch (reason) {
      leaving.current = false;
      setError(reason instanceof Error ? reason.message : "沒有存到，請再按一次。");
    } finally {
      setBusy("");
    }
  }

  const preview = file?.url ?? coverPreview(batch, form.cover);
  const mark = (bad: boolean) => tried && bad ? " is-missing" : "";
  return (
    <article className="office-chat-message assistant office-wizard-question office-series-card">
      <p>上架設定：我先幫你填好能猜的，看一下要不要改。</p>
      <div className="office-card-field" role="radiogroup" aria-label="類型">
        <span>類型</span>
        <div className="office-ship-row">
          {([["preorder", "預購"], ["stock", "現貨"]] as const).map(([value, label]) => (
            <label key={value} className="office-inline-check"><input type="radio" name={`type-${batch.id}`} checked={form.productType === value} onChange={() => patch({ productType: value })} />{label}</label>
          ))}
        </div>
      </div>
      {preorder && (
        <div className={`office-card-field${mark(existingMissing)}`} role="radiogroup" aria-label="系列">
          <span>系列</span>
          <div className="office-series-choice">
            <label className="office-inline-check"><input type="radio" name={`mode-${batch.id}`} checked={form.mode === "existing"} onChange={() => patch({ mode: "existing" })} />既有系列</label>
            {form.mode === "existing" && (
              <select aria-label="既有系列" value={form.existingId} onChange={(event) => patch({ existingId: event.target.value })}>
                <option value="">選既有系列…</option>
                {meta.series.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            )}
            <label className="office-inline-check"><input type="radio" name={`mode-${batch.id}`} checked={form.mode === "new"} onChange={() => patch({ mode: "new" })} />新開系列</label>
          </div>
        </div>
      )}
      {isNew && <>
        <label className={`office-card-field${mark(Boolean(nameProblem))}`}>系列名稱
          <input value={form.name} maxLength={100} onChange={(event) => patch({ name: event.target.value })} />
          {nameProblem && (tried || trimmed) && <small className="office-wizard-warn">{nameProblem}</small>}
        </label>
        <label className="office-card-field">對應 IP
          <select value={form.ipTagId} onChange={(event) => patch({ ipTagId: event.target.value })}>
            <option value="">不設定</option>
            {ipTags.map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
          </select>
        </label>
        <div className={`office-card-field${mark(!deadline)}`}>
          <label htmlFor={`deadline-${batch.id}`}>收單時間（台北）</label>
          <div className="office-deadline-row">
            <input id={`deadline-${batch.id}`} value={form.deadlineInput} placeholder="例 12/31 2359" autoComplete="off"
              onChange={(event) => patch({ deadlineInput: event.target.value })} />
            {([["today", "今天"], ["tomorrow", "明天"], ["sunday", "週日"], ["monthEnd", "月底"]] as const).map(([kind, label]) => (
              <button key={kind} type="button" onClick={() => patch({ deadlineInput: formatDeadline(deadlineShortcut(kind)).replace(/（.）/, " ") })}>{label}</button>
            ))}
          </div>
          {form.deadlineInput.trim() && (deadline
            ? <small className={deadlinePassed(deadline) ? "office-wizard-warn" : "office-deadline-ok"}>→ {formatDeadline(deadline)}{deadlinePassed(deadline) ? "（這個時間已經過了）" : ""}</small>
            : <small className="office-wizard-warn">看不懂這個時間，請照「12/31 2359」這樣打</small>)}
        </div>
        <div className={`office-card-field${mark(!shipOk)}`}>
          <span>日本出貨</span>
          <div className="office-ship-row">
            <input inputMode="numeric" aria-label="出貨年" placeholder="年" value={form.shipYear} disabled={form.shipUnknown} onChange={(event) => patch({ shipYear: digits(event.target.value).slice(0, 4) })} />
            <span>年</span>
            <input inputMode="numeric" aria-label="出貨月" placeholder="月" value={form.shipMonth} disabled={form.shipUnknown} onChange={(event) => patch({ shipMonth: digits(event.target.value).slice(0, 2) })} />
            <span>月</span>
            <label className="office-inline-check"><input type="checkbox" checked={form.shipUnknown} onChange={(event) => {
              const ship = nextMonth();
              patch(event.target.checked ? { shipUnknown: true, shipYear: "", shipMonth: "" } : { shipUnknown: false, shipYear: String(ship.year), shipMonth: String(ship.month) });
            }} />還不知道</label>
          </div>
        </div>
        <div className="office-card-field" role="radiogroup" aria-label="預購類型">
          <span>預購類型</span>
          <div className="office-ship-row">
            {([["short_term", "短期"], ["long_term", "長期"]] as const).map(([value, label]) => (
              <label key={value} className="office-inline-check"><input type="radio" name={`term-${batch.id}`} checked={form.preorderType === value} onChange={() => patch({ preorderType: value })} />{label}</label>
            ))}
          </div>
        </div>
        <div className="office-card-field">
          <span>系列主圖</span>
          <div className="office-cover-row">
            <span className="office-cover-thumb">{preview ? <Thumb url={preview} alt="系列主圖" /> : "沒有圖"}</span>
            <small>{file ? `自己上傳：${file.file.name}（按確定才會上傳）` : form.cover.source === "auto" ? "預設：第一個勾選商品的主圖" : form.cover.source === "upload" ? "自己上傳的圖" : "從抓到的圖選"}</small>
            <button type="button" onClick={() => setPicking(true)}>選圖</button>
          </div>
        </div>
      </>}
      {tried && missing.length > 0 && <p className="office-wizard-warn">還沒填好：{missing.join("、")}</p>}
      {error && <p className="office-import-warning" role="alert">{error}</p>}
      <div className="office-wizard-buttons">
        <button type="button" className="is-main" disabled={Boolean(busy) || (tried && missing.length > 0)} onClick={() => void confirm()}>{busy || "確定，打開商品表"}</button>
      </div>
      {picking && <CoverPicker batch={batch} cover={form.cover}
        onPick={(cover) => { if (file) URL.revokeObjectURL(file.url); setFile(null); patch({ cover }); }}
        onFile={(picked) => {
          if (!/^image\/(jpeg|png|webp)$/i.test(picked.type)) { setError("請選 JPG、PNG 或 WebP 圖片。"); return; }
          if (file) URL.revokeObjectURL(file.url);
          setFile({ file: picked, url: URL.createObjectURL(picked) });
        }}
        onClose={() => setPicking(false)} />}
    </article>
  );
}

// ---------- 商品確認表 ----------

function defaultVariants(product: OfficeProduct): VariantForm[] | undefined {
  if (!product.variants?.length) return undefined;
  return product.variants.map((variant) => {
    const twd = variantTwd(variant);
    return {
      key: variant.key, name: variant.name, jpy: variant.jpy ? String(variant.jpy) : "", cost: "", costTouched: false,
      twd: twd ? String(twd) : "", quantity: "", image: variant.image && product.images.includes(variant.image) ? variant.image : "",
    };
  });
}

/** 暫存的規格要跟批次單上的規格一一對得上，對不上（合併／拆開過）就用預設值。 */
function sameVariants(product: OfficeProduct, variants: VariantForm[] | undefined) {
  const keys = (product.variants ?? []).map((variant) => variant.key);
  return (variants ?? []).length === keys.length && (variants ?? []).every((variant, index) => variant.key === keys[index]);
}

function defaultItem(product: OfficeProduct, duplicate: boolean): ItemForm {
  const cover = defaultCover(product);
  const variants = defaultVariants(product);
  return {
    include: !duplicate, allowDuplicate: false, name: product.name || nameWithoutNotes(product.originalName),
    jpy: product.jpy ? String(product.jpy) : "", cost: "", costTouched: false, twd: product.twd ? String(product.twd) : "",
    limit: "", quantity: "", ipTagIds: [], categoryTagIds: [], description: product.description, images: cover ? [cover] : [],
    ...(variants ? { variants } : {}),
  };
}

function initialForm(batch: OfficeBatch, duplicates: Set<string>, lastRate: number | null): FormState {
  const publish = batch.publish;
  const items: Record<string, ItemForm> = {};
  for (const product of batch.products) {
    const prior = publish?.items.find((item) => item.productId === product.id);
    items[product.id] = prior ? {
      include: !publish?.results[product.id]?.ok, allowDuplicate: true, name: prior.name, jpy: prior.jpy ? String(prior.jpy) : "",
      cost: prior.cost != null ? String(prior.cost) : "", costTouched: prior.cost != null, twd: String(prior.twd),
      limit: prior.limit ? String(prior.limit) : "", quantity: prior.quantity != null ? String(prior.quantity) : "",
      ipTagIds: prior.ipTagIds, categoryTagIds: prior.categoryTagIds, description: prior.description, images: prior.images,
      ...(prior.variants ? { variants: prior.variants.map((variant) => ({
        key: variant.key, name: variant.name, jpy: variant.jpy ? String(variant.jpy) : "", cost: variant.cost != null ? String(variant.cost) : "",
        costTouched: variant.cost != null, twd: String(variant.twd), quantity: variant.quantity != null ? String(variant.quantity) : "", image: variant.image,
      })) } : {}),
    } : defaultItem(product, duplicates.has(product.id));
  }
  return { rate: String(publish?.exchangeRate ?? lastRate ?? OFFICE_DEFAULT_RATE), items };
}

function Thumb({ url, alt }: { url: string; alt: string }) {
  // 直接讀不到（防盜連）才改走代理。記的是「哪個網址失敗」而不是圖片網址本身：
  // 換主圖時 url 一變就馬上顯示新圖（以前用 useState(url) 記住第一次的網址，換了也不會更新）。
  const [failed, setFailed] = useState("");
  const src = failed === url ? proxiedImage(url) : url;
  // eslint-disable-next-line @next/next/no-img-element
  return <img key={url} src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => { if (failed !== url) setFailed(url); }} />;
}

function TagPicker({ label, tags, value, onChange, yellow }: { label: string; tags: Tag[]; value: string[]; onChange: (next: string[]) => void; yellow?: boolean }) {
  const names = tags.filter((tag) => value.includes(tag.id)).map((tag) => tag.name);
  return (
    <details className={`office-tags${yellow && !value.length ? " is-yellow" : ""}`}>
      <summary><span>{label}</span><small>{names.length ? names.join("、") : "未選"}</small></summary>
      <div className="office-tags-list">
        {tags.length ? tags.map((tag) => (
          <label key={tag.id} className={value.includes(tag.id) ? "is-on" : ""}>
            <input type="checkbox" checked={value.includes(tag.id)} onChange={(event) => onChange(event.target.checked ? [...value, tag.id] : value.filter((id) => id !== tag.id))} />
            {tag.name}
          </label>
        )) : <small>後台還沒有這類標籤</small>}
      </div>
    </details>
  );
}

function itemMissing(item: ItemForm, type: OfficeProductType) {
  const missing: string[] = [];
  if (!item.name.trim()) missing.push("商品名稱");
  if (!item.images.length) missing.push("圖片");
  if (item.variants?.length) {
    const names = item.variants.map((variant) => variant.name.trim());
    if (names.some((name) => !name)) missing.push("規格名稱");
    else if (new Set(names).size !== names.length) missing.push("規格名稱重複");
    for (const variant of item.variants) {
      const label = `「${variant.name.trim() || "未命名規格"}」`;
      if (!isInt(variant.twd, 1)) missing.push(`${label}定價`);
      if (variant.jpy.trim() && !isInt(variant.jpy, 1)) missing.push(`${label}初始價格`);
      if (variant.cost.trim() && !isInt(variant.cost)) missing.push(`${label}成本價`);
      if (type === "stock" && !isInt(variant.quantity)) missing.push(`${label}庫存`);
    }
    if (type === "preorder" && item.limit.trim() && !isInt(item.limit, 1)) missing.push("限購");
    return missing;
  }
  if (!isInt(item.twd, 1)) missing.push("定價");
  if (item.jpy.trim() && !isInt(item.jpy, 1)) missing.push("初始價格");
  if (item.cost.trim() && !isInt(item.cost)) missing.push("成本價");
  if (type === "stock" && !isInt(item.quantity)) missing.push("庫存");
  if (type === "preorder" && item.limit.trim() && !isInt(item.limit, 1)) missing.push("限購");
  return missing;
}

/** 點主圖跳出這個商品全部的縮圖：點圖片勾選／取消，「設為主圖」換主圖。 */
function ImagePicker({ product, item, onChange, onClose }: { product: OfficeProduct; item: ItemForm; onChange: (images: string[]) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return (
    <dialog ref={dialog} className="office-image-picker" aria-label="選擇圖片" onClose={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <header><strong>選圖片（已選 {item.images.length} 張）</strong><button type="button" className="office-icon-button" aria-label="關閉" onClick={() => dialog.current?.close()}>✕</button></header>
      <p className="office-image-picker-hint">點圖片勾選或取消；第一張勾選的是主圖。</p>
      <ul>
        {product.images.map((image, index) => {
          const position = item.images.indexOf(image);
          const on = position >= 0;
          return (
            <li key={image} className={`${on ? "is-on" : ""}${position === 0 ? " is-primary" : ""}`}>
              <button type="button" aria-pressed={on} onClick={() => onChange(on ? item.images.filter((url) => url !== image) : [...item.images, image])}>
                <Thumb url={image} alt={`圖片 ${index + 1}`} />
                {on && <span className="office-strip-mark">{position === 0 ? "主圖" : "✓"}</span>}
              </button>
              {on && position > 0 && <button type="button" className="office-image-primary" onClick={() => onChange([image, ...item.images.filter((url) => url !== image)])}>設為主圖</button>}
            </li>
          );
        })}
      </ul>
      <footer><button type="button" className="office-primary" onClick={() => dialog.current?.close()}>好了</button></footer>
    </dialog>
  );
}

/** 規格縮圖：從這個商品抓到的圖裡選一張（可以不指定）。 */
function VariantImagePicker({ product, value, label, onPick, onClose }: { product: OfficeProduct; value: string; label: string; onPick: (image: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const pick = (image: string) => { onPick(image); dialog.current?.close(); };
  return (
    <dialog ref={dialog} className="office-image-picker" aria-label={`選規格「${label}」的縮圖`} onClose={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <header><strong>規格「{label}」的縮圖</strong><button type="button" className="office-icon-button" aria-label="關閉" onClick={() => dialog.current?.close()}>✕</button></header>
      <p className="office-image-picker-hint">點一張圖當這個規格的縮圖（上架後在後台規格表看得到）。</p>
      <ul>
        {product.images.map((image, index) => (
          <li key={image} className={image === value ? "is-on is-primary" : ""}>
            <button type="button" aria-pressed={image === value} onClick={() => pick(image)}>
              <Thumb url={image} alt={`圖片 ${index + 1}`} />
              {image === value && <span className="office-strip-mark">縮圖</span>}
            </button>
          </li>
        ))}
      </ul>
      <footer><button type="button" className="office-text-button" onClick={() => pick("")}>不指定縮圖</button></footer>
    </dialog>
  );
}

type VariantsProps = {
  product: OfficeProduct; item: ItemForm; type: OfficeProductType; editable: boolean; canSplit: boolean;
  costOf: (variant: VariantForm) => string;
  onChange: (index: number, changes: Partial<VariantForm>) => void; onPickImage: (index: number) => void; onSplit: () => void;
};

/** 有規格的商品：規格名稱｜初始價格（日圓）｜成本價｜定價｜庫存（現貨）｜規格縮圖。手機上一個規格一列、欄位上下排。 */
function VariantRows({ product, item, type, editable, canSplit, costOf, onChange, onPickImage, onSplit }: VariantsProps) {
  const variants = item.variants ?? [];
  return (
    <div className={`office-vtable${type === "stock" ? " is-stock" : ""}`} role="group" aria-label={`${item.name || product.originalName} 的規格`}>
      <div className="office-vrow office-vrow--head" aria-hidden="true">
        <span>縮圖</span><span>規格名稱</span><span>初始價格（日圓）</span><span>成本價</span><span>定價（台幣）</span>{type === "stock" && <span>庫存</span>}
      </div>
      {variants.map((variant, index) => {
        const source = product.variants?.find((entry) => entry.key === variant.key);
        const boxNote = source?.box && !isInt(variant.twd, 1);
        const jpyNote = variant.jpy && Number(variant.jpy) < 100 ? "低於 ¥100，請確認" : "";
        return (
          <div key={variant.key} className="office-vrow">
            <div className="office-vcell office-vcell--img">
              <button type="button" disabled={!editable || !product.images.length} onClick={() => onPickImage(index)} aria-label={`選規格「${variant.name}」的縮圖`}>
                {variant.image ? <Thumb url={variant.image} alt="" /> : <span>縮圖</span>}
              </button>
            </div>
            <label className={`office-pcell office-vcell--name${variant.name.trim() ? "" : " is-yellow"}`}>
              <span className="office-pcell-label">規格名稱</span>
              <input value={variant.name} maxLength={100} disabled={!editable} onChange={(event) => onChange(index, { name: event.target.value })} />
            </label>
            <label className={`office-pcell${!variant.jpy || jpyNote ? " is-yellow" : ""}`}>
              <span className="office-pcell-label">初始價格（日圓）</span>
              <input inputMode="numeric" value={variant.jpy} disabled={!editable} onChange={(event) => {
                const jpy = digits(event.target.value);
                const auto = source?.box ? null : twdFromYen(Number(jpy) || null);
                const followsAuto = !variant.twd || variant.twd === String(twdFromYen(Number(variant.jpy) || null) ?? "");
                onChange(index, { jpy, ...(auto && followsAuto ? { twd: String(auto) } : {}) });
              }} />
            </label>
            <label className="office-pcell">
              <span className="office-pcell-label">成本價</span>
              <input inputMode="numeric" placeholder={type === "preorder" ? "自動算" : "留空"} value={costOf(variant)} disabled={!editable}
                onChange={(event) => onChange(index, { cost: digits(event.target.value), costTouched: true })} />
            </label>
            <label className={`office-pcell${!isInt(variant.twd, 1) ? " is-yellow" : ""}`}>
              <span className="office-pcell-label">定價（台幣）</span>
              <input inputMode="numeric" value={variant.twd} placeholder={source?.box ? "自己填" : undefined} disabled={!editable} onChange={(event) => onChange(index, { twd: digits(event.target.value) })} />
            </label>
            {type === "stock" && (
              <label className={`office-pcell${!isInt(variant.quantity) ? " is-yellow" : ""}`}>
                <span className="office-pcell-label">庫存</span>
                <input inputMode="numeric" value={variant.quantity} disabled={!editable} onChange={(event) => onChange(index, { quantity: digits(event.target.value) })} />
              </label>
            )}
            {(boxNote || jpyNote) && <p className="office-vrow-note">{boxNote ? BOX_PRICE_NOTE : jpyNote}</p>}
          </div>
        );
      })}
      <div className="office-vtable-foot">
        <small>{type === "preorder" ? "預購規格不限名額；限購填在商品那一列，整個商品一起算。" : "庫存填在每個規格上，商品庫存是加總。"}</small>
        {canSplit && <button type="button" className="office-text-button" onClick={onSplit}>拆開（每個規格各一筆）</button>}
      </div>
    </div>
  );
}

/** 有規格時，商品那一列的價格欄位只顯示摘要。 */
function priceRange(values: string[]) {
  const numbers = values.map(Number).filter((value) => value > 0);
  if (!numbers.length) return "";
  const low = Math.min(...numbers);
  const high = Math.max(...numbers);
  return low === high ? low.toLocaleString() : `${low.toLocaleString()}～${high.toLocaleString()}`;
}

function PublishDialog({ batch, onClose }: { batch: OfficeBatch; onClose: () => void }) {
  const environment = useOfficeEnvironment();
  const dialog = useRef<HTMLDialogElement>(null);
  const { meta, error: metaError } = useMeta(batch.id, batch.products.map((product) => product.id).join(","));
  const [draft, setDraft] = useState<FormState | null>(null);
  // 合併成規格：先進入挑選模式，勾幾列再按合併
  const [merging, setMerging] = useState<string[] | null>(null);
  const [variantPicker, setVariantPicker] = useState<{ productId: string; index: number } | null>(null);
  const [starting, setStarting] = useState(false);
  const [localMessage, setMessage] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  // 規格預設展開；按「N 個規格」收起
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [picker, setPicker] = useState("");
  const run = usePublishRuns()[batch.id];
  const work = useWork("glasses");
  const running = Boolean(run?.running);
  const busy = starting ? "準備上架…" : run?.label ?? "";
  const message = localMessage || (!running ? run?.message ?? "" : "");
  const products = batch.products;
  const results = batch.publish?.results ?? {};
  const locked = starting || running || batch.status === "publishing" || batch.status === "done";
  const plan = planOf(batch);
  const type: OfficeProductType | null = batch.publish?.items.length ? batch.publish.productType : plan.productType || null;
  const seriesLocked = Boolean(batch.publish?.seriesId);

  useEffect(() => { dialog.current?.showModal(); }, []);

  // 第一次讀到後台資料時建立表單（沿用這台電腦上次沒按確認的編輯內容）。
  // 合併／拆開規格後多出來的商品，用預設值補上。
  const form = useMemo(() => {
    if (!meta) return draft;
    const base = initialForm(batch, new Set(meta.duplicates), meta.lastRate ?? null);
    const fix = (product: OfficeProduct, item: ItemForm) => product.variants?.length && !sameVariants(product, item.variants)
      ? { ...item, variants: base.items[product.id].variants }
      : product.variants?.length ? item : { ...item, variants: undefined };
    if (draft) {
      return { ...draft, items: Object.fromEntries(batch.products.map((product) => [product.id, draft.items[product.id] ? fix(product, draft.items[product.id]) : base.items[product.id]])) };
    }
    if (!publishStarted(batch)) {
      try {
        const saved = JSON.parse(localStorage.getItem(formKey(batch.id)) || "null") as FormState | null;
        if (saved?.items) {
          base.rate = saved.rate || base.rate;
          for (const product of batch.products) {
            const prior = saved.items[product.id];
            if (prior) base.items[product.id] = fix(product, { ...base.items[product.id], ...prior });
          }
        }
      } catch { /* 讀不到暫存就用預設值 */ }
    }
    return base;
  }, [draft, meta, batch]);

  useEffect(() => {
    if (draft && !publishStarted(batch)) {
      try { localStorage.setItem(formKey(batch.id), JSON.stringify(draft)); } catch { /* 存不了就算了 */ }
      formChanged();
    }
  }, [draft, batch]);

  const duplicates = useMemo(() => new Set(meta?.duplicates ?? []), [meta]);
  const ipTags = meta?.categories.filter((tag) => tag.type === "ip") ?? [];
  const categoryTags = meta?.categories.filter((tag) => tag.type === "category") ?? [];
  const chosenSeries = meta?.series.find((item) => item.id === plan.existingId);
  const discount = plan.mode === "new" ? null : chosenSeries?.discountRate ?? null;

  function update(change: (current: FormState) => FormState) {
    // 用補齊過的表單（合併／拆開後的新商品也有欄位）當底
    setDraft((current) => { const base = current && form ? { ...form, ...current, items: { ...form.items, ...current.items } } : current ?? form; return base ? change(base) : current; });
  }
  function patchVariant(id: string, index: number, changes: Partial<VariantForm>) {
    update((current) => {
      const item = current.items[id];
      const variants = (item.variants ?? []).map((variant, at) => at === index ? { ...variant, ...changes } : variant);
      return { ...current, items: { ...current.items, [id]: { ...item, variants } } };
    });
  }
  function patchItem(id: string, changes: Partial<ItemForm>) {
    update((current) => ({ ...current, items: { ...current.items, [id]: { ...current.items[id], ...changes } } }));
  }

  const included = form ? products.filter((product) => form.items[product.id]?.include && !results[product.id]?.ok) : [];
  const incomplete = form && type ? included.filter((product) => itemMissing(form.items[product.id], type).length) : [];
  const rateOk = type !== "preorder" || (Number(form?.rate) > 0 && Number(form?.rate) <= 10);
  const seriesOk = type !== "preorder" || (plan.mode === "existing" ? Boolean(plan.existingId) : plan.mode === "new" && Boolean(plan.name && plan.deadline && plan.preorderType));
  const ready = Boolean(form && type && included.length && !incomplete.length && rateOk && seriesOk && !locked);
  const costFor = (item: Pick<ItemForm, "cost" | "costTouched" | "jpy">) => item.costTouched ? item.cost : String(costFromYen(Number(item.jpy) || null, Number(form?.rate) || null, discount) ?? "");
  const variantCost = (variant: VariantForm) => type === "preorder" ? costFor(variant) : variant.cost;
  const canEditProducts = !locked && !publishStarted(batch);

  async function mergePicked() {
    if (!form || !merging || merging.length < 2) return;
    const picked = products.filter((product) => merging.includes(product.id));
    // 預設名稱：用表格上目前的名稱，拿掉共同的部分，剩下不一樣的當規格名稱
    const names = picked.flatMap((product) => {
      const item = form.items[product.id];
      if (!product.variants?.length) return [item.name];
      return product.variants.map((variant) => `${item.name} ${item.variants?.find((entry) => entry.key === variant.key)?.name ?? variant.name}`);
    });
    const suggested = mergedNames(names);
    setStarting(true);
    setMessage("");
    try {
      await batchAction({ action: "merge", id: batch.id, productIds: picked.map((product) => product.id), name: suggested.name, variantNames: suggested.variants });
      setMerging(null);
      setMessage(`已合併成 1 個商品、${names.length} 個規格。名稱可以直接在表格上改。`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "合併失敗。");
    } finally {
      setStarting(false);
    }
  }

  async function splitProductRow(product: OfficeProduct) {
    setStarting(true);
    setMessage("");
    try {
      await batchAction({ action: "split", id: batch.id, productId: product.id });
      setMessage(`已拆成 ${product.variants?.length ?? 0} 筆商品。`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "拆開失敗。");
    } finally {
      setStarting(false);
    }
  }

  function jumpToGap() {
    const first = incomplete[0];
    if (!first) return;
    if (type === "preorder") setExpanded((value) => ({ ...value, [first.id]: true }));
    setCollapsed((value) => ({ ...value, [first.id]: false }));
    document.getElementById(`office-card-${first.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function editSeries() {
    // 回到聊天框：在最下面放上架設定卡
    dialog.current?.close();
    showSetup(batch);
    void batchAction({ action: "plan", id: batch.id, plan: { ...plan, step: "card" } }).catch(() => undefined);
  }

  async function confirm() {
    if (!form || !type || !ready || starting) return;
    setStarting(true);
    setMessage("");
    try {
      // 上架迴圈交給背景跑，商品表縮小或關掉都不會停；正在上架別張時先問要怎麼做
      await publishWithAsk(batch, `${batchLabel(batch)} 上架 ${included.length} 件`, () => startPublishing());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "上架沒有開始，請再試一次。");
    } finally {
      setStarting(false);
    }
  }

  async function startPublishing() {
    if (!form || !type) throw new Error("上架設定還沒準備好。");
    const series = type !== "preorder" ? null : plan.mode === "existing" ? { mode: "existing", id: plan.existingId } : {
      // 折數一律沒有、啟用一律先不啟用（系列設定卡不問）
      mode: "new", name: plan.name, ipTagIds: plan.ipTagIds, deadline: plan.deadline,
      japanShipYear: plan.shipYear, japanShipMonth: plan.shipMonth, preorderType: plan.preorderType,
      discountRate: null, isActive: false,
    };
    const { batch: started } = await batchAction({
      action: "publish-start", id: batch.id, productType: type, exchangeRate: Number(form.rate), series,
      items: included.map((product) => {
        const item = form.items[product.id];
        return {
          productId: product.id, name: item.name.trim(), jpy: item.jpy || null, cost: type === "preorder" ? (costFor(item) || null) : (item.cost || null),
          twd: item.twd, limit: item.limit || null, quantity: item.quantity || null, ipTagIds: item.ipTagIds, categoryTagIds: item.categoryTagIds,
          // 照勾選順序送出，第一張是主圖
          description: item.description, images: item.images.filter((image) => product.images.includes(image)), allowDuplicate: item.allowDuplicate,
          ...(product.variants?.length && item.variants ? { variants: item.variants.map((variant) => ({
            key: variant.key, name: variant.name.trim(), jpy: variant.jpy || null, cost: variantCost(variant) || null,
            twd: variant.twd, quantity: variant.quantity || null, image: variant.image,
          })) } : {}),
        };
      }),
    });
    try { localStorage.removeItem(formKey(batch.id)); } catch { /* 不影響上架 */ }
    return started;
  }

  async function discard() {
    try {
      if (!await deleteOfficeBatch(batch)) return;
      forgetBatch(batch);
      onClose();
    } catch (error) { setMessage(error instanceof Error ? error.message : "刪除失敗。"); }
  }

  function applyAll(changes: Partial<ItemForm>) {
    update((current) => ({ ...current, items: Object.fromEntries(Object.entries(current.items).map(([id, item]) => {
      if (results[id]?.ok) return [id, item];
      // 庫存「全部套用」也套到每個規格
      const variants = changes.quantity !== undefined && item.variants ? item.variants.map((variant) => ({ ...variant, quantity: changes.quantity as string })) : item.variants;
      return [id, { ...item, ...changes, ...(variants ? { variants } : {}) }];
    })) }));
  }

  const okCount = Object.values(results).filter((result) => result.ok).length;
  const pickerProduct = products.find((product) => product.id === picker);
  const variantPickerProduct = variantPicker ? products.find((product) => product.id === variantPicker.productId) : undefined;
  const variantPickerForm = variantPickerProduct && variantPicker ? form?.items[variantPickerProduct.id]?.variants?.[variantPicker.index] : undefined;
  return (
    <dialog ref={dialog} className="office-publish-dialog" aria-labelledby={`office-publish-${batch.id}`}
      // 選圖視窗開在商品表裡面，它關掉時的事件也會傳到這裡，只理會商品表自己的
      onClose={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <header className="office-publish-head">
        <div>
          <h2 id={`office-publish-${batch.id}`}>{batchLabel(batch)}・{type === "stock" ? "現貨" : "預購"}商品表</h2>
          <small>{products.length} 件商品｜{batchStatusLabels[batch.status]}{okCount ? `｜已上架 ${okCount} 筆` : ""}</small>
        </div>
        {running || starting
          // 上架中：縮小商品表，上架繼續在背景跑（X 也一樣只是縮小）
          ? <button type="button" className="office-minimize" onClick={() => dialog.current?.close()}>縮小</button>
          : null}
        <button type="button" className="office-icon-button" aria-label={running ? "縮小商品表（上架會繼續）" : "關閉商品表"} onClick={() => dialog.current?.close()}>✕</button>
      </header>

      {metaError && <p className="office-import-warning" role="alert">{metaError}</p>}
      {!form && !metaError && <p role="status">正在讀取後台的系列和標籤…</p>}
      {form && !type && <p className="office-publish-hint">還沒選預購或現貨，請先回聊天框填糯糯的上架設定卡。</p>}

      {form && type && <>
        <div className="office-plan-bar">
          <span>{type === "preorder"
            ? <>系列：<strong>{plan.mode === "existing" ? chosenSeries?.name ?? "既有系列" : `${plan.name}（新開・先不啟用）`}</strong>
              {plan.mode === "new" && <small>收單 {formatDeadline(plan.deadline)}｜{shipText(plan)}出貨｜{plan.preorderType === "long_term" ? "長期" : "短期"}｜無折扣</small>}</>
            : <>這批上架成<strong>現貨</strong></>}</span>
          <button type="button" className="office-text-button" disabled={locked || seriesLocked} title={seriesLocked ? "系列已經建立，不能再改" : undefined} onClick={editSeries}>
            修改上架設定
          </button>
        </div>

        {type === "preorder" && (
          <div className="office-table-tools">
            <label className={`office-field office-rate${rateOk ? "" : " is-yellow"}`}>匯率
              <input inputMode="decimal" value={form.rate} disabled={locked} onChange={(event) => update((current) => ({ ...current, rate: event.target.value.replace(/[^\d.]/g, "") }))} />
            </label>
            <small>只算成本價（日幣 × 折數 × 匯率），定價固定日幣 × 0.3</small>
            {!locked && <ApplyText label="限購全部套用" placeholder="空白＝不限" onApply={(value) => applyAll({ limit: value })} />}
          </div>
        )}

        {canEditProducts && (
          <div className="office-merge-bar">
            {merging ? <>
              <span>勾選要合併的列（同一個商品的尺寸、單抽／整盒）：已選 {merging.length} 列</span>
              <button type="button" className="office-primary" disabled={merging.length < 2 || starting} onClick={() => void mergePicked()}>合併成 1 個商品</button>
              <button type="button" className="office-text-button" onClick={() => setMerging(null)}>取消</button>
            </> : <>
              <button type="button" className="office-text-button" onClick={() => { setMerging([]); setMessage(""); }}>合併成規格</button>
              <small>同一個商品的尺寸、盲盒單抽／整盒，可以勾幾列合成一個商品＋多個規格</small>
            </>}
          </div>
        )}

        {incomplete.length > 0 && !locked && (
          <button type="button" className="office-gap-bar" onClick={jumpToGap}>還有 {incomplete.length} 筆沒填完　點這裡跳到第一筆</button>
        )}

        {type === "preorder" ? (
          <div className="office-ptable" role="table" aria-label="預購商品">
            <div className="office-prow office-prow--head" role="row">
              <span role="columnheader">上架</span><span role="columnheader">主圖</span><span role="columnheader">商品名稱</span>
              <span role="columnheader">初始價格（日圓）</span><span role="columnheader">成本價</span><span role="columnheader">定價（台幣）</span>
              <span role="columnheader">限購</span><span role="columnheader"><span className="office-sr">更多</span></span>
            </div>
            {products.map((product, index) => {
              const item = form.items[product.id];
              const result = results[product.id];
              const done = Boolean(result?.ok);
              const missing = item.include && !done ? itemMissing(item, type) : [];
              const duplicate = duplicates.has(product.id) && !batch.publish?.items.some((entry) => entry.productId === product.id);
              const editable = !locked && !done && item.include;
              const open = Boolean(expanded[product.id]) || Boolean(result && !result.ok);
              const nameYellow = !item.name.trim() || (!product.translated && (item.name === product.originalName || item.name === nameWithoutNotes(product.originalName)));
              const hasVariants = Boolean(product.variants?.length && item.variants);
              const lowestJpy = hasVariants ? Math.min(...(item.variants ?? []).map((variant) => Number(variant.jpy) || Infinity)) : Number(item.jpy);
              const priceNote = done ? "" : priceWarning(product, Number.isFinite(lowestJpy) && lowestJpy > 0 ? lowestJpy : null);
              const variantTwdMissing = hasVariants && (item.variants ?? []).some((variant) => !isInt(variant.twd, 1));
              return (
                <div key={product.id} id={`office-card-${product.id}`} role="row"
                  className={`office-prow${item.include ? "" : " is-off"}${missing.length ? " is-incomplete" : ""}${done ? " is-done" : ""}`}>
                  {merging ? (
                    <label className="office-pcell office-pcell--check office-merge-pick" role="cell">
                      <input type="checkbox" aria-label={`合併第 ${index + 1} 筆`} checked={merging.includes(product.id)}
                        onChange={(event) => setMerging((value) => event.target.checked ? [...(value ?? []), product.id] : (value ?? []).filter((id) => id !== product.id))} />
                      <span>{index + 1}</span>
                    </label>
                  ) : (
                    <label className="office-pcell office-pcell--check" role="cell">
                      <input type="checkbox" aria-label={`上架第 ${index + 1} 筆`} checked={item.include && !done} disabled={locked || done}
                        onChange={(event) => patchItem(product.id, { include: event.target.checked })} />
                      <span>{index + 1}</span>
                    </label>
                  )}
                  <div className="office-pcell office-pcell--img" role="cell">
                    <button type="button" className={item.images.length ? "" : "is-yellow"} disabled={!editable || !product.images.length} onClick={() => setPicker(product.id)}
                      aria-label={`選圖片（已選 ${item.images.length} 張，共 ${product.images.length} 張）`}>
                      {item.images[0] ? <Thumb url={item.images[0]} alt="" /> : <span>{product.images.length ? "選圖" : "沒有圖"}</span>}
                      <small>{item.images.length}／{product.images.length}</small>
                    </button>
                  </div>
                  <label className={`office-pcell office-pcell--name${nameYellow ? " is-yellow" : ""}`} role="cell">
                    <span className="office-pcell-label">商品名稱{!product.translated && "（AI 沒翻譯，先保留日文）"}</span>
                    <input value={item.name} maxLength={200} disabled={!editable} onChange={(event) => patchItem(product.id, { name: event.target.value })} />
                  </label>
                  {hasVariants ? <>
                    <div className={`office-pcell office-vsummary${priceNote ? " is-yellow" : ""}`} role="cell">
                      <span className="office-pcell-label">初始價格（日圓）</span>
                      <button type="button" aria-expanded={!collapsed[product.id]} onClick={() => setCollapsed((value) => ({ ...value, [product.id]: !value[product.id] }))}>
                        {item.variants?.length} 個規格 {collapsed[product.id] ? "▾" : "▴"}
                      </button>
                    </div>
                    <div className="office-pcell office-vsummary" role="cell">
                      <span className="office-pcell-label">成本價</span>
                      <span>{priceRange((item.variants ?? []).map(variantCost)) || "—"}</span>
                    </div>
                    <div className={`office-pcell office-vsummary${variantTwdMissing ? " is-yellow" : ""}`} role="cell">
                      <span className="office-pcell-label">定價（台幣）</span>
                      <span>{variantTwdMissing ? "有規格沒填" : priceRange((item.variants ?? []).map((variant) => variant.twd))}</span>
                    </div>
                  </> : <>
                  <label className={`office-pcell${!item.jpy || priceNote ? " is-yellow" : ""}`} role="cell">
                    <span className="office-pcell-label">初始價格（日圓）</span>
                    <input inputMode="numeric" value={item.jpy} disabled={!editable} onChange={(event) => {
                      // 定價還是自動算的值時，跟著日圓重算（日幣 × 0.3，四捨五入到十位）
                      const jpy = digits(event.target.value);
                      const auto = twdFromYen(Number(jpy) || null);
                      const followsAuto = !item.twd || item.twd === String(twdFromYen(Number(item.jpy) || null) ?? "");
                      patchItem(product.id, { jpy, ...(auto && followsAuto ? { twd: String(auto) } : {}) });
                    }} />
                  </label>
                  <label className="office-pcell" role="cell">
                    <span className="office-pcell-label">成本價</span>
                    <input inputMode="numeric" placeholder="自動算" value={costFor(item)} disabled={!editable} onChange={(event) => patchItem(product.id, { cost: digits(event.target.value), costTouched: true })} />
                  </label>
                  <label className={`office-pcell${!isInt(item.twd, 1) ? " is-yellow" : ""}`} role="cell">
                    <span className="office-pcell-label">定價（台幣）</span>
                    <input inputMode="numeric" value={item.twd} disabled={!editable} onChange={(event) => patchItem(product.id, { twd: digits(event.target.value) })} />
                  </label>
                  </>}
                  <label className="office-pcell" role="cell">
                    <span className="office-pcell-label">限購</span>
                    <input inputMode="numeric" placeholder="不限" value={item.limit} disabled={!editable} onChange={(event) => patchItem(product.id, { limit: digits(event.target.value) })} />
                  </label>
                  <div className="office-pcell office-pcell--more" role="cell">
                    <button type="button" aria-expanded={open} aria-label={open ? "收起描述" : "展開描述和來源"} onClick={() => setExpanded((value) => ({ ...value, [product.id]: !open }))}>
                      {open ? "▴" : "▾"}<span className="office-pcell-more-text">{open ? "收起" : "描述・來源"}</span>
                    </button>
                  </div>
                  {(duplicate || done || (result && !result.ok) || missing.length > 0 || priceNote) && (
                    <div className="office-prow-notes">
                      {duplicate && <span className="office-pill office-pill--failed">已上架過</span>}
                      {done && <span className="office-pill office-pill--done">已上架</span>}
                      {result && !result.ok && <span className="office-pill office-pill--failed">上架失敗</span>}
                      {missing.length > 0 && <span className="office-card-missing">還沒填：{missing.join("、")}</span>}
                      {priceNote && <span className="office-card-missing office-price-note">{priceNote}</span>}
                      {duplicate && item.include && !done && (
                        <label className="office-dup"><input type="checkbox" checked={item.allowDuplicate} disabled={locked} onChange={(event) => patchItem(product.id, { allowDuplicate: event.target.checked })} />這個來源已經上架過，仍要再上架一筆</label>
                      )}
                    </div>
                  )}
                  {hasVariants && !collapsed[product.id] && (
                    <VariantRows product={product} item={item} type={type} editable={editable} canSplit={canEditProducts && !merging}
                      costOf={variantCost} onChange={(at, changes) => patchVariant(product.id, at, changes)}
                      onPickImage={(at) => setVariantPicker({ productId: product.id, index: at })} onSplit={() => void splitProductRow(product)} />
                  )}
                  {open && (
                    <div className="office-prow-detail">
                      {result && !result.ok && <p className="office-card-error">{result.error}</p>}
                      <p className="office-prow-source"><span lang="ja">原文：{product.originalName}</span><a href={product.sourceUrl} target="_blank" rel="noreferrer">來源</a></p>
                      <label className="office-field">描述<textarea rows={3} maxLength={4000} value={item.description} disabled={!editable} onChange={(event) => patchItem(product.id, { description: event.target.value })} /></label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <StockCards batch={batch} form={form} locked={locked} duplicates={duplicates} ipTags={ipTags} categoryTags={categoryTags} patchItem={patchItem} applyAll={applyAll}
            merging={merging} setMerging={setMerging} variants={{ canSplit: canEditProducts && !merging, costOf: variantCost, patch: patchVariant,
              pick: (productId, index) => setVariantPicker({ productId, index }), split: (product) => void splitProductRow(product) }} />
        )}

        <footer className="office-publish-foot">
          {message && <p role="status" className="office-publish-message">{message}</p>}
          {busy && <p role="status" className="office-publish-message">{busy}</p>}
          {run?.queued && !running && <p role="status" className="office-publish-message">排隊中：等前一張批次單上架完，會自動接著上架。</p>}
          <div className="office-publish-actions">
            {batch.status !== "publishing" && batch.status !== "done" && <button type="button" className="office-text-button" disabled={Boolean(busy)} onClick={() => void discard()}>刪除批次單</button>}
            <a className="office-text-button" href={OFFICE_BACKEND_URL[environment]} target="_blank" rel="noreferrer">到{officeBackendName(environment)}確認</a>
            {running && !starting && (
              <button type="button" className="office-stop-button" disabled={work.stopping} onClick={() => requestStop("glasses")}>
                {work.stopping ? "做完這一件就停…" : "停止上架"}
              </button>
            )}
            {batch.status === "publishing" && !busy
              ? !run?.queued && <ResumeButtons batch={batch} left={(batch.publish?.items ?? []).filter((item) => !results[item.productId]?.ok).length} />
              : batch.status !== "done" && !running && <button type="button" className="office-primary" disabled={!ready} onClick={() => void confirm()}>
                確認上架{included.length ? `（${included.length} 筆）` : ""}
              </button>}
          </div>
        </footer>
      </>}
      {pickerProduct && form && <ImagePicker product={pickerProduct} item={form.items[pickerProduct.id]}
        onChange={(images) => patchItem(pickerProduct.id, { images })} onClose={() => setPicker("")} />}
      {variantPickerProduct && variantPickerForm && variantPicker && (
        <VariantImagePicker product={variantPickerProduct} value={variantPickerForm.image} label={variantPickerForm.name}
          onPick={(image) => patchVariant(variantPickerProduct.id, variantPicker.index, { image })} onClose={() => setVariantPicker(null)} />
      )}
    </dialog>
  );
}

type StockProps = {
  batch: OfficeBatch; form: FormState; locked: boolean; duplicates: Set<string>; ipTags: Tag[]; categoryTags: Tag[];
  patchItem: (id: string, changes: Partial<ItemForm>) => void; applyAll: (changes: Partial<ItemForm>) => void;
  merging: string[] | null; setMerging: (update: (value: string[] | null) => string[] | null) => void;
  variants: {
    canSplit: boolean; costOf: (variant: VariantForm) => string; patch: (id: string, index: number, changes: Partial<VariantForm>) => void;
    pick: (productId: string, index: number) => void; split: (product: OfficeProduct) => void;
  };
};

// 現貨：維持一個商品一張卡片（這次只改預購）
function StockCards({ batch, form, locked, duplicates, ipTags, categoryTags, patchItem, applyAll, merging, setMerging, variants }: StockProps) {
  const results = batch.publish?.results ?? {};
  return <>
    {!locked && (
      <details className="office-apply-all">
        <summary>一次套用到全部商品</summary>
        <div className="office-grid">
          <ApplyText label="庫存" onApply={(value) => applyAll({ quantity: value })} />
          <ApplyTags label="IP" tags={ipTags} onApply={(ids) => applyAll({ ipTagIds: ids })} />
          <ApplyTags label="商品類別" tags={categoryTags} onApply={(ids) => applyAll({ categoryTagIds: ids })} />
        </div>
      </details>
    )}
    <ol className="office-cards">
      {batch.products.map((product, index) => {
        const item = form.items[product.id];
        const result = results[product.id];
        const done = Boolean(result?.ok);
        const missing = item.include && !done ? itemMissing(item, "stock") : [];
        const duplicate = duplicates.has(product.id) && !batch.publish?.items.some((entry) => entry.productId === product.id);
        const editable = !locked && !done && item.include;
        const hasVariants = Boolean(product.variants?.length && item.variants);
        return (
          <li key={product.id} id={`office-card-${product.id}`} className={`office-card${item.include ? "" : " is-off"}${missing.length ? " is-incomplete" : ""}${done ? " is-done" : ""}`}>
            <div className="office-card-head">
              {merging ? (
                <label className="office-check office-merge-pick">
                  <input type="checkbox" aria-label={`合併第 ${index + 1} 筆`} checked={merging.includes(product.id)}
                    onChange={(event) => setMerging((value) => event.target.checked ? [...(value ?? []), product.id] : (value ?? []).filter((id) => id !== product.id))} />
                  <span>{index + 1}</span>
                </label>
              ) : (
                <label className="office-check">
                  <input type="checkbox" checked={item.include && !done} disabled={locked || done} onChange={(event) => patchItem(product.id, { include: event.target.checked })} />
                  <span>{index + 1}</span>
                </label>
              )}
              <div className="office-card-title">
                <span lang="ja" title={product.originalName}>{product.originalName}</span>
                <a href={product.sourceUrl} target="_blank" rel="noreferrer">來源</a>
              </div>
              {duplicate && <span className="office-pill office-pill--failed">已上架過</span>}
              {done && <span className="office-pill office-pill--done">已上架</span>}
              {result && !result.ok && <span className="office-pill office-pill--failed">上架失敗</span>}
            </div>
            {duplicate && item.include && !done && (
              <label className="office-dup"><input type="checkbox" checked={item.allowDuplicate} disabled={locked} onChange={(event) => patchItem(product.id, { allowDuplicate: event.target.checked })} />這個來源已經上架過，仍要再上架一筆</label>
            )}
            {result && !result.ok && <p className="office-card-error">{result.error}</p>}
            {missing.length > 0 && <p className="office-card-missing">還沒填：{missing.join("、")}</p>}
            {!done && !hasVariants && priceWarning(product, product.jpy) && <p className="office-card-missing office-price-note">日圓價格 {product.jpy ?? "沒抓到"}：{priceWarning(product, product.jpy)}</p>}
            <div className="office-strip" role="group" aria-label={`${product.originalName} 的圖片，點一下勾選`}>
              {product.images.length ? product.images.map((image, imageIndex) => {
                const on = item.images.includes(image);
                return (
                  <button key={image} type="button" className={on ? "is-on" : ""} aria-pressed={on} disabled={!editable}
                    onClick={() => patchItem(product.id, { images: on ? item.images.filter((url) => url !== image) : [...item.images, image] })}>
                    <Thumb url={image} alt={`圖片 ${imageIndex + 1}`} />
                    {on && <span className="office-strip-mark" aria-hidden="true">{item.images.indexOf(image) === 0 ? "主圖" : "✓"}</span>}
                  </button>
                );
              }) : <span className="office-strip-empty">莓莓沒有抓到圖片</span>}
            </div>
            <fieldset className="office-grid office-card-fields" disabled={!editable}>
              <label className={`office-field office-span-2${!item.name.trim() || (!product.translated && (item.name === product.originalName || item.name === nameWithoutNotes(product.originalName))) ? " is-yellow" : ""}`}>
                商品名稱{!product.translated && <small>（AI 沒翻譯成功，先保留日文）</small>}
                <input value={item.name} maxLength={200} onChange={(event) => patchItem(product.id, { name: event.target.value })} />
              </label>
              {!hasVariants && <>
                <label className="office-field">成本價<input inputMode="numeric" placeholder="留空" value={item.cost} onChange={(event) => patchItem(product.id, { cost: digits(event.target.value) })} /></label>
                <label className={`office-field${!isInt(item.twd, 1) ? " is-yellow" : ""}`}>定價（台幣）<input inputMode="numeric" value={item.twd} onChange={(event) => patchItem(product.id, { twd: digits(event.target.value) })} /></label>
                <label className={`office-field${!isInt(item.quantity) ? " is-yellow" : ""}`}>庫存<input inputMode="numeric" value={item.quantity} onChange={(event) => patchItem(product.id, { quantity: digits(event.target.value) })} /></label>
              </>}
              <div className="office-field"><TagPicker label="IP" tags={ipTags} value={item.ipTagIds} yellow onChange={(ipTagIds) => patchItem(product.id, { ipTagIds })} /></div>
              <div className="office-field office-span-2"><TagPicker label="商品類別" tags={categoryTags} value={item.categoryTagIds} yellow onChange={(categoryTagIds) => patchItem(product.id, { categoryTagIds })} /></div>
              <label className="office-field office-span-all">描述<textarea rows={2} maxLength={4000} value={item.description} onChange={(event) => patchItem(product.id, { description: event.target.value })} /></label>
            </fieldset>
            {hasVariants && (
              <VariantRows product={product} item={item} type="stock" editable={editable} canSplit={variants.canSplit}
                costOf={variants.costOf} onChange={(at, changes) => variants.patch(product.id, at, changes)}
                onPickImage={(at) => variants.pick(product.id, at)} onSplit={() => variants.split(product)} />
            )}
          </li>
        );
      })}
    </ol>
  </>;
}

function ApplyText({ label, placeholder, onApply }: { label: string; placeholder?: string; onApply: (value: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <div className="office-field office-apply">
      <span>{label}</span>
      <div><input inputMode="numeric" placeholder={placeholder} value={value} onChange={(event) => setValue(digits(event.target.value))} /><button type="button" onClick={() => onApply(value)}>套用</button></div>
    </div>
  );
}

function ApplyTags({ label, tags, onApply }: { label: string; tags: Tag[]; onApply: (ids: string[]) => void }) {
  const [value, setValue] = useState<string[]>([]);
  return (
    <div className="office-field office-apply-tags">
      <TagPicker label={label} tags={tags} value={value} onChange={setValue} />
      <button type="button" onClick={() => onApply(value)}>套用{label}</button>
    </div>
  );
}

// ---------- 批次單列表（聊天框上方） ----------

const resultKey = (batch: OfficeBatch) => `${batch.id}@${batch.completedAt}`;

export default function GlassesPublish({ onTask, taskRequest }: { onTask: (task?: OfficeTask) => void; taskRequest?: OfficeTaskRequest }) {
  const environment = useOfficeEnvironment();
  const { batches, loaded, error } = useOfficeBatches();
  const { tableId, seen } = useUi();
  const runs = usePublishRuns();
  const seenRequest = useRef(0);
  // 已完成的批次單只留最近 3 天；now 每 10 秒更新，用來判斷上架是不是中斷了
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => window.clearInterval(timer);
  }, []);
  const queue = batches.filter((batch) => batch.status !== "collecting" && batch.products.length > 0
    && (batch.status !== "done" || new Date(batch.completedAt || batch.updatedAt).getTime() > now - 3 * 86400_000));
  const table = batches.find((batch) => batch.id === tableId);

  const progressOf = (batch: OfficeBatch) => ({ done: Object.values(batch.publish?.results ?? {}).filter((result) => result.ok).length, total: batch.publish?.items.length ?? 0 });
  // 這個分頁沒在跑、而且好一陣子沒有進度＝上次關掉分頁或重新整理時中斷了
  // 使用者按停止停下來的，馬上算；排在別張後面的不算
  const interrupted = (batch: OfficeBatch) => batch.status === "publishing" && !runs[batch.id]?.running && !runs[batch.id]?.queued
    && (Boolean(runs[batch.id]?.stopped) || now - new Date(batch.updatedAt).getTime() > STALE_MS);

  // 點工位上的徽章時，直接打開那張批次單
  // 工作框或工位徽章點進來：打開那張批次單（在 effect 裡做，不在畫面計算時改別的元件）
  useEffect(() => {
    if (taskRequest?.workstation !== "glasses" || taskRequest.sequence === seenRequest.current) return;
    const requested = batches.find((batch) => batch.id === taskRequest.id);
    if (!requested) return;
    seenRequest.current = taskRequest.sequence;
    if (requested.completedAt) setUi({ seen: [...ui.seen, resultKey(requested)].slice(-50) });
    openBatch(requested);
  }, [taskRequest, batches]);

  const waiting = queue.filter((batch) => batch.status === "ready");
  // 這個分頁正在跑的優先；排在後面還沒開始的不算上架中
  const publishing = queue.find((batch) => runs[batch.id]?.running) ?? queue.find((batch) => batch.status === "publishing" && !interrupted(batch) && !runs[batch.id]?.queued);
  const stopped = queue.find(interrupted);
  const finished = queue.find((batch) => (batch.status === "done" || batch.status === "failed") && batch.completedAt && !seen.includes(resultKey(batch)));
  const failed = queue.find((batch) => batch.status === "failed");
  const progress = publishing ? progressOf(publishing) : null;
  const badgeKey = publishing ? `w:${publishing.id}:${progress?.done}/${progress?.total}`
    : stopped ? `s:${stopped.id}:${runs[stopped.id]?.stopped ? 1 : 0}` : finished ? `f:${finished.id}:${finished.status}` : failed ? `i:${failed.id}`
    : waiting.length ? `r:${waiting.map((batch) => batch.id).join(",")}` : "";
  useEffect(() => {
    if (publishing && progress) {
      onTask({ id: publishing.id, state: "working", kind: "import", title: `${batchLabel(publishing)} 上架中`, detail: `正在寫入${officeBackendName(environment)}`,
        sources: publishing.sourceUrls, done: progress.done, total: progress.total });
    } else if (stopped) {
      const { done, total } = progressOf(stopped);
      onTask(runs[stopped.id]?.stopped
        ? { id: stopped.id, state: "issue", kind: "import", title: `${batchLabel(stopped)} 上架停下來了`, detail: `上架了 ${done}/${total} 件，點這裡選「繼續」或「不做了」`, sources: stopped.sourceUrls }
        : { id: stopped.id, state: "issue", kind: "import", title: `${batchLabel(stopped)} 上架中斷`, detail: `上次上架到 ${done}/${total} 中斷，點這裡繼續`, sources: stopped.sourceUrls });
    } else if (finished) {
      const { done, total } = progressOf(finished);
      onTask(finished.status === "done"
        ? { id: finished.id, state: "review", kind: "import", title: `${batchLabel(finished)} 上架完成`, detail: `成功 ${done} 筆，點這裡看結果`, sources: finished.sourceUrls }
        : { id: finished.id, state: "issue", kind: "import", title: `${batchLabel(finished)} 有上架失敗`, detail: `成功 ${done}／${total} 筆，點這裡看結果`, sources: finished.sourceUrls });
    } else if (failed) {
      onTask({ id: failed.id, state: "issue", kind: "import", title: `${batchLabel(failed)} 需要處理`, detail: failed.error || "有商品上架失敗", sources: failed.sourceUrls });
    } else if (waiting.length) {
      onTask({ id: waiting[0].id, state: "review", kind: "import", title: `${waiting.length} 張批次單待上架`, detail: "打開批次單核對後上架", sources: waiting[0].sourceUrls });
    } else onTask(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [badgeKey, onTask]);

  function open(batch: OfficeBatch) {
    if (batch.completedAt) setUi({ seen: [...seen, resultKey(batch)].slice(-50) });
    openBatch(batch);
  }

  // 清單：還沒處理完的（待上架／上架中／失敗）；已完成的全部收進「已完成」，不會自動消失
  const pendingList = batches.filter((batch) => batch.status !== "collecting" && batch.status !== "done" && batch.products.length > 0);
  const doneList = batches.filter((batch) => batch.status === "done" && batch.products.length > 0);

  return (
    <>
      <OfficeBatchList station="glasses" className="office-queue" label="糯糯的批次單" pending={pendingList} done={doneList}
        empty={loaded ? "目前沒有批次單。莓莓採集完會自動交到這裡。" : "讀取中…"} onDeleted={forgetBatch}
        status={publishing && progress ? `上架中 ${batchLabel(publishing)} ${progress.done}／${progress.total}` : undefined}
        renderItem={(batch) => {
          const { done, total } = progressOf(batch);
          const plan = planOf(batch);
          const asking = batch.status === "ready" && plan.step !== "done" && !publishStarted(batch);
          const label = batch.status === "publishing"
            ? runs[batch.id]?.queued ? "排隊中" : interrupted(batch) ? (runs[batch.id]?.stopped ? "已停止" : "上架中斷") : `上架中 ${done}/${total}`
            : asking && plan.step !== "type" ? "設定中" : batchStatusLabels[batch.status];
          return (
            <button type="button" className="office-batch-card" onClick={() => open(batch)}>
              <strong>{batchLabel(batch)}</strong>
              <span className={`office-pill office-pill--${batch.status}`}>{label}</span>
              <small>{batch.products.length} 件商品{plan.productType ? `｜${plan.productType === "preorder" ? "預購" : "現貨"}` : ""}{done && batch.status !== "publishing" ? `｜已上架 ${done}` : ""}</small>
            </button>
          );
        }}>
        {error && <p className="office-import-warning" role="alert">{error}</p>}
        {queue.filter(interrupted).map((batch) => {
          const { done, total } = progressOf(batch);
          return (
            <div key={`stop-${batch.id}`} className="office-chat-message assistant office-resume" role="alert">
              <p>{runs[batch.id]?.stopped ? `${batchLabel(batch)} 已停止：上架了 ${done}/${total} 件。要繼續上架剩下的，還是不做了？`
                : `${batchLabel(batch)} 上次上架到 ${done}/${total} 中斷，要繼續嗎？（只會跑還沒成功的）`}</p>
              <ResumeButtons batch={batch} left={total - done} />
            </div>
          );
        })}
      </OfficeBatchList>
      {table && <PublishDialog key={table.id} batch={table} onClose={() => setUi({ tableId: "" })} />}
    </>
  );
}
