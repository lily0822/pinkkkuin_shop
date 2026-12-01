import { SignupCodeForm } from "@/components/signup-code-form";
import { FeatureDisabledNotice } from "@/components/feature-disabled-notice";
import { getDisabledMessage, getSiteFeatureFlag, isEffectivelyEnabled } from "@/lib/site-feature-flags";
import { safeRelativePath } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function SignupPage({
  searchParams,
}: {
  searchParams?: Promise<{ next?: string }>;
}) {
  const flag = await getSiteFeatureFlag("signup");

  if (!isEffectivelyEnabled(flag)) {
    return (
      <main className="bg-penguin-cream px-4 py-12 sm:px-6 lg:px-8">
        <FeatureDisabledNotice title="會員註冊暫未開放" message={getDisabledMessage(flag)} />
      </main>
    );
  }

  const params = await searchParams;

  return (
    <main className="bg-penguin-cream px-4 py-12 sm:px-6 lg:px-8">
      <SignupCodeForm nextPath={safeRelativePath(params?.next, "/member")} />
    </main>
  );
}
