"use client";

import { useEffect, useRef, useState } from "react";
import { batchAction } from "./office-batches-client";
import { Thumb } from "./office-thumb";
import type { RenameRow } from "@/lib/office/rename-products";

// 👓 糯糯「品名批次整理」確認視窗：每列＝縮圖｜原品名 → 新品名（可以手動改）｜勾選。
// 按「確認修改」才寫進批次單（伺服器）和上架表草稿（瀏覽器暫存）；取消什麼都不改。

export type RenameProposal = { batchId: string; batchNo: number; rows: RenameRow[] };

const formKey = (id: string) => `pinkkkuin_office_publish_form_v2_${id}`;

/** 字元層級的差異：哪些字被刪掉（原品名）、哪些字是新加的（新品名）。品名最多 200 字，LCS 很快。 */
export function diffParts(from: string, to: string) {
  const a = [...from];
  const b = [...to];
  const table: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const before: { text: string; changed: boolean }[] = [];
  const after: { text: string; changed: boolean }[] = [];
  const push = (list: typeof before, text: string, changed: boolean) => {
    const last = list.at(-1);
    if (last && last.changed === changed) last.text += text; else list.push({ text, changed });
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { push(before, a[i], false); push(after, b[j], false); i += 1; j += 1; }
    else if (j < b.length && (i >= a.length || table[i][j + 1] >= table[i + 1][j])) { push(after, b[j], true); j += 1; }
    else { push(before, a[i], true); i += 1; }
  }
  return { before, after };
}

/** 把新品名也寫進這張批次單的上架表草稿（有草稿才改，沒有草稿上架表會直接讀批次單的新品名）。 */
function patchDraft(batchId: string, names: Map<string, string>) {
  try {
    const saved = JSON.parse(localStorage.getItem(formKey(batchId)) || "null") as { items?: Record<string, { name?: string }> } | null;
    if (!saved?.items) return;
    for (const [productId, name] of names) if (saved.items[productId]) saved.items[productId] = { ...saved.items[productId], name };
    localStorage.setItem(formKey(batchId), JSON.stringify(saved));
  } catch { /* 草稿存不了就算了，批次單已經是新品名 */ }
}

export default function RenameDialog({ proposal, onClose, onDone }: {
  proposal: RenameProposal;
  onClose: () => void;
  onDone: (count: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [names, setNames] = useState(() => proposal.rows.map((row) => row.to));
  const [checked, setChecked] = useState(() => proposal.rows.map(() => true));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { dialog.current?.showModal(); }, []);

  const picked = proposal.rows.flatMap((row, index) => checked[index] ? [{ row, name: names[index].trim() }] : []);
  const blank = picked.some((item) => !item.name);

  async function confirm() {
    if (busy || !picked.length || blank) return;
    setBusy(true);
    setError("");
    try {
      await batchAction({ action: "rename-products", id: proposal.batchId, renames: picked.map((item) => ({ productId: item.row.productId, name: item.name })) });
      patchDraft(proposal.batchId, new Map(picked.map((item) => [item.row.productId, item.name])));
      onDone(picked.length);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "修改失敗，請稍後再試。");
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} className="office-rn" aria-label="品名整理" onClose={() => { if (!busy) onClose(); }}>
      <header className="office-rn-top">
        <h2>批次 #{proposal.batchNo} 品名整理（共 {proposal.rows.length} 件會變動）</h2>
        <small>沒變動的商品不會列出。新品名可以直接改；沒勾的不會動。</small>
      </header>
      <div className="office-rn-list">
        {proposal.rows.map((row, index) => {
          const { before, after } = diffParts(row.from, names[index]);
          return (
            <div key={row.productId} className={`office-rn-row${checked[index] ? "" : " is-off"}`}>
              <span className="office-rn-no">{row.no}</span>
              <span className="office-rn-thumb">{row.image ? <Thumb url={row.image} alt="" /> : null}</span>
              <p className="office-rn-from" title={row.from}>{before.map((part, at) => part.changed ? <del key={at}>{part.text}</del> : <span key={at}>{part.text}</span>)}</p>
              <span className="office-rn-arrow" aria-hidden="true">→</span>
              <div className="office-rn-to">
                <input value={names[index]} maxLength={200} aria-label={`第 ${row.no} 件新品名`} className={names[index].trim() ? "" : "is-missing"}
                  onChange={(event) => setNames((current) => current.map((value, at) => at === index ? event.target.value : value))} />
                <p aria-hidden="true">{after.map((part, at) => part.changed ? <ins key={at}>{part.text}</ins> : <span key={at}>{part.text}</span>)}</p>
              </div>
              <input type="checkbox" className="office-rn-check" checked={checked[index]} aria-label={`第 ${row.no} 件要修改`}
                onChange={(event) => setChecked((current) => current.map((value, at) => at === index ? event.target.checked : value))} />
            </div>
          );
        })}
      </div>
      <footer className="office-rn-foot">
        {error && <p className="office-rn-error" role="alert">{error}</p>}
        {blank && <p className="office-rn-error">有勾選的新品名是空的，請填寫或取消勾選。</p>}
        <button type="button" onClick={() => dialog.current?.close()} disabled={busy}>取消</button>
        <button type="button" className="is-primary" onClick={() => void confirm()} disabled={busy || !picked.length || blank}>
          {busy ? "修改中…" : `確認修改（${picked.length} 件）`}
        </button>
      </footer>
    </dialog>
  );
}
