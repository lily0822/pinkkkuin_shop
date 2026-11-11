import { CheckoutClient } from "@/components/checkout-client";
import { getShippingSettings } from "@/lib/shipping-settings";

export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const shippingSettings = await getShippingSettings();
  return <CheckoutClient shippingSettings={shippingSettings} />;
}
