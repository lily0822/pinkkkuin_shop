import { NextRequest } from "next/server";
import { formDataToRecord, getEcpayPaymentConfig, verifyCheckMacValue } from "@/lib/ecpay/payment";
import { paymentRpc } from "@/lib/ecpay/payment-db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function plain(body: string, status = 200) {
  return new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}

// ReturnURL：綠界付款完成後「伺服器對伺服器」的通知，是付款結果的唯一依據。
// 規則：驗證 CheckMacValue → 核對商店代號與金額 → 寫入（資料庫函式是冪等的，
// 同一筆通知重送不會重複處理）→ 回 1|OK。驗簽失敗或寫入失敗不回 1|OK，
// 讓綠界之後重送。絕不記錄通知內容（避免任何付款資料進 log）。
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

  // 綠界測試環境的「模擬付款」會帶 SimulatePaid=1，正式環境一律不採用。
  if (params.SimulatePaid === "1" && config.env === "production") {
    return plain("1|OK");
  }

  try {
    await paymentRpc("ecpay_apply_payment", {
      p_merchant_trade_no: params.MerchantTradeNo || "",
      p_rtn_code: Number.parseInt(params.RtnCode || "0", 10) || 0,
      p_rtn_msg: params.RtnMsg || "",
      p_trade_no: params.TradeNo || "",
      p_amount: Number.parseInt(params.TradeAmt || "0", 10) || 0,
      p_payment_type: params.PaymentType || "",
    });
  } catch {
    return plain("0|retry later", 500);
  }

  return plain("1|OK");
}
