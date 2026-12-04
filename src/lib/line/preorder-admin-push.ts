import "server-only";

import { getPreorderPushSettings } from "@/lib/line/preorder-push-settings";
import { getLineUserBindingLabel } from "@/lib/line/live-bindings";
import { sendAdminPush } from "@/lib/push/send";

// 預購視窗送出預購/匯款時推播通知管理者——沿用既有後台 PWA 推播
// （sendAdminPush，docs/module-admin-push-pwa.md），比照連線下單視窗的
// 做法。這支完全不會 throw：sendAdminPush 本身已經吞掉所有錯誤，這裡
// 外面再包一層 try/catch 純防呆，確保呼叫端（送出預購/送出匯款 API）
// 絕對不會因為推播失敗而連帶失敗。沒有做連線下單視窗那套「60秒合併」
// 機制——這次沒有被要求要做，预購本身也不像連線下單那麼容易短時間
// 連續觸發，先用簡單版本，之後真的有需要再加。
async function resolveNickname(lineUserId: string): Promise<string> {
  const binding = await getLineUserBindingLabel(lineUserId);
  return binding?.value?.trim() || "客人";
}

export async function notifyAdminCommunityPreorderSubmitted(lineUserId: string, orderNo: string): Promise<void> {
  try {
    const settings = await getPreorderPushSettings();
    if (!settings.orderSubmitted) return;
    const nickname = await resolveNickname(lineUserId);
    await sendAdminPush({
      type: "preorder_window_order",
      title: "LINE 預購",
      body: `${nickname} 送出預購（${orderNo}）`,
      url: "/backend?communityTab=preorder-window",
      tag: `preorder-window-order-${lineUserId}`,
    });
  } catch (error) {
    console.error("notifyAdminCommunityPreorderSubmitted 失敗", error instanceof Error ? error.message : "unknown");
  }
}

export async function notifyAdminCommunityPreorderRemittanceSubmitted(lineUserId: string, amount: number): Promise<void> {
  try {
    const settings = await getPreorderPushSettings();
    if (!settings.remittanceSubmitted) return;
    const nickname = await resolveNickname(lineUserId);
    // 使用者對連線下單匯款通知的要求是不顯示末五碼，這裡一併套用同一個
    // 隱私考量。
    await sendAdminPush({
      type: "preorder_window_remittance",
      title: "LINE 預購匯款申報",
      body: `${nickname} 申報匯款：NT$${Math.round(amount).toLocaleString("zh-TW")}`,
      url: "/backend?communityTab=preorder-window",
      tag: `preorder-window-remittance-${lineUserId}`,
    });
  } catch (error) {
    console.error("notifyAdminCommunityPreorderRemittanceSubmitted 失敗", error instanceof Error ? error.message : "unknown");
  }
}
