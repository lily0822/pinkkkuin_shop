import Link from "next/link";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { formatPrice } from "@/lib/products";
import { fetchPaymentOrder } from "@/lib/ecpay/payment-db";
import { CopyTextButton } from "@/components/copy-text-button";
import { CancelUnpaidOrderButton } from "@/components/cancel-unpaid-order-button";

export const dynamic = "force-dynamic";

type SuccessOrder = {
  orderNo: string;
  orderType: string;
  total: number;
};

function statusLabel(value?: string) {
  if (value === "pending") return "待處理";
  if (value === "paid") return "已付款";
  if (value === "shipped") return "已出貨";
  if (value === "completed") return "已完成";
  if (value === "cancelled") return "已取消";
  return value || "待處理";
}

function paymentStatusLabel(value?: string) {
  if (value === "pending") return "待付款";
  if (value === "paid") return "已付款";
  if (value === "failed") return "付款失敗";
  if (value === "refunded") return "已退款";
  return value || "待付款";
}

function orderTypeLabel(value?: string) {
  if (value === "stock") return "現貨訂單";
  if (value === "preorder") return "預購訂單";
  return "訂單";
}

function shippingMethodLabel(value?: string) {
  if (value === "home_delivery") return "宅配";
  if (value === "convenience_store") return "超商取貨";
  if (value === "meetup") return "面交";
  return value || "尚未指定";
}

function parseOrders(value?: string, fallbackOrderNo?: string, fallbackTotal = 0): SuccessOrder[] {
  if (value) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) {
        return parsed
          .map((order) => ({
            orderNo: String(order?.orderNo || "").trim(),
            orderType: String(order?.orderType || "").trim(),
            total: Math.round(Number(order?.total || 0)),
          }))
          .filter((order) => order.orderNo);
      }
    } catch {
      // Fall through to legacy query params.
    }
  }

  if (fallbackOrderNo) {
    return [{ orderNo: fallbackOrderNo, orderType: "", total: fallbackTotal }];
  }

  return [];
}

export default async function OrderSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{
    orderNo?: string;
    orderNos?: string;
    orders?: string;
    checkoutGroupId?: string;
    total?: string;
    shippingFee?: string;
    paymentStatus?: string;
    paid?: string;
    shippingStatus?: string;
    shippingMethod?: string;
    storeName?: string;
    storeId?: string;
    storeAddress?: string;
  }>;
}) {
  const params = await searchParams;
  const orders = parseOrders(params.orders, params.orderNo || params.orderNos, Math.round(Number(params.total || 0)));

  // 線上付款（信用卡／ATM）的訂單：付款狀態一律讀資料庫的真實狀態，不採用網址上的值。
  const firstOrderNo = orders[0]?.orderNo || "";
  const paymentOrder =
    firstOrderNo && params.checkoutGroupId ? await fetchPaymentOrder(firstOrderNo, params.checkoutGroupId) : null;
  const isOnlinePayment = paymentOrder?.payment_method === "credit_card" || paymentOrder?.payment_method === "atm";
  const paymentStatusValue = isOnlinePayment ? paymentOrder?.payment_status : params.paymentStatus;
  const orderCancelled = isOnlinePayment && paymentOrder?.status === "cancelled";
  const customerCancelled = orderCancelled && paymentOrder?.cancel_reason === "customer_cancelled";
  const orderPaid = isOnlinePayment && paymentOrder?.payment_status === "paid" && !orderCancelled;
  // 從綠界導回且綠界回報成功，但資料庫還沒收到付款通知：顯示「付款確認中」，不再給「前往付款」，避免重複付款。
  const confirmingPayment = isOnlinePayment && !orderPaid && !orderCancelled && params.paid === "1";
  const canPay = isOnlinePayment && !orderPaid && !orderCancelled && !confirmingPayment;
  const payHref = `/api/payments/ecpay/start?orderNo=${encodeURIComponent(firstOrderNo)}&group=${encodeURIComponent(params.checkoutGroupId || "")}`;
  const needsCardPayment = canPay && paymentOrder?.payment_method === "credit_card";
  const atmAccount = canPay && paymentOrder?.payment_method === "atm" ? paymentOrder.atm_virtual_account : null;
  const needsAtmAccount = canPay && paymentOrder?.payment_method === "atm" && !atmAccount;

  // 從綠界導回來時網址上沒有運費與門市資料，線上付款訂單改讀資料庫的真實值。
  const total = isOnlinePayment ? Math.round(Number(paymentOrder?.total || 0)) : Math.round(Number(params.total || 0));
  const shippingFee = isOnlinePayment ? Math.round(Number(paymentOrder?.shipping_fee || 0)) : Math.round(Number(params.shippingFee || 0));
  const shippingMethodValue = isOnlinePayment ? paymentOrder?.delivery_method || params.shippingMethod : params.shippingMethod;
  const storeName = isOnlinePayment ? paymentOrder?.convenience_store_name || "" : params.storeName || "";
  const storeId = isOnlinePayment ? paymentOrder?.convenience_store_id || "" : params.storeId || "";
  const storeAddress = isOnlinePayment ? paymentOrder?.convenience_store_address || "" : params.storeAddress || "";
  const hasStore = shippingMethodValue === "convenience_store" && Boolean(storeName);
  const payDeadline = paymentOrder?.payment_expires_at
    ? new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", dateStyle: "medium", timeStyle: "short", hour12: false }).format(new Date(paymentOrder.payment_expires_at))
    : "";
  const view = orderPaid
    ? { tone: "paid", kicker: "付款完成", title: "付款完成，訂單成立" }
    : confirmingPayment
      ? { tone: "wait", kicker: "付款確認中", title: "已收到你的付款結果" }
      : orderCancelled
        ? { tone: "cancel", kicker: "訂單已取消", title: customerCancelled ? "你已取消這筆訂單" : "訂單已取消" }
        : canPay
          ? { tone: "wait", kicker: "尚未付款", title: "訂單已建立，還差付款" }
          : { tone: "plain", kicker: "訂單成立", title: "訂單已成功送出" };
  const iconTone = view.tone === "wait" ? "bg-amber-100 text-amber-600" : view.tone === "cancel" ? "bg-red-100 text-red-500" : "bg-emerald-100 text-emerald-600";
  const atmDeadline = paymentOrder?.payment_expires_at
    ? new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", dateStyle: "medium", timeStyle: "short", hour12: false }).format(
        new Date(new Date(paymentOrder.payment_expires_at).getTime() - 60 * 1000),
      )
    : "";

  return (
    <main className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8">
      <section className="rounded-3xl border-2 border-penguin-peach bg-white p-8 text-center shadow-xl">
        <div className={"mx-auto grid h-16 w-16 place-items-center rounded-full " + iconTone}>
          {view.tone === "wait" ? <Clock size={32} /> : view.tone === "cancel" ? <XCircle size={32} /> : <CheckCircle2 size={32} />}
        </div>
        <p className="mt-5 text-xs font-black text-penguin-pink-dark">{view.kicker}</p>
        <h1 className="mt-2 text-3xl font-black text-penguin-gray">{view.title}</h1>
        {orders.length > 1 ? (
          <p className="mx-auto mt-3 max-w-md rounded-full bg-penguin-pink-light px-4 py-2 text-sm font-black text-penguin-pink-dark">
            您的訂單包含現貨與預購商品，已自動拆成 {orders.length} 張訂單。
          </p>
        ) : null}
        <div className="mx-auto mt-6 max-w-md rounded-3xl bg-penguin-cream/80 p-5 text-left">
          <div className="space-y-3 border-b border-penguin-peach pb-3">
            {orders.length ? (
              orders.map((order) => (
                <div key={order.orderNo} className="rounded-2xl bg-white/75 p-3">
                  <div className="flex justify-between gap-4 text-sm font-bold text-gray-500">
                    <span>{orderTypeLabel(order.orderType)}</span>
                    <span className="font-black text-penguin-gray">{order.orderNo}</span>
                  </div>
                  <div className="mt-2 flex justify-between gap-4 text-sm font-bold text-gray-500">
                    <span>訂單金額</span>
                    <span className="font-black text-penguin-pink-dark">{formatPrice(order.total)}</span>
                  </div>
                </div>
              ))
            ) : (
              <div className="flex justify-between gap-4 py-2 text-sm font-bold text-gray-500">
                <span>訂單編號</span>
                <span className="font-black text-penguin-gray">建立中</span>
              </div>
            )}
          </div>
          <div className="flex justify-between gap-4 border-b border-penguin-peach py-2 text-sm font-bold text-gray-500">
            <span>運費</span>
            <span className="font-black text-penguin-gray">{formatPrice(shippingFee)}</span>
          </div>
          <div className="flex justify-between gap-4 border-b border-penguin-peach py-2 text-sm font-bold text-gray-500">
            <span>總金額</span>
            <span className="font-black text-penguin-pink-dark">{formatPrice(total)}</span>
          </div>
          <div className="flex justify-between gap-4 border-b border-penguin-peach py-2 text-sm font-bold text-gray-500">
            <span>付款狀態</span>
            <span className="font-black text-penguin-gray">{orderCancelled ? (customerCancelled ? "已取消" : "已取消（逾期未付款）") : confirmingPayment ? "付款確認中" : paymentStatusLabel(paymentStatusValue)}</span>
          </div>
          <div className="flex justify-between gap-4 border-b border-penguin-peach py-2 text-sm font-bold text-gray-500">
            <span>配送方式</span>
            <span className="font-black text-penguin-gray">{shippingMethodLabel(shippingMethodValue)}</span>
          </div>
          {hasStore ? (
            <div className="flex justify-between gap-4 border-b border-penguin-peach py-2 text-sm font-bold text-gray-500">
              <span>取貨門市</span>
              <span className="max-w-[220px] text-right font-black text-penguin-gray">
                7-ELEVEN｜{storeName}（{storeId}）
                {storeAddress ? <><br />{storeAddress}</> : null}
              </span>
            </div>
          ) : null}
          <div className="flex justify-between gap-4 py-2 text-sm font-bold text-gray-500">
            <span>配送狀態</span>
            <span className="font-black text-penguin-gray">{statusLabel(params.shippingStatus)}</span>
          </div>
        </div>
        {atmAccount ? (
          <div className="mx-auto mt-5 max-w-md rounded-3xl border-2 border-emerald-300 bg-white p-5 text-left">
            <p className="text-sm font-black text-emerald-600">請在期限內完成 ATM 轉帳</p>
            <div className="mt-3 space-y-2 text-sm font-bold text-gray-500">
              <div className="flex items-center justify-between gap-4">
                <span>銀行代碼</span>
                <span className="flex items-center gap-2">
                  <span className="select-all font-black text-penguin-gray">{paymentOrder?.atm_bank_code}</span>
                  {paymentOrder?.atm_bank_code ? <CopyTextButton text={paymentOrder.atm_bank_code} label="複製代碼" /> : null}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>轉帳帳號</span>
                <span className="flex items-center gap-2">
                  <span className="select-all font-black text-penguin-gray">{atmAccount}</span>
                  <CopyTextButton text={atmAccount || ""} label="複製帳號" />
                </span>
              </div>
              <div className="flex justify-between gap-4"><span>應付金額</span><span className="font-black text-emerald-600">{formatPrice(Math.round(Number(paymentOrder?.total || 0)))}</span></div>
              {atmDeadline ? <div className="flex justify-between gap-4"><span>繳費期限</span><span className="font-black text-penguin-gray">{atmDeadline}</span></div> : null}
            </div>
            <p className="mt-3 text-xs font-bold leading-5 text-gray-500">轉帳金額必須與應付金額相同，逾期未繳款訂單會自動取消。轉帳資訊也會寄一份到你的 Email。</p>
          </div>
        ) : null}
        {needsCardPayment || needsAtmAccount ? (
          <div className="mt-5">
            <p className="text-sm font-bold leading-6 text-gray-500">
              {needsCardPayment
                ? payDeadline
                  ? "你的訂單還沒完成付款，請在 " + payDeadline + " 前完成信用卡付款，逾時訂單會自動取消。"
                  : "你的訂單還沒完成付款，請盡快完成信用卡付款，逾時訂單會自動取消。"
                : "你還沒取得 ATM 轉帳帳號，請在 30 分鐘內前往取號。"}
            </p>
            <div className="mt-3 flex flex-wrap items-start justify-center gap-3">
              <a href={payHref} className="inline-flex h-11 items-center rounded-full bg-penguin-pink-dark px-6 text-sm font-black text-white shadow-md">
                {needsCardPayment ? "前往付款" : "取得轉帳帳號"}
              </a>
              <CancelUnpaidOrderButton orderNo={firstOrderNo} group={params.checkoutGroupId || ""} className="pt-1" />
            </div>
          </div>
        ) : atmAccount ? (
          <p className="mt-5 text-sm font-bold leading-6 text-gray-500">轉帳完成後系統會自動確認付款，確認後我們會盡快安排出貨。</p>
        ) : confirmingPayment ? (
          <p className="mt-5 text-sm font-bold leading-6 text-gray-500">
            銀行正在確認這筆付款，通常幾分鐘內就會完成。請不要重複付款，稍後可到「我的訂單」查看付款狀態，確認後我們會盡快安排出貨。
          </p>
        ) : orderPaid ? (
          <p className="mt-5 text-sm font-bold leading-6 text-emerald-600">付款完成！我們會盡快安排出貨。</p>
        ) : orderCancelled ? (
          <p className="mt-5 text-sm font-bold leading-6 text-red-500">{customerCancelled ? "你已取消這筆訂單，商品庫存已釋出。如仍想購買請重新下單。" : "此訂單因逾期未付款已自動取消，商品庫存已釋出。如仍想購買請重新下單。"}</p>
        ) : (
          <p className="mt-5 text-sm font-bold leading-6 text-gray-500">
            我們已收到你的訂單。正式付款與出貨流程會依商店公告與後續通知處理。
          </p>
        )}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link href="/member/orders" className="inline-flex h-11 items-center rounded-full bg-penguin-pink-dark px-6 text-sm font-black text-white shadow-md">
            查看我的訂單
          </Link>
          <Link href="/category/in_stock" className="inline-flex h-11 items-center rounded-full border-2 border-penguin-peach bg-white px-6 text-sm font-black text-penguin-gray">
            繼續逛商品
          </Link>
        </div>
      </section>
    </main>
  );
}
