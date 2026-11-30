import Link from "next/link";
import { SectionHeading } from "@/components/section-heading";
import { getAppearanceSettings } from "@/lib/appearance-settings";
import { contactLinks, handleFromUrl } from "@/lib/site";
import { POLICY_CONTACT } from "@/lib/policy-contact";

export default async function ContactPage() {
  const { siteInfo } = await getAppearanceSettings();
  const instagramUrl = siteInfo.instagramUrl || contactLinks.instagram;
  const lineUrl = siteInfo.lineUrl || contactLinks.line;
  const instagramHandle = siteInfo.instagramDisplayName || handleFromUrl(instagramUrl, instagramUrl);
  const lineHandle = siteInfo.lineDisplayName || handleFromUrl(lineUrl, lineUrl);

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <SectionHeading title="聯絡我們" description="有任何問題歡迎透過以下方式聯絡我們，我們會盡快回覆。" />
      <section className="mt-7 rounded-[8px] border border-border bg-white p-6">
        <h2 className="font-black">官方帳號</h2>
        <ul className="mt-5 grid gap-3 text-sm font-bold text-foreground">
          <li>
            IG：
            <Link href={instagramUrl} className="underline">
              {instagramHandle}
            </Link>
          </li>
          <li>
            LINE：
            <Link href={lineUrl} className="underline">
              {lineHandle}
            </Link>
          </li>
          <li>
            Email：
            <a href={"mailto:" + POLICY_CONTACT.supportEmail} className="underline">
              {POLICY_CONTACT.supportEmail}
            </a>
          </li>
        </ul>
        <p className="mt-5 text-sm leading-7 text-muted">客服回覆時間會依連線、出貨與活動量調整，急單請先私訊確認。</p>
      </section>
    </main>
  );
}
