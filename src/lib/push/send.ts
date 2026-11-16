import "server-only";

import { ensureWebPushConfigured, webpush } from "./config";
import {
  listAdminPushSubscriptions,
  removeAdminPushSubscriptionByEndpoint,
  touchAdminPushSubscription,
} from "./subscriptions";

export type AdminPushPayload = {
  type: string;
  title: string;
  body: string;
  url: string;
  tag: string;
};

// 失效訂閱（瀏覽器端已經取消訂閱、或裝置太久沒上線）送出時推播服務會回
// 404／410，收到就直接刪掉那筆訂閱，不當成真正的錯誤。
const STALE_STATUS_CODES = new Set([404, 410]);

// 發送失敗絕對不能影響下單/取消流程：整個函式自己吞所有錯誤，只
// console.error（不印 endpoint／金鑰），永遠不 throw。呼叫端直接
// await 這支函式（跟現有 LINE 通知 sendOrderCreatedLineNotification 的
// 處理方式一樣），在同一個 serverless function 的回應送出前就等它做完，
// 不需要另外用 next/server 的 after()。
export async function sendAdminPush(payload: AdminPushPayload): Promise<{ sent: number; removed: number }> {
  let sent = 0;
  let removed = 0;
  let failed = 0;
  let subscriptionCount = 0;
  try {
    if (!ensureWebPushConfigured()) {
      console.error("sendAdminPush：VAPID 環境變數未設定，略過發送");
      return { sent, removed };
    }

    const subscriptions = await listAdminPushSubscriptions();
    subscriptionCount = subscriptions.length;
    if (!subscriptions.length) return { sent, removed };

    const message = JSON.stringify(payload);

    await Promise.all(
      subscriptions.map(async (subscription) => {
        try {
          // urgency: "high" 請推播服務（FCM 等）優先遞送，不要因為手機
          // 休眠中被當成低優先延後；TTL 3600 秒＝如果裝置真的離線超過
          // 1 小時才送達，這則通知就直接丟棄，不要等裝置恢復上線後才
          // 補送一則「過期的新訂單」通知。
          await webpush.sendNotification(
            { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
            message,
            { urgency: "high", TTL: 3600 },
          );
          sent += 1;
          await touchAdminPushSubscription(subscription.id).catch(() => {});
        } catch (error) {
          const statusCode = (error as { statusCode?: number } | null)?.statusCode;
          if (statusCode && STALE_STATUS_CODES.has(statusCode)) {
            await removeAdminPushSubscriptionByEndpoint(subscription.endpoint).catch(() => {});
            removed += 1;
            return;
          }
          failed += 1;
          console.error("sendAdminPush：單筆發送失敗", statusCode || (error instanceof Error ? error.message : "unknown"));
        }
      }),
    );
  } catch (error) {
    console.error("sendAdminPush：發送流程失敗", error instanceof Error ? error.message : "unknown");
  }
  // 精簡紀錄一行，不印 endpoint 或任何金鑰——只看得出這次是哪種通知、
  // 對幾個訂閱發送、成功幾個、失敗幾個、清掉幾個失效訂閱，方便事後對照
  // 「伺服器有沒有送」跟「手機有沒有顯示」是不是同一個問題。
  console.log(`sendAdminPush type=${payload.type} subscriptions=${subscriptionCount} sent=${sent} failed=${failed} removed=${removed}`);
  return { sent, removed };
}
