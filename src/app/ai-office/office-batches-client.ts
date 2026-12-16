"use client";

import { useSyncExternalStore } from "react";
import type { OfficeBatch } from "./office-batch-types";

// 莓莓、糯糯兩個面板共用同一份批次單清單：只開一個輪詢（每 15 秒，
// 分頁在背景時暫停），任一邊操作完成就直接更新，另一邊馬上看得到。
// 換電腦或另一個分頁做的變更，靠輪詢在 15 秒內同步。

export const batchesEndpoint = "/api/ai-office/batches";

type Store = { batches: OfficeBatch[]; loaded: boolean; error: string; authRequired: boolean };
let store: Store = { batches: [], loaded: false, error: "", authRequired: false };
const listeners = new Set<() => void>();
let timer: number | undefined;
let inflight: Promise<void> | null = null;

function emit(next: Partial<Store>) {
  store = { ...store, ...next };
  listeners.forEach((listener) => listener());
}

export class BatchRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function refreshBatches() {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const response = await fetch(batchesEndpoint, { cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (response.status === 401) emit({ loaded: true, authRequired: true, error: result.error || "請重新登入後台帳號。" });
      else if (!response.ok || !result.ok) emit({ loaded: true, error: result.error || "批次單暫時讀不到。" });
      else emit({ loaded: true, error: "", authRequired: false, batches: result.batches });
    } catch {
      emit({ loaded: true, error: "網路連線中斷，批次單暫時讀不到。" });
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export function upsertBatch(batch: OfficeBatch) {
  const exists = store.batches.some((item) => item.id === batch.id);
  emit({ batches: exists ? store.batches.map((item) => item.id === batch.id ? batch : item) : [batch, ...store.batches] });
}

export function removeBatch(id: string) {
  emit({ batches: store.batches.filter((item) => item.id !== id) });
}

export async function batchAction<T = { batch: OfficeBatch }>(body: Record<string, unknown>): Promise<T> {
  const response = await fetch(batchesEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) {
    if (response.status === 401) emit({ authRequired: true });
    throw new BatchRequestError(result.error || "操作失敗，請稍後再試。", response.status);
  }
  if (result.batch) upsertBatch(result.batch);
  return result as T;
}

function onVisibility() {
  if (document.visibilityState === "visible") void refreshBatches();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    void refreshBatches();
    timer = window.setInterval(() => { if (document.visibilityState === "visible") void refreshBatches(); }, 15_000);
    document.addEventListener("visibilitychange", onVisibility);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    }
  };
}

const serverSnapshot: Store = { batches: [], loaded: false, error: "", authRequired: false };

export function useOfficeBatches() {
  return useSyncExternalStore(subscribe, () => store, () => serverSnapshot);
}

// 外部圖片先直接顯示（不帶 referrer），讀不到再改走辦公室的圖片代理。
export function proxiedImage(url: string) {
  return `/api/backend/products/url-import?image=${encodeURIComponent(url)}`;
}
