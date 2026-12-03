import "server-only";

import type { SupabaseService } from "@/lib/line/livestream-sessions";
import { getCommunityPushSettings } from "@/lib/line/livestream-push-settings";
import { getLineUserBindingLabel } from "@/lib/line/live-bindings";
import { effectiveLivestreamUnitPrice } from "@/lib/line/livestream-pricing";
import { sendAdminPush } from "@/lib/push/send";

// 連線下單視窗送出訂單/匯款時推播通知管理者——沿用既有後台 PWA 推播
// 機制（sendAdminPush，docs/module-admin-push-pwa.md），不是另做一套。
// 這支完全不會 throw：sendAdminPush 本身已經吞掉所有錯誤，這裡外面再包
// 一層 try/catch 純粹防呆（例如讀設定/算合計/讀寫 last_sent_at 失敗），
// 確保呼叫端（送出訂單/送出匯款 API）絕對不會因為推播失敗而連帶
// 失敗——失敗只 console.error，不影響客人送出。
//
// 「1分鐘內合併成一則」改成伺服器端真的判斷要不要發送這一次 push，
// 不是只靠 Web Push 的 tag（tag 只保證「畫面顯示」新通知蓋掉舊通知，
// 不保證裝置本身不會每次送達都響鈴/震動一次——那是瀏覽器/作業系統層
// 的行為，伺服器端的 tag 設定管不到）。做法見
// supabase/migrations/202612030001_community_push_merge_window.sql
// 的詳細說明：community_line_bot_states 加兩個 timestamp 欄位記「這個
// 客人上次真的發送這種通知是什麼時候」，60 秒內已經發過就不再真的
// 發送，但下一次真的發送時的合計區間會往回推到上一次發送的時間點，
// 不會漏掉被跳過那段期間的內容。
//
// ⚠️ 已知限制：這個專案的推播是跟下單/匯款流程同步處理，沒有排程/
// 背景任務機制。如果 60 秒視窗內的最後一次送出之後沒有人再觸發下一次
// 動作，被跳過的內容不會自動補送——下一次任何人（通常是同一客人）
// 送出訂單/匯款時才會把累積的內容一起送出去。沒有「保證最終一定補送
// 一則」這種機制，老實寫在這裡，不要假裝做得到。
const MERGE_WINDOW_MS = 60_000;

async function resolveNickname(lineUserId: string): Promise<string> {
  const binding = await getLineUserBindingLabel(lineUserId);
  return binding?.value?.trim() || "客人";
}

// 回傳 null 代表「現在應該真的發送」；回傳非 null 代表「60 秒內已經
// 發送過，這次跳過，合計區間的起點維持原本那次」。不管哪種結果都不會
// 在這支函式裡寫回資料庫——寫回（更新成 now()）只在呼叫端確定真的要
// 發送、而且 sendAdminPush 執行完之後才做，避免「判斷要發送」跟「真的
// 發送成功」中間發生例外時，欄位已經被標記成「剛發送過」但實際上沒送
// 出去的不一致。
async function shouldSkipSend(supabase: SupabaseService, lineUserId: string, column: "order_push_last_sent_at" | "remittance_push_last_sent_at"): Promise<string | null> {
  const { data } = await supabase.from("community_line_bot_states").select(column).eq("line_user_id", lineUserId).maybeSingle();
  const lastSentAt = (data as Record<string, string | null> | null)?.[column] || null;
  if (!lastSentAt) return null;
  const elapsed = Date.now() - new Date(lastSentAt).getTime();
  return elapsed < MERGE_WINDOW_MS ? lastSentAt : null;
}

async function markSent(supabase: SupabaseService, lineUserId: string, column: "order_push_last_sent_at" | "remittance_push_last_sent_at", at: string): Promise<void> {
  await supabase.from("community_line_bot_states").upsert({ line_user_id: lineUserId, [column]: at }, { onConflict: "line_user_id" });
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

    // 60 秒內已經發送過這個客人的下單通知——跳過這次，不更新
    // last_sent_at，讓下一次真的發送時合計區間還是從上一次發送算起。
    const skip = await shouldSkipSend(supabase, lineUserId, "order_push_last_sent_at");
    if (skip) return;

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
    const now = new Date().toISOString();
    await sendAdminPush({
      type: "community_order",
      title: "連線下單",
      body: `${nickname} 送出訂單：${totalQuantity} 件，預估 NT$${Math.round(totalAmount).toLocaleString("zh-TW")}（${sessionName}）`,
      url: "/backend?communityTab=orders",
      tag: `community-order-${lineUserId}`,
    });
    await markSent(supabase, lineUserId, "order_push_last_sent_at", now);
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

    const skip = await shouldSkipSend(supabase, lineUserId, "remittance_push_last_sent_at");
    if (skip) return;

    const sinceIso = new Date(Date.now() - MERGE_WINDOW_MS).toISOString();
    const { data } = await supabase
      .from("community_livestream_remittances")
      .select("amount")
      .eq("line_user_id", lineUserId)
      .gte("submitted_at", sinceIso);
    const rows = (data as RemittanceAmountRow[] | null) || [];
    const totalAmount = rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);

    const nickname = await resolveNickname(lineUserId);
    const now = new Date().toISOString();
    // 使用者明確要求不顯示末五碼——推播內容只有暱稱/金額/場次。
    await sendAdminPush({
      type: "community_remittance",
      title: "連線匯款申報",
      body: `${nickname} 申報匯款：NT$${Math.round(totalAmount).toLocaleString("zh-TW")}（${sessionName}）`,
      url: "/backend?communityTab=remittances",
      tag: `community-remittance-${lineUserId}`,
    });
    await markSent(supabase, lineUserId, "remittance_push_last_sent_at", now);
  } catch (error) {
    console.error("notifyAdminCommunityRemittanceSubmitted 失敗", error instanceof Error ? error.message : "unknown");
  }
}
