"use client";

import { useSyncExternalStore } from "react";

// 📦 箱箱「確認表裡還沒送出的包裹」摘要（只在這台電腦，給工作框的「等待中」用）。
// 填集運單的工作紀錄現在存在 office_jobs（伺服器做，見 office-jobs-client.ts）。

// 確認表裡還沒送出的包裹（訂單編號或來源、包裹數、件數）
export type PendingTable = { title: string; parcels: number; items: number; at: number } | null;

let pending: PendingTable = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useFillPending() {
  return useSyncExternalStore(subscribe, () => pending, () => null);
}

export function setPendingTable(next: PendingTable) {
  if (pending?.title === next?.title && pending?.parcels === next?.parcels && pending?.items === next?.items) return;
  pending = next;
  listeners.forEach((listener) => listener());
}
