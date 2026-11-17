import { redirect } from "next/navigation";
import { CompleteProfileForm } from "@/components/complete-profile-form";
import { getCachedAuthUser, safeRelativePath } from "@/lib/supabase/server";
import { isMemberProfileComplete } from "@/lib/member/profile-completeness";

export const dynamic = "force-dynamic";

export default async function CompleteProfilePage({
  searchParams,
}: {
  searchParams?: Promise<{ next?: string }>;
}) {
  const { supabase, data } = await getCachedAuthUser();
  const params = await searchParams;
  const nextPath = safeRelativePath(params?.next, "/member");

  if (!data.user) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }

  const { data: profile } = await supabase
    .from("member_profiles")
    .select("display_name,phone")
    .eq("user_id", data.user.id)
    .maybeSingle();

  // 已經補完了就不用再看這頁，直接放行到原本要去的地方（例如直接用
  // 網址打開這頁、或資料其實已經齊了）。
  if (isMemberProfileComplete({ displayName: profile?.display_name, phone: profile?.phone })) {
    redirect(nextPath);
  }

  return (
    <main className="bg-penguin-cream px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md rounded-[28px] border-2 border-penguin-peach bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-black uppercase tracking-[0.24em] text-penguin-pink-dark">Pinkkkuin Member</p>
        <h1 className="mt-2 text-2xl font-black text-penguin-gray">補充會員資料</h1>
        <p className="mt-1 text-sm font-bold text-gray-500">第一次登入需要補充姓名與手機，結帳時才能自動帶入。</p>
        <CompleteProfileForm
          initialName={profile?.display_name || ""}
          initialPhone={profile?.phone || ""}
          next={nextPath}
        />
      </div>
    </main>
  );
}
