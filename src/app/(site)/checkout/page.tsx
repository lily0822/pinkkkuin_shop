import { redirect } from "next/navigation";
import { CheckoutClient } from "@/components/checkout-client";
import { getShippingSettings } from "@/lib/shipping-settings";
import { getCachedAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const { data } = await getCachedAuthUser();
  if (!data.user) {
    redirect(`/login?next=${encodeURIComponent("/checkout")}`);
  }

  const shippingSettings = await getShippingSettings();
  return <CheckoutClient shippingSettings={shippingSettings} />;
}
