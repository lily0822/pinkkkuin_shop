import "server-only";

import { createSupabaseServiceClient } from "@/lib/supabase/service";

export type AdminPushSubscription = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

export async function saveAdminPushSubscription(input: {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
}): Promise<void> {
  const supabase = createSupabaseServiceClient();
  const { error } = await supabase.from("admin_push_subscriptions").upsert(
    {
      endpoint: input.endpoint,
      p256dh: input.p256dh,
      auth: input.auth,
      user_agent: input.userAgent || null,
    },
    { onConflict: "endpoint" },
  );
  if (error) throw new Error("訂閱儲存失敗，請確認資料庫更新（202611140002）已套用到 Staging。");
}

export async function removeAdminPushSubscriptionByEndpoint(endpoint: string): Promise<void> {
  if (!endpoint) return;
  const supabase = createSupabaseServiceClient();
  await supabase.from("admin_push_subscriptions").delete().eq("endpoint", endpoint);
}

export async function listAdminPushSubscriptions(): Promise<AdminPushSubscription[]> {
  const supabase = createSupabaseServiceClient();
  const { data, error } = await supabase.from("admin_push_subscriptions").select("id, endpoint, p256dh, auth");
  if (error || !data) return [];
  return data as AdminPushSubscription[];
}

export async function touchAdminPushSubscription(id: string): Promise<void> {
  if (!id) return;
  const supabase = createSupabaseServiceClient();
  await supabase.from("admin_push_subscriptions").update({ last_used_at: new Date().toISOString() }).eq("id", id);
}

export async function countAdminPushSubscriptions(): Promise<number> {
  const supabase = createSupabaseServiceClient();
  const { count, error } = await supabase
    .from("admin_push_subscriptions")
    .select("id", { count: "exact", head: true });
  if (error) return 0;
  return count || 0;
}
