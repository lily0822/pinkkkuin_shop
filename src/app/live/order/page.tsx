import type { Metadata } from "next";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { LiveErrorScreen } from "@/components/live-error-screen";
import { LiveLiffAuthGate } from "@/components/live-liff-auth-gate";
import { LiveOrderView } from "@/components/live-order-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "連線下單" };

export default async function LiveOrderPage({
  searchParams,
}: {
  searchParams?: Promise<{ token?: string; tab?: string }>;
}) {
  const params = await searchParams;
  const token = params?.token || "";
  // tab：關鍵字整合那輪會用這個參數決定開窗後預設停在哪個分頁（例如
  // 「查詢訂單」導到 mine、「我要匯款」導到 pay），這裡先接住、傳給
  // 元件，預設是「下單」分頁本身；固定網址 LIFF 認人導回時也要保留
  // 這個參數（見下面 targetPath）。
  const tabParam = params?.tab === "mine" ? "mine" : params?.tab === "pay" ? "pay" : null;

  const payload = verifyLivestreamMagicLink(token, "order-window");
  if (!payload) {
    // 固定網址（liff.line.me/{LIFF_ID}/order，給圖文選單用）沒有帶
    // token——走 LIFF 認人備援，不是直接當成錯誤；真的帶了 token 但
    // 驗證失敗（舊的 LINE 卡片連結過期）才顯示錯誤畫面，不嘗試 LIFF。
    if (!token) {
      return <LiveLiffAuthGate purpose="order-window" targetPath={tabParam ? `/live/order?tab=${tabParam}` : "/live/order"} />;
    }
    return <LiveErrorScreen title="連結已過期" message="請回到 LINE 重新輸入「我要下單」。" />;
  }

  return <LiveOrderView token={token} initialTab={tabParam || "order"} />;
}
