import "server-only";

import type { SupabaseService } from "@/lib/line/livestream-sessions";
import { getCommunityPushSettings } from "@/lib/line/livestream-push-settings";
import { getLineUserBindingLabel } from "@/lib/line/live-bindings";
import { effectiveLivestreamUnitPrice } from "@/lib/line/livestream-pricing";
import { sendAdminPush } from "@/lib/push/send";

// 連線下單視窗送出訂單/匯款時推播通知管理者——沿用既有後台 PWA 推播
// 機制（sendAdminPush，docs/module-admin-push-pwa.md），不是另做一套。
// 這支完全不會 throw：sendAdminPush 本身已經吞掉所有錯誤，這裡外面再包
// 一層 try/catch 純粹防呆（例如讀設定/算合計失敗），確保呼叫端
// （送出訂單/送出匯款 API）絕對不會因為推播失敗而連帶失敗——失敗只
// console.error，不影響客人送出。
//
// 「1分鐘內合併成一則」的做法：不是在伺服器端排隊延後發送（這個專案
// 的推播一律跟下單/匯款流程同步處理、不开背景任務），而是每次都送，
// 但 (a) body 用「最近 60 秒內這個客人全部訂單/匯款」的合計文字，
// 不是只算這一次送出的量，(b) tag 用同一個客人固定字串（不含時間戳）
// ——瀏覽器對同一個 tag 的通知本來就是「新的蓋掉舊的」，所以連續送出
// 時手機上只會看到最新一則、內容是合計後的數字，不會真的洗出一排通知。
const MERGE_WINDOW_MS = 60_000;

async function resolveNickname(lineUserId: string): Promise<string> {
  const binding = await getLineUserBindingLabel(lineUserId);
  return binding?.value?.trim() || "客人";
}

type OrderAmountRow = {
  quantity: number;
  customer_unit_price: number | null;
  seller_unit_price: number | null;
  unit_price: number | null;
};

export async function notifyAdminCommunityOrderSubmitted(
  supabase: SupabaseService,
  lineUserId: string,
  sessionName: string,
): Promise<void> {
  try {
    const settings = await getCommunityPushSettings();
    if (!settings.orderSubmitted) return;

    const sinceIso = new Date(Date.now() - MERGE_WINDOW_MS).toISOString();
    const { data } = await supabase
      .from("community_livestream_orders")
      .select("quantity, customer_unit_price, seller_unit_price, unit_price")
      .eq("line_user_id", lineUserId)
      .eq("order_status", "submitted")
      .gte("submitted_at", sinceIso);
    const rows = (data as OrderAmountRow[] | null) || [];

    const totalQuantity = rows.reduce((sum, row) => sum + row.quantity, 0);
    const totalAmount = rows.reduce((sum, row) => {
      const unitPrice = effectiveLivestreamUnitPrice(row.seller_unit_price, row.customer_unit_price, row.unit_price) || 0;
      return sum + unitPrice * row.quantity;
    }, 0);

    const nickname = await resolveNickname(lineUserId);
    await sendAdminPush({
      type: "community_order",
      title: "連線下單",
      body: `${nickname} 送出訂單：${totalQuantity} 件，預估 NT$${Math.round(totalAmount).toLocaleString("zh-TW")}（${sessionName}）`,
      url: "/backend?communityTab=orders",
      tag: `community-order-${lineUserId}`,
    });
  } catch (error) {
    console.error("notifyAdminCommunityOrderSubmitted 失敗", error instanceof Error ? error.message : "unknown");
  }
}

type RemittanceAmountRow = { amount: number | string | null };

export async function notifyAdminCommunityRemittanceSubmitted(
  supabase: SupabaseService,
  lineUserId: string,
  sessionName: string,
): Promise<void> {
  try {
    const settings = await getCommunityPushSettings();
    if (!settings.remittanceSubmitted) return;

    const sinceIso = new Date(Date.now() - MERGE_WINDOW_MS).toISOString();
    const { data } = await supabase
      .from("community_livestream_remittances")
      .select("amount")
      .eq("line_user_id", lineUserId)
      .gte("submitted_at", sinceIso);
    const rows = (data as RemittanceAmountRow[] | null) || [];
    const totalAmount = rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);

    const nickname = await resolveNickname(lineUserId);
    // 使用者明確要求不顯示末五碼——推播內容只有暱稱/金額/場次。
    await sendAdminPush({
      type: "community_remittance",
      title: "連線匯款申報",
      body: `${nickname} 申報匯款：NT$${Math.round(totalAmount).toLocaleString("zh-TW")}（${sessionName}）`,
      url: "/backend?communityTab=remittances",
      tag: `community-remittance-${lineUserId}`,
    });
  } catch (error) {
    console.error("notifyAdminCommunityRemittanceSubmitted 失敗", error instanceof Error ? error.message : "unknown");
  }
}
