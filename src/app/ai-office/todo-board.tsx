"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  addTodo, OWNER_LABELS, PRIORITY_LABELS, sortTodos, updateTodo, useTodos,
  type Todo, type TodoOwner, type TodoPriority,
} from "./todo-store";

function todayText() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function PriorityOwnerFields({ item }: { item?: Todo }) {
  return (
    <>
      <label>緊急程度<select name="priority" defaultValue={item?.priority ?? "normal"}>
        {(Object.keys(PRIORITY_LABELS) as TodoPriority[]).map((key) => <option key={key} value={key}>{PRIORITY_LABELS[key]}</option>)}
      </select></label>
      <label>負責<select name="owner" defaultValue={item?.owner ?? ""}>
        <option value="">（不指定）</option>
        {(Object.keys(OWNER_LABELS) as Exclude<TodoOwner, "">[]).map((key) => <option key={key} value={key}>{OWNER_LABELS[key]}</option>)}
      </select></label>
    </>
  );
}

function TodoRow({ item, today }: { item: Todo; today: string }) {
  const [editing, setEditing] = useState(false);
  const overdue = !item.done && item.due && item.due < today;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const title = String(data.get("title")).trim();
    if (!title) return;
    updateTodo({
      ...item, title, note: String(data.get("note")).trim(), due: String(data.get("due")),
      priority: String(data.get("priority")) as TodoPriority, owner: String(data.get("owner")) as TodoOwner,
    });
    setEditing(false);
  }

  if (editing) {
    return (
      <li className="office-todo-row">
        <form className="office-todo-editor" onSubmit={save}>
          <label>事項<input name="title" defaultValue={item.title} required maxLength={120} /></label>
          <label>備註<textarea name="note" defaultValue={item.note} maxLength={1000} rows={2} /></label>
          <label>截止日<input type="date" name="due" defaultValue={item.due} /></label>
          <PriorityOwnerFields item={item} />
          <div className="office-todo-actions">
            <button type="button" onClick={() => setEditing(false)}>取消</button>
            <button type="submit">儲存</button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className={`office-todo-row office-todo-item${overdue ? " is-overdue" : ""}`}>
      <input
        type="checkbox"
        checked={item.done}
        aria-label={`${item.done ? "恢復待辦" : "標為完成"}：${item.title}`}
        onChange={(event) => updateTodo({ ...item, done: event.target.checked })}
      />
      <div>
        <strong>{PRIORITY_LABELS[item.priority ?? "normal"].slice(0, 2)} {item.title}</strong>
        <span className="office-todo-meta">
          {item.due && <time dateTime={item.due}>{overdue ? "已過期 " : "截止 "}{item.due}</time>}
          {item.owner && <span>負責：{OWNER_LABELS[item.owner]}</span>}
        </span>
        {item.note && <p>{item.note}</p>}
      </div>
      <button type="button" onClick={() => setEditing(true)} aria-label={`編輯：${item.title}`}>編輯</button>
    </li>
  );
}

export default function TodoBoard() {
  const { items, ready, problem } = useTodos();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [today, setToday] = useState("");
  const unfinished = sortTodos(items.filter((item) => !item.done));
  const completed = items.filter((item) => item.done);

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const title = String(data.get("new-task")).trim();
    if (!title) return;
    addTodo({ title, note: "", due: "", priority: String(data.get("priority") || "normal") as TodoPriority, owner: "" });
    form.reset();
  }

  return (
    <>
      <button
        type="button"
        className="office-wall-board"
        aria-label={`待辦白板，${unfinished.length} 件未完成`}
        aria-haspopup="dialog"
        onClick={() => { setToday(todayText()); dialogRef.current?.showModal(); }}
      >
        <span className="office-wall-count" aria-hidden="true">{unfinished.length}</span>
      </button>
      <dialog className="office-todo-dialog" ref={dialogRef} aria-labelledby="office-todo-title">
        <header>
          <div><h2 id="office-todo-title">待辦白板</h2><p>{unfinished.length} 件未完成</p></div>
          <button type="button" onClick={() => dialogRef.current?.close()} aria-label="關閉白板">✕</button>
        </header>
        <form className="office-todo-add" onSubmit={add}>
          <select name="priority" aria-label="緊急程度" defaultValue="normal" disabled={!ready}>
            {(Object.keys(PRIORITY_LABELS) as TodoPriority[]).map((key) => <option key={key} value={key}>{PRIORITY_LABELS[key]}</option>)}
          </select>
          <input name="new-task" aria-label="新增事項" placeholder="新增待辦事項…" required maxLength={120} disabled={!ready} />
          <button type="submit" disabled={!ready}>新增</button>
        </form>
        {problem && <p role="status">瀏覽器無法讀取或儲存待辦，請確認網站儲存空間設定。</p>}
        {unfinished.length > 0
          ? <ul aria-label="未完成事項">{unfinished.map((item) => <TodoRow key={item.id} item={item} today={today} />)}</ul>
          : <p className="office-todo-empty">目前沒有未完成事項。</p>}
        <details>
          <summary>已完成（{completed.length}）</summary>
          <ul aria-label="已完成事項">{completed.map((item) => <TodoRow key={item.id} item={item} today={today} />)}</ul>
        </details>
      </dialog>
    </>
  );
}
