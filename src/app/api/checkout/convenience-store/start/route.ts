import { NextRequest, NextResponse } from "next/server";
import { getEcpayLogisticsConfig, getEcpayLogisticsMapUrl } from "@/lib/ecpay/logistics-config";
import { createPendingSelectionToken, setPendingSelectionCookie } from "@/lib/checkout-convenience-store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// 綠界「電子地圖」要求用真正的頁面導轉（POST 表單），不能用 iframe，
// iOS 也不要另開新視窗（官方文件明講），所以這裡回一個會自動送出表單
// 的 HTML 頁面，讓瀏覽器整頁導去 ECPay，選完門市後 ECPay 會把使用者的
// 瀏覽器導回 /api/checkout/convenience-store/callback（我們的
// ServerReplyURL）。
export async function GET(request: NextRequest) {
  const config = getEcpayLogisticsConfig();
  if (!config) {
    return NextResponse.json({ ok: false, error: "超商選店功能尚未設定完成，請稍後再試。" }, { status: 503 });
  }

  const cartHash = request.nextUrl.searchParams.get("cartHash")?.trim() || "";
  if (!cartHash) {
    return NextResponse.json({ ok: false, error: "購物車資料不完整，請重新整理後再試。" }, { status: 400 });
  }

  const pending = createPendingSelectionToken(cartHash);
  if (!pending) {
    return NextResponse.json({ ok: false, error: "超商選店功能尚未設定完成，請稍後再試。" }, { status: 503 });
  }

  const userAgent = request.headers.get("user-agent") || "";
  const isMobile = /Mobile|Android|iPhone/i.test(userAgent);
  const mapUrl = getEcpayLogisticsMapUrl(config);
  const serverReplyUrl = new URL("/api/checkout/convenience-store/callback", request.nextUrl.origin).toString();
  const merchantTradeNo = `PKCVS${Date.now().toString(36).toUpperCase()}`.slice(0, 20);

  const fields: Record<string, string> = {
    MerchantID: config.merchantId,
    MerchantTradeNo: merchantTradeNo,
    LogisticsType: "CVS",
    LogisticsSubType: "UNIMARTC2C",
    IsCollection: "N",
    ServerReplyURL: serverReplyUrl,
    ExtraData: pending.nonce,
    Device: isMobile ? "1" : "0",
  };

  const inputs = Object.entries(fields)
    .map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`)
    .join("\n");

  const html = `<!doctype html>
<html lang="zh-Hant">
<head><meta charset="utf-8"><title>正在前往 7-11 門市地圖…</title></head>
<body>
  <p>正在前往 7-11 門市地圖，請稍候…</p>
  <form id="ecpay-map-form" method="POST" action="${escapeHtml(mapUrl)}">
    ${inputs}
  </form>
  <script>document.getElementById('ecpay-map-form').submit();</script>
</body>
</html>`;

  const response = new NextResponse(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
  setPendingSelectionCookie(response, request, pending.token);
  return response;
}
