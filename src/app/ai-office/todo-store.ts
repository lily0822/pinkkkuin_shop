"use client";

import { useSyncExternalStore } from "react";

// 白板待辦：白板和企鵝聊天共用同一份（企鵝提議新增／完成，她按確認後寫進這裡）。
// 目前存在這台電腦的瀏覽器（localStorage），之後再搬資料庫。

export type TodoPriority = "urgent" | "important" | "normal" | "later";
export type TodoOwner = "strawberry" | "glasses" | "matcha" | "me" | "";

export type Todo = {
  id: string;
  title: string;
  note: string;
  due: string;
  done: boolean;
  priority?: TodoPriority;
  owner?: TodoOwner;
};

export const PRIORITY_LABELS: Record<TodoPriority, string> = {
  urgent: "🔴 緊急", important: "🟠 重要", normal: "🔵 一般", later: "⚪ 有空再做",
};
export const OWNER_LABELS: Record<Exclude<TodoOwner, "">, string> = {
  strawberry: "莓莓", glasses: "糯糯", matcha: "箱箱", me: "我自己",
};
const ORDER: Record<TodoPriority, number> = { urgent: 0, important: 1, normal: 2, later: 3 };

const storageKey = "pinkkkuin_ai_office_todos_v1";

type Store = { items: Todo[]; ready: boolean; problem: boolean };
let store: Store = { items: [], ready: false, problem: false };
const listeners = new Set<() => void>();
const serverSnapshot: Store = { items: [], ready: false, problem: false };

function isTodo(value: unknown): value is Todo {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<Todo>;
  return typeof item.id === "string" && typeof item.title === "string"
    && typeof item.note === "string" && typeof item.due === "string"
    && typeof item.done === "boolean";
}

function emit(next: Partial<Store>) {
  store = { ...store, ...next };
  listeners.forEach((listener) => listener());
}

function load() {
  if (store.ready || store.problem || typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(storageKey);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed) || !parsed.every(isTodo)) throw new Error("Invalid todo data");
    store = { items: parsed, ready: true, problem: false };
  } catch {
    store = { ...store, problem: true };
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useTodos() {
  return useSyncExternalStore(subscribe, () => { load(); return store; }, () => serverSnapshot);
}

export function todosSnapshot() {
  load();
  return store.items;
}

function save(items: Todo[]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(items));
    emit({ items, problem: false });
    return true;
  } catch {
    emit({ items, problem: true });
    return false;
  }
}

function newId() {
  // getRandomValues 在區網的 http 預覽也能用
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function addTodo(input: Omit<Todo, "id" | "done">) {
  load();
  return save([{ id: newId(), done: false, ...input }, ...store.items]);
}

export function updateTodo(item: Todo) {
  load();
  return save(store.items.map((current) => current.id === item.id ? item : current));
}

export function completeTodo(id: string) {
  load();
  const found = store.items.find((item) => item.id === id);
  return found ? save(store.items.map((item) => item.id === id ? { ...item, done: true } : item)) : false;
}

/** 白板排序：緊急程度 → 截止日（越早越前面，沒日期的放後面）。 */
export function sortTodos(items: Todo[]) {
  return [...items].sort((a, b) => ORDER[a.priority ?? "normal"] - ORDER[b.priority ?? "normal"]
    || (a.due || "9999").localeCompare(b.due || "9999"));
}

/** 給 AI 看的白板（只有文字欄位）。 */
export function todosForAi() {
  return todosSnapshot().slice(0, 60).map(({ id, title, note, due, done, priority, owner }) => ({
    id, title, note: note.slice(0, 200), due, done,
    priority: priority ?? "normal", owner: owner ? OWNER_LABELS[owner] : "",
  }));
}
