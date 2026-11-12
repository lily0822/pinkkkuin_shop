import { NextRequest, NextResponse } from "next/server";
import { formDataToRecord, getEcpayPaymentConfig, verifyCheckMacValue } from "@/lib/ecpay/payment";
import { fetchOrderByTradeNo } from "@/lib/ecpay/payment-db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// OrderResultURL：客人在綠界付完信用卡後，「瀏覽器」被導回這裡（跨站 POST）。
// 這個通知只用來決定要顯示哪一頁，不寫入付款結果——付款是否成立永遠以
// ReturnURL（notify 路由）為準。導回訂單成功頁後，該頁會從資料庫讀真實狀態。
export async function POST(request: NextRequest) {
  const config = getEcpayPaymentConfig();
  const target = new URL("/order-success", request.nextUrl.origin);

  let params: Record<string, string> = {};
  try {
    params = formDataToRecord(await request.formData());
  } catch {
    // 讀不到就導回我的訂單
  }

  const valid = Boolean(config) && verifyCheckMacValue(params, config!);
  const order = valid ? await fetchOrderByTradeNo(params.MerchantTradeNo || "") : null;
  if (!order) return NextResponse.redirect(new URL("/member/orders", request.nextUrl.origin), { status: 303 });

  target.searchParams.set("orderNos", order.order_no);
  target.searchParams.set("checkoutGroupId", order.checkout_group_id);
  target.searchParams.set("total", String(Math.round(Number(order.total || 0))));
  target.searchParams.set("shippingMethod", "convenience_store");
  target.searchParams.set("paid", params.RtnCode === "1" ? "1" : "0");
  return NextResponse.redirect(target, { status: 303 });
}
