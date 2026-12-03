import type { Metadata } from "next";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { LiveErrorScreen } from "@/components/live-error-screen";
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
  const payload = verifyLivestreamMagicLink(token, "order-window");
  if (!payload) {
    return <LiveErrorScreen title="連結已過期" message="請回到 LINE 重新輸入「我要下單」。" />;
  }

  // tab：關鍵字整合那輪會用這個參數決定開窗後預設停在哪個分頁（例如
  // 「查詢訂單」導到 mine、「我要匯款」導到 pay），這裡先接住、傳給
  // 元件，預設是「下單」分頁本身。
  const initialTab = params?.tab === "mine" ? "mine" : params?.tab === "pay" ? "pay" : "order";

  return <LiveOrderView token={token} initialTab={initialTab} />;
}
