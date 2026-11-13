"use client";

import { useState } from "react";
import { ChevronDown, Loader2, PackageSearch } from "lucide-react";
import { CancelUnpaidOrderButton } from "@/components/cancel-unpaid-order-button";

export type MemberOrderItem = {
  id: string;
  productName: string;
  variantSpec: string;
  productType: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
  imageUrl?: string;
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

// 預購／連線下單分頁的「訂單狀態」欄用這組細項狀態；現貨分頁維持只顯示
// 已下單／已取消（見下面 StatusBadge 呼叫處的 productType 判斷），兩者
// 共用同一個 StatusBadge 配色規則（status.ts 定義的已出貨/已完成綠、
// 待處理/新訂單灰、其他偏紅粉）。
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

function moneyPlain(value: number | undefined) {
  return Math.round(Number(value || 0)).toLocaleString("zh-TW");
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

// 狀態標籤配色：已出貨／已完成／已退款＝綠色；等待中的狀態＝灰色；其他
// （包含「待退款」）＝偏紅的粉色
const WAITING_LABELS = new Set(["待處理", "待付款", "新訂單"]);
const DONE_LABELS = new Set(["已出貨", "已完成", "已退款"]);

function StatusBadge({ theme, label, status }: { theme: OrderListTheme; label: string; status?: boolean }) {
  const color = !status
    ? theme.badgeBg
    : DONE_LABELS.has(label)
      ? "bg-[#BFE6CB]"
      : WAITING_LABELS.has(label)
        ? "bg-gray-200"
        : "bg-[#FFB8C6]";
  return (
    <span className={`inline-flex w-fit rounded-full px-3 py-1 ${status ? "text-sm" : "text-xs"} font-black text-penguin-gray ${color}`}>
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

      {orders.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b-2 border-penguin-pink bg-penguin-pink-light text-base font-black text-penguin-gray">
                <th className="px-2 py-3 text-left">訂單編號</th>
                <th className="px-2 py-3 text-center">金額</th>
                <th className="px-2 py-3 text-center">下單時間</th>
                <th className="px-2 py-3 text-center">訂單狀態</th>
                <th className="px-2 py-3 text-center">付款狀態</th>
                <th className="px-2 py-3 text-center">出貨狀態</th>
                <th className="w-8 px-2 py-2.5"><span className="sr-only">展開明細</span></th>
              </tr>
            </thead>
            {orders.map((order) => {
              const isOpen = openIds.has(order.id);
              const items = order.items || [];
              // 已付款但已取消＝待退款（不是單純的「已取消」，所以不能排除
              // paymentStatus==='paid' 的情況——這條只看 orders.status）。
              const isCancelled = order.status === "cancelled";
              // 待退款＝衍生狀態（不是 paymentStatus 真的會存的值），跟
              // lily-backend.html 的 storefrontPaymentDisplayStatus() 同一套規則。
              const isAwaitingRefund = isCancelled && order.paymentStatus === "paid";
              const paymentLabel = isAwaitingRefund ? "待退款" : (paymentStatusLabel[order.paymentStatus] || order.paymentStatus);
              const showPaymentCross = isCancelled && !isAwaitingRefund && order.paymentStatus !== "refunded";
              const needsPayment =
                order.paymentStatus === "pending" &&
                order.status !== "cancelled" &&
                order.checkoutGroupId &&
                (order.paymentMethod === "credit_card" || order.paymentMethod === "atm");
              const fullSpan = 7;
              return (
                <tbody key={order.id} className={`border-b border-penguin-pink/70 ${isOpen ? "bg-[#fff9df]" : ""}`}>
                  <tr
                    onClick={() => toggleOrder(order)}
                    className={`cursor-pointer align-middle ${isOpen ? "bg-[#fff1bf]" : "hover:bg-[#fff9df]"}`}
                  >
                    <td className="px-2 py-3.5 font-black text-penguin-gray">{order.orderNo}</td>
                    <td className="whitespace-nowrap px-2 py-3.5 text-center text-sm font-black text-penguin-gray">{moneyPlain(order.total)}</td>
                    <td className="whitespace-nowrap px-2 py-3.5 text-center text-sm font-black text-penguin-gray">{dateText(order.createdAt)}</td>
                    <td className="px-2 py-3.5 text-center">
                      <div className="flex flex-col items-center gap-2">
                        {order.productType === "stock" ? (
                          <StatusBadge theme={theme} status label={isCancelled ? "已取消" : "已下單"} />
                        ) : (
                          <StatusBadge theme={theme} status label={orderStatusLabel[order.status] || order.status} />
                        )}
                        {needsPayment ? (
                          <a
                            href={`/order-success?orderNos=${encodeURIComponent(order.orderNo)}&checkoutGroupId=${encodeURIComponent(order.checkoutGroupId || "")}`}
                            onClick={(event) => event.stopPropagation()}
                            className="inline-flex w-fit items-center rounded-full border-2 border-[#E8455F] bg-[#FFB8C6] px-3 py-0.5 text-sm font-black !text-penguin-gray"
                          >
                            {order.paymentMethod === "atm" ? "點我轉帳" : "點我付款"}
                          </a>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-2 py-3.5 text-center">
                      {showPaymentCross ? (
                        <span className="text-lg font-black text-gray-300">✕</span>
                      ) : (
                        <div className="flex flex-col items-center gap-2">
                          <StatusBadge theme={theme} status label={paymentLabel} />
                          {!isCancelled && needsPayment ? (
                            <>
                              {!(order.paymentMethod === "atm" && order.atmAccountIssued) ? (
                                <span onClick={(event) => event.stopPropagation()}>
                                  <CancelUnpaidOrderButton
                                    orderNo={order.orderNo}
                                    group={order.checkoutGroupId || ""}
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
                                </span>
                              ) : null}
                            </>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-3.5 text-center">
                      {isCancelled ? (
                        <span className="text-lg font-black text-gray-300">✕</span>
                      ) : (
                        <StatusBadge theme={theme} status label={shippingStatusLabel[order.shippingStatus] || order.shippingStatus} />
                      )}
                    </td>
                    <td className="px-2 py-3.5 text-right">
                      {loadingId === order.id ? (
                        <Loader2 size={18} className="inline animate-spin text-penguin-pink-dark" aria-label="載入中" />
                      ) : (
                        <ChevronDown
                          size={18}
                          className={`inline text-gray-400 transition-transform ${isOpen ? "rotate-180 text-penguin-pink-dark" : ""}`}
                        />
                      )}
                    </td>
                  </tr>

                  {isOpen ? (
                    <tr>
                      <td colSpan={fullSpan} className="px-2 pb-4">
                        <div className="grid border-t border-dashed border-gray-300 pt-3 md:grid-cols-[minmax(0,1fr)_230px]">
                          <div className="min-w-0 pb-4 md:pb-0 md:pr-6">
                            {items.length ? (
                              <div className="overflow-x-auto">
                                <table className="w-full min-w-[520px] border-collapse text-sm text-penguin-gray">
                                  <thead>
                                    <tr className="border-b border-penguin-peach text-xs font-black text-gray-500">
                                      <th className="w-16 px-2 py-2 text-center">商品圖</th>
                                      <th className="px-2 py-2 text-center">商品名稱</th>
                                      <th className="px-2 py-2 text-center">規格</th>
                                      <th className="px-2 py-2 text-center">數量</th>
                                      <th className="px-2 py-2 text-center">單價</th>
                                      <th className="px-2 py-2 text-center">總計</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {items.map((item) => (
                                      <tr key={item.id} className="border-b border-dashed border-penguin-peach last:border-b-0">
                                        <td className="px-2 py-2.5">
                                          {item.imageUrl ? (
                                            // eslint-disable-next-line @next/next/no-img-element
                                            <img
                                              src={item.imageUrl}
                                              alt={item.productName}
                                              className="mx-auto h-12 w-12 rounded-[10px] border border-penguin-peach object-cover"
                                            />
                                          ) : (
                                            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[10px] border border-penguin-peach bg-penguin-peach-light">
                                              <PackageSearch size={20} className="text-gray-400" />
                                            </div>
                                          )}
                                        </td>
                                        <td className="px-2 py-2.5 text-center font-black">{item.productName}</td>
                                        <td className="px-2 py-2.5 text-center font-bold">{item.variantSpec || "-"}</td>
                                        <td className="px-2 py-2.5 text-center font-bold">{item.quantity}</td>
                                        <td className="whitespace-nowrap px-2 py-2.5 text-center font-bold">{moneyPlain(item.unitPrice)}</td>
                                        <td className="whitespace-nowrap px-2 py-2.5 text-center font-black">{moneyPlain(item.subtotal)}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            ) : (
                              <p className="py-4 text-center text-sm font-bold text-gray-500">目前沒有商品明細。</p>
                            )}
                          </div>
                          <dl className="grid content-start gap-2 border-t border-gray-300 pt-4 text-sm font-bold text-penguin-gray md:border-l md:border-t-0 md:pl-6 md:pt-1">
                            <div className="flex justify-between gap-3"><dt>商品小計</dt><dd>{moneyPlain(order.subtotal)}</dd></div>
                            <div className="flex justify-between gap-3"><dt>運費</dt><dd>{moneyPlain(order.shippingFee)}</dd></div>
                            <div className="flex justify-between gap-3"><dt>優惠</dt><dd>-{moneyPlain(order.discountAmount)}</dd></div>
                            <div className="flex justify-between gap-3 border-t border-penguin-peach pt-2 text-base font-black"><dt>總計</dt><dd>{moneyPlain(order.total)}</dd></div>
                          </dl>
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              );
            })}
          </table>
        </div>
      ) : (
        <div className="rounded-2xl bg-penguin-pink-light/50 px-4 py-8 text-center">
          <PackageSearch className="mx-auto text-penguin-pink-dark" size={30} />
          <p className="mt-3 text-sm font-bold text-gray-500">{emptyText}</p>
        </div>
      )}
    </div>
  );
}
