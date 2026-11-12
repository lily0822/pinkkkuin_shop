"use client";

import { useState } from "react";
import { ChevronDown, PackageSearch } from "lucide-react";
import { CancelUnpaidOrderButton } from "@/components/cancel-unpaid-order-button";

export type MemberOrderItem = {
  id: string;
  productName: string;
  variantSpec: string;
  productType: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
};

export type MemberOrder = {
  id: string;
  orderNo: string;
  productType: string;
  createdAt: string;
  subtotal?: number;
  shippingFee?: number;
  discountAmount?: number;
  total: number;
  status: string;
  paymentStatus: string;
  shippingStatus: string;
  // 線上付款（信用卡／ATM）才有：用來顯示「前往付款」連結
  paymentMethod?: string;
  checkoutGroupId?: string;
  // ATM 已取得虛擬帳號（已取號的單不開放客人自己取消）
  atmAccountIssued?: boolean;
  items?: MemberOrderItem[];
};

// 這個分頁的底色——狀態膠囊跟類型徽章統一用這個底色＋黑字，不是原本
// 依狀態語意上色（成功綠/處理中藍/取消紅）那套，三個分頁（現貨/預購/
// 連線下單）靠底色本身分辨，不是靠徽章顏色。
export type OrderListTheme = {
  badgeBg: string;
};

type MemberOrderListProps = {
  orders: MemberOrder[];
  theme: OrderListTheme;
  emptyText: string;
};

const orderTypeLabel: Record<string, string> = {
  stock: "現貨",
  preorder: "預購",
};

const orderStatusLabel: Record<string, string> = {
  new: "新訂單",
  pending: "待處理",
  paid: "已付款",
  processing: "處理中",
  shipped: "已出貨",
  completed: "已完成",
  cancelled: "已取消",
};

const paymentStatusLabel: Record<string, string> = {
  pending: "待付款",
  paid: "已付款",
  failed: "付款失敗",
  refunded: "已退款",
};

const shippingStatusLabel: Record<string, string> = {
  pending: "待處理",
  preparing: "備貨中",
  shipped: "已出貨",
  completed: "已完成",
  cancelled: "已取消",
};

function money(value: number | undefined) {
  return `NT$${Math.round(Number(value || 0)).toLocaleString("zh-TW")}`;
}

function dateText(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || "-";
  return new Intl.DateTimeFormat("zh-TW", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

// 狀態標籤配色：已出貨／已完成＝綠色；等待中的狀態＝灰色；其他＝偏紅的粉色
const WAITING_LABELS = new Set(["待處理", "待付款", "新訂單"]);
const DONE_LABELS = new Set(["已出貨", "已完成"]);

function StatusBadge({ theme, label, status }: { theme: OrderListTheme; label: string; status?: boolean }) {
  const color = !status
    ? theme.badgeBg
    : DONE_LABELS.has(label)
      ? "bg-[#BFE6CB]"
      : WAITING_LABELS.has(label)
        ? "bg-gray-200"
        : "bg-[#FFB8C6]";
  return (
    <span className={`inline-flex w-fit rounded-full px-3 py-1 ${status ? "text-sm" : "text-xs"} font-black text-[#111] ${color}`}>
      {label || "-"}
    </span>
  );
}

export function MemberOrderList({ orders: initialOrders, theme, emptyText }: MemberOrderListProps) {
  const [orders, setOrders] = useState<MemberOrder[]>(initialOrders);
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [loadingId, setLoadingId] = useState("");
  const [error, setError] = useState("");

  async function toggleOrder(order: MemberOrder) {
    setError("");
    const next = new Set(openIds);
    if (next.has(order.id)) {
      next.delete(order.id);
      setOpenIds(next);
      return;
    }

    if (!order.items) {
      setLoadingId(order.id);
      try {
        const response = await fetch(`/api/member/orders/${encodeURIComponent(order.id)}`, { cache: "no-store" });
        const result = await response.json().catch(() => null) as { ok?: boolean; order?: MemberOrder; error?: string } | null;
        if (!response.ok || !result?.ok || !result.order) throw new Error(result?.error || "訂單明細讀取失敗。");
        setOrders((current) => current.map((item) => item.id === order.id ? { ...item, ...result.order } : item));
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "訂單明細讀取失敗。");
        setLoadingId("");
        return;
      } finally {
        setLoadingId("");
      }
    }

    next.add(order.id);
    setOpenIds(next);
  }

  return (
    <div>
      {error ? <p className="mb-4 rounded-2xl bg-red-50 px-4 py-3 text-sm font-bold text-red-600">{error}</p> : null}

      <div>
        {orders.length ? (
          orders.map((order) => {
            const isOpen = openIds.has(order.id);
            const items = order.items || [];
            return (
              <article key={order.id} className="border-b border-penguin-peach py-4 last:border-b-0">
                <button
                  type="button"
                  onClick={() => toggleOrder(order)}
                  className="flex w-full flex-col gap-3 text-left sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-black text-penguin-gray">{order.orderNo}</p>
                      <StatusBadge theme={theme} label={orderTypeLabel[order.productType] || order.productType} />
                    </div>
                    <p className="mt-1 text-xs font-bold text-gray-500">{dateText(order.createdAt)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-black text-penguin-gray">
                    {order.status === "cancelled" && order.paymentStatus !== "paid" ? (
                      <StatusBadge theme={theme} status label="已取消" />
                    ) : (
                      <>
                        {order.productType !== "stock" ? (
                          <StatusBadge theme={theme} status label={orderStatusLabel[order.status] || order.status} />
                        ) : null}
                        <StatusBadge theme={theme} status label={paymentStatusLabel[order.paymentStatus] || order.paymentStatus} />
                        <StatusBadge theme={theme} status label={shippingStatusLabel[order.shippingStatus] || order.shippingStatus} />
                      </>
                    )}
                    <span className="text-sm font-black text-penguin-pink-dark">{money(order.total)}</span>
                    {loadingId === order.id ? (
                      <span className="text-xs text-gray-400">讀取中</span>
                    ) : (
                      <ChevronDown
                        size={18}
                        className={`flex-shrink-0 text-gray-400 transition-transform ${isOpen ? "rotate-180 text-penguin-pink-dark" : ""}`}
                      />
                    )}
                  </div>
                </button>

                {order.paymentStatus === "pending" &&
                order.status !== "cancelled" &&
                order.checkoutGroupId &&
                (order.paymentMethod === "credit_card" || order.paymentMethod === "atm") ? (
                  <div className="mt-3 flex flex-wrap items-start gap-2">
                    <a
                      href={`/order-success?orderNos=${encodeURIComponent(order.orderNo)}&checkoutGroupId=${encodeURIComponent(order.checkoutGroupId)}`}
                      className="inline-flex h-9 items-center rounded-full bg-penguin-pink-dark px-4 text-xs font-black text-white"
                    >
                      {order.paymentMethod === "atm" ? "查看轉帳資訊／付款" : "前往付款"}
                    </a>
                    {!(order.paymentMethod === "atm" && order.atmAccountIssued) ? (
                      <CancelUnpaidOrderButton
                        orderNo={order.orderNo}
                        group={order.checkoutGroupId}
                        onCancelled={() =>
                          setOrders((current) =>
                            current.map((item) =>
                              item.id === order.id
                                ? { ...item, status: "cancelled", paymentStatus: "failed", shippingStatus: "cancelled" }
                                : item,
                            ),
                          )
                        }
                      />
                    ) : null}
                  </div>
                ) : null}

                {isOpen ? (
                  <div className="mt-4 border-t border-dashed border-penguin-peach pt-1">
                    {items.length ? (
                      items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center gap-3 border-b border-dashed border-penguin-peach py-3 last:border-b-0"
                        >
                          <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-[10px] border border-penguin-peach bg-penguin-peach-light">
                            <PackageSearch size={20} className="text-penguin-pink-dark" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-black text-penguin-gray">
                              {item.productName}
                              {item.variantSpec ? <span className="text-gray-500">（{item.variantSpec}）</span> : null}
                            </p>
                            <p className="mt-0.5 text-xs font-bold text-gray-500">
                              {(orderTypeLabel[item.productType] || item.productType || "商品")} · {money(item.unitPrice)} × {item.quantity}
                            </p>
                          </div>
                          <p className="flex-shrink-0 font-black text-penguin-pink-dark">{money(item.subtotal)}</p>
                        </div>
                      ))
                    ) : (
                      <p className="py-4 text-center text-sm font-bold text-gray-500">目前沒有商品明細。</p>
                    )}
                    <dl className="mt-3 grid gap-2 text-sm font-bold text-penguin-gray sm:ml-auto sm:max-w-xs">
                      <div className="flex justify-between"><dt>商品小計</dt><dd>{money(order.subtotal)}</dd></div>
                      <div className="flex justify-between"><dt>運費</dt><dd>{money(order.shippingFee)}</dd></div>
                      <div className="flex justify-between"><dt>優惠</dt><dd>-{money(order.discountAmount)}</dd></div>
                      <div className="flex justify-between border-t border-penguin-peach pt-2 text-base font-black text-penguin-pink-dark"><dt>總計</dt><dd>{money(order.total)}</dd></div>
                    </dl>
                  </div>
                ) : null}
              </article>
            );
          })
        ) : (
          <div className="rounded-2xl bg-penguin-pink-light/50 px-4 py-8 text-center">
            <PackageSearch className="mx-auto text-penguin-pink-dark" size={30} />
            <p className="mt-3 text-sm font-bold text-gray-500">{emptyText}</p>
          </div>
        )}
      </div>
    </div>
  );
}
