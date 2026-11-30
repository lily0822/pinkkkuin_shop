import { redirect } from "next/navigation";
import { CheckoutClient } from "@/components/checkout-client";
import { getShippingSettings } from "@/lib/shipping-settings";
import { getCachedAuthUser } from "@/lib/supabase/server";
import { isMemberProfileComplete } from "@/lib/member/profile-completeness";

export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const { supabase, data } = await getCachedAuthUser();
  if (!data.user) {
    redirect(`/login?next=${encodeURIComponent("/checkout")}`);
  }

  const { data: profile } = await supabase
    .from("member_profiles")
    .select("display_name,phone")
    .eq("user_id", data.user.id)
    .maybeSingle();

  if (!isMemberProfileComplete({ displayName: profile?.display_name, phone: profile?.phone })) {
    redirect(`/complete-profile?next=${encodeURIComponent("/checkout")}`);
  }

  // LINE 登入建立的帳號 Email 是系統假值（.invalid 結尾），不帶入，讓客人自己填。
  const authEmail = data.user.email || "";
  const email = authEmail.endsWith(".invalid") ? "" : authEmail;

  const shippingSettings = await getShippingSettings();
  return (
    <CheckoutClient
      shippingSettings={shippingSettings}
      initialCustomer={{ name: profile?.display_name || "", phone: profile?.phone || "", email }}
    />
  );
}
