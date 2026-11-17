import { redirect } from "next/navigation";
import { MemberSidebar } from "@/components/member-sidebar";
import { getCachedAuthUser } from "@/lib/supabase/server";
import { isMemberProfileComplete } from "@/lib/member/profile-completeness";
import type { ReactNode } from "react";

export default async function MemberLayout({ children }: { children: ReactNode }) {
  const { supabase, data, error } = await getCachedAuthUser();

  if (error || !data.user) {
    redirect(`/login?next=${encodeURIComponent("/member/orders")}`);
  }

  const { data: profile } = await supabase
    .from("member_profiles")
    .select("display_name,phone")
    .eq("user_id", data.user.id)
    .maybeSingle();

  // 註冊精靈/Google/LINE 第一次登入／舊帳號缺資料，進會員中心前先補完
  // 姓名跟手機——結帳也有同一道關卡（見 checkout/page.tsx）。
  if (!isMemberProfileComplete({ displayName: profile?.display_name, phone: profile?.phone })) {
    redirect(`/complete-profile?next=${encodeURIComponent("/member/orders")}`);
  }

  const displayName = profile?.display_name || data.user.email || "會員";

  return (
    <main className="bg-penguin-cream px-4 py-12 sm:px-6 lg:px-8">
      <section className="mx-auto max-w-7xl">
        <p className="text-xs font-black uppercase tracking-[0.24em] text-penguin-pink-dark">Member</p>
        <h1 className="mt-2 text-3xl font-black text-penguin-gray">會員中心</h1>

        <div className="mt-6 grid gap-5 md:grid-cols-[236px_1fr] md:items-start">
          <MemberSidebar displayName={displayName} />
          <div className="min-w-0">{children}</div>
        </div>
      </section>
    </main>
  );
}
