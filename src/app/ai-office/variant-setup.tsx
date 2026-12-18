"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { batchAction } from "./office-batches-client";
import { costFromYen, twdFromYen, type OfficeBatch, type OfficeProduct, type OfficeProductType } from "./office-batch-types";
import { digits, isInt, newVariantKey, type FormState, type ItemForm, type VariantForm } from "./office-publish-form";
import { Thumb } from "./office-thumb";
import { fileToBase64 } from "./office-image-file";

// 👓 糯糯「多規格設定」視窗：
// ① 點圖選出多規格商品 → ② 確認這批全部商品的定價 → ③ 每個多規格商品新增規格、排順序 → ④ 依順序填規格價格。
// 所有設定都直接存進這批商品表的草稿（ItemForm／VariantForm，存在這台電腦，重新整理還在）；
// 這裡不上架，上架還是在商品表按「確認上架」。規格圖上傳到 Cloudinary 暫存資料夾（伺服器端），草稿只存網址。

type Props = {
  batch: OfficeBatch;
  products: OfficeProduct[];
  form: FormState;
  type: OfficeProductType;
  discount: number | null;
  update: (change: (current: FormState) => FormState) => void;
  onClose: () => void;
};

type Upload = { status: "uploading" | "failed"; preview: string; error?: string };

const MAX_ADD = 50;
const MAX_VARIANTS = 100;
const IMAGE_TYPE = /^image\/(jpeg|png|webp)$/i;
const STEP_LABELS = ["① 點選多規格商品", "② 確認全部定價", "③ 新增規格、排順序", "④ 填規格價格"];

const isMulti = (product: OfficeProduct, item: ItemForm) => item.multi ?? Boolean(product.variants?.length);
const lowest = (values: string[]) => {
  const numbers = values.map(Number).filter((value) => value > 0);
  return numbers.length ? String(Math.min(...numbers)) : "";
};
/** 這個商品現在的日圓／定價：商品自己有填就用它，沒有（採集時只有規格有價格）就用規格裡最低的。 */
const shownJpy = (item: ItemForm) => item.jpy || lowest((item.variants ?? []).map((variant) => variant.jpy));
const shownTwd = (item: ItemForm) => item.twd || lowest((item.variants ?? []).map((variant) => variant.twd));
const coverOf = (product: OfficeProduct, item: ItemForm) => item.images[0] || product.coverImage || product.images[0] || "";
/** 本機選的檔案（上傳中的預覽）直接顯示，不走圖片代理。 */
function LocalImg({ src, alt }: { src: string; alt: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} />;
}
const autoTwd =(jpy: string) => String(twdFromYen(Number(jpy) || null) ?? "");

export default function VariantSetup({ batch, products, form, type, discount, update, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [cur, setCur] = useState("");
  const [phase, setPhase] = useState<"images" | "fill">("images");
  const [notice, setNotice] = useState("");
  const [addCount, setAddCount] = useState("2");
  const [uploads, setUploads] = useState<Record<string, Upload>>({});
  const [dropping, setDropping] = useState(false);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const files = useRef(new Map<string, File>());
  const previews = useRef(new Map<string, string>());
  const queue = useRef<Promise<void>>(Promise.resolve());
  const formRef = useRef(form);

  useEffect(() => { formRef.current = form; });
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const picks = products.filter((product) => form.items[product.id] && isMulti(product, form.items[product.id]));
  const product = products.find((entry) => entry.id === cur && picks.includes(entry)) ?? picks[0];
  const item = product ? form.items[product.id] : undefined;
  const variants = item?.variants ?? [];
  const preorder = type === "preorder";

  // ---------- 寫回商品表草稿 ----------

  function patchItem(id: string, changes: Partial<ItemForm>) {
    update((current) => ({ ...current, items: { ...current.items, [id]: { ...current.items[id], ...changes } } }));
  }
  /** 改規格清單（任何修改都要重新走第 ④ 步存一次，所以 variantsDone 一律清掉）。 */
  function setVariants(id: string, change: (list: VariantForm[]) => VariantForm[]) {
    update((current) => {
      const prior = current.items[id];
      if (!prior) return current;
      return { ...current, items: { ...current.items, [id]: { ...prior, variants: change(prior.variants ?? []), variantsDone: false } } };
    });
  }
  function patchVariant(id: string, index: number, changes: Partial<VariantForm>) {
    setVariants(id, (list) => list.map((variant, at) => at === index ? { ...variant, ...changes } : variant));
  }

  // ---------- 規格圖上傳（一張一張傳到伺服器，進度顯示在規格格子上） ----------

  function dropStaged(publicId?: string) {
    if (publicId) void batchAction({ action: "variant-image-drop", id: batch.id, publicId }).catch(() => undefined);
  }
  function finishUpload(key: string) {
    const url = previews.current.get(key);
    if (url) URL.revokeObjectURL(url);
    previews.current.delete(key);
    files.current.delete(key);
    setUploads((prior) => { const { [key]: _gone, ...rest } = prior; void _gone; return rest; });
  }
  function startUpload(productId: string, key: string, file: File) {
    files.current.set(key, file);
    if (!previews.current.has(key)) previews.current.set(key, URL.createObjectURL(file));
    const preview = previews.current.get(key) as string;
    setUploads((prior) => ({ ...prior, [key]: { status: "uploading", preview } }));
    queue.current = queue.current.then(async () => {
      // 排隊時規格已經被刪掉了就不用傳
      if (!files.current.has(key)) return;
      try {
        const { upload } = await batchAction<{ upload: { url: string; publicId: string } }>({
          action: "variant-image", id: batch.id, data: await fileToBase64(file, 1_500_000),
        });
        const stillThere = formRef.current.items[productId]?.variants?.some((variant) => variant.key === key) && files.current.has(key);
        if (!stillThere) { dropStaged(upload.publicId); finishUpload(key); return; }
        setVariants(productId, (list) => list.map((variant) => variant.key === key ? { ...variant, image: upload.url, imageId: upload.publicId } : variant));
        finishUpload(key);
      } catch (error) {
        setUploads((prior) => prior[key] ? { ...prior, [key]: { ...prior[key], status: "failed", error: error instanceof Error ? error.message : "上傳失敗" } } : prior);
      }
    });
  }
  function discardVariant(variant: VariantForm) {
    dropStaged(variant.imageId);
    if (uploads[variant.key] || files.current.has(variant.key)) finishUpload(variant.key);
  }

  // ---------- 第 ① 步：點圖選多規格 ----------

  function toggle(entry: OfficeProduct) {
    const entryItem = form.items[entry.id];
    if (!isMulti(entry, entryItem)) { patchItem(entry.id, { multi: true }); setNotice(""); return; }
    if (entry.variants?.length) {
      setNotice(`「${entryItem.name || entry.originalName}」的規格是採集時抓到的，不能取消；要拆成單一商品，請在商品表按「拆開」。`);
      return;
    }
    if (entryItem.variants?.length && !window.confirm(`取消後，「${entryItem.name || entry.originalName}」已設的 ${entryItem.variants.length} 個規格會刪除，確定嗎？`)) return;
    entryItem.variants?.forEach(discardVariant);
    patchItem(entry.id, { multi: false, variants: undefined, variantsDone: false });
    setNotice("");
  }
  function clearPicks() {
    const withData = picks.filter((entry) => !entry.variants?.length && form.items[entry.id].variants?.length);
    if (withData.length && !window.confirm(`取消後，${withData.length} 個商品已設的規格會刪除，確定嗎？`)) return;
    for (const entry of picks) {
      if (entry.variants?.length) continue;
      form.items[entry.id].variants?.forEach(discardVariant);
      patchItem(entry.id, { multi: false, variants: undefined, variantsDone: false });
    }
    setNotice(picks.some((entry) => entry.variants?.length) ? "採集時就有規格的商品不能取消，其他都取消了。" : "");
  }

  // ---------- 第 ② 步：全部定價 ----------

  const rateNumber = Number(form.rate) || null;
  const costOf = (jpy: string, touched: boolean, cost: string) => touched ? cost : preorder ? String(costFromYen(Number(jpy) || null, rateNumber, discount) ?? "") : cost;

  function setJpy(entry: OfficeProduct, value: string) {
    const entryItem = form.items[entry.id];
    const jpy = digits(value);
    const auto = twdFromYen(Number(jpy) || null);
    // 定價還是自動算的值時，跟著日圓重算（日幣 × 0.3，四捨五入到十位）；手動改過的就不動
    const twd = shownTwd(entryItem);
    const followsAuto = !twd || twd === autoTwd(shownJpy(entryItem));
    patchItem(entry.id, { jpy, ...(auto && followsAuto ? { twd: String(auto) } : {}) });
  }
  function toStep3() {
    const bad = products.find((entry) => !(Number(shownJpy(form.items[entry.id])) > 0));
    if (bad) {
      setNotice(`第 ${products.indexOf(bad) + 1} 件「${form.items[bad.id].name || bad.originalName}」還沒有日圓價格`);
      document.getElementById(`vs-pj-${bad.id}`)?.focus();
      return;
    }
    setNotice("");
    if (!picks.length) { dialog.current?.close(); return; }
    const first = picks[0];
    setCur(first.id);
    setPhase(form.items[first.id].variantsDone ? "fill" : "images");
    setStep(3);
  }

  // ---------- 第 ③ 步：新增規格、排順序 ----------

  function makeVariant(source: ItemForm): VariantForm {
    const jpy = shownJpy(source);
    return { key: newVariantKey(), name: "", jpy, cost: "", costTouched: false, twd: shownTwd(source) || autoTwd(jpy), quantity: "", image: "", custom: true };
  }
  const addLimit = (count: number) => {
    if (variants.length + count > MAX_VARIANTS) { setNotice(`一個商品最多 ${MAX_VARIANTS} 個規格。`); return false; }
    return true;
  };
  function addEmpty() {
    if (!product || !item) return;
    const count = Math.max(1, Math.min(MAX_ADD, Math.floor(Number(addCount)) || 1));
    if (!addLimit(count)) return;
    const made = Array.from({ length: count }, () => makeVariant(item));
    setVariants(product.id, (list) => [...list, ...made]);
    setNotice(`已新增 ${count} 個規格`);
  }
  function addFiles(list: FileList | File[]) {
    if (!product || !item) return;
    const all = [...list];
    const accepted = all.filter((file) => IMAGE_TYPE.test(file.type));
    if (accepted.length < all.length) setNotice(`${all.length - accepted.length} 個檔案不是 JPG、PNG、WebP，已略過。`);
    if (!accepted.length || !addLimit(accepted.length)) return;
    const made = accepted.map(() => makeVariant(item));
    setVariants(product.id, (current) => [...current, ...made]);
    made.forEach((variant, at) => startUpload(product.id, variant.key, accepted[at]));
  }
  function fillSlot(index: number, file: File | undefined) {
    if (!product || !file) return;
    if (!IMAGE_TYPE.test(file.type)) { setNotice("請選 JPG、PNG 或 WebP 圖片。"); return; }
    startUpload(product.id, variants[index].key, file);
  }
  function removeVariant(index: number) {
    if (!product) return;
    discardVariant(variants[index]);
    setVariants(product.id, (list) => list.filter((_, at) => at !== index));
  }
  function moveVariant(from: number, to: number) {
    if (!product || from === to || to < 0 || to >= variants.length) return;
    setVariants(product.id, (list) => { const next = [...list]; const [moved] = next.splice(from, 1); next.splice(to, 0, moved); return next; });
  }
  function onDropFiles(event: DragEvent) {
    event.preventDefault();
    setDropping(false);
    addFiles(event.dataTransfer.files);
  }
  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");

  function toFill() {
    if (!product) return;
    if (variants.length < 2) { setNotice("多規格至少要有 2 個規格。"); return; }
    if (variants.some((variant) => uploads[variant.key]?.status === "uploading")) { setNotice("還有圖片上傳中，等一下再按。"); return; }
    const failed = variants.findIndex((variant) => uploads[variant.key]?.status === "failed");
    if (failed >= 0) { setNotice(`第 ${failed + 1} 個規格的圖片上傳失敗，請按「重傳」或刪掉那個規格。`); return; }
    setNotice("");
    setPhase("fill");
  }

  // ---------- 第 ④ 步：填規格價格 ----------

  function setVariantJpy(index: number, value: string) {
    if (!product) return;
    const variant = variants[index];
    const jpy = digits(value);
    const auto = twdFromYen(Number(jpy) || null);
    const followsAuto = !variant.twd || variant.twd === autoTwd(variant.jpy);
    patchVariant(product.id, index, { jpy, ...(auto && followsAuto ? { twd: String(auto) } : {}) });
  }
  function applyFirst() {
    if (!product || variants.length < 2) return;
    const first = variants[0];
    setVariants(product.id, (list) => list.map((variant) => ({ ...variant, jpy: first.jpy, twd: first.twd, cost: first.cost, costTouched: first.costTouched })));
    setNotice("已套用第 1 個規格的價格。");
  }
  function saveProduct() {
    if (!product || !item) return;
    const fail = (index: number, text: string, field: string) => {
      setNotice(text);
      document.getElementById(`vs-${field}-${product.id}-${index}`)?.focus();
    };
    const names = variants.map((variant) => variant.name.trim());
    const empty = names.findIndex((name) => !name);
    if (empty >= 0) return fail(empty, `第 ${empty + 1} 個規格還沒填名稱`, "nm");
    const same = names.findIndex((name, index) => names.indexOf(name) !== index);
    if (same >= 0) return fail(same, `第 ${same + 1} 個規格的名稱和前面重複了`, "nm");
    const noTwd = variants.findIndex((variant) => !isInt(variant.twd, 1));
    if (noTwd >= 0) return fail(noTwd, `第 ${noTwd + 1} 個規格還沒有定價（台幣）`, "tw");
    const badJpy = variants.findIndex((variant) => variant.jpy.trim() && !isInt(variant.jpy, 1));
    if (badJpy >= 0) return fail(badJpy, `第 ${badJpy + 1} 個規格的日圓價格不對`, "jp");
    if (!preorder) {
      const noStock = variants.findIndex((variant) => !isInt(variant.quantity));
      if (noStock >= 0) return fail(noStock, `第 ${noStock + 1} 個規格還沒填庫存（現貨一定要填）`, "st");
    }
    patchItem(product.id, { variantsDone: true });
    const next = picks[picks.indexOf(product) + 1];
    if (next) {
      setCur(next.id);
      setPhase(form.items[next.id].variantsDone ? "fill" : "images");
      setNotice(`「${item.name || product.originalName}」已存好`);
      dialog.current?.querySelector("main")?.scrollTo({ top: 0 });
    } else {
      dialog.current?.close();
    }
  }

  function selectTab(entry: OfficeProduct) {
    setCur(entry.id);
    setPhase(form.items[entry.id].variantsDone ? "fill" : "images");
    setNotice("");
  }

  // ---------- 畫面 ----------

  const stepNow = step === 1 ? 1 : step === 2 ? 2 : phase === "images" ? 3 : 4;
  const cell = (variant: VariantForm) => variant.image || uploads[variant.key]?.preview || "";

  return (
    <dialog ref={dialog} className="office-vs" aria-label="多規格設定" onClose={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <header className="office-vs-top">
        <h2>👓 糯糯｜多規格設定</h2>
        <ol className="office-vs-steps" aria-label="步驟">
          {STEP_LABELS.map((label, index) => <li key={label} className={stepNow === index + 1 ? "is-on" : ""} aria-current={stepNow === index + 1 ? "step" : undefined}>{label}</li>)}
        </ol>
        <button type="button" className="office-icon-button" aria-label="關閉多規格設定" onClick={() => dialog.current?.close()}>×</button>
      </header>

      <main className="office-vs-main">
        {!products.length && <p className="office-vs-hint">這批沒有可以設定的商品。</p>}

        {step === 1 && !!products.length && <>
          <p className="office-vs-hint">這批共 {products.length} 件商品，只顯示每件的第一張圖。<b>點圖片</b>選出有多規格的商品，再點一次取消。</p>
          <div className="office-vs-grid">
            {products.map((entry) => {
              const entryItem = form.items[entry.id];
              const on = isMulti(entry, entryItem);
              const image = coverOf(entry, entryItem);
              return (
                <button key={entry.id} type="button" className={`office-vs-tile${on ? " is-sel" : ""}`} aria-pressed={on}
                  onClick={() => toggle(entry)}>
                  {entryItem.variantsDone && !!entryItem.variants?.length && <span className="office-vs-badge">已設 {entryItem.variants.length} 規格</span>}
                  {image ? <Thumb url={image} alt="" /> : <span className="office-vs-noimg">沒有圖</span>}
                  <span className="office-vs-name">{entryItem.name || entry.originalName}</span>
                </button>
              );
            })}
          </div>
        </>}

        {step === 2 && !!products.length && <>
          {preorder && (
            <div className="office-vs-rate">
              <label htmlFor="vs-rate">匯率</label>
              <input id="vs-rate" inputMode="decimal" value={form.rate} onChange={(event) => update((current) => ({ ...current, rate: event.target.value.replace(/[^\d.]/g, "") }))} />
              <small>成本價＝日圓 × 折數 × 匯率；定價固定＝日圓 × 0.3（四捨五入到十位），可以手動改。</small>
            </div>
          )}
          <div className="office-vs-rows" role="table" aria-label="全部商品定價">
            <div className="office-vs-row is-head" role="row">
              <span role="columnheader">#</span><span role="columnheader">圖片</span><span role="columnheader">商品</span>
              <span role="columnheader">日圓價格</span><span role="columnheader">成本價</span><span role="columnheader">定價（台幣）</span>
            </div>
            {products.map((entry, index) => {
              const entryItem = form.items[entry.id];
              const image = coverOf(entry, entryItem);
              const jpy = shownJpy(entryItem);
              return (
                <div key={entry.id} className="office-vs-row" role="row">
                  <span className="office-vs-no">{index + 1}</span>
                  <div className="office-vs-thumb">{image ? <Thumb url={image} alt="" /> : <span>沒有圖</span>}</div>
                  <div className="office-vs-pname">{entryItem.name || entry.originalName}{isMulti(entry, entryItem) && <span className="office-vs-tag">多規格</span>}</div>
                  <label className={`office-vs-cell${Number(jpy) > 0 ? "" : " is-yellow"}`}>
                    <span className="office-vs-label">日圓價格</span>
                    <input id={`vs-pj-${entry.id}`} inputMode="numeric" value={jpy} onChange={(event) => setJpy(entry, event.target.value)} />
                  </label>
                  <label className="office-vs-cell">
                    <span className="office-vs-label">成本價</span>
                    {preorder
                      ? <output className="office-vs-ro">{costOf(jpy, entryItem.costTouched, entryItem.cost)}</output>
                      : <input inputMode="numeric" placeholder="留空" value={entryItem.cost} onChange={(event) => patchItem(entry.id, { cost: digits(event.target.value), costTouched: true })} />}
                  </label>
                  <label className={`office-vs-cell${isInt(shownTwd(entryItem), 1) ? "" : " is-yellow"}`}>
                    <span className="office-vs-label">定價（台幣）</span>
                    <input inputMode="numeric" value={shownTwd(entryItem)} onChange={(event) => patchItem(entry.id, { twd: digits(event.target.value) })} />
                  </label>
                </div>
              );
            })}
          </div>
          <p className="office-vs-hint">標「多規格」的商品，這裡的價格會先帶到它新增的每個規格，下一步可以再各別改。</p>
        </>}

        {step === 3 && product && item && <>
          <div className="office-vs-tabs" role="tablist" aria-label="多規格商品">
            {picks.map((entry, index) => {
              const entryItem = form.items[entry.id];
              const image = coverOf(entry, entryItem);
              return (
                <button key={entry.id} type="button" role="tab" aria-selected={entry.id === product.id} className={entry.id === product.id ? "is-on" : ""} onClick={() => selectTab(entry)}>
                  {image ? <Thumb url={image} alt="" /> : <span className="office-vs-noimg" />}
                  <span>{index + 1}. {entryItem.name || entry.originalName}</span>{entryItem.variantsDone && <span className="office-vs-ok">✓</span>}
                </button>
              );
            })}
          </div>
          <div className="office-vs-head">
            <div className="office-vs-thumb is-big">{coverOf(product, item) ? <Thumb url={coverOf(product, item)} alt="" /> : <span>沒有圖</span>}</div>
            <div className="office-vs-title">
              <h3>{item.name || product.originalName}</h3>
              <p>商品價格 ¥{Number(shownJpy(item) || 0).toLocaleString()}／定價 NT${Number(shownTwd(item) || 0).toLocaleString()}（新規格預設帶這個）</p>
            </div>
            {phase === "images" && (
              <div className="office-vs-add">
                <input type="number" min={1} max={MAX_ADD} value={addCount} aria-label="要新增幾個規格" onChange={(event) => setAddCount(event.target.value)} />
                <button type="button" className="office-primary" onClick={addEmpty}>新增 {Math.max(1, Math.min(MAX_ADD, Math.floor(Number(addCount)) || 1))} 個規格</button>
              </div>
            )}
          </div>

          {phase === "images" ? <>
            <div className={`office-vs-drop${dropping ? " is-over" : ""}`}
              onDragEnter={(event) => { if (hasFiles(event)) { event.preventDefault(); setDropping(true); } }}
              onDragOver={(event) => { if (hasFiles(event)) event.preventDefault(); }}
              onDragLeave={() => setDropping(false)} onDrop={onDropFiles}>
              <p>把這個商品的<b>規格圖</b>一次拖進來（可以多張），一張圖＝一個規格；沒有圖就按右上角「新增 N 個規格」。</p>
              <label className="office-vs-choose">選擇圖片
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => { addFiles(event.target.files ?? []); event.target.value = ""; }} />
              </label>
            </div>
            {!!variants.length && <p className="office-vs-hint">拖曳換位置，或用 ◀ ▶ 調整。<b>這裡的順序就是規格在網站上顯示的順序。</b></p>}
            <div className="office-vs-order">
              {variants.map((variant, index) => {
                const upload = uploads[variant.key];
                const image = cell(variant);
                return (
                  <div key={variant.key} className={`office-vs-vimg${dragFrom === index ? " is-drag" : ""}${dragOver === index && dragFrom !== null && dragFrom !== index ? " is-target" : ""}${upload?.status === "failed" ? " is-failed" : ""}`}
                    draggable onDragStart={(event) => { setDragFrom(index); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", String(index)); }}
                    onDragEnd={() => { setDragFrom(null); setDragOver(null); }}
                    onDragOver={(event) => { if (dragFrom !== null) { event.preventDefault(); setDragOver(index); } }}
                    onDrop={(event) => { if (dragFrom === null) return; event.preventDefault(); event.stopPropagation(); moveVariant(dragFrom, index); setDragFrom(null); setDragOver(null); }}>
                    <div className="office-vs-ph">
                      {image
                        ? (variant.image ? <Thumb url={variant.image} alt={`規格 ${index + 1}`} /> : <LocalImg src={image} alt={`規格 ${index + 1}`} />)
                        : <label className="office-vs-empty">沒有圖片<br />（點這裡補圖）
                          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { fillSlot(index, event.target.files?.[0]); event.target.value = ""; }} />
                        </label>}
                      <span className="office-vs-num">{index + 1}</span>
                      {upload?.status === "uploading" && <span className="office-vs-state" role="status">上傳中…</span>}
                      {upload?.status === "failed" && <span className="office-vs-state is-bad" role="alert">
                        上傳失敗
                        <button type="button" onClick={() => startUpload(product.id, variant.key, files.current.get(variant.key) as File)} disabled={!files.current.has(variant.key)}>重傳</button>
                      </span>}
                    </div>
                    <div className="office-vs-ctl">
                      <button type="button" aria-label={`第 ${index + 1} 個規格往前`} disabled={!index} onClick={() => moveVariant(index, index - 1)}>◀</button>
                      <button type="button" aria-label={`第 ${index + 1} 個規格往後`} disabled={index >= variants.length - 1} onClick={() => moveVariant(index, index + 1)}>▶</button>
                      <button type="button" className="office-trash" aria-label={`刪除第 ${index + 1} 個規格`} title="刪除這個規格" onClick={() => removeVariant(index)}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" /></svg>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </> : (
            <>
              <div className="office-vs-tools">
                <button type="button" className="office-text-button" onClick={() => { setPhase("images"); setNotice(""); }}>← 回去改規格順序</button>
                <button type="button" className="office-text-button" onClick={applyFirst}>價格全部套用第 1 個</button>
              </div>
              <div className="office-vs-rows is-variants" role="table" aria-label="規格價格">
                <div className="office-vs-row is-head" role="row">
                  <span role="columnheader">#</span><span role="columnheader">圖片</span><span role="columnheader">規格名稱</span><span role="columnheader">日圓價格</span>
                  <span role="columnheader">成本價</span><span role="columnheader">定價（台幣）</span><span role="columnheader">{preorder ? "數量上限" : "庫存"}</span>
                </div>
                {variants.map((variant, index) => (
                  <div key={variant.key} className="office-vs-row" role="row">
                    <span className="office-vs-no">{index + 1}</span>
                    <div className="office-vs-thumb">{cell(variant) ? (variant.image ? <Thumb url={variant.image} alt="" /> : <LocalImg src={cell(variant)} alt="" />) : <span>沒有圖片</span>}</div>
                    <label className={`office-vs-cell office-vs-c-name${variant.name.trim() ? "" : " is-yellow"}`}>
                      <span className="office-vs-label">規格名稱</span>
                      <input id={`vs-nm-${product.id}-${index}`} value={variant.name} maxLength={100} placeholder="例如：小八" onChange={(event) => patchVariant(product.id, index, { name: event.target.value })} />
                    </label>
                    <label className="office-vs-cell">
                      <span className="office-vs-label">日圓價格</span>
                      <input id={`vs-jp-${product.id}-${index}`} inputMode="numeric" value={variant.jpy} onChange={(event) => setVariantJpy(index, event.target.value)} />
                    </label>
                    <label className="office-vs-cell">
                      <span className="office-vs-label">成本價</span>
                      {preorder
                        ? <output className="office-vs-ro">{costOf(variant.jpy, variant.costTouched, variant.cost)}</output>
                        : <input inputMode="numeric" placeholder="留空" value={variant.cost} onChange={(event) => patchVariant(product.id, index, { cost: digits(event.target.value), costTouched: true })} />}
                    </label>
                    <label className={`office-vs-cell${isInt(variant.twd, 1) ? "" : " is-yellow"}`}>
                      <span className="office-vs-label">定價（台幣）</span>
                      <input id={`vs-tw-${product.id}-${index}`} inputMode="numeric" value={variant.twd} onChange={(event) => patchVariant(product.id, index, { twd: digits(event.target.value) })} />
                    </label>
                    <label className={`office-vs-cell${!preorder && !isInt(variant.quantity) ? " is-yellow" : ""}`}>
                      <span className="office-vs-label">{preorder ? "數量上限" : "庫存"}</span>
                      <input id={`vs-st-${product.id}-${index}`} inputMode="numeric" placeholder={preorder ? "不限" : ""} value={variant.quantity} onChange={(event) => patchVariant(product.id, index, { quantity: digits(event.target.value) })} />
                    </label>
                  </div>
                ))}
              </div>
            </>
          )}
        </>}
      </main>

      {notice && <p className="office-vs-notice" role="status">{notice}</p>}
      <footer className="office-vs-bar">
        {step === 1 && <>
          <span className="office-vs-info">已選 <b>{picks.length}</b> 件多規格商品；其他 {products.length - picks.length} 件是單一規格</span>
          <button type="button" className="office-text-button" disabled={!picks.length} onClick={clearPicks}>全部取消</button>
          <button type="button" className="office-primary" onClick={() => { setNotice(""); setStep(2); }}>下一步：確認定價 →</button>
        </>}
        {step === 2 && <>
          <button type="button" className="office-text-button" onClick={() => { setNotice(""); setStep(1); }}>← 回上一步</button>
          <span className="office-vs-info">共 {products.length} 件，其中 {picks.length} 件多規格</span>
          <button type="button" className="office-primary" onClick={toStep3}>{picks.length ? `下一步：新增規格（${picks.length} 件）→` : "確認"}</button>
        </>}
        {step === 3 && product && <>
          <button type="button" className="office-text-button" onClick={() => { setNotice(""); setStep(2); }}>← 回定價</button>
          <span className="office-vs-info">{phase === "images" ? (variants.length ? `${variants.length} 個規格` : "還沒有規格") : "規格名稱黃底＝還沒填"}</span>
          {phase === "images"
            ? <button type="button" className="office-primary" disabled={variants.length < 2} onClick={toFill}>順序確認，填規格 →</button>
            : <button type="button" className="office-primary" onClick={saveProduct}>{picks.indexOf(product) < picks.length - 1 ? "存好，下一個商品 →" : "全部完成"}</button>}
        </>}
      </footer>
    </dialog>
  );
}
