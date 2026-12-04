import "server-only";

import { sendLineReply } from "@/lib/line/client";
import { buildCuteButtonFooter } from "@/lib/line/flex-buttons";
import { createLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { buildLiveLiffUrl } from "@/lib/line/liff-url";
import { renderLivestreamReplyTemplate, type LivestreamReplyTemplates } from "@/lib/line/livestream-reply-templates";

// 「我要預購」關鍵字觸發——獨立功能，不借用 livestream-orders.ts 裡
// handleWishTrigger/handleOrderWindowTrigger 的場次判斷（預購沒有
// 「連線場次」這個概念，是系列+截止時間，視窗本身一打開就能看到哪些
// 系列已截止），所以這支比那兩支簡單：永遠回卡片，沒有「沒有開放」
// 的擋法。綁定提示交給視窗內部處理（視窗自己的 bootstrap API 會回報
// 綁定狀態），跟許願/下單視窗同一套做法。
export async function handlePreorderWindowTrigger(
  userId: string,
  replyToken: string | undefined,
  templates: LivestreamReplyTemplates,
): Promise<void> {
  if (!replyToken) return;

  const token = createLivestreamMagicLink(userId, "preorder-window");
  const url = buildLiveLiffUrl("preorder", token);

  const bubble = {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      spacing: "md",
      contents: [
        { type: "text", text: renderLivestreamReplyTemplate(templates.preorder_window_card_title), weight: "bold", size: "lg" },
        { type: "text", text: renderLivestreamReplyTemplate(templates.preorder_window_card_body), wrap: true, size: "sm", color: "#6b7280" },
      ],
    },
    footer: buildCuteButtonFooter([
      {
        key: "preorder-window",
        label: renderLivestreamReplyTemplate(templates.preorder_window_button_open),
        action: { type: "uri", label: renderLivestreamReplyTemplate(templates.preorder_window_button_open), uri: url },
      },
    ]),
  };

  await sendLineReply(replyToken, [
    { type: "flex", altText: renderLivestreamReplyTemplate(templates.preorder_window_card_title), contents: bubble },
  ]);
}
