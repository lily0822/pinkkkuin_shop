import { NextRequest } from "next/server";
import { sendAtmPaymentInfoEmail } from "@/lib/email/atm-payment-info";
import { formDataToRecord, getEcpayPaymentConfig, verifyCheckMacValue } from "@/lib/ecpay/payment";
import { fetchOrderByTradeNo, paymentRpc } from "@/lib/ecpay/payment-db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function plain(body: string, status = 200) {
  return new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}

// PaymentInfoURL：客人選 ATM 後，綠界「伺服器對伺服器」通知取號結果（銀行代碼、
// 虛擬帳號、繳費期限）。驗簽 → 記下帳號 → 第一次記下時寄通知信 → 回 1|OK。
// 不記錄通知內容。
export async function POST(request: NextRequest) {
  const config = getEcpayPaymentConfig();
  if (!config) return plain("0|not configured", 503);

  let params: Record<string, string>;
  try {
    params = formDataToRecord(await request.formData());
  } catch {
    return plain("0|bad request", 400);
  }

  if (!verifyCheckMacValue(params, config) || params.MerchantID !== config.merchantId) {
    return plain("0|invalid signature", 400);
  }

  // 取號成功的 RtnCode 是 2；其他代碼代表取號失敗，沒有帳號可存，回 1|OK 結束。
  if (params.RtnCode !== "2" || !params.vAccount) return plain("1|OK");

  try {
    const result = await paymentRpc<{ result?: string; firstTime?: boolean }>("ecpay_store_payment_info", {
      p_merchant_trade_no: params.MerchantTradeNo || "",
      p_bank_code: params.BankCode || "",
      p_account: params.vAccount || "",
      p_expire_date: params.ExpireDate || "",
    });

    if (result.result === "stored" && result.firstTime) {
      const order = await fetchOrderByTradeNo(params.MerchantTradeNo || "");
      if (order?.customer_email) {
        await sendAtmPaymentInfoEmail({
          to: order.customer_email,
          orderNo: order.order_no,
          total: Math.round(Number(order.total || 0)),
          bankCode: order.atm_bank_code || params.BankCode || "",
          account: order.atm_virtual_account || params.vAccount || "",
          expireAt: order.payment_expires_at,
        });
      }
    }
  } catch {
    return plain("0|retry later", 500);
  }

  return plain("1|OK");
}
