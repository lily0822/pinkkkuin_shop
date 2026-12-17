"use client";

import { Fragment, forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { buildXlsx, type Cell, type Sheet } from "./xlsx-writer";

// 📦 箱箱「預購訂單統整」：選系列 → 按系列統整 LINE 預購訂單（只讀）。
// 這是給她看的畫面，資料不經過 AI。

const API = "/api/ai-office/orders-summary";

type SeriesOption = { id: string; name: string; deadline: string | null; open: boolean; isActive: boolean };
type Buyer = { name: string; quantity: number; paid: boolean; orderNo: string };
type Row = { key: string; productName: string; spec: string; imageUrl: string; quantity: number; paid: number; unpaid: number; jpy: number | null; jpySubtotal: number | null; twd: number | null; buyers: Buyer[] };
type Series = { id: string; name: string; deadline: string | null; orderCount: number; quantity: number; jpyTotal: number; missingJpy: number; rows: Row[] };

export type OrdersSummaryHandle = { open: (hint?: string) => void };

const yen = (value: number | null) => value === null ? "" : `¥${value.toLocaleString("ja-JP")}`;
const ntd = (value: number | null) => value === null ? "" : `NT$${value.toLocaleString("zh-TW")}`;
// 整個系列都沒有日幣單價時，合計留白（不要顯示 0）
const jpyTotalOf = (block: Series) => block.jpyTotal === 0 && block.missingJpy ? null : block.jpyTotal;
const itemName = (row: Row) => row.spec ? `${row.productName}－${row.spec}` : row.productName;

function deadlineText(value: string | null) {
  if (!value) return "未設定";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
}

function today() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return parts.replaceAll("-", "");
}

/** 聊天提到的系列名稱：完全符合優先，其次互相包含（去掉「系列」再比）。 */
export function matchSeries(options: SeriesOption[], hint: string) {
  const clean = (text: string) => text.replace(/系列|\s/g, "").toLowerCase();
  const wanted = clean(hint);
  if (!wanted) return [];
  const exact = options.filter((option) => clean(option.name) === wanted);
  if (exact.length) return exact.map((option) => option.id);
  return options.filter((option) => {
    const name = clean(option.name);
    return name && (name.includes(wanted) || wanted.includes(name));
  }).map((option) => option.id);
}

/** 「幫我統整 OO 系列的訂單」→「OO 系列」；「統整訂單」→ ""；不是統整訂單的話 → null。 */
export function summaryRequest(text: string): string | null {
  const line = text.trim();
  if (line.length > 80 || line.includes("\n")) return null;
  if (!/統整|彙整|整理|匯總|彙總/.test(line) || !/訂單|訂購|叫貨/.test(line)) return null;
  if (!/(統整|彙整|匯總|彙總)/.test(line) && !/預購/.test(line)) return null;
  // 只取「第一個統整字眼」和「訂單」中間那段（系列名稱本身可能也有「統整」「整理」）
  const middle = line.match(/(?:統整|彙整|整理|匯總|彙總)(?:一下)?([\s\S]*?)(?:的)?\s*(?:預購)?\s*(?:的)?(?:訂單|訂購|叫貨)/)?.[1] ?? "";
  const hint = middle.replace(/[，。！？!?、：:「」『』]/g, " ").replace(/^\s*(一下|的)\s*|\s*的\s*$/g, "").replace(/\s+/g, " ").trim();
  return hint;
}

function copyText(series: Series[]) {
  const lines = [["系列", "品名－規格", "數量", "日幣單價", "日幣小計", "台幣售價"].join("\t")];
  for (const block of series) {
    for (const row of block.rows) {
      lines.push([block.name, itemName(row), row.quantity, row.jpy ?? "", row.jpySubtotal ?? "", row.twd ?? ""].join("\t"));
    }
    lines.push([block.name, "合計", block.quantity, "", jpyTotalOf(block) ?? "", ""].join("\t"));
  }
  return lines.join("\n");
}

function workbook(series: Series[]): Sheet[] {
  const overview: Cell[][] = [["系列", "收單時間", "訂單數", "總件數", "日幣合計", "缺日幣單價"]];
  for (const block of series) overview.push([block.name, deadlineText(block.deadline), block.orderCount, block.quantity, jpyTotalOf(block), block.missingJpy || ""]);
  const sheets: Sheet[] = [{ name: "總表", rows: overview, widths: [36, 18, 8, 8, 12, 10] }];
  for (const block of series) {
    const rows: Cell[][] = [["品名－規格", "數量", "已付", "未付", "日幣單價", "日幣小計", "台幣售價"]];
    for (const row of block.rows) rows.push([itemName(row), row.quantity, row.paid, row.unpaid, row.jpy, row.jpySubtotal, row.twd]);
    rows.push(["合計", block.quantity, block.rows.reduce((s, r) => s + r.paid, 0), block.rows.reduce((s, r) => s + r.unpaid, 0), null, jpyTotalOf(block), null]);
    sheets.push({ name: block.name, rows, widths: [48, 8, 8, 8, 10, 12, 10] });
  }
  const buyers: Cell[][] = [["系列", "品名－規格", "訂購人", "數量", "付款狀態", "訂單編號"]];
  for (const block of series) for (const row of block.rows) for (const buyer of row.buyers) {
    buyers.push([block.name, itemName(row), buyer.name, buyer.quantity, buyer.paid ? "已付" : "未付", buyer.orderNo]);
  }
  sheets.push({ name: "訂購人明細", rows: buyers, widths: [30, 44, 18, 8, 10, 22] });
  return sheets;
}

function fileName(series: Series[]) {
  const names = series.map((block) => block.name).join("、").replace(/[\\/:*?"<>|]/g, " ").slice(0, 60).trim() || "系列";
  return `預購訂單統整_${series.length > 3 ? `${series[0].name.slice(0, 30)}等${series.length}個系列` : names}_${today()}.xlsx`;
}

const OrdersSummary = forwardRef<OrdersSummaryHandle>(function OrdersSummary(_props, ref) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"pick" | "result">("pick");
  const [options, setOptions] = useState<SeriesOption[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [hint, setHint] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [result, setResult] = useState<{ series: Series[]; paidFallback: boolean } | null>(null);
  const [expanded, setExpanded] = useState<string[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (open && element && !element.open) element.showModal();
  }, [open]);

  async function loadOptions(nextHint: string | null) {
    setBusy("讀取預購系列…");
    setError("");
    try {
      const response = await fetch(API, { cache: "no-store" });
      const data = await response.json().catch(() => null) as { ok?: boolean; series?: SeriesOption[]; error?: string } | null;
      if (!response.ok || !data?.ok || !data.series) throw new Error(data?.error || "預購系列讀不到。");
      setOptions(data.series);
      if (nextHint) {
        const ids = matchSeries(data.series, nextHint);
        setPicked(ids);
        setNotice(ids.length ? `已幫你勾「${nextHint}」相符的 ${ids.length} 個系列，確認後按「統整」。` : `找不到「${nextHint}」，請自己勾系列。`);
        if (!ids.length) setSearch(nextHint.replace(/系列/g, "").trim());
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "預購系列讀不到。");
    } finally {
      setBusy("");
    }
  }

  function openWith(nextHint?: string) {
    const wanted = nextHint?.trim() || null;
    setOpen(true);
    setView("pick");
    setNotice("");
    setError("");
    setHint(wanted);
    if (wanted) setSearch("");
    void loadOptions(wanted);
  }
  useImperativeHandle(ref, () => ({ open: openWith }));

  async function summarize() {
    if (!picked.length || busy) return;
    setBusy("統整中…");
    setError("");
    setNotice("");
    try {
      const response = await fetch(API, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ seriesIds: picked }),
      });
      const data = await response.json().catch(() => null) as { ok?: boolean; series?: Series[]; paidFallback?: boolean; error?: string } | null;
      if (!response.ok || !data?.ok || !data.series) throw new Error(data?.error || "訂單統整讀不到。");
      setResult({ series: data.series, paidFallback: Boolean(data.paidFallback) });
      setExpanded([]);
      setView("result");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "訂單統整讀不到。");
    } finally {
      setBusy("");
    }
  }

  async function copy() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(copyText(result.series));
      setNotice("已複製，可以直接貼到 Excel 或 LINE。");
    } catch {
      setNotice("複製失敗，請改用「下載 Excel」。");
    }
  }

  function download() {
    if (!result) return;
    const url = URL.createObjectURL(buildXlsx(workbook(result.series)));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName(result.series);
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  const toggle = (id: string) => setPicked((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  const toggleRow = (key: string) => setExpanded((current) => current.includes(key) ? current.filter((value) => value !== key) : [...current, key]);
  const keyword = search.trim().toLowerCase();
  const shown = (options ?? []).filter((option) => !keyword || option.name.toLowerCase().includes(keyword));
  const totalQty = result?.series.reduce((sum, block) => sum + block.quantity, 0) ?? 0;

  return (
    <>
      <section className="office-line" aria-label="訂單統整">
        <div className="office-line-row">
          <strong>訂單統整</strong>
          <span className="office-line-text" title="按預購系列統整 LINE 預購訂單（只讀，不經過 AI）">LINE 預購按系列加總</span>
          <span className="office-line-actions">
            <button type="button" className="office-line-button" onClick={() => openWith()}>打開</button>
          </span>
        </div>
      </section>

      {open && (
        <dialog ref={dialog} className="office-publish-dialog office-fill-dialog office-summary-dialog" aria-labelledby="office-summary-title" onClose={() => setOpen(false)}>
          <header className="office-publish-head">
            <div>
              <h2 id="office-summary-title">📦 預購訂單統整</h2>
              <small>{view === "result" && result ? `${result.series.length} 個系列｜共 ${totalQty} 件` : "先勾要統整的預購系列"}</small>
            </div>
            <button type="button" className="office-icon-button" aria-label="關閉訂單統整" onClick={() => dialog.current?.close()}>✕</button>
          </header>

          {view === "pick" && (
            <div className="office-summary-pick">
              <div className="office-matcha-actions office-summary-tools">
                <input type="search" className="office-summary-search" placeholder="搜尋系列名稱" aria-label="搜尋系列名稱" value={search} onChange={(event) => setSearch(event.target.value)} />
                <span className="office-summary-count">已勾 {picked.length} 個</span>
                {!!picked.length && <button type="button" className="office-line-button is-quiet" onClick={() => setPicked([])}>全部取消</button>}
                <button type="button" className="office-line-button" disabled={!picked.length || Boolean(busy)} onClick={() => void summarize()}>統整</button>
              </div>
              {hint && notice && <p className="office-matcha-note" role="status">{notice}</p>}
              {busy && <p className="office-matcha-note" role="status">{busy}</p>}
              {error && <p className="office-matcha-note is-warn" role="alert">{error}</p>}
              {options && !shown.length && <p className="office-matcha-meta">沒有符合的系列。</p>}
              <ul className="office-summary-options">
                {shown.map((option) => (
                  <li key={option.id}>
                    <label className={picked.includes(option.id) ? "is-picked" : ""}>
                      <input type="checkbox" checked={picked.includes(option.id)} onChange={() => toggle(option.id)} />
                      <span className="office-summary-option-name">{option.name}</span>
                      <span className={`office-summary-tag${option.open ? " is-open" : ""}`}>{option.open ? "收單中" : option.isActive ? "已截止" : "未上架"}</span>
                      <small>收單 {deadlineText(option.deadline)}</small>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {view === "result" && result && (
            <div className="office-summary-result">
              <div className="office-matcha-actions office-summary-tools">
                <button type="button" className="office-line-button is-quiet" onClick={() => { setView("pick"); setNotice(""); }}>← 重選系列</button>
                <button type="button" className="office-line-button is-quiet" disabled={Boolean(busy)} onClick={() => void summarize()}>重新整理</button>
                <span className="office-summary-spacer" />
                <button type="button" className="office-line-button is-quiet" onClick={() => void copy()}>複製</button>
                <button type="button" className="office-line-button" onClick={download}>下載 Excel</button>
              </div>
              {notice && <p className="office-matcha-note is-ok" role="status">{notice}</p>}
              {busy && <p className="office-matcha-note" role="status">{busy}</p>}
              {error && <p className="office-matcha-note is-warn" role="alert">{error}</p>}
              {result.paidFallback && <p className="office-matcha-note is-warn">這個資料庫還沒有匯款核對狀態，已付先用「有付款金額」判斷。</p>}
              {result.series.map((block) => (
                <section key={block.id} className="office-summary-block" aria-label={block.name}>
                  <header>
                    <h3>{block.name}</h3>
                    <span>收單 {deadlineText(block.deadline)}</span>
                    <span>{block.orderCount} 筆訂單</span>
                    <span>共 {block.quantity} 件</span>
                    {block.missingJpy > 0 && <span className="is-warn">{block.missingJpy} 項缺日幣單價</span>}
                  </header>
                  {!block.rows.length ? <p className="office-matcha-meta">這個系列目前沒有 LINE 預購訂單。</p> : (
                    <div className="office-summary-scroll">
                      <table className="office-summary-table">
                        <thead>
                          <tr><th>圖</th><th>品名－規格</th><th>數量</th><th>日幣單價</th><th>日幣小計</th><th>台幣售價</th></tr>
                        </thead>
                        <tbody>
                          {block.rows.map((row) => {
                            const rowKey = `${block.id}|${row.key}`;
                            const isOpen = expanded.includes(rowKey);
                            return (
                              <Fragment key={rowKey}>
                                <tr className={`office-summary-row${isOpen ? " is-open" : ""}`} onClick={() => toggleRow(rowKey)} aria-expanded={isOpen}>
                                  <td>{row.imageUrl ? <img src={row.imageUrl} alt="" loading="lazy" /> : <span className="office-summary-noimg" />}</td>
                                  <td className="office-summary-name"><span className="office-summary-arrow" aria-hidden="true">▸</span>{itemName(row)}</td>
                                  <td>共 {row.quantity}<small>已付 {row.paid}・未付 {row.unpaid}</small></td>
                                  <td className={row.jpy === null ? "is-missing" : ""}>{row.jpy === null ? "" : yen(row.jpy)}</td>
                                  <td className={row.jpySubtotal === null ? "is-missing" : ""}>{yen(row.jpySubtotal)}</td>
                                  <td>{ntd(row.twd)}</td>
                                </tr>
                                {isOpen && (
                                  <tr className="office-summary-buyers">
                                    <td colSpan={6}>
                                      <table>
                                        <thead><tr><th>訂購人</th><th>數量</th><th>付款</th><th>訂單編號</th></tr></thead>
                                        <tbody>
                                          {row.buyers.map((buyer, index) => (
                                            <tr key={`${buyer.orderNo}-${index}`}>
                                              <td>{buyer.name}</td><td>{buyer.quantity}</td>
                                              <td><span className={`office-summary-paid${buyer.paid ? " is-paid" : ""}`}>{buyer.paid ? "已付" : "未付"}</span></td>
                                              <td>{buyer.orderNo}</td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </td>
                                  </tr>
                                )}
                              </Fragment>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr><td /><td>合計</td><td>共 {block.quantity} 件</td><td /><td className={block.missingJpy ? "is-missing" : ""}>{yen(jpyTotalOf(block))}{block.missingJpy ? "（有缺價）" : ""}</td><td /></tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </section>
              ))}
            </div>
          )}
        </dialog>
      )}
    </>
  );
});

export default OrdersSummary;
