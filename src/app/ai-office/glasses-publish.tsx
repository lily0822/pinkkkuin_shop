"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { batchAction, proxiedImage, removeBatch, useOfficeBatches } from "./office-batches-client";
import {
  batchLabel, batchStatusLabels, costFromYen, emptySeriesPlan, nextPlanStep, OFFICE_DEFAULT_RATE, planStepApplies, previousPlanStep,
  SERIES_PLAN_STEPS, twdFromYen,
  type OfficeBatch, type OfficeProduct, type OfficeProductType, type OfficeSeriesPlan, type SeriesPlanStep,
} from "./office-batch-types";
import type { OfficeTask, OfficeTaskRequest } from "./office-tasks";

// 👓 糯糯：上架員。
// 1. 列出莓莓交來的批次單（聊天框上方）。
// 2. 點開後，糯糯在聊天框一題一題問「預購還是現貨」和系列設定（固定流程，
//    不用 AI）；每答一題就存回批次單，重新整理或換電腦都能接著問。
// 3. 問完打開商品確認表（預購：一列一個商品的表格；現貨：維持卡片），
//    按「確認上架」後才上傳圖片並寫入測試站後台。

type Series = { id: string; name: string; sortOrder: number; deadline: string; discountRate: number | null; japanShipDisplay: string; preorderType: string; ipTagIds: string[] };
type Tag = { id: string; name: string; type: "ip" | "category" };
type Meta = { series: Series[]; categories: Tag[]; duplicates: string[]; lastRate: number | null };

type ItemForm = {
  include: boolean; allowDuplicate: boolean; name: string; jpy: string; cost: string; costTouched: boolean;
  twd: string; limit: string; quantity: string; ipTagIds: string[]; categoryTagIds: string[]; description: string;
  // 勾選的圖片，第一張是主圖
  images: string[];
};
type FormState = { rate: string; items: Record<string, ItemForm> };

const STAGING_BACKEND = "https://pinkkkuin-staging.vercel.app/backend";
const formKey = (id: string) => `pinkkkuin_office_publish_form_v2_${id}`;
const digits = (value: string) => value.replace(/[^\d]/g, "");
const isInt = (value: string, min = 0) => /^\d+$/.test(value.trim()) && Number(value) >= min;

// ---------- 畫面狀態：聊天框正在問哪張、確認表開著哪張 ----------

type Ui = { wizardId: string; tableId: string };
let ui: Ui = { wizardId: "", tableId: "" };
const uiListeners = new Set<() => void>();
function setUi(changes: Partial<Ui>) {
  ui = { ...ui, ...changes };
  uiListeners.forEach((listener) => listener());
}
function useUi() {
  return useSyncExternalStore((listener) => { uiListeners.add(listener); return () => uiListeners.delete(listener); }, () => ui, () => ui);
}

function planOf(batch: OfficeBatch): OfficeSeriesPlan {
  const plan = batch.publish?.plan;
  if (plan) return { ...emptySeriesPlan, ...plan };
  // 舊的批次單（改版前已經按過確認上架）：直接當作問完了
  if (batch.publish?.items.length) return { ...emptySeriesPlan, productType: batch.publish.productType, step: "done" };
  return emptySeriesPlan;
}

function publishStarted(batch: OfficeBatch) {
  return Boolean(batch.publish?.items.length);
}

/** 點批次單：問完了就打開確認表，還沒問完就在聊天框接著問。 */
function openBatch(batch: OfficeBatch) {
  if (planOf(batch).step === "done" || publishStarted(batch)) setUi({ wizardId: batch.id, tableId: batch.id });
  else setUi({ wizardId: batch.id, tableId: "" });
}

function useMeta(batchId: string, refreshKey = 0) {
  const [state, setState] = useState<{ id: string; meta: Meta | null; error: string }>({ id: "", meta: null, error: "" });
  useEffect(() => {
    if (!batchId) return;
    let cancelled = false;
    batchAction<Meta & { ok: true }>({ action: "meta", id: batchId })
      .then((meta) => { if (!cancelled) setState({ id: batchId, meta, error: "" }); })
      .catch((error) => { if (!cancelled) setState({ id: batchId, meta: null, error: error instanceof Error ? error.message : "讀不到後台的系列和標籤。" }); });
    return () => { cancelled = true; };
  }, [batchId, refreshKey]);
  return state.id === batchId ? state : { id: batchId, meta: null, error: "" };
}

// ---------- 問答用的小工具 ----------

function taipeiMonth(offset: number) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "numeric" }).formatToParts(new Date());
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const total = year * 12 + (month - 1) + offset;
  return { year: Math.floor(total / 12), month: (total % 12) + 1 };
}

const IP_HINTS: Array<{ hosts: RegExp; keywords: string[]; label: string }> = [
  { hosts: /(^|\.)sanrio\.co\.jp$/, keywords: ["三麗鷗", "sanrio", "サンリオ"], label: "三麗鷗" },
  { hosts: /(^|\.)shopdisney\.disney\.co\.jp$/, keywords: ["迪士尼", "disney", "ディズニー"], label: "迪士尼" },
  { hosts: /(^|\.)(chiikawamarket\.jp|nagano-market\.jp|chiikawamogumogu\.shop|chiikawa-pocket-goods-store\.com)$/, keywords: ["吉伊卡哇", "chiikawa", "ちいかわ"], label: "吉伊卡哇" },
];

/** 依來源網站猜 IP：回傳猜到的品牌名，以及後台對得上的 IP 標籤（對不上就是空的）。 */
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
  const tag = ipTags.find((item) => best.keywords.some((keyword) => item.name.toLowerCase().includes(keyword.toLowerCase())));
  return tag ? { label: best.label, tag } : null;
}

function suggestedName(batch: OfficeBatch) {
  const first = batch.products[0];
  return (batch.publish?.suggestedSeriesName || first?.seriesName || first?.name || first?.originalName || "").replace(/｜/g, " ").trim().slice(0, 100);
}

function deadlineText(value: string) {
  return value ? value.replace("T", " ") : "";
}

function shipText(plan: OfficeSeriesPlan) {
  if (plan.shipChoice === "unknown" || (!plan.shipYear && !plan.shipMonth)) return "還不知道";
  return plan.shipMonth ? `${plan.shipYear} 年 ${plan.shipMonth} 月` : `${plan.shipYear} 年`;
}

function answerText(plan: OfficeSeriesPlan, step: SeriesPlanStep, meta: Meta | null) {
  switch (step) {
    case "type": return plan.productType === "preorder" ? "預購" : plan.productType === "stock" ? "現貨" : "";
    case "series": return plan.mode === "new" ? "新開系列" : `既有系列：${meta?.series.find((item) => item.id === plan.existingId)?.name ?? "（已選）"}`;
    case "name": return plan.name;
    case "ip": return meta ? meta.categories.filter((tag) => plan.ipTagIds.includes(tag.id)).map((tag) => tag.name).join("、") || "不設定" : "";
    case "deadline": return deadlineText(plan.deadline);
    case "ship": return shipText(plan);
    case "term": return plan.preorderType === "short_term" ? "短期" : plan.preorderType === "long_term" ? "長期" : "";
    case "discount": return plan.discountRate ? `${plan.discountRate} 折` : "沒有折扣";
    case "active": return plan.isActive ? "啟用" : "先不要";
    default: return "";
  }
}

const QUESTIONS: Record<SeriesPlanStep, string> = {
  type: "這批商品要上架成預購還是現貨？",
  series: "這批要放哪個系列？",
  name: "新系列的名稱？",
  ip: "對應哪個 IP？",
  deadline: "收單時間？（台北時間）",
  ship: "日本幾月出貨？",
  term: "短期還是長期預購？",
  discount: "折數？",
  active: "要現在啟用嗎？",
  summary: "系列設定整理好了，確認一下：",
  done: "",
};

function SeriesSummary({ plan, meta }: { plan: OfficeSeriesPlan; meta: Meta | null }) {
  if (plan.mode === "existing") {
    const series = meta?.series.find((item) => item.id === plan.existingId);
    return <dl className="office-plan-summary"><dt>系列</dt><dd>{series?.name ?? "（既有系列）"}</dd>
      {series && <><dt>收單</dt><dd>{deadlineText(series.deadline) || "未設定"}</dd><dt>日本出貨</dt><dd>{series.japanShipDisplay || "未定"}</dd><dt>折數</dt><dd>{series.discountRate ?? "沒有折扣"}</dd></>}
    </dl>;
  }
  return (
    <dl className="office-plan-summary">
      <dt>系列名稱</dt><dd>{plan.name}（新開）</dd>
      <dt>IP</dt><dd>{answerText(plan, "ip", meta) || "不設定"}</dd>
      <dt>收單</dt><dd>{deadlineText(plan.deadline)}</dd>
      <dt>日本出貨</dt><dd>{shipText(plan)}</dd>
      <dt>預購類型</dt><dd>{answerText(plan, "term", meta)}</dd>
      <dt>折數</dt><dd>{answerText(plan, "discount", meta)}</dd>
      <dt>啟用</dt><dd>{plan.isActive ? "建立後就啟用" : "先不啟用"}</dd>
    </dl>
  );
}

// ---------- 聊天框裡的問答 ----------

export function GlassesWizard() {
  const { wizardId } = useUi();
  const { batches } = useOfficeBatches();
  const batch = batches.find((item) => item.id === wizardId);
  if (!batch) return null;
  return <Wizard key={batch.id} batch={batch} />;
}

function Wizard({ batch }: { batch: OfficeBatch }) {
  const { meta, error: metaError } = useMeta(batch.id);
  const plan = planOf(batch);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const current = useRef<HTMLDivElement>(null);
  const locked = publishStarted(batch) && Boolean(batch.publish?.seriesId);

  useEffect(() => {
    current.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [plan.step, meta]);

  async function save(next: OfficeSeriesPlan) {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await batchAction({ action: "plan", id: batch.id, plan: next });
      if (next.step === "done") setUi({ tableId: batch.id });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "沒有存到，請再按一次。");
    } finally {
      setSaving(false);
    }
  }

  function answer(changes: Partial<OfficeSeriesPlan>) {
    const next = { ...plan, ...changes };
    void save({ ...next, step: nextPlanStep(next, plan.step) });
  }

  function back() {
    void save({ ...plan, step: previousPlanStep(plan, plan.step) });
  }

  const answered = SERIES_PLAN_STEPS.slice(0, SERIES_PLAN_STEPS.indexOf(plan.step))
    .filter((step) => step !== "summary" && planStepApplies(plan, step));

  return (
    <section className="office-wizard" aria-label={`${batchLabel(batch)} 的系列設定`}>
      <article className="office-chat-message assistant">
        <p>打開 {batchLabel(batch)}：{batch.products.length} 件商品。我一題一題問，點按鈕回答就好。</p>
      </article>
      {answered.map((step) => (
        <div key={step} className="office-wizard-pair">
          <article className="office-chat-message assistant"><p>{QUESTIONS[step]}</p></article>
          <article className="office-chat-message user"><p>{answerText(plan, step, meta)}</p></article>
        </div>
      ))}

      <div ref={current} className="office-wizard-current">
        {metaError && <p className="office-import-warning" role="alert">{metaError}</p>}
        {!meta && !metaError && <p role="status">讀取後台的系列和標籤…</p>}
        {meta && (locked ? (
          <article className="office-chat-message assistant office-wizard-question">
            <p>這批的系列已經建立了（{batch.publish?.seriesName ?? "已建立"}），不能再改系列設定。</p>
            <div className="office-wizard-buttons"><button type="button" className="is-main" onClick={() => setUi({ tableId: batch.id })}>打開商品表</button></div>
          </article>
        ) : (
          <Question key={plan.step} batch={batch} plan={plan} meta={meta} saving={saving} onAnswer={answer} onSave={save} onBack={back} />
        ))}
        {error && <p className="office-import-warning" role="alert">{error}</p>}
      </div>
    </section>
  );
}

type QuestionProps = {
  batch: OfficeBatch; plan: OfficeSeriesPlan; meta: Meta; saving: boolean;
  onAnswer: (changes: Partial<OfficeSeriesPlan>) => void; onSave: (plan: OfficeSeriesPlan) => void; onBack: () => void;
};

function Question({ batch, plan, meta, saving, onAnswer, onSave, onBack }: QuestionProps) {
  const ipTags = meta.categories.filter((tag) => tag.type === "ip");
  const guess = useMemo(() => guessIp(batch, ipTags), [batch, ipTags]);
  const [existingId, setExistingId] = useState(plan.existingId);
  const [name, setName] = useState(plan.name || suggestedName(batch));
  const [editing, setEditing] = useState(!suggestedName(batch));
  const [ipIds, setIpIds] = useState<string[]>(plan.ipTagIds.length ? plan.ipTagIds : guess ? [guess.tag.id] : []);
  const [picking, setPicking] = useState(!guess);
  const [deadline, setDeadline] = useState(plan.deadline);
  const [shipCustom, setShipCustom] = useState(plan.shipChoice === "custom");
  const [shipYear, setShipYear] = useState(plan.shipYear ? String(plan.shipYear) : String(taipeiMonth(1).year));
  const [shipMonth, setShipMonth] = useState(plan.shipMonth ? String(plan.shipMonth) : "");
  const [discountCustom, setDiscountCustom] = useState(plan.discountChoice === "custom");
  const [discount, setDiscount] = useState(plan.discountRate ? String(plan.discountRate) : "");
  const step = plan.step;
  const canBack = step !== "type";
  const next1 = taipeiMonth(1);
  const next2 = taipeiMonth(2);

  const trimmed = name.trim();
  const nameTaken = meta.series.some((item) => item.name === trimmed);
  const nameProblem = !trimmed ? "請填系列名稱。" : trimmed.includes("｜") ? "系列名稱不能有「｜」。" : nameTaken ? "這個名稱已經有了，請換一個，或回上一題改選既有系列。" : "";
  const yearOk = /^\d{4}$/.test(shipYear) && Number(shipYear) >= 2020 && Number(shipYear) <= 2100;
  const monthOk = /^\d{1,2}$/.test(shipMonth) && Number(shipMonth) >= 1 && Number(shipMonth) <= 12;
  const discountOk = /^\d{1,3}$/.test(discount) && Number(discount) >= 1 && Number(discount) <= 100;

  let body: ReactNode = null;
  switch (step) {
    case "type":
      body = <div className="office-wizard-buttons">
        <button type="button" disabled={saving} onClick={() => onAnswer({ productType: "preorder" })}>預購</button>
        <button type="button" disabled={saving} onClick={() => onSave({ ...plan, productType: "stock", step: "done" })}>現貨</button>
      </div>;
      break;
    case "series":
      body = <>
        <div className="office-wizard-row">
          <select aria-label="既有系列" value={existingId} onChange={(event) => setExistingId(event.target.value)}>
            <option value="">選既有系列…</option>
            {meta.series.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <button type="button" disabled={saving || !existingId} onClick={() => onSave({ ...plan, mode: "existing", existingId, step: "done" })}>用這個系列</button>
        </div>
        <div className="office-wizard-buttons"><button type="button" disabled={saving} onClick={() => onAnswer({ mode: "new" })}>新開系列</button></div>
      </>;
      break;
    case "name":
      body = editing ? <>
        <div className="office-wizard-row">
          <input aria-label="系列名稱" value={name} maxLength={100} onChange={(event) => setName(event.target.value)} />
          <button type="button" disabled={saving || Boolean(nameProblem)} onClick={() => onAnswer({ name: trimmed })}>確定</button>
        </div>
        {nameProblem && trimmed && <small className="office-wizard-warn">{nameProblem}</small>}
      </> : <>
        <p className="office-wizard-suggest">我想了一個：「{trimmed}」</p>
        {nameProblem && <small className="office-wizard-warn">{nameProblem}</small>}
        <div className="office-wizard-buttons">
          <button type="button" disabled={saving || Boolean(nameProblem)} onClick={() => onAnswer({ name: trimmed })}>就用這個</button>
          <button type="button" disabled={saving} onClick={() => setEditing(true)}>我改一下</button>
        </div>
      </>;
      break;
    case "ip":
      body = !picking && guess ? <>
        <p className="office-wizard-suggest">看來源網站，我判斷是「{guess.tag.name}」。</p>
        <div className="office-wizard-buttons">
          <button type="button" disabled={saving} onClick={() => onAnswer({ ipTagIds: [guess.tag.id] })}>對</button>
          <button type="button" disabled={saving} onClick={() => setPicking(true)}>改選其他</button>
        </div>
      </> : <>
        {!guess && <p className="office-wizard-suggest">從來源網站判斷不出來，請選後台的 IP 標籤（可以多選）：</p>}
        <div className="office-wizard-chips" role="group" aria-label="IP 標籤">
          {ipTags.length ? ipTags.map((tag) => {
            const on = ipIds.includes(tag.id);
            return <button key={tag.id} type="button" aria-pressed={on} className={on ? "is-on" : ""}
              onClick={() => setIpIds(on ? ipIds.filter((id) => id !== tag.id) : [...ipIds, tag.id])}>{tag.name}</button>;
          }) : <small>後台還沒有 IP 標籤</small>}
        </div>
        <div className="office-wizard-buttons"><button type="button" className="is-main" disabled={saving} onClick={() => onAnswer({ ipTagIds: ipIds })}>{ipIds.length ? "確定" : "先不設定 IP"}</button></div>
      </>;
      break;
    case "deadline":
      body = <div className="office-wizard-row">
        <input type="datetime-local" aria-label="收單時間" value={deadline} onChange={(event) => setDeadline(event.target.value)} />
        <button type="button" disabled={saving || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(deadline)} onClick={() => onAnswer({ deadline })}>確定</button>
      </div>;
      break;
    case "ship":
      body = <>
        <div className="office-wizard-buttons">
          <button type="button" disabled={saving} onClick={() => onAnswer({ shipChoice: "next", shipYear: next1.year, shipMonth: next1.month })}>下個月（{next1.year}/{next1.month}）</button>
          <button type="button" disabled={saving} onClick={() => onAnswer({ shipChoice: "next2", shipYear: next2.year, shipMonth: next2.month })}>下下個月（{next2.year}/{next2.month}）</button>
          <button type="button" disabled={saving} className={shipCustom ? "is-on" : ""} onClick={() => setShipCustom(true)}>自己填</button>
          <button type="button" disabled={saving} onClick={() => onAnswer({ shipChoice: "unknown", shipYear: null, shipMonth: null })}>還不知道</button>
        </div>
        {shipCustom && <div className="office-wizard-row">
          <input inputMode="numeric" aria-label="出貨年" placeholder="年" value={shipYear} onChange={(event) => setShipYear(digits(event.target.value).slice(0, 4))} />
          <input inputMode="numeric" aria-label="出貨月" placeholder="月" value={shipMonth} onChange={(event) => setShipMonth(digits(event.target.value).slice(0, 2))} />
          <button type="button" disabled={saving || !yearOk || !monthOk} onClick={() => onAnswer({ shipChoice: "custom", shipYear: Number(shipYear), shipMonth: Number(shipMonth) })}>確定</button>
        </div>}
      </>;
      break;
    case "term":
      body = <div className="office-wizard-buttons">
        <button type="button" disabled={saving} onClick={() => onAnswer({ preorderType: "short_term" })}>短期</button>
        <button type="button" disabled={saving} onClick={() => onAnswer({ preorderType: "long_term" })}>長期</button>
      </div>;
      break;
    case "discount":
      body = <>
        <div className="office-wizard-buttons">
          <button type="button" disabled={saving} onClick={() => onAnswer({ discountChoice: "none", discountRate: null })}>沒有折扣</button>
          <button type="button" disabled={saving} className={discountCustom ? "is-on" : ""} onClick={() => setDiscountCustom(true)}>自己填</button>
        </div>
        {discountCustom && <div className="office-wizard-row">
          <input inputMode="numeric" aria-label="折數" placeholder="例 85＝85 折" value={discount} onChange={(event) => setDiscount(digits(event.target.value).slice(0, 3))} />
          <button type="button" disabled={saving || !discountOk} onClick={() => onAnswer({ discountChoice: "custom", discountRate: Number(discount) })}>確定</button>
        </div>}
      </>;
      break;
    case "active":
      body = <div className="office-wizard-buttons">
        <button type="button" disabled={saving} onClick={() => onAnswer({ isActive: false })}>先不要</button>
        <button type="button" disabled={saving} onClick={() => onAnswer({ isActive: true })}>啟用</button>
      </div>;
      break;
    case "summary":
      body = <>
        <SeriesSummary plan={plan} meta={meta} />
        <div className="office-wizard-buttons"><button type="button" className="is-main" disabled={saving} onClick={() => onSave({ ...plan, step: "done" })}>確定，打開商品表</button></div>
      </>;
      break;
    case "done":
      body = <>
        {plan.productType === "preorder" ? <SeriesSummary plan={plan} meta={meta} /> : <p>這批上架成現貨。</p>}
        <div className="office-wizard-buttons">
          <button type="button" className="is-main" onClick={() => setUi({ tableId: batch.id })}>打開商品表</button>
          <button type="button" disabled={saving} onClick={() => onSave({ ...plan, step: plan.productType !== "preorder" ? "type" : plan.mode === "new" ? "summary" : "series" })}>修改設定</button>
        </div>
      </>;
      break;
  }

  return (
    <article className="office-chat-message assistant office-wizard-question">
      {step !== "done" && <p>{QUESTIONS[step]}</p>}
      {body}
      {canBack && step !== "done" && <button type="button" className="office-wizard-back" disabled={saving} onClick={onBack}>← 回上一題</button>}
    </article>
  );
}

// ---------- 商品確認表 ----------

function defaultItem(product: OfficeProduct, duplicate: boolean): ItemForm {
  const cover = product.coverImage && product.images.includes(product.coverImage) ? product.coverImage : product.images[0];
  return {
    include: !duplicate, allowDuplicate: false, name: product.name || product.originalName,
    jpy: product.jpy ? String(product.jpy) : "", cost: "", costTouched: false, twd: product.twd ? String(product.twd) : "",
    limit: "", quantity: "", ipTagIds: [], categoryTagIds: [], description: product.description, images: cover ? [cover] : [],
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
    } : defaultItem(product, duplicates.has(product.id));
  }
  return { rate: String(publish?.exchangeRate ?? lastRate ?? OFFICE_DEFAULT_RATE), items };
}

function Thumb({ url, alt }: { url: string; alt: string }) {
  const [src, setSrc] = useState(url);
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => { if (src === url) setSrc(proxiedImage(url)); }} />;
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
  if (!isInt(item.twd, 1)) missing.push("定價");
  if (!item.images.length) missing.push("圖片");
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

function PublishDialog({ batch, onClose }: { batch: OfficeBatch; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { meta, error: metaError } = useMeta(batch.id);
  const [draft, setDraft] = useState<FormState | null>(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [picker, setPicker] = useState("");
  const working = useRef(false);
  const products = batch.products;
  const results = batch.publish?.results ?? {};
  const locked = Boolean(busy) || batch.status === "publishing" || batch.status === "done";
  const plan = planOf(batch);
  const type: OfficeProductType | null = batch.publish?.items.length ? batch.publish.productType : plan.productType || null;
  const seriesLocked = Boolean(batch.publish?.seriesId);

  useEffect(() => { dialog.current?.showModal(); }, []);

  // 第一次讀到後台資料時建立表單（沿用這台電腦上次沒按確認的編輯內容）
  const form = useMemo(() => {
    if (draft) return draft;
    if (!meta) return null;
    const base = initialForm(batch, new Set(meta.duplicates), meta.lastRate ?? null);
    if (!publishStarted(batch)) {
      try {
        const saved = JSON.parse(localStorage.getItem(formKey(batch.id)) || "null") as FormState | null;
        if (saved?.items) {
          base.rate = saved.rate || base.rate;
          for (const id of Object.keys(base.items)) if (saved.items[id]) base.items[id] = { ...base.items[id], ...saved.items[id] };
        }
      } catch { /* 讀不到暫存就用預設值 */ }
    }
    return base;
  }, [draft, meta, batch]);

  useEffect(() => {
    if (draft && !publishStarted(batch)) try { localStorage.setItem(formKey(batch.id), JSON.stringify(draft)); } catch { /* 存不了就算了 */ }
  }, [draft, batch]);

  const duplicates = useMemo(() => new Set(meta?.duplicates ?? []), [meta]);
  const ipTags = meta?.categories.filter((tag) => tag.type === "ip") ?? [];
  const categoryTags = meta?.categories.filter((tag) => tag.type === "category") ?? [];
  const chosenSeries = meta?.series.find((item) => item.id === plan.existingId);
  const discount = plan.mode === "new" ? plan.discountRate : chosenSeries?.discountRate ?? null;

  function update(change: (current: FormState) => FormState) {
    setDraft((current) => { const base = current ?? form; return base ? change(base) : current; });
  }
  function patchItem(id: string, changes: Partial<ItemForm>) {
    update((current) => ({ ...current, items: { ...current.items, [id]: { ...current.items[id], ...changes } } }));
  }

  const included = form ? products.filter((product) => form.items[product.id]?.include && !results[product.id]?.ok) : [];
  const incomplete = form && type ? included.filter((product) => itemMissing(form.items[product.id], type).length) : [];
  const rateOk = type !== "preorder" || (Number(form?.rate) > 0 && Number(form?.rate) <= 10);
  const seriesOk = type !== "preorder" || (plan.mode === "existing" ? Boolean(plan.existingId) : plan.mode === "new" && Boolean(plan.name && plan.deadline && plan.preorderType));
  const ready = Boolean(form && type && included.length && !incomplete.length && rateOk && seriesOk && !locked);
  const costFor = (item: ItemForm) => item.costTouched ? item.cost : String(costFromYen(Number(item.jpy) || null, Number(form?.rate) || null, discount) ?? "");

  function jumpToGap() {
    const first = incomplete[0];
    if (!first) return;
    if (type === "preorder") setExpanded((value) => ({ ...value, [first.id]: true }));
    document.getElementById(`office-card-${first.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function editSeries() {
    // 回到聊天框的問答；選既有系列的回到「哪個系列」，新開的回到摘要
    const step: SeriesPlanStep = type !== "preorder" ? "type" : plan.mode === "new" ? "summary" : "series";
    dialog.current?.close();
    void batchAction({ action: "plan", id: batch.id, plan: { ...plan, step } }).catch(() => undefined);
  }

  async function runItems(current: OfficeBatch) {
    let latest = current;
    const pending = (latest.publish?.items ?? []).filter((item) => !latest.publish?.results[item.productId]?.ok);
    for (let index = 0; index < pending.length; index += 1) {
      setBusy(`上架中 ${index + 1}／${pending.length}：${pending[index].name}`);
      latest = (await batchAction({ action: "publish-item", id: latest.id, productId: pending[index].productId })).batch;
    }
    setBusy("整理結果…");
    latest = (await batchAction({ action: "publish-finish", id: latest.id })).batch;
    const all = latest.publish?.items ?? [];
    const okCount = all.filter((item) => latest.publish?.results[item.productId]?.ok).length;
    setMessage(`上架結果：成功 ${okCount} 筆，失敗 ${all.length - okCount} 筆。${all.length - okCount ? "失敗的可以修改後再按「確認上架」重試。" : ""}`);
    try { localStorage.removeItem(formKey(batch.id)); } catch { /* 不影響結果 */ }
  }

  async function confirm() {
    if (!form || !type || !ready || working.current) return;
    working.current = true;
    setMessage("");
    try {
      setBusy("準備上架…");
      const series = type !== "preorder" ? null : plan.mode === "existing" ? { mode: "existing", id: plan.existingId } : {
        mode: "new", name: plan.name, ipTagIds: plan.ipTagIds, deadline: plan.deadline,
        japanShipYear: plan.shipYear, japanShipMonth: plan.shipMonth, preorderType: plan.preorderType,
        discountRate: plan.discountRate, isActive: plan.isActive === true,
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
          };
        }),
      });
      await runItems(started);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "上架中斷，請再試一次。");
    } finally {
      working.current = false;
      setBusy("");
    }
  }

  async function resume() {
    if (working.current) return;
    working.current = true;
    try { await runItems(batch); } catch (error) { setMessage(error instanceof Error ? error.message : "上架中斷。"); }
    finally { working.current = false; setBusy(""); }
  }

  async function discard() {
    if (!window.confirm(`確定要移除${batchLabel(batch)}？已經上架的商品不會被刪除。`)) return;
    try {
      await batchAction({ action: "discard", id: batch.id });
      removeBatch(batch.id);
      try { localStorage.removeItem(formKey(batch.id)); } catch { /* 無妨 */ }
      setUi({ wizardId: "", tableId: "" });
      onClose();
    } catch (error) { setMessage(error instanceof Error ? error.message : "移除失敗。"); }
  }

  function applyAll(changes: Partial<ItemForm>) {
    update((current) => ({ ...current, items: Object.fromEntries(Object.entries(current.items).map(([id, item]) => [id, results[id]?.ok ? item : { ...item, ...changes }])) }));
  }

  const okCount = Object.values(results).filter((result) => result.ok).length;
  const pickerProduct = products.find((product) => product.id === picker);
  return (
    <dialog ref={dialog} className="office-publish-dialog" aria-labelledby={`office-publish-${batch.id}`}
      // 選圖視窗開在商品表裡面，它關掉時的事件也會傳到這裡，只理會商品表自己的
      onClose={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <header className="office-publish-head">
        <div>
          <h2 id={`office-publish-${batch.id}`}>{batchLabel(batch)}・{type === "stock" ? "現貨" : "預購"}商品表</h2>
          <small>{products.length} 件商品｜{batchStatusLabels[batch.status]}{okCount ? `｜已上架 ${okCount} 筆` : ""}</small>
        </div>
        <button type="button" className="office-icon-button" aria-label="關閉商品表" onClick={() => dialog.current?.close()}>✕</button>
      </header>

      {metaError && <p className="office-import-warning" role="alert">{metaError}</p>}
      {!form && !metaError && <p role="status">正在讀取後台的系列和標籤…</p>}
      {form && !type && <p className="office-publish-hint">還沒選預購或現貨，請先回聊天框回答糯糯的問題。</p>}

      {form && type && <>
        <div className="office-plan-bar">
          <span>{type === "preorder"
            ? <>系列：<strong>{plan.mode === "existing" ? chosenSeries?.name ?? "既有系列" : `${plan.name}（新開${plan.isActive ? "・啟用" : "・先不啟用"}）`}</strong>
              {plan.mode === "new" && <small>收單 {deadlineText(plan.deadline)}｜{shipText(plan)}出貨｜{plan.preorderType === "long_term" ? "長期" : "短期"}｜{plan.discountRate ? `${plan.discountRate} 折` : "無折扣"}</small>}</>
            : <>這批上架成<strong>現貨</strong></>}</span>
          <button type="button" className="office-text-button" disabled={locked || seriesLocked} title={seriesLocked ? "系列已經建立，不能再改" : undefined} onClick={editSeries}>
            {type === "preorder" ? "修改系列設定" : "改成預購"}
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
              const nameYellow = !item.name.trim() || (!product.translated && item.name === product.originalName);
              return (
                <div key={product.id} id={`office-card-${product.id}`} role="row"
                  className={`office-prow${item.include ? "" : " is-off"}${missing.length ? " is-incomplete" : ""}${done ? " is-done" : ""}`}>
                  <label className="office-pcell office-pcell--check" role="cell">
                    <input type="checkbox" aria-label={`上架第 ${index + 1} 筆`} checked={item.include && !done} disabled={locked || done}
                      onChange={(event) => patchItem(product.id, { include: event.target.checked })} />
                    <span>{index + 1}</span>
                  </label>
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
                  <label className={`office-pcell${!item.jpy ? " is-yellow" : ""}`} role="cell">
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
                  <label className="office-pcell" role="cell">
                    <span className="office-pcell-label">限購</span>
                    <input inputMode="numeric" placeholder="不限" value={item.limit} disabled={!editable} onChange={(event) => patchItem(product.id, { limit: digits(event.target.value) })} />
                  </label>
                  <div className="office-pcell office-pcell--more" role="cell">
                    <button type="button" aria-expanded={open} aria-label={open ? "收起描述" : "展開描述和來源"} onClick={() => setExpanded((value) => ({ ...value, [product.id]: !open }))}>
                      {open ? "▴" : "▾"}<span className="office-pcell-more-text">{open ? "收起" : "描述・來源"}</span>
                    </button>
                  </div>
                  {(duplicate || done || (result && !result.ok) || missing.length > 0) && (
                    <div className="office-prow-notes">
                      {duplicate && <span className="office-pill office-pill--failed">已上架過</span>}
                      {done && <span className="office-pill office-pill--done">已上架</span>}
                      {result && !result.ok && <span className="office-pill office-pill--failed">上架失敗</span>}
                      {missing.length > 0 && <span className="office-card-missing">還沒填：{missing.join("、")}</span>}
                      {duplicate && item.include && !done && (
                        <label className="office-dup"><input type="checkbox" checked={item.allowDuplicate} disabled={locked} onChange={(event) => patchItem(product.id, { allowDuplicate: event.target.checked })} />這個來源已經上架過，仍要再上架一筆</label>
                      )}
                    </div>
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
          <StockCards batch={batch} form={form} locked={locked} duplicates={duplicates} ipTags={ipTags} categoryTags={categoryTags} patchItem={patchItem} applyAll={applyAll} />
        )}

        <footer className="office-publish-foot">
          {message && <p role="status" className="office-publish-message">{message}</p>}
          {busy && <p role="status" className="office-publish-message">{busy}</p>}
          <div className="office-publish-actions">
            {batch.status !== "publishing" && batch.status !== "done" && <button type="button" className="office-text-button" disabled={Boolean(busy)} onClick={() => void discard()}>移除批次單</button>}
            <a className="office-text-button" href={STAGING_BACKEND} target="_blank" rel="noreferrer">到測試站後台確認</a>
            {batch.status === "publishing" && !busy
              ? <button type="button" className="office-primary" onClick={() => void resume()}>繼續上架</button>
              : batch.status !== "done" && <button type="button" className="office-primary" disabled={!ready} onClick={() => void confirm()}>
                確認上架{included.length ? `（${included.length} 筆）` : ""}
              </button>}
          </div>
        </footer>
      </>}
      {pickerProduct && form && <ImagePicker product={pickerProduct} item={form.items[pickerProduct.id]}
        onChange={(images) => patchItem(pickerProduct.id, { images })} onClose={() => setPicker("")} />}
    </dialog>
  );
}

type StockProps = {
  batch: OfficeBatch; form: FormState; locked: boolean; duplicates: Set<string>; ipTags: Tag[]; categoryTags: Tag[];
  patchItem: (id: string, changes: Partial<ItemForm>) => void; applyAll: (changes: Partial<ItemForm>) => void;
};

// 現貨：維持一個商品一張卡片（這次只改預購）
function StockCards({ batch, form, locked, duplicates, ipTags, categoryTags, patchItem, applyAll }: StockProps) {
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
        return (
          <li key={product.id} id={`office-card-${product.id}`} className={`office-card${item.include ? "" : " is-off"}${missing.length ? " is-incomplete" : ""}${done ? " is-done" : ""}`}>
            <div className="office-card-head">
              <label className="office-check">
                <input type="checkbox" checked={item.include && !done} disabled={locked || done} onChange={(event) => patchItem(product.id, { include: event.target.checked })} />
                <span>{index + 1}</span>
              </label>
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
              <label className={`office-field office-span-2${!item.name.trim() || (!product.translated && item.name === product.originalName) ? " is-yellow" : ""}`}>
                商品名稱{!product.translated && <small>（AI 沒翻譯成功，先保留日文）</small>}
                <input value={item.name} maxLength={200} onChange={(event) => patchItem(product.id, { name: event.target.value })} />
              </label>
              <label className="office-field">成本價<input inputMode="numeric" placeholder="留空" value={item.cost} onChange={(event) => patchItem(product.id, { cost: digits(event.target.value) })} /></label>
              <label className={`office-field${!isInt(item.twd, 1) ? " is-yellow" : ""}`}>定價（台幣）<input inputMode="numeric" value={item.twd} onChange={(event) => patchItem(product.id, { twd: digits(event.target.value) })} /></label>
              <label className={`office-field${!isInt(item.quantity) ? " is-yellow" : ""}`}>庫存<input inputMode="numeric" value={item.quantity} onChange={(event) => patchItem(product.id, { quantity: digits(event.target.value) })} /></label>
              <div className="office-field"><TagPicker label="IP" tags={ipTags} value={item.ipTagIds} yellow onChange={(ipTagIds) => patchItem(product.id, { ipTagIds })} /></div>
              <div className="office-field office-span-2"><TagPicker label="商品類別" tags={categoryTags} value={item.categoryTagIds} yellow onChange={(categoryTagIds) => patchItem(product.id, { categoryTagIds })} /></div>
              <label className="office-field office-span-all">描述<textarea rows={2} maxLength={4000} value={item.description} onChange={(event) => patchItem(product.id, { description: event.target.value })} /></label>
            </fieldset>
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

export default function GlassesPublish({ onTask, taskRequest }: { onTask: (task?: OfficeTask) => void; taskRequest?: OfficeTaskRequest }) {
  const { batches, loaded, error } = useOfficeBatches();
  const { tableId } = useUi();
  const [seenRequest, setSeenRequest] = useState(0);
  // 已完成的批次單只留最近 3 天
  const [shownSince] = useState(() => Date.now() - 3 * 86400_000);
  const queue = batches.filter((batch) => batch.status !== "collecting" && batch.products.length > 0
    && (batch.status !== "done" || new Date(batch.completedAt || batch.updatedAt).getTime() > shownSince));
  const table = batches.find((batch) => batch.id === tableId);

  // 點工位上的徽章時，直接打開那張批次單
  const requested = taskRequest?.workstation === "glasses" && taskRequest.sequence !== seenRequest ? batches.find((batch) => batch.id === taskRequest.id) : undefined;
  if (requested && taskRequest) {
    setSeenRequest(taskRequest.sequence);
    openBatch(requested);
  }

  const waiting = queue.filter((batch) => batch.status === "ready");
  const publishing = queue.find((batch) => batch.status === "publishing");
  const failed = queue.find((batch) => batch.status === "failed");
  const badgeKey = publishing ? `w:${publishing.id}:${Object.keys(publishing.publish?.results ?? {}).length}` : failed ? `i:${failed.id}` : waiting.length ? `r:${waiting.map((batch) => batch.id).join(",")}` : "";
  useEffect(() => {
    if (publishing) {
      onTask({ id: publishing.id, state: "working", kind: "import", title: `${batchLabel(publishing)} 上架中`, detail: "正在寫入測試站後台",
        sources: publishing.sourceUrls, done: Object.keys(publishing.publish?.results ?? {}).length, total: publishing.publish?.items.length ?? 0 });
    } else if (failed) {
      onTask({ id: failed.id, state: "issue", kind: "import", title: `${batchLabel(failed)} 需要處理`, detail: failed.error || "有商品上架失敗", sources: failed.sourceUrls });
    } else if (waiting.length) {
      onTask({ id: waiting[0].id, state: "review", kind: "import", title: `${waiting.length} 張批次單待上架`, detail: "打開批次單核對後上架", sources: waiting[0].sourceUrls });
    } else onTask(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [badgeKey, onTask]);

  return (
    <section className="office-queue" aria-label="糯糯的批次單">
      <h3>待處理的批次單{waiting.length ? `（${waiting.length}）` : ""}</h3>
      {error && <p className="office-import-warning" role="alert">{error}</p>}
      {!loaded && <p role="status">讀取中…</p>}
      {loaded && !queue.length && <p className="office-queue-empty">目前沒有批次單。莓莓採集完會自動交到這裡。</p>}
      <ul>
        {queue.map((batch) => {
          const okCount = Object.values(batch.publish?.results ?? {}).filter((result) => result.ok).length;
          const plan = planOf(batch);
          const asking = batch.status === "ready" && plan.step !== "done" && !publishStarted(batch);
          return (
            <li key={batch.id}>
              <button type="button" className="office-batch-card" onClick={() => openBatch(batch)}>
                <strong>{batchLabel(batch)}</strong>
                <span className={`office-pill office-pill--${batch.status}`}>{asking && plan.step !== "type" ? "設定系列中" : batchStatusLabels[batch.status]}</span>
                <small>{batch.products.length} 件商品{plan.productType ? `｜${plan.productType === "preorder" ? "預購" : "現貨"}` : ""}{okCount ? `｜已上架 ${okCount}` : ""}</small>
              </button>
            </li>
          );
        })}
      </ul>
      {table && <PublishDialog key={table.id} batch={table} onClose={() => setUi({ tableId: "" })} />}
    </section>
  );
}
