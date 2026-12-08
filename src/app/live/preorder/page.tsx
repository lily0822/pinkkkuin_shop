import type { Metadata } from "next";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { PREORDER_EXPIRED_MESSAGE } from "@/lib/line/preorder-expired-message";
import { LiveErrorScreen } from "@/components/live-error-screen";
import { LiveLiffAuthGate } from "@/components/live-liff-auth-gate";
import { LivePreorderView } from "@/components/live-preorder-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "LINE 預購" };

export default async function LivePreorderPage({
  searchParams,
}: {
  searchParams?: Promise<{ token?: string; tab?: string }>;
}) {
  const params = await searchParams;
  const token = params?.token || "";
  const tabParam = params?.tab === "mine" ? "mine" : params?.tab === "pay" ? "pay" : null;

  const payload = verifyLivestreamMagicLink(token, "preorder-window");
  if (!payload) {
    // 固定網址（liff.line.me/{LIFF_ID}/preorder，給圖文選單用）沒有帶
    // token——走 LIFF 認人備援；真的帶了 token 但驗證失敗（舊的 LINE
    // 卡片連結過期）才顯示錯誤畫面，不嘗試 LIFF。跟下單視窗/許願頁
    // 同一套做法，見 live-liff-auth-gate.tsx。
    if (!token) {
      return <LiveLiffAuthGate purpose="preorder-window" targetPath={tabParam ? `/live/preorder?tab=${tabParam}` : "/live/preorder"} expiredMessage={PREORDER_EXPIRED_MESSAGE} />;
    }
    return <LiveErrorScreen title="連結已過期" message={PREORDER_EXPIRED_MESSAGE} />;
  }

  return <LivePreorderView token={token} initialTab={tabParam || "preorder"} />;
}
