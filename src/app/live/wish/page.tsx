import type { Metadata } from "next";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { LiveErrorScreen } from "@/components/live-error-screen";
import { LiveWishView } from "@/components/live-wish-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "許願牆" };

export default async function LiveWishPage({
  searchParams,
}: {
  searchParams?: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  const token = params?.token || "";
  const payload = verifyLivestreamMagicLink(token, "wish");
  if (!payload) {
    return <LiveErrorScreen title="連結已過期" message="請回到 LINE 重新輸入「許願」。" />;
  }

  return <LiveWishView token={token} />;
}
