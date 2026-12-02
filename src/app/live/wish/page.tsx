import type { Metadata } from "next";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { LiveErrorScreen } from "@/components/live-error-screen";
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
    return <LiveErrorScreen title="連結已過期" message="請回到 LINE 重新輸入「許願」。" />;
  }

  // openForm=1：綁定社群帳號完成後導回許願頁用的參數（見
  // live-bind-form.tsx），讓頁面一打開就直接展開輸入區，不用客人自己
  // 再按一次「＋ 我要許願」。
  const autoOpenComposer = params?.openForm === "1";

  return <LiveWishView token={token} autoOpenComposer={autoOpenComposer} />;
}
