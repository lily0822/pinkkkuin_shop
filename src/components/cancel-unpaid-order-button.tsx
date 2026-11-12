"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

// 客人取消還沒付款的訂單。成功後重新整理頁面，顯示最新（已取消）的狀態。
export function CancelUnpaidOrderButton({
  orderNo,
  group,
  className = "",
  onCancelled,
}: {
  orderNo: string;
  group: string;
  className?: string;
  // 取消成功後的回呼（列表頁用來立刻更新畫面上的狀態）
  onCancelled?: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function cancelOrder() {
    if (busy) return;
    if (!window.confirm("確定要取消這筆訂單嗎？取消後商品庫存會釋出，如果你正在綠界付款頁面，請不要再付款。")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/orders/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNo, group }),
      });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "取消失敗，請稍後再試。");
      onCancelled?.();
      router.refresh();
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : "取消失敗，請稍後再試。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className={`inline-flex flex-col gap-1 ${className}`}>
      <button
        type="button"
        onClick={cancelOrder}
        disabled={busy}
        className="inline-flex items-center rounded-full border-2 border-gray-300 bg-white px-3 py-0.5 text-sm font-black text-penguin-gray hover:bg-gray-50 disabled:opacity-60"
      >
        {busy ? "取消中…" : "取消訂單"}
      </button>
      {error ? <span className="text-xs font-bold text-red-500">{error}</span> : null}
    </span>
  );
}
