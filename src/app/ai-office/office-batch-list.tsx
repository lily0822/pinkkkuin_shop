"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { batchAction, removeBatch } from "./office-batches-client";
import { batchLabel, type OfficeBatch } from "./office-batch-types";

// 莓莓、糯糯共用的批次單清單：只列還沒處理完的（最多 3 張，其他收進「查看全部」），
// 已完成的收進「已完成（N）」；平常收合成一行（跟箱箱的「好購運」「集運單」同一款），
// 對話區才不會被擠掉。要處理的提醒（children）收合時也看得到。
// 每張旁邊有統一樣式的垃圾桶（淺紅底），上架中的不能刪。

const PREVIEW = 3;
const collapsedKey = (station: string) => `pinkkkuin_office_batchlist_collapsed_${station}`;
const listeners = new Set<() => void>();

function readCollapsed(station: string) {
  // 預設收合；使用者展開過就記住
  try { return localStorage.getItem(collapsedKey(station)) !== "0"; } catch { return true; }
}
function writeCollapsed(station: string, collapsed: boolean) {
  try { localStorage.setItem(collapsedKey(station), collapsed ? "1" : "0"); } catch { /* 存不了就算了 */ }
  listeners.forEach((listener) => listener());
}
function useCollapsed(station: string) {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, () => readCollapsed(station), () => true);
}

/** 打開（展開、捲到）清單裡的某一張批次單：工作框或工位徽章點進來時用。 */
export function revealBatch(id: string) {
  // 等面板顯示出來再找
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const element = document.querySelector<HTMLElement>(`[data-batch-id="${CSS.escape(id)}"]`);
    if (!element) return;
    for (let node = element.parentElement; node; node = node.parentElement) {
      if (node instanceof HTMLDetailsElement) node.open = true;
    }
    element.querySelector("details")?.setAttribute("open", "");
    element.scrollIntoView({ block: "nearest" });
    element.classList.remove("is-flash");
    void element.offsetWidth;
    element.classList.add("is-flash");
  }));
}

/** 刪除批次單（先確認）。只刪批次單本身，已上架到後台的商品不會被刪。刪了回傳 true。 */
export async function deleteOfficeBatch(batch: OfficeBatch) {
  if (batch.status === "publishing") return false;
  const label = batchLabel(batch);
  if (!window.confirm(`確定刪除${label}？\n只會刪除這張批次單；已經上架到後台的商品不會被刪除。`)) return false;
  await batchAction({ action: "discard", id: batch.id });
  removeBatch(batch.id);
  return true;
}

export function TrashIcon() {
  return (
    <svg className="office-isvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6" /><path d="M14 11v6" />
    </svg>
  );
}

export default function OfficeBatchList({ station, className, label, pending, done, renderItem, onDeleted, empty, status, children }: {
  station: string;
  className: string;
  label: string;
  pending: OfficeBatch[];
  done: OfficeBatch[];
  renderItem: (batch: OfficeBatch) => ReactNode;
  onDeleted?: (batch: OfficeBatch) => void;
  empty: string;
  // 收合那一行右邊的狀態，例如「採集中 #12 1/3」
  status?: ReactNode;
  children?: ReactNode;
}) {
  const collapsed = useCollapsed(station);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState("");

  async function remove(batch: OfficeBatch) {
    setError("");
    setDeleting(batch.id);
    try {
      if (await deleteOfficeBatch(batch)) onDeleted?.(batch);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "刪除失敗，請再試一次。");
    } finally {
      setDeleting("");
    }
  }

  const item = (batch: OfficeBatch) => {
    const publishing = batch.status === "publishing";
    return (
      <li key={batch.id} className="office-batch-item" data-batch-id={batch.id}>
        <div className="office-batch-main">{renderItem(batch)}</div>
        <button type="button" className="office-trash" disabled={publishing || deleting === batch.id}
          aria-label={`刪除${batchLabel(batch)}`} title={publishing ? "上架中的批次單不能刪" : `刪除${batchLabel(batch)}（已上架的商品不會被刪）`}
          onClick={() => void remove(batch)}>
          <TrashIcon />
        </button>
      </li>
    );
  };

  return (
    <section className={`${className} office-batches office-line`} aria-label={label}>
      <details open={!collapsed} onToggle={(event) => {
        const open = event.currentTarget.open;
        if (open === collapsed) writeCollapsed(station, !open);
      }}>
        <summary className="office-line-row office-batches-head">
          <strong>批次單</strong>
          <span className="office-line-text">{status || (pending.length ? `待處理 ${pending.length} 張` : "目前沒有")}</span>
          <span className="office-line-actions"><span className="office-line-button is-quiet office-batches-toggle">{collapsed ? "展開" : "收起"}<span className="office-batches-arrow" aria-hidden="true">▸</span></span></span>
        </summary>
        {error && <p className="office-import-warning" role="alert">{error}</p>}
        {!pending.length && <p className="office-queue-empty">{empty}</p>}
        {pending.length > 0 && <ul className="office-batch-items">{pending.slice(0, PREVIEW).map(item)}</ul>}
        {pending.length > PREVIEW && (
          <details className="office-batches-more">
            <summary>查看全部（{pending.length}）</summary>
            <ul className="office-batch-items">{pending.slice(PREVIEW).map(item)}</ul>
          </details>
        )}
        {done.length > 0 && (
          <details className="office-batches-more">
            <summary>已完成（{done.length}）</summary>
            <ul className="office-batch-items">{done.map(item)}</ul>
          </details>
        )}
      </details>
      {children}
    </section>
  );
}
