import Link from "next/link";
import { getAppearanceSettings } from "@/lib/appearance-settings";
import { cloudinaryTransform, getBrandSettings } from "@/lib/brand-settings";
import { contactLinks } from "@/lib/site";
import { POLICY_CONTACT } from "@/lib/policy-contact";

// 從連結取出帳號顯示用：Instagram 取網址最後一段，LINE 取 /ti/p/ 後面（含 @）。
function handleFromUrl(url: string, fallback: string) {
  try {
    const parts = new URL(url).pathname.split("/").filter(Boolean);
    const last = decodeURIComponent(parts[parts.length - 1] || "");
    return last || fallback;
  } catch {
    return fallback;
  }
}

export async function SiteFooter() {
  const { siteInfo } = await getAppearanceSettings();
  const brand = await getBrandSettings();
  const logoUrl = brand.logoUrl ? cloudinaryTransform(brand.logoUrl, "f_auto,q_auto,w_160,c_limit") : "";
  const instagramUrl = siteInfo.instagramUrl || contactLinks.instagram;
  const lineUrl = siteInfo.lineUrl || contactLinks.line;
  const instagramHandle = handleFromUrl(instagramUrl, instagramUrl);
  const lineHandle = handleFromUrl(lineUrl, lineUrl);

  return (
    <footer className="mt-16 border-t-4 border-penguin-pink bg-penguin-pink-light px-4 py-12 pb-24 text-center sm:pb-12">
      <div className="mx-auto max-w-xl space-y-4">
        <h2 className="flex items-center justify-center gap-2 text-lg font-black text-foreground">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt={`${brand.storeName} LOGO`} className="h-8 w-8 shrink-0 object-contain" />
          ) : (
            <span aria-hidden="true">🐧</span>
          )}
          小企鵝選物 - 日本限定連線代購
        </h2>
        <p className="text-xs leading-7 text-gray-500">
          <span className="block">專門收集日本限定、可愛雜貨、角色周邊與現貨選物。</span>
          <span className="block">下單前歡迎透過 LINE 或 Instagram 確認庫存與代購細節。</span>
        </p>
        <div className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-xs font-bold text-penguin-gray">
          <span>
            IG：
            <Link href={instagramUrl} className="underline">
              {instagramHandle}
            </Link>
          </span>
          <span>
            LINE：
            <Link href={lineUrl} className="underline">
              {lineHandle}
            </Link>
          </span>
        </div>
        <div className="flex justify-center gap-4 text-xs font-bold text-penguin-gray">
          <Link href="/returns" className="underline">
            退換貨說明
          </Link>
          <Link href="/privacy" className="underline">
            隱私權政策
          </Link>
        </div>
        <p className="text-xs font-bold text-penguin-gray">
          {POLICY_CONTACT.businessName}　統編 {POLICY_CONTACT.businessTaxId}
        </p>
        <p className="text-xs font-bold text-penguin-gray">{POLICY_CONTACT.supportEmail}</p>
      </div>
    </footer>
  );
}
