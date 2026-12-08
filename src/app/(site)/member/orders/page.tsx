import { redirect } from "next/navigation";
import { MemberOrdersTabs } from "@/components/member-orders-tabs";
import type { MemberOrder } from "@/components/member-order-list";
import { getCachedAuthUser } from "@/lib/supabase/server";
import { isSiteFeatureEnabled } from "@/lib/site-feature-flags";

function mapMemberOrder(row: Record<string, unknown>): MemberOrder {
  return {
    id: String(row.id || ""),
    orderNo: String(row.order_no || ""),
    productType: String(row.order_type || ""),
    createdAt: String(row.created_at || ""),
    total: Number(row.total || 0),
    status: String(row.status || ""),
    paymentStatus: String(row.payment_status || ""),
    shippingStatus: String(row.shipping_status || ""),
    paymentMethod: String(row.payment_method || ""),
    checkoutGroupId: String(row.checkout_group_id || ""),
    atmAccountIssued: Boolean(row.atm_virtual_account),
  };
}

export default async function MemberOrdersPage() {
  const { supabase, data, error } = await getCachedAuthUser();
  if (error || !data.user) {
    redirect(`/login?next=${encodeURIComponent("/member/orders")}`);
  }

  const [{ data: orders }, preorderEnabled] = await Promise.all([
    supabase
      .from("orders")
      .select("id,order_no,order_type,created_at,total,status,payment_status,shipping_status,payment_method,checkout_group_id,atm_virtual_account")
      .eq("user_id", data.user.id)
      .is("preorder_deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(50),
    isSiteFeatureEnabled("preorder"),
  ]);

  // 預購前台關閉時只隱藏「預購」分頁本身，不動歷史訂單資料——
  // initialOrders 原樣全部傳下去，MemberOrdersTabs 只是不顯示那個分頁按鈕。
  return <MemberOrdersTabs initialOrders={(orders || []).map(mapMemberOrder)} preorderEnabled={preorderEnabled} />;
}
