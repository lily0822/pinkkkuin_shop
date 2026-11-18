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

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <SectionHeading eyebrow="Policy" title="隱私權政策" />
      <div className="mt-7 grid gap-3">
        <section className="rounded-[8px] border border-border bg-white p-5">
          <p className="text-sm leading-7 text-penguin-gray">
            鵝鵝商行「小企鵝選物」（以下稱「本店」）重視您的隱私，說明我們如何蒐集、使用與保護您的個人資料。
          </p>
        </section>

        <PolicySection title="一、蒐集的資料">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>註冊與登入：電子郵件、密碼（加密儲存）。使用 Google 或 LINE 登入時，取得您授權的基本資料（名稱、電子郵件）。</li>
            <li>訂購與出貨：姓名、手機號碼、取貨門市、訂單紀錄。</li>
            <li>網站使用：為了維持網站運作與資安，會記錄必要的連線資訊。</li>
          </ul>
        </PolicySection>

        <PolicySection title="二、使用目的">
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>處理訂單、付款確認與出貨。</li>
            <li>寄送訂單通知、驗證碼與客服信件。</li>
            <li>處理退換貨與客訴。</li>
            <li>防範異常下單與維護網站安全。</li>
          </ol>
          <p>我們不會把您的資料出售給第三方。</p>
        </PolicySection>

        <PolicySection title="三、付款資料">
          <p>本店不接收、不儲存、不紀錄任何信用卡號。信用卡付款會導向綠界科技（ECPay）的付款頁面，由其處理。</p>
        </PolicySection>

        <PolicySection title="四、委外與第三方服務">
          <p>為提供服務，資料會在必要範圍內由下列服務處理：</p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>綠界科技：付款與物流（取貨門市、收件資訊）。</li>
            <li>Supabase：會員與訂單資料庫。</li>
            <li>Resend：寄送通知信。</li>
            <li>Cloudinary：商品圖片。</li>
            <li>Vercel：網站主機。</li>
          </ul>
          <p>這些服務僅在提供本店服務所需的範圍內使用您的資料。</p>
        </PolicySection>

        <PolicySection title="五、資料保存">
          <p>訂單與交易資料依法令與會計需求保存。帳號資料於您帳號存續期間保存。</p>
        </PolicySection>

        <PolicySection title="六、您的權利">
          <p>您可以申請查詢、閱覽、更正、補充、停止使用或刪除您的個人資料。請來信客服信箱，我們會於合理時間內處理。依法須保存的交易紀錄，將在保存期限後處理。</p>
        </PolicySection>

        <PolicySection title="七、Cookie 與本機儲存">
          <p>本站使用 Cookie 與瀏覽器本機儲存，用於維持登入狀態與保存購物車。您可從瀏覽器設定關閉，但部分功能可能無法正常使用。</p>
        </PolicySection>

        <PolicySection title="八、政策修改">
          <p>本政策如有修改，會公告於本頁並更新日期。</p>
        </PolicySection>

        <PolicySection title="聯絡">
          <p>
            客服信箱：
            <Link href={`mailto:${POLICY_CONTACT.supportEmail}`} className="font-bold text-penguin-pink-dark underline">
              {POLICY_CONTACT.supportEmail}
            </Link>
          </p>
        </PolicySection>
      </div>
      <p className="mt-6 text-xs font-bold text-penguin-gray">最後更新：{POLICY_LAST_UPDATED}</p>
    </main>
  );
}
