import Link from "next/link";
import { SectionHeading } from "@/components/section-heading";
import { POLICY_CONTACT, POLICY_LAST_UPDATED } from "@/lib/policy-contact";

function PolicySection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[8px] border border-border bg-white p-5">
      <h2 className="font-black text-penguin-gray">{title}</h2>
      <div className="mt-2 space-y-2 text-sm leading-7 text-penguin-gray">{children}</div>
    </section>
  );
}

export default function ReturnsPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <SectionHeading eyebrow="Policy" title="退換貨說明" />
      <div className="mt-7 grid gap-3">
        <PolicySection title="七天鑑賞期">
          <p>依消費者保護法，您於收到商品後 7 天內（含假日），可不附理由申請退貨。鑑賞期是供您檢視商品，不是試用期。</p>
        </PolicySection>

        <PolicySection title="退貨條件">
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>商品須保持全新、未拆封，配件、贈品與原廠包裝完整。</li>
            <li>盲盒、食玩等商品，拆封後即無法確認原狀，恕不接受退貨。</li>
            <li>商品外盒因運送產生的輕微壓痕，不影響退貨。</li>
          </ol>
        </PolicySection>

        <PolicySection title="申請方式">
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>收到商品後 7 天內，請用客服信箱或官方 LINE 聯絡我們。</li>
            <li>請提供訂單編號、退貨原因與商品照片。</li>
            <li>我們確認後，會回覆退貨寄送方式。</li>
            <li>請將商品妥善包裝後寄回。</li>
          </ol>
        </PolicySection>

        <PolicySection title="運費">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>一般退貨：寄回運費由買家負擔。</li>
            <li>商品瑕疵或寄錯商品：來回運費由本店負擔。請於收到商品後 7 天內，附開箱照片聯絡我們。</li>
          </ul>
        </PolicySection>

        <PolicySection title="退款">
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>本店收到退貨並確認商品狀態後，辦理全額退款。</li>
            <li>信用卡付款：退回原使用的信用卡，實際入帳時間依發卡銀行作業為準。</li>
            <li>ATM 轉帳：匯回您指定的帳戶。</li>
            <li>目前僅提供全額退款，不提供部分退款。</li>
          </ol>
        </PolicySection>

        <PolicySection title="換貨">
          <p>現貨商品不另行辦理換貨。請先辦理退貨退款，再重新下單。</p>
        </PolicySection>

        <PolicySection title="不適用退貨的情況">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>超過 7 天鑑賞期。</li>
            <li>商品已拆封、使用、損壞，或配件、包裝不完整。</li>
            <li>訂單成立後未在期限內取貨，商品退回本店時，本店取消訂單並退款，已支付的運費不退。</li>
          </ul>
        </PolicySection>

        <PolicySection title="客服">
          <p>
            信箱：
            <Link href={`mailto:${POLICY_CONTACT.supportEmail}`} className="font-bold text-penguin-pink-dark underline">
              {POLICY_CONTACT.supportEmail}
            </Link>
          </p>
          <p>
            官方 LINE：
            <Link href={POLICY_CONTACT.lineUrl} className="font-bold text-penguin-pink-dark underline">
              {POLICY_CONTACT.lineId}
            </Link>
          </p>
          <p>服務時間：{POLICY_CONTACT.serviceHoursNote}</p>
        </PolicySection>
      </div>
      <p className="mt-6 text-xs font-bold text-penguin-gray">最後更新：{POLICY_LAST_UPDATED}</p>
    </main>
  );
}
