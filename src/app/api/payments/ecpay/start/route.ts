import { NextRequest, NextResponse } from "next/server";
import { buildEcpayCheckoutHtml, getEcpayPaymentConfig } from "@/lib/ecpay/payment";
import { PaymentDbError, paymentRpc } from "@/lib/ecpay/payment-db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RegisterResult = {
  merchantTradeNo: string;
  orderNo: string;
  amount: number;
  paymentMethod: "credit_card" | "atm";
  itemName: string;
};

function errorPage(message: string, status: number) {
  const html = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>無法前往付款</title></head>
<body style="font-family:sans-serif;max-width:480px;margin:15vh auto;padding:0 16px;text-align:center;color:#4b5563">
<h1 style="font-size:20px">無法前往付款</h1><p>${message.replace(/</g, "&lt;")}</p>
<p><a href="/member/orders" style="color:#db2777">前往我的訂單</a>　<a href="/" style="color:#db2777">回首頁</a></p></body></html>`;
  return new NextResponse(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

// 把客人導去綠界付款頁。orderNo + group（結帳批次 ID，下單時才拿得到的隨機 UUID）
// 一起對得上才會建立付款嘗試；信用卡資料只會出現在綠界的頁面，不會經過本站。
export async function GET(request: NextRequest) {
  const config = getEcpayPaymentConfig();
  if (!config) return errorPage("線上付款功能尚未開通，請聯繫客服。", 503);

  const orderNo = request.nextUrl.searchParams.get("orderNo")?.trim() || "";
  const group = request.nextUrl.searchParams.get("group")?.trim() || "";
  if (!orderNo || !/^[0-9a-f-]{36}$/i.test(group)) return errorPage("付款連結不完整，請回到我的訂單重新操作。", 400);

  let attempt: RegisterResult;
  try {
    attempt = await paymentRpc<RegisterResult>("ecpay_register_attempt", { p_order_no: orderNo, p_group_id: group });
  } catch (error) {
    const status = error instanceof PaymentDbError ? error.status : 500;
    return errorPage(error instanceof Error ? error.message : "付款資料處理失敗，請稍後再試。", status === 400 ? 400 : 500);
  }

  const html = buildEcpayCheckoutHtml(config, {
    merchantTradeNo: attempt.merchantTradeNo,
    amount: attempt.amount,
    itemName: attempt.itemName,
    paymentMethod: attempt.paymentMethod,
    origin: request.nextUrl.origin,
    backUrl: `${request.nextUrl.origin}/order-success?orderNos=${encodeURIComponent(attempt.orderNo)}&checkoutGroupId=${encodeURIComponent(group)}&total=${attempt.amount}&shippingMethod=convenience_store`,
    atmExpireDays: 2,
  });
  return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
