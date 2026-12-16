"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

type Todo = {
  id: string;
  title: string;
  note: string;
  due: string;
  done: boolean;
};

const storageKey = "pinkkkuin_ai_office_todos_v1";

function isTodo(value: unknown): value is Todo {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<Todo>;
  return typeof item.id === "string" && typeof item.title === "string"
    && typeof item.note === "string" && typeof item.due === "string"
    && typeof item.done === "boolean";
}

function TodoRow({ item, onChange }: { item: Todo; onChange: (item: Todo) => void }) {
  const [editing, setEditing] = useState(false);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const title = String(data.get("title")).trim();
    if (!title) return;
    onChange({ ...item, title, note: String(data.get("note")).trim(), due: String(data.get("due")) });
    setEditing(false);
  }

  if (editing) {
    return (
      <li className="office-todo-row">
        <form className="office-todo-editor" onSubmit={save}>
          <label>事項<input name="title" defaultValue={item.title} required maxLength={120} /></label>
          <label>備註<textarea name="note" defaultValue={item.note} maxLength={1000} rows={2} /></label>
          <label>截止日<input type="date" name="due" defaultValue={item.due} /></label>
          <div className="office-todo-actions">
            <button type="button" onClick={() => setEditing(false)}>取消</button>
            <button type="submit">儲存</button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="office-todo-row office-todo-item">
      <input
        type="checkbox"
        checked={item.done}
        aria-label={`${item.done ? "恢復待辦" : "標為完成"}：${item.title}`}
        onChange={(event) => onChange({ ...item, done: event.target.checked })}
      />
      <div>
        <strong>{item.title}</strong>
        {item.due && <time dateTime={item.due}>截止 {item.due}</time>}
        {item.note && <p>{item.note}</p>}
      </div>
      <button type="button" onClick={() => setEditing(true)} aria-label={`編輯：${item.title}`}>編輯</button>
    </li>
  );
}

export default function TodoBoard() {
  const [items, setItems] = useState<Todo[]>([]);
  const [ready, setReady] = useState(false);
  const [storageProblem, setStorageProblem] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const unfinished = items.filter((item) => !item.done);
  const completed = items.filter((item) => item.done);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed) || !parsed.every(isTodo)) throw new Error("Invalid todo data");
        setItems(parsed);
      }
      setReady(true);
    } catch {
      setStorageProblem(true);
    }
  }, []);

  function saveItems(next: Todo[]) {
    setItems(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setStorageProblem(false);
    } catch {
      setStorageProblem(true);
    }
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready) return;
    const form = event.currentTarget;
    const title = String(new FormData(form).get("new-task")).trim();
    if (!title) return;
    // getRandomValues also works on the plain HTTP address used for LAN previews.
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, "0")).join("");
    saveItems([{ id, title, note: "", due: "", done: false }, ...items]);
    form.reset();
  }

  function update(item: Todo) {
    saveItems(items.map((current) => current.id === item.id ? item : current));
  }

  return (
    <>
      <button
        type="button"
        className="office-wall-board"
        aria-label={`待辦白板，${unfinished.length} 件未完成`}
        aria-haspopup="dialog"
        onClick={() => dialogRef.current?.showModal()}
      >
        <span className="office-wall-count" aria-hidden="true">{unfinished.length}</span>
      </button>
      <dialog className="office-todo-dialog" ref={dialogRef} aria-labelledby="office-todo-title">
        <header>
          <div><h2 id="office-todo-title">待辦白板</h2><p>{unfinished.length} 件未完成</p></div>
          <button type="button" onClick={() => dialogRef.current?.close()} aria-label="關閉白板">✕</button>
        </header>
        <form className="office-todo-add" onSubmit={add}>
          <input name="new-task" aria-label="新增事項" placeholder="新增待辦事項…" required maxLength={120} disabled={!ready} />
          <button type="submit" disabled={!ready}>新增</button>
        </form>
        {storageProblem && <p role="status">瀏覽器無法讀取或儲存待辦，請確認網站儲存空間設定。</p>}
        {unfinished.length > 0
          ? <ul aria-label="未完成事項">{unfinished.map((item) => <TodoRow key={item.id} item={item} onChange={update} />)}</ul>
          : <p className="office-todo-empty">目前沒有未完成事項。</p>}
        <details>
          <summary>已完成（{completed.length}）</summary>
          <ul aria-label="已完成事項">{completed.map((item) => <TodoRow key={item.id} item={item} onChange={update} />)}</ul>
        </details>
      </dialog>
    </>
  );
}
