import { NextRequest, NextResponse } from "next/server";
import { PaymentDbError, paymentRpc } from "@/lib/ecpay/payment-db";
import { fetchEmailOrdersByOrderNos } from "@/lib/email/order-notifications";
import { sendAdminOrderCancelledPush } from "@/lib/push/order-notifications";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function jsonError(message: string, status: number) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

// 客人自己取消「還沒付款」的現貨訂單。憑證是訂單編號＋結帳批次 ID（下單時才拿得到
// 的隨機 UUID）；可不可以取消、庫存放回都由資料庫函式判斷（ATM 已取號的不能取消）。
export async function POST(request: NextRequest) {
  let body: { orderNo?: unknown; group?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonError("送出的資料格式不正確。", 400);
  }

  const orderNo = typeof body.orderNo === "string" ? body.orderNo.trim() : "";
  const group = typeof body.group === "string" ? body.group.trim() : "";
  if (!orderNo || !/^[0-9a-f-]{36}$/i.test(group)) return jsonError("訂單資料不完整，請重新整理後再試。", 400);

  try {
    await paymentRpc("cancel_unpaid_order_by_customer", { p_order_no: orderNo, p_group_id: group });
  } catch (error) {
    const status = error instanceof PaymentDbError && error.status === 400 ? 400 : 500;
    return jsonError(error instanceof Error ? error.message : "取消失敗，請稍後再試。", status);
  }

  const [cancelledOrder] = await fetchEmailOrdersByOrderNos([orderNo]);
  await sendAdminOrderCancelledPush(cancelledOrder || null, "customer");

  return NextResponse.json({ ok: true });
}
