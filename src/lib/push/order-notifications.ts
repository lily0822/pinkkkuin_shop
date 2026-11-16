import "server-only";

import type { EmailOrder } from "@/lib/email/order-notifications";
import { sendAdminPush } from "./send";

// Android 通知展開後本身也有行數上限，列太多行會被系統截掉——所以這裡
// 自己先截到 8 行商品＋1 行「還有 N 項」，不是為了精簡內容，是配合系統限制。
const MAX_ITEM_LINES = 8;

function paymentMethodLabel(value: string): string {
  if (value === "credit_card") return "信用卡";
  if (value === "atm") return "ATM";
  if (value === "meetup") return "面交付款";
  if (value === "bank_transfer" || value === "pending" || !value) return "銀行轉帳";
  return value;
}

function money(value: number): string {
  return `NT$${Math.round(Number(value) || 0).toLocaleString("zh-TW")}`;
}

function buildItemLines(order: EmailOrder): string[] {
  const items = Array.isArray(order.items) ? order.items : [];
  const visible = items.slice(0, MAX_ITEM_LINES).map((item) => {
    const spec = item.variantSpec?.trim();
    const name = spec ? `${item.productName}（${spec}）` : item.productName;
    const quantity = Math.max(1, Math.floor(Number(item.quantity) || 1));
    return `${name} × ${quantity}`;
  });
  if (items.length > MAX_ITEM_LINES) {
    visible.push(`…還有 ${items.length - MAX_ITEM_LINES} 項`);
  }
  return visible;
}

// 推播內容會經過第三方（Google/瀏覽器）推播伺服器中轉，所以這裡只放訂單
// 編號、商品名稱/規格/數量、金額、付款方式——不放姓名、手機、Email、地址、
// 門市（跟 EmailOrder 裡其他欄位刻意不取用）。
export async function sendAdminOrderCreatedPush(orders: EmailOrder[]): Promise<void> {
  for (const order of orders) {
    if (!order?.orderNo) continue;
    const lines = buildItemLines(order);
    lines.push(`${money(order.total)}　${paymentMethodLabel(order.paymentMethod)}`);
    // tag 帶訂單編號：每張單各自顯示成一則獨立通知，不會被下一張新訂單
    // 的通知互相取代（原本固定用 "order-created"，連續下單時後面的單
    // 會直接蓋掉前面還沒看的那一則）。
    await sendAdminPush({
      type: "order_created",
      title: `新訂單 ${order.orderNo}`,
      body: lines.join("\n"),
      url: `/backend?order=${encodeURIComponent(order.orderNo)}`,
      tag: `order-created-${order.orderNo}`,
    });
  }
}

export async function sendAdminOrderCancelledPush(
  order: EmailOrder | null,
  cancelledBy: "customer" | "backend",
): Promise<void> {
  if (!order?.orderNo) return;
  const needsRefund = order.paymentStatus === "paid";
  const title = needsRefund ? `訂單取消，需要退款 ${order.orderNo}` : `訂單取消 ${order.orderNo}`;
  const who = cancelledBy === "customer" ? "客人自行取消" : "後台取消";
  const body = `${who}　${money(order.total)}　${paymentMethodLabel(order.paymentMethod)}`;
  await sendAdminPush({
    type: "order_cancelled",
    title,
    body,
    url: `/backend?order=${encodeURIComponent(order.orderNo)}`,
    tag: `order-cancelled-${order.orderNo}`,
  });
}
