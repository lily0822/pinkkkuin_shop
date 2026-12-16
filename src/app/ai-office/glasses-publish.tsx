"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { batchAction, proxiedImage, removeBatch, useOfficeBatches } from "./office-batches-client";
import {
  batchLabel, batchStatusLabels, costFromYen, OFFICE_DEFAULT_RATE, twdFromYen,
  type OfficeBatch, type OfficeProduct, type OfficeProductType,
} from "./office-batch-types";
import type { OfficeTask, OfficeTaskRequest } from "./office-tasks";

// 👓 糯糯：上架員。列出莓莓交來的批次單 → 打開 → 選預購或現貨 → 上架確認表
// （欄位照後台的批量新增表單）→ 按「確認上架」後才上傳圖片並寫入測試站後台。

type Series = { id: string; name: string; sortOrder: number; deadline: string; discountRate: number | null; japanShipDisplay: string; preorderType: string; ipTagIds: string[] };
type Tag = { id: string; name: string; type: "ip" | "category" };
type Meta = { series: Series[]; categories: Tag[]; duplicates: string[]; lastRate: number | null };

type ItemForm = {
  include: boolean; allowDuplicate: boolean; name: string; jpy: string; cost: string; costTouched: boolean;
  twd: string; limit: string; quantity: string; ipTagIds: string[]; categoryTagIds: string[]; description: string; images: string[];
};
type SeriesForm = {
  mode: "" | "existing" | "new"; existingId: string; name: string; ipTagIds: string[]; sortOrder: string; deadline: string;
  shipYear: string; shipMonth: string; preorderType: "" | "short_term" | "long_term"; discountRate: string; isActive: boolean;
};
type FormState = { productType: "" | OfficeProductType; rate: string; series: SeriesForm; items: Record<string, ItemForm> };

const STAGING_BACKEND = "https://pinkkkuin-staging.vercel.app/backend";
const emptySeries: SeriesForm = { mode: "", existingId: "", name: "", ipTagIds: [], sortOrder: "", deadline: "", shipYear: "", shipMonth: "", preorderType: "", discountRate: "", isActive: false };
const formKey = (id: string) => `pinkkkuin_office_publish_form_v1_${id}`;
const digits = (value: string) => value.replace(/[^\d]/g, "");
const isInt = (value: string, min = 0) => /^\d+$/.test(value.trim()) && Number(value) >= min;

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
  const series: SeriesForm = publish?.series?.mode === "existing" ? { ...emptySeries, mode: "existing", existingId: publish.series.id }
    : publish?.series?.mode === "new" ? {
      mode: "new", existingId: "", name: publish.series.name, ipTagIds: publish.series.ipTagIds,
      sortOrder: publish.series.sortOrder != null ? String(publish.series.sortOrder) : "", deadline: publish.series.deadline,
      shipYear: publish.series.japanShipYear ? String(publish.series.japanShipYear) : "", shipMonth: publish.series.japanShipMonth ? String(publish.series.japanShipMonth) : "",
      preorderType: publish.series.preorderType, discountRate: publish.series.discountRate ? String(publish.series.discountRate) : "",
      isActive: publish.series.isActive === true,
    } : emptySeries;
  return { productType: publish?.productType ?? batch.productType ?? "", rate: String(publish?.exchangeRate ?? lastRate ?? OFFICE_DEFAULT_RATE), series, items };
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

function seriesMissing(form: FormState) {
  if (form.productType !== "preorder") return [];
  const missing: string[] = [];
  const rate = Number(form.rate);
  if (!(rate > 0 && rate <= 10)) missing.push("匯率");
  const series = form.series;
  if (!series.mode) missing.push("系列");
  if (series.mode === "existing" && !series.existingId) missing.push("系列");
  if (series.mode === "new") {
    if (!series.name.trim()) missing.push("系列名稱");
    if (!series.deadline) missing.push("收單時間");
    if (!series.preorderType) missing.push("預購類型");
    if (series.shipMonth && !series.shipYear) missing.push("日本出貨年份");
  }
  return missing;
}

function PublishDialog({ batch, onClose }: { batch: OfficeBatch; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaError, setMetaError] = useState("");
  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const working = useRef(false);
  const products = batch.products;
  const results = batch.publish?.results ?? {};
  const locked = Boolean(busy) || batch.status === "publishing" || batch.status === "done";
  const typeLocked = Object.values(results).some((result) => result.ok);

  useEffect(() => {
    dialog.current?.showModal();
    let cancelled = false;
    batchAction<Meta & { ok: true }>({ action: "meta", id: batch.id }).then((result) => {
      if (cancelled) return;
      setMeta(result);
      const base = initialForm(batch, new Set(result.duplicates), result.lastRate ?? null);
      try {
        const saved = JSON.parse(localStorage.getItem(formKey(batch.id)) || "null") as FormState | null;
        if (saved && !batch.publish && saved.items) {
          // 沿用上次沒按確認的編輯內容，只保留還在批次裡的商品
          base.productType = saved.productType; base.rate = saved.rate; base.series = { ...emptySeries, ...saved.series };
          for (const id of Object.keys(base.items)) if (saved.items[id]) base.items[id] = { ...base.items[id], ...saved.items[id] };
        }
      } catch { /* 讀不到暫存就用預設值 */ }
      setForm(base);
    }).catch((error) => { if (!cancelled) setMetaError(error instanceof Error ? error.message : "讀不到後台的系列和標籤。"); });
    return () => { cancelled = true; };
    // 只在打開時讀一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batch.id]);

  useEffect(() => {
    if (form && !batch.publish) try { localStorage.setItem(formKey(batch.id), JSON.stringify(form)); } catch { /* 存不了就算了 */ }
  }, [form, batch.id, batch.publish]);

  const duplicates = useMemo(() => new Set(meta?.duplicates ?? []), [meta]);
  const ipTags = meta?.categories.filter((tag) => tag.type === "ip") ?? [];
  const categoryTags = meta?.categories.filter((tag) => tag.type === "category") ?? [];
  const chosenSeries = meta?.series.find((item) => item.id === form?.series.existingId);
  const discount = form?.series.mode === "new" ? (isInt(form.series.discountRate, 1) ? Number(form.series.discountRate) : null) : chosenSeries?.discountRate ?? null;

  function patch(changes: Partial<FormState>) { setForm((current) => current && { ...current, ...changes }); }
  function patchSeries(changes: Partial<SeriesForm>) { setForm((current) => current && { ...current, series: { ...current.series, ...changes } }); }
  function patchItem(id: string, changes: Partial<ItemForm>) {
    setForm((current) => current && { ...current, items: { ...current.items, [id]: { ...current.items[id], ...changes } } });
  }

  const type = form?.productType || null;
  const included = form ? products.filter((product) => form.items[product.id]?.include && !results[product.id]?.ok) : [];
  const incomplete = form && type ? included.filter((product) => itemMissing(form.items[product.id], type).length) : [];
  const seriesGaps = form ? seriesMissing(form) : [];
  const blockers = incomplete.length + (seriesGaps.length ? 1 : 0);
  const ready = Boolean(form && type && included.length && !blockers && !locked);
  const costFor = (item: ItemForm) => item.costTouched ? item.cost : String(costFromYen(Number(item.jpy) || null, Number(form?.rate) || null, discount) ?? "");

  function jumpToGap() {
    const targetId = seriesGaps.length ? `office-series-${batch.id}` : incomplete[0] ? `office-card-${incomplete[0].id}` : "";
    const target = targetId ? document.getElementById(targetId) : null;
    if (target?.tagName === "DETAILS") target.setAttribute("open", "");
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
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
      const series = form.series.mode === "existing" ? { mode: "existing", id: form.series.existingId } : form.series.mode === "new" ? {
        mode: "new", name: form.series.name.trim(), ipTagIds: form.series.ipTagIds, sortOrder: form.series.sortOrder || null,
        deadline: form.series.deadline, japanShipYear: form.series.shipYear || null, japanShipMonth: form.series.shipMonth || null,
        preorderType: form.series.preorderType, discountRate: form.series.discountRate || null, isActive: form.series.isActive,
      } : null;
      const { batch: started } = await batchAction({
        action: "publish-start", id: batch.id, productType: type, exchangeRate: Number(form.rate), series,
        items: included.map((product) => {
          const item = form.items[product.id];
          return {
            productId: product.id, name: item.name.trim(), jpy: item.jpy || null, cost: type === "preorder" ? (costFor(item) || null) : (item.cost || null),
            twd: item.twd, limit: item.limit || null, quantity: item.quantity || null, ipTagIds: item.ipTagIds, categoryTagIds: item.categoryTagIds,
            description: item.description, images: product.images.filter((image) => item.images.includes(image)), allowDuplicate: item.allowDuplicate,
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
      onClose();
    } catch (error) { setMessage(error instanceof Error ? error.message : "移除失敗。"); }
  }

  function applyAll(changes: Partial<ItemForm>) {
    setForm((current) => current && { ...current, items: Object.fromEntries(Object.entries(current.items).map(([id, item]) => [id, results[id]?.ok ? item : { ...item, ...changes }])) });
  }

  const okCount = Object.values(results).filter((result) => result.ok).length;
  return (
    <dialog ref={dialog} className="office-publish-dialog" aria-labelledby={`office-publish-${batch.id}`} onClose={onClose}>
      <header className="office-publish-head">
        <div>
          <h2 id={`office-publish-${batch.id}`}>{batchLabel(batch)}・上架確認表</h2>
          <small>{products.length} 件商品｜{batchStatusLabels[batch.status]}{okCount ? `｜已上架 ${okCount} 筆` : ""}</small>
        </div>
        <button type="button" className="office-icon-button" aria-label="關閉上架確認表" onClick={() => dialog.current?.close()}>✕</button>
      </header>

      {metaError && <p className="office-import-warning" role="alert">{metaError}</p>}
      {!form && !metaError && <p role="status">正在讀取後台的系列和標籤…</p>}

      {form && <>
        <div className="office-type-switch" role="radiogroup" aria-label="商品類型">
          {(["preorder", "stock"] as const).map((value) => (
            <button key={value} type="button" role="radio" aria-checked={form.productType === value}
              className={form.productType === value ? "is-on" : ""} disabled={locked || (typeLocked && form.productType !== value)}
              onClick={() => patch({ productType: value })}>{value === "preorder" ? "預購" : "現貨"}</button>
          ))}
        </div>
        {!type && <p className="office-publish-hint">先選這批商品要上架成「預購」或「現貨」。</p>}

        {type && blockers > 0 && !locked && (
          <button type="button" className="office-gap-bar" onClick={jumpToGap}>
            還有 {incomplete.length ? `${incomplete.length} 筆沒填完` : ""}{incomplete.length && seriesGaps.length ? "、" : ""}{seriesGaps.length ? `系列設定缺：${seriesGaps.join("、")}` : ""}　點這裡跳過去
          </button>
        )}

        {type === "preorder" && (
          <details className="office-series" id={`office-series-${batch.id}`} open>
            <summary>系列設定{form.series.mode === "existing" && chosenSeries ? `：${chosenSeries.name}` : form.series.mode === "new" && form.series.name ? `：新開「${form.series.name}」` : ""}</summary>
            <fieldset disabled={locked || Boolean(batch.publish?.seriesId)}>
              <div className="office-segment">
                <label className={!form.series.mode ? "is-yellow" : ""}><input type="radio" name={`series-mode-${batch.id}`} checked={form.series.mode === "existing"} onChange={() => patchSeries({ mode: "existing" })} />既有系列</label>
                <label className={!form.series.mode ? "is-yellow" : ""}><input type="radio" name={`series-mode-${batch.id}`} checked={form.series.mode === "new"} onChange={() => patchSeries({
                  mode: "new", sortOrder: form.series.sortOrder || String(Math.max(0, ...(meta?.series.map((item) => item.sortOrder) ?? [0])) + 1),
                })} />新開系列</label>
              </div>
              {form.series.mode === "existing" && (
                <label className={`office-field${!form.series.existingId ? " is-yellow" : ""}`}>系列
                  <select value={form.series.existingId} onChange={(event) => patchSeries({ existingId: event.target.value })}>
                    <option value="">請選擇系列</option>
                    {meta?.series.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                  {chosenSeries && <small>收單：{chosenSeries.deadline ? chosenSeries.deadline.replace("T", " ").slice(0, 16) : "未設定"}｜日本出貨：{chosenSeries.japanShipDisplay || "未定"}｜折數：{chosenSeries.discountRate ?? "未設定"}</small>}
                </label>
              )}
              {form.series.mode === "new" && (
                <div className="office-grid">
                  <label className={`office-field office-span-2${!form.series.name.trim() ? " is-yellow" : ""}`}>系列名稱<input value={form.series.name} maxLength={100} onChange={(event) => patchSeries({ name: event.target.value })} /></label>
                  <div className="office-field office-span-2"><TagPicker label="對應 IP" tags={ipTags} value={form.series.ipTagIds} yellow onChange={(ipTagIds) => patchSeries({ ipTagIds })} /></div>
                  <label className={`office-field${!form.series.deadline ? " is-yellow" : ""}`}>收單時間（台北）<input type="datetime-local" value={form.series.deadline} onChange={(event) => patchSeries({ deadline: event.target.value })} /></label>
                  <label className={`office-field${!form.series.preorderType ? " is-yellow" : ""}`}>預購類型
                    <select value={form.series.preorderType} onChange={(event) => patchSeries({ preorderType: event.target.value as SeriesForm["preorderType"] })}>
                      <option value="">請選擇</option><option value="short_term">短期（short_term）</option><option value="long_term">長期（long_term）</option>
                    </select>
                  </label>
                  <label className="office-field">日本出貨（年）<input inputMode="numeric" placeholder="可留空" value={form.series.shipYear} onChange={(event) => patchSeries({ shipYear: digits(event.target.value).slice(0, 4) })} /></label>
                  <label className="office-field">日本出貨（月）<input inputMode="numeric" placeholder="可留空" value={form.series.shipMonth} onChange={(event) => patchSeries({ shipMonth: digits(event.target.value).slice(0, 2) })} /></label>
                  <label className="office-field">排序<input inputMode="numeric" value={form.series.sortOrder} onChange={(event) => patchSeries({ sortOrder: digits(event.target.value) })} /></label>
                  <label className="office-field">折數<input inputMode="numeric" placeholder="例 85，可留空" value={form.series.discountRate} onChange={(event) => patchSeries({ discountRate: digits(event.target.value).slice(0, 3) })} /></label>
                  <label className={`office-switch office-span-all${form.series.isActive ? " is-on" : ""}`}>
                    <input type="checkbox" role="switch" checked={form.series.isActive} onChange={(event) => patchSeries({ isActive: event.target.checked })} />
                    <span className="office-switch-track" aria-hidden="true" />
                    <span>啟用<small>{form.series.isActive ? "建立後前台馬上看得到" : "建立後先不啟用，之後到後台打開"}</small></span>
                  </label>
                </div>
              )}
            </fieldset>
            <label className="office-field office-rate">匯率<input inputMode="decimal" value={form.rate} disabled={locked} onChange={(event) => patch({ rate: event.target.value.replace(/[^\d.]/g, "") })} /><small>只算成本價（日幣 × 折數 × 匯率）；定價固定日幣 × 0.3</small></label>
          </details>
        )}

        {type && !locked && (
          <details className="office-apply-all">
            <summary>一次套用到全部商品</summary>
            {type === "stock" ? <div className="office-grid">
              <ApplyText label="庫存" onApply={(value) => applyAll({ quantity: value })} />
              <ApplyTags label="IP" tags={ipTags} onApply={(ids) => applyAll({ ipTagIds: ids })} />
              <ApplyTags label="商品類別" tags={categoryTags} onApply={(ids) => applyAll({ categoryTagIds: ids })} />
            </div> : <div className="office-grid"><ApplyText label="限購（空白＝不限）" onApply={(value) => applyAll({ limit: value })} /></div>}
          </details>
        )}

        {type && <ol className="office-cards">
          {products.map((product, index) => {
            const item = form.items[product.id];
            const result = results[product.id];
            const done = Boolean(result?.ok);
            const missing = item.include && !done ? itemMissing(item, type) : [];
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
                        {on && <span className="office-strip-mark" aria-hidden="true">{product.images.filter((url) => item.images.includes(url)).indexOf(image) === 0 ? "主圖" : "✓"}</span>}
                      </button>
                    );
                  }) : <span className="office-strip-empty">莓莓沒有抓到圖片</span>}
                </div>
                <fieldset className="office-grid office-card-fields" disabled={!editable}>
                  <label className={`office-field office-span-2${!item.name.trim() || (!product.translated && item.name === product.originalName) ? " is-yellow" : ""}`}>
                    商品名稱{!product.translated && <small>（AI 沒翻譯成功，先保留日文）</small>}
                    <input value={item.name} maxLength={200} onChange={(event) => patchItem(product.id, { name: event.target.value })} />
                  </label>
                  {type === "preorder" ? <>
                    <label className={`office-field${!item.jpy ? " is-yellow" : ""}`}>初始價格（日圓）<input inputMode="numeric" value={item.jpy} onChange={(event) => {
                      // 定價還是自動算的值時，跟著日圓重算（日幣 × 0.3，四捨五入到十位）
                      const jpy = digits(event.target.value);
                      const auto = twdFromYen(Number(jpy) || null);
                      const followsAuto = !item.twd || item.twd === String(twdFromYen(Number(item.jpy) || null) ?? "");
                      patchItem(product.id, { jpy, ...(auto && followsAuto ? { twd: String(auto) } : {}) });
                    }} /></label>
                    <label className="office-field">成本價<input inputMode="numeric" placeholder="自動算" value={costFor(item)} onChange={(event) => patchItem(product.id, { cost: digits(event.target.value), costTouched: true })} /></label>
                    <label className={`office-field${!isInt(item.twd, 1) ? " is-yellow" : ""}`}>定價（台幣）<input inputMode="numeric" value={item.twd} onChange={(event) => patchItem(product.id, { twd: digits(event.target.value) })} /></label>
                    <label className="office-field">限購<input inputMode="numeric" placeholder="空白＝不限" value={item.limit} onChange={(event) => patchItem(product.id, { limit: digits(event.target.value) })} /></label>
                  </> : <>
                    <label className="office-field">成本價<input inputMode="numeric" placeholder="留空" value={item.cost} onChange={(event) => patchItem(product.id, { cost: digits(event.target.value) })} /></label>
                    <label className={`office-field${!isInt(item.twd, 1) ? " is-yellow" : ""}`}>定價（台幣）<input inputMode="numeric" value={item.twd} onChange={(event) => patchItem(product.id, { twd: digits(event.target.value) })} /></label>
                    <label className={`office-field${!isInt(item.quantity) ? " is-yellow" : ""}`}>庫存<input inputMode="numeric" value={item.quantity} onChange={(event) => patchItem(product.id, { quantity: digits(event.target.value) })} /></label>
                    <div className="office-field"><TagPicker label="IP" tags={ipTags} value={item.ipTagIds} yellow onChange={(ipTagIds) => patchItem(product.id, { ipTagIds })} /></div>
                    <div className="office-field office-span-2"><TagPicker label="商品類別" tags={categoryTags} value={item.categoryTagIds} yellow onChange={(categoryTagIds) => patchItem(product.id, { categoryTagIds })} /></div>
                  </>}
                  <label className="office-field office-span-all">描述<textarea rows={2} maxLength={4000} value={item.description} onChange={(event) => patchItem(product.id, { description: event.target.value })} /></label>
                </fieldset>
              </li>
            );
          })}
        </ol>}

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
    </dialog>
  );
}

function ApplyText({ label, onApply }: { label: string; onApply: (value: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <div className="office-field office-apply">
      <span>{label}</span>
      <div><input inputMode="numeric" value={value} onChange={(event) => setValue(digits(event.target.value))} /><button type="button" onClick={() => onApply(value)}>套用</button></div>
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

export default function GlassesPublish({ onTask, taskRequest }: { onTask: (task?: OfficeTask) => void; taskRequest?: OfficeTaskRequest }) {
  const { batches, loaded, error } = useOfficeBatches();
  const [openId, setOpenId] = useState("");
  const [seenRequest, setSeenRequest] = useState(0);
  // 已完成的批次單只留最近 3 天
  const [shownSince] = useState(() => Date.now() - 3 * 86400_000);
  const queue = batches.filter((batch) => batch.status !== "collecting" && batch.products.length > 0
    && (batch.status !== "done" || new Date(batch.completedAt || batch.updatedAt).getTime() > shownSince));
  const open = batches.find((batch) => batch.id === openId);

  // 點工位上的徽章時，直接打開那張批次單
  if (taskRequest?.workstation === "glasses" && taskRequest.sequence !== seenRequest && batches.some((batch) => batch.id === taskRequest.id)) {
    setSeenRequest(taskRequest.sequence);
    setOpenId(taskRequest.id);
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
          return (
            <li key={batch.id}>
              <button type="button" className="office-batch-card" onClick={() => setOpenId(batch.id)}>
                <strong>{batchLabel(batch)}</strong>
                <span className={`office-pill office-pill--${batch.status}`}>{batchStatusLabels[batch.status]}</span>
                <small>{batch.products.length} 件商品{batch.productType ? `｜${batch.productType === "preorder" ? "預購" : "現貨"}` : ""}{okCount ? `｜已上架 ${okCount}` : ""}</small>
              </button>
            </li>
          );
        })}
      </ul>
      {open && <PublishDialog key={open.id} batch={open} onClose={() => setOpenId("")} />}
    </section>
  );
}
