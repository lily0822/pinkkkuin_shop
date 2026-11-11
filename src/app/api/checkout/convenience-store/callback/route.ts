import { NextRequest, NextResponse } from "next/server";
import {
  clearPendingSelectionCookie,
  createSelectedStoreToken,
  readPendingSelectionCookie,
  setSelectedStoreCookie,
  verifyPendingSelectionToken,
} from "@/lib/checkout-convenience-store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// 這是綠界電子地圖的 ServerReplyURL：使用者在 ECPay 的地圖頁選完門市後，
// ECPay 把使用者的瀏覽器導回這裡（帶著門市資料的表單 POST），不是
// ECPay 伺服器對我們伺服器的呼叫。這個 API 的回傳完全沒有 CheckMacValue
// 之類的簽章（見 checkout-convenience-store.ts 檔頭的風險說明），能做的
// 驗證只有：ExtraData 要等於我們自己發的 pending nonce、LogisticsSubType
// 要是 UNIMARTC2C、CVSStoreID 要有值。任何一項不符就不建立選店結果，
// 導回結帳頁並帶上錯誤旗標。
export async function POST(request: NextRequest) {
  const checkoutUrl = new URL("/checkout", request.nextUrl.origin);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    checkoutUrl.searchParams.set("storeSelectionError", "1");
    return NextResponse.redirect(checkoutUrl, { status: 302 });
  }

  const extraData = String(form.get("ExtraData") || "").trim();
  const logisticsSubType = String(form.get("LogisticsSubType") || "").trim();
  const storeId = String(form.get("CVSStoreID") || "").trim();
  const storeName = String(form.get("CVSStoreName") || "").trim();
  const storeAddress = String(form.get("CVSAddress") || "").trim();

  const pending = verifyPendingSelectionToken(readPendingSelectionCookie(request));
  const valid = Boolean(pending) && pending!.nonce === extraData && logisticsSubType === "UNIMARTC2C" && Boolean(storeId);

  if (!valid) {
    checkoutUrl.searchParams.set("storeSelectionError", "1");
    const response = NextResponse.redirect(checkoutUrl, { status: 302 });
    clearPendingSelectionCookie(response, request);
    return response;
  }

  const selectedToken = createSelectedStoreToken({ storeId, storeName, storeAddress }, pending!.cartHash);
  const response = NextResponse.redirect(checkoutUrl, { status: 302 });
  clearPendingSelectionCookie(response, request);
  if (selectedToken) setSelectedStoreCookie(response, request, selectedToken);
  return response;
}
