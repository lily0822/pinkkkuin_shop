import type { Metadata } from "next";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { LiveErrorScreen } from "@/components/live-error-screen";
import { LiveLiffAuthGate } from "@/components/live-liff-auth-gate";
import { LiveWishView } from "@/components/live-wish-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "許願牆" };

export default async function LiveWishPage({
  searchParams,
}: {
  searchParams?: Promise<{ token?: string; openForm?: string }>;
}) {
  const params = await searchParams;
  const token = params?.token || "";
  const payload = verifyLivestreamMagicLink(token, "wish");
  if (!payload) {
    // 固定網址（給圖文選單用）沒有帶 token——走 LIFF 認人備援；真的帶了
    // token 但驗證失敗才顯示錯誤畫面，不嘗試 LIFF（跟下單視窗同一套
    // 判斷邏輯，見 live-liff-auth-gate.tsx）。
    if (!token) {
      return <LiveLiffAuthGate purpose="wish" targetPath="/live/wish" />;
    }
    return <LiveErrorScreen title="連結已過期" message="請回到 LINE 重新輸入「許願」。" />;
  }

  // openForm=1：綁定社群帳號完成後導回許願頁用的參數（見
  // live-bind-form.tsx），讓頁面一打開就直接展開輸入區，不用客人自己
  // 再按一次「＋ 我要許願」。
  const autoOpenComposer = params?.openForm === "1";

  return <LiveWishView token={token} autoOpenComposer={autoOpenComposer} />;
}
