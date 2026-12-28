import "server-only";

import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { createSignedUrl, deletePrivateFiles, uploadPrivateFile } from "@/lib/supabase/storage";
import {
  downloadLineMessageContent,
  getLineUserProfile,
  sendLineReply,
  sendLineReplyText,
  type LineReplyMessage,
} from "./client";
import {
  getLivestreamBankAccounts,
  LIVESTREAM_BANK_ACCOUNT_CODES,
  LIVESTREAM_BANK_ACCOUNT_KEYS,
  LIVESTREAM_BANK_ACCOUNT_LABELS,
  type LivestreamBankAccountKey,
  type LivestreamBankAccounts,
} from "./livestream-bank-info";
import {
  getLivestreamKeywordSettings,
  type LivestreamKeywordEnabled,
  type LivestreamKeywordGroup,
  type LivestreamKeywords,
} from "./livestream-keywords";
import {
  getLivestreamReplyTemplates,
  renderLivestreamReplyTemplate,
  type LivestreamReplyTemplateKey,
  type LivestreamReplyTemplates,
} from "./livestream-reply-templates";
import { getCurrentSession, getCurrentOrMostRecentSession, resolveCurrentOrUpcomingSession } from "./livestream-sessions";
import { createLivestreamMagicLink } from "./livestream-magic-link";
import {
  effectiveLivestreamUnitPrice,
  effectiveLivestreamQuantity,
  computeLivestreamPurchaseChip,
  computeLivestreamSettlement,
  applyRemittanceReviewStatus,
} from "./livestream-pricing";
import { getUnreviewedRemittanceOrderIds } from "./livestream-remittance-review";
import { resolveLivestreamPayable } from "./livestream-remittance-deduction";
import { buildLiveLiffUrl } from "./liff-url";
import { getLineUserBindingLabel } from "./live-bindings";
import { buildCuteButtonFooter, type CuteButtonSpec } from "./flex-buttons";
import { getOrderRequiresBindSetting } from "./livestream-order-gate-settings";
import { shouldShowGachaResultButton } from "./livestream-photos";
import { handlePreorderWindowTrigger } from "./preorder-window-trigger";

// 功能一 (下單觸發) + 功能二 (LINE 圖片下單對話流程). 社群暱稱綁定/審核機制
// 已移除——真正區分客人身份的是 line_user_id 本身，nickname 欄位直接拿
// getLineUserProfile() 當下的 LINE 顯示名稱寫入，完全不讀寫
// community_line_bindings（那張表是另一套舊的記事本/社群訂單系統在用，
// 跟這裡無關，見 getLineDisplayName()）。這裡只碰全新獨立的
// community_livestream_orders / community_line_bot_states 兩張表，從不
// 寫入 community_orders/community_order_items。
//
// Every reply in this file MUST go through sendLineReply/sendLineReplyText
// (uses the incoming event's replyToken — free, doesn't count against the
// LINE OA's monthly push quota). Never sendLineUserText/sendLineUserFlex
// here — this entire feature is reply-only now (the one push it used to
// have, on order confirmation, was removed by request — see AI_HANDOFF.md).
//
// 連線代購下單改版 第一階段（目前狀態，取代之前所有版本的說明）：
// 自動辨識（vision.ts/price-ocr.ts，Anthropic 視覺辨識 + tesseract.js
// OCR 備援）整個移除，不再猜商品名稱/價格——客人在 LINE 對話裡「傳
// 照片」階段只是暫存（community_livestream_orders.order_status=
// 'staged'，product_name/unit_price 都是 null），真正的數量/單價是
// 客人自己在免登入網頁（/live/confirm，簽章連結見
// livestream-magic-link.ts）填完「送出訂單」才算數
// （submit_livestream_order RPC，202610270005 migration），商品編號
// 也是送出當下才配（見該 RPC 裡呼叫 increment_livestream_product_
// number）。下單現在需要先有「連線場次」（community_livestream_
// sessions）進行中才能開始，而且有「下單模式」
// （community_line_bot_states.order_mode）跟「閒置 10 分鐘／場次
// 結束」的惰性判斷（見 resolveOrderingGate），兩者都不寫排程、不主動
// 推播，只在客人下一次傳文字/圖片時才檢查。
//
// 「我要匯款」第三階段整個重寫，審查後再修正一輪：固定格式文字回報
// 拿掉，改成「連線/預購」兩顆按鈕（這輪只做「連線」，「預購」先回
// 「尚未開放」）→ 選銀行 Quick Reply → 秀收款帳號 +「我已經完成轉帳」
// 按鈕 →（獨立一步）確認金額「應匯金額 NT$X，你匯的金額是這個嗎？」
// +「金額正確」/「我匯的不一樣」→（選「我匯的不一樣」才會多出）輸入
// 實際金額 → 回覆末五碼 → 完成卡片。**金額是客人可以回報的，不是永遠
// 信任系統算出來的數字**——選「連線」當下系統算好的金額只是拿來問
// 「你匯的是這個嗎」，客人確認不一樣的話會改用客人自己輸入的金額
// （這樣後台的「金額不符」標示才有意義：客人真的匯錯金額時能被標記
// 出來，不會因為永遠存系統算的數字而失效）。送出當下
// （handleRemitLast5Submission 呼叫的 submit_livestream_remittance RPC，
// 202610280002 migration）會另外即時重算一次系統應收金額存成
// expected_amount_at_submit 參考紀錄，跟客人回報的 amount 分開存，後台
// 比對永遠用即時重算的金額（賣家事後改價格/採買結果都會反映），不是
// 這個存檔當下的快照。整個 insert 匯款紀錄 + 更新訂單狀態包在這支 RPC
// 單一交易裡，用 SELECT...FOR UPDATE 鎖定訂單列——LINE webhook 重送或
// 客人連點末五碼，第二次呼叫一定會看到第一次已經寫入的 remittance_id
// 而被擋下，不會產生兩筆匯款紀錄（見功能五 handleRemitStartLive 以下
// 整組函式）。
//
// 「查詢訂單」「取消訂單」第二階段整個重寫（見功能六/七
// handleOrderManageTrigger）：兩個關鍵字組現在共用同一個函式，都是回一張
// 帶簽章連結的 Flex 卡片，連去新網頁 /live/orders——客人在網頁上看到
// 「目前這一波連線」（getCurrentOrMostRecentSession）的全部訂單、每項的
// 採買/付款狀態、尚未匯款金額合計，並能修改數量／取消還沒採買、還沒
// 進入匯款流程的項目。
//
// remit_step 等待狀態不是「獨佔」文字輸入的黑洞：handleTextMessage 在
// remit_step==='await_last5'/'await_custom_amount'（這兩步是等客人打字
// 回答）時，會先比對 order/remittance/cancel/order_query/photo_confirm
// 任一組已知關鍵字，符合就自動清掉匯款狀態、照常執行該指令；remit_step
// 是 select_bank/confirm_transfer/confirm_amount（等按鈕）時已知指令
// 一樣能逃生，其餘文字直接忽略。remittance_cancel（預設「取消匯款」）
// 是明確逃生指令，任何一步都能直接退出。都是為了避免客人不小心碰到
// 「我要匯款」後卡在流程裡出不來。

export type LineWebhookEvent = {
  type?: string;
  replyToken?: string;
  source?: { userId?: string; type?: string };
  message?: { id?: string; type?: string; text?: string };
  postback?: { data?: string };
};

export const PHOTO_BUCKET = "community-livestream-photos";
const CAROUSEL_IMAGE_SIGNED_URL_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days — long enough for LINE to fetch/cache the bubble image
// 「下單模式」閒置逾時——跟 order_welcome/order_idle_closed 文案裡的
// 「10 分鐘」是同一個時間概念，改了這個數值記得文案（後台可編輯）也要
// 一併改，不然文字跟實際行為會對不上。
const IDLE_TIMEOUT_MINUTES = 10;

// 六組觸發關鍵字（下單/匯款/取消/查詢訂單/傳照片確認/取消匯款）改成
// 後台可設定——實際的預設值/讀取/fallback 邏輯都在
// src/lib/line/livestream-keywords.ts，這裡不再寫死陣列，一律透過
// getLivestreamKeywordSettings() 在 handleTextMessage 裡每則訊息抓一次
// （讀取失敗會自動 fallback 回預設值，不會直接失效）。每組現在還多了
// 一顆「啟用/停用」開關，一起在同一次呼叫裡拿到，見 matchesEnabledGroup。

function normalizeText(text: string) {
  return text.replace(/\s+/g, "").toLowerCase();
}

function matchesAny(text: string, keywords: string[]) {
  const normalized = normalizeText(text);
  if (!normalized) return false;
  return keywords.some((keyword) => normalized.includes(normalizeText(keyword)));
}

// 每組關鍵字現在多了「啟用/停用」開關（見 livestream-keywords.ts）——
// 停用的組一律當作沒匹配到，不是跳過檢查而是直接回傳 false，所以
// handleTextMessage 裡原本每一處 matchesAny(text, keywords.X) 都換成
// 呼叫這支，統一先查 enabled[group] 再真的比對關鍵字。
function matchesEnabledGroup(
  text: string,
  keywords: LivestreamKeywords,
  enabled: LivestreamKeywordEnabled,
  group: LivestreamKeywordGroup,
) {
  if (!enabled[group]) return false;
  return matchesAny(text, keywords[group]);
}

// 社群綁定功能上線這輪：「綁定」「開通」「加入社群」「註冊」從 order
// 組的預設值移除、改放進新的 bind 組，但正式環境資料庫可能還留著舊
// 設定（order 組裡還有這幾個詞）——比對 order 組時先排除掉「同時存在於
// bind 組」的詞，避免舊設定讓「綁定」被誤判成下單。bind 組本身要排在
// 這支之前先檢查（見 handleTextMessage），兩層保護疊在一起。
function matchesOrderGroupExcludingBindWords(
  text: string,
  keywords: LivestreamKeywords,
  enabled: LivestreamKeywordEnabled,
) {
  if (!enabled.order) return false;
  const bindWords = new Set(keywords.bind.map((word) => normalizeText(word)));
  const orderWordsExcludingBind = keywords.order.filter((word) => !bindWords.has(normalizeText(word)));
  return matchesAny(text, orderWordsExcludingBind);
}


async function reply(replyToken: string | undefined, text: string) {
  if (!replyToken) return;
  await sendLineReplyText(replyToken, text);
}

// 13 則客人會實際看到的「主要流程」文案改成後台可編輯（見
// livestream-reply-templates.ts）；系統內部的錯誤/邊界文案不在這套機制
// 裡，繼續直接呼叫上面的 reply() 寫死文字。templates 一律由呼叫鏈最上層
// （handleTextMessage/handleImageMessage/handlePostback，三個 handleLineEvent
// 會分派到的入口）各自查一次、往下傳，不在每個訊息各自查一次資料庫。
async function replyTemplate(
  replyToken: string | undefined,
  templates: LivestreamReplyTemplates,
  key: LivestreamReplyTemplateKey,
  vars?: Record<string, string>,
) {
  await reply(replyToken, renderLivestreamReplyTemplate(templates[key], vars));
}

export type SupabaseService = ReturnType<typeof createSupabaseServiceClient>;

// Shared by the backend's DELETE /api/backend/community/livestream-orders/[id]
// route (admin-initiated delete) and 功能六's LINE self-cancel flow below —
// one hard delete, no separate "safe delete" RPC (this table is a brand-new,
// simple, fully independent design, unlike the older community_orders/
// community_order_items safe-delete path). Requires the delete grant added
// in 202609300003_community_livestream_orders_delete_grant.sql.
export async function deleteLivestreamOrder(supabase: SupabaseService, orderId: string): Promise<boolean> {
  const { error } = await supabase.from("community_livestream_orders").delete().eq("id", orderId);
  return !error;
}

// 不再有「社群暱稱審核」這道關卡——真正區分客人身份的是 line_user_id
// 本身（LINE 帳號的唯一識別碼，沒辦法偽造），暱稱只是疊加上去給人看的
// 標籤。community_line_bindings 是另一套舊的記事本/社群訂單系統在用
// （統一綁定之後資料已搬移到 community_line_identities，舊表保留但不再
// 讀寫），這裡完全不碰那張表——nickname 欄位直接拿客人當下的 LINE
// 顯示名稱寫入即可。
async function getLineDisplayName(userId: string): Promise<string> {
  const profile = await getLineUserProfile(userId);
  return profile?.displayName || "客人";
}

// 第三階段審查修正：金額確認拆成獨立一步，不能讓客人覺得「選完銀行跟
// 確認金額是同一件事」——select_bank（選銀行）→ confirm_transfer（秀
// 收款帳號 + 「我已經完成轉帳」按鈕）→ confirm_amount（秀「應匯金額
// NT$X，你匯的金額是這個嗎？」+「金額正確」/「我匯的不一樣」兩顆
// 按鈕）→（選「我匯的不一樣」才會多出）await_custom_amount（等客人
// 輸入實際金額文字）→ await_last5（等末五碼文字）。
type RemitStep = "select_bank" | "confirm_transfer" | "confirm_amount" | "await_custom_amount" | "await_last5";
type RemitKind = "live" | "preorder";

type BotState = {
  // 連線代購下單改版：「下單模式」狀態——order_mode==="ordering" 代表
  // 這個客人按過「我要下單」、還在閒置逾時/場次結束之前；
  // order_session_id 記錄當初是在哪一場按的（場次結束的判斷要用這個，
  // 不是重新查「現在有沒有進行中的場次」，避免客人正在填照片的途中
  // 下一場剛好開始又被誤判成「還在進行」）；order_last_activity_at 是
  // 「我要下單」「傳照片」「傳好了」任一動作的最後時間，給 10 分鐘
  // 閒置判斷用；order_burst_replied 是「這一輪照片有沒有回過『收到
  // 囉』」的旗標，靠 UPDATE ... WHERE order_burst_replied=false 的原子
  // 寫法決定誰來回覆（見 handleImageMessage）。
  order_mode: "ordering" | null;
  order_session_id: string | null;
  order_last_activity_at: string | null;
  order_burst_replied: boolean;
  // 第三階段：匯款流程的對話狀態機，取代第一、二階段沿用的
  // awaiting_remittance_last5/remittance_order_ids（固定格式文字回報
  // 整個拿掉了）。審查後再修正一輪：remit_step 是 null 代表沒有在跑
  // 匯款流程；有值時依序 select_bank（等客人點銀行 Quick Reply）→
  // confirm_transfer（等客人點「我已經完成轉帳」）→ confirm_amount（等
  // 客人點「金額正確」/「我匯的不一樣」）→（選「我匯的不一樣」才會
  // 多出）await_custom_amount（等客人輸入實際金額文字）→ await_last5
  // （等客人輸入末五碼文字）。remit_expected_amount 一開始存選「連線」
  // 那一刻系統算好的金額，拿來在 confirm_amount 這步問客人「是不是匯了
  // 這個數字」；客人選「我匯的不一樣」的話，await_custom_amount 驗證
  // 通過後會覆蓋成客人自己輸入的金額——到 await_last5 這步時，這個欄位
  // 的值永遠是「客人最終確認要回報的金額」，不是固定的系統快照。
  // remit_order_ids 是選「連線」那一刻涵蓋的訂單 id 快照，送出當下直接
  // 信任這份快照（跟其他地方「觸發時快照、不即時重算」的慣例一致），
  // 但送出當下會透過 RPC 重新鎖定+檢查這批訂單是否仍然合法。
  remit_step: RemitStep | null;
  remit_kind: RemitKind | null;
  remit_bank: LivestreamBankAccountKey | null;
  remit_expected_amount: number | null;
  remit_order_ids: string[] | null;
  // 連線下單視窗上線後：舊的「聊天室直接傳照片」方式停用，客人傳照片
  // 一律回覆「下單改用視窗」提示卡，這個欄位記上次回覆這張卡片的時間，
  // 同一位客人 10 分鐘內只回覆一次（見 handleImageMessage），避免連續
  // 傳多張照片時洗版。跟 order_mode/order_last_activity_at 這組舊欄位
  // 完全獨立，不互相影響。
  legacy_photo_notice_sent_at: string | null;
};

async function getBotState(supabase: SupabaseService, userId: string): Promise<BotState> {
  const { data } = await supabase
    .from("community_line_bot_states")
    .select(
      "order_mode, order_session_id, order_last_activity_at, order_burst_replied, remit_step, remit_kind, remit_bank, remit_expected_amount, remit_order_ids, legacy_photo_notice_sent_at",
    )
    .eq("line_user_id", userId)
    .maybeSingle();
  const row = data as (BotState & Record<string, unknown>) | null;
  return {
    order_mode: row?.order_mode === "ordering" ? "ordering" : null,
    order_session_id: typeof row?.order_session_id === "string" ? row.order_session_id : null,
    order_last_activity_at: typeof row?.order_last_activity_at === "string" ? row.order_last_activity_at : null,
    order_burst_replied: Boolean(row?.order_burst_replied),
    remit_step: (
      ["select_bank", "confirm_transfer", "confirm_amount", "await_custom_amount", "await_last5"] as string[]
    ).includes(String(row?.remit_step))
      ? (row?.remit_step as RemitStep)
      : null,
    remit_kind: row?.remit_kind === "live" || row?.remit_kind === "preorder" ? row.remit_kind : null,
    remit_bank: (LIVESTREAM_BANK_ACCOUNT_KEYS as string[]).includes(String(row?.remit_bank))
      ? (row?.remit_bank as LivestreamBankAccountKey)
      : null,
    remit_expected_amount:
      row?.remit_expected_amount === null || row?.remit_expected_amount === undefined ? null : Number(row.remit_expected_amount),
    remit_order_ids: Array.isArray(row?.remit_order_ids) ? row.remit_order_ids : null,
    legacy_photo_notice_sent_at: typeof row?.legacy_photo_notice_sent_at === "string" ? row.legacy_photo_notice_sent_at : null,
  };
}

async function setBotState(supabase: SupabaseService, userId: string, patch: Partial<BotState>) {
  await supabase
    .from("community_line_bot_states")
    .upsert({ line_user_id: userId, ...patch }, { onConflict: "line_user_id" });
}

// 匯款流程結束（完成/取消/逃生）時用來一次清空全部 remit_* 欄位。
function clearRemitState(): Partial<BotState> {
  return { remit_step: null, remit_kind: null, remit_bank: null, remit_expected_amount: null, remit_order_ids: null };
}

// ---------------------------------------------------------------------------
// 連線代購下單改版：閒置／場次結束的「惰性判斷」——不寫排程、不主動
// 推播，只在客人下一次傳文字/圖片時才檢查。只套用在 order_mode===
// "ordering" 這個狀態，不改變其他任何既有流程（查詢/取消/匯款）的行為。
// postback（例如既有「取消這項」按鈕）不經過這裡——語意上跟下單模式
// 閒置與否無關，中斷它只會讓既有的取消流程體驗變差。
//
// 回傳 true 代表「這次事件請照常往下處理」；回傳 false 代表這次事件已經
// 被這支函式吃掉（場次結束/閒置關閉的提示已經回覆過），呼叫端要直接
// return，不要再處理這次事件本身的內容（例如這次傳的照片不存、這次的
// 文字不比對任何關鍵字）——這是刻意的簡化，不是逐字規格要求，細節在
// AI_HANDOFF.md 有記錄，供使用者核對是否符合預期。
// ---------------------------------------------------------------------------

async function resolveOrderingGate(
  supabase: SupabaseService,
  userId: string,
  replyToken: string | undefined,
  templates: LivestreamReplyTemplates,
  state: BotState,
  keywords: LivestreamKeywords,
): Promise<boolean> {
  if (state.order_mode !== "ordering") return true;

  if (state.order_session_id) {
    const { data: session } = await supabase
      .from("community_livestream_sessions")
      .select("is_active")
      .eq("id", state.order_session_id)
      .maybeSingle();
    // 「場次結束」改成看這個場次是否還是開啟狀態（is_active），不再比
    // ends_at 跟現在時間——場次可能在 ends_at 之前就被後台手動關閉，也
    // 可能 ends_at 已過仍保持開啟（繼續開放下單）。
    const ended = !session || !(session as { is_active: boolean }).is_active;
    if (ended) {
      const { data: stagedRows } = await supabase
        .from("community_livestream_orders")
        .select("id, photo_storage_path")
        .eq("line_user_id", userId)
        .eq("order_status", "staged");
      const rows = (stagedRows as { id: string; photo_storage_path: string | null }[] | null) || [];
      if (rows.length) {
        await supabase
          .from("community_livestream_orders")
          .delete()
          .in("id", rows.map((row) => row.id));
        const paths = rows.map((row) => row.photo_storage_path).filter((path): path is string => Boolean(path));
        await deletePrivateFiles(PHOTO_BUCKET, paths);
      }
      await setBotState(supabase, userId, { order_mode: null, order_session_id: null, order_burst_replied: false });
      await replyTemplate(replyToken, templates, "order_session_ended", { 數量: String(rows.length) });
      return false;
    }
  }

  if (state.order_last_activity_at) {
    const idleMs = Date.now() - new Date(state.order_last_activity_at).getTime();
    if (idleMs > IDLE_TIMEOUT_MINUTES * 60 * 1000) {
      const { count } = await supabase
        .from("community_livestream_orders")
        .select("id", { count: "exact", head: true })
        .eq("line_user_id", userId)
        .eq("order_status", "staged");
      // 只清 order_mode，不清 staged 照片、不清 order_session_id——客人
      // 緊接著的下一則訊息（例如馬上按「傳好了」）會直接通過上面的
      // state.order_mode !== "ordering" 檢查、正常往下跑，不會被二次
      // 攔截，這樣「暫存照片保留，客人隨時按「傳好了」都能進確認頁」
      // 才會成立。
      await setBotState(supabase, userId, { order_mode: null });
      const idleText = renderLivestreamReplyTemplate(templates.order_idle_closed, { 數量: String(count || 0) });
      // 還有暫存照片時附上「傳好了」卡片按鈕，客人不用自己打字——跟
      // 「我要下單」「收到照片」那兩則提醒同一套 buildPhotoConfirmBubble。
      // 0 張時維持純文字，沒有東西可以確認、按了也只會撲空。
      if (replyToken && count) {
        await sendLineReply(replyToken, [
          { type: "flex", altText: idleText, contents: buildPhotoConfirmBubble(idleText, keywords) },
        ]);
      } else {
        await reply(replyToken, idleText);
      }
      return false;
    }
  }

  return true;
}

// 「傳好了」卡片按鈕——原本是 Quick Reply，這輪改成跟其他卡片一樣的
// 一般 Flex 按鈕（buildCuteButtonFooter），三個會用到的地方（下單歡迎、
// 收到照片、閒置關閉提醒）共用同一個 bubble 產生器。用後台可設定的
// photo_confirm 關鍵字組的第一個詞當按鈕送出的文字，不寫死「傳好了」
// 三個字，這樣即使管理員改了關鍵字設定，按鈕送出的文字還是會命中對應
// 的指令。
function photoConfirmButtonSpec(keywords: LivestreamKeywords): CuteButtonSpec {
  const text = keywords.photo_confirm[0] || "傳好了";
  return { key: "photo_confirm", label: "傳好了", action: { type: "message", label: "傳好了", text } };
}

function buildPhotoConfirmBubble(text: string, keywords: LivestreamKeywords): Record<string, unknown> {
  return {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      spacing: "md",
      contents: [{ type: "text", text, wrap: true, size: "sm" }],
    },
    footer: buildCuteButtonFooter([photoConfirmButtonSpec(keywords)]),
  };
}

// ---------------------------------------------------------------------------
// 功能一：下單觸發（不再需要任何綁定/審核）——這次改版新增「要先有進行中
// 的連線場次」這個門檻，有的話才開啟下單模式。
// ---------------------------------------------------------------------------

async function handleOrderTrigger(
  supabase: SupabaseService,
  userId: string,
  replyToken: string | undefined,
  templates: LivestreamReplyTemplates,
  keywords: LivestreamKeywords,
) {
  const session = await getCurrentSession(supabase);
  if (!session) {
    await replyTemplate(replyToken, templates, "order_no_session");
    return;
  }

  // 下單前必須先綁定（後台「社群綁定」頁可關閉，預設開啟）——沒有進行
  // 中場次時完全不檢查綁定，維持既有「目前沒有進行中的連線」回覆優先
  // （沒有場次本來就沒辦法下單，不用讓客人先去綁定）。
  if (await getOrderRequiresBindSetting()) {
    const binding = await getLineUserBindingLabel(userId);
    if (!binding) {
      await handleOrderRequiresBindTrigger(userId, replyToken, templates);
      return;
    }
  }

  await setBotState(supabase, userId, {
    order_mode: "ordering",
    order_session_id: session.id,
    order_last_activity_at: new Date().toISOString(),
    order_burst_replied: false,
  });

  if (replyToken) {
    const welcomeText = renderLivestreamReplyTemplate(templates.order_welcome);
    await sendLineReply(replyToken, [
      { type: "flex", altText: welcomeText, contents: buildPhotoConfirmBubble(welcomeText, keywords) },
    ]);
  }
}

// 未綁定時擋下下單——不寫入任何 order_mode/暫存狀態，純粹回一張「先
// 綁定」卡片，跟 handleBindTrigger 的卡片不同：這裡只有一顆按鈕
// 【綁定】（一定是未綁定狀態，沒有「修改」可選），而且連結帶
// next=order，讓 /live/bind 頁面綁定成功後能自動幫客人傳「我要下單」，
// 不用客人自己再做一次（見 live-bind-form.tsx）。
async function handleOrderRequiresBindTrigger(
  userId: string,
  replyToken: string | undefined,
  templates: LivestreamReplyTemplates,
) {
  const bindToken = createLivestreamMagicLink(userId, "bind");
  const bindUrl = buildLiveLiffUrl("bind", bindToken, { mode: "bind", next: "order" });

  const bubble = {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      spacing: "md",
      contents: [
        { type: "text", text: renderLivestreamReplyTemplate(templates.order_requires_bind_title), weight: "bold", size: "lg" },
        {
          type: "text",
          text: renderLivestreamReplyTemplate(templates.order_requires_bind_body),
          wrap: true,
          size: "sm",
          color: "#6b7280",
        },
      ],
    },
    footer: buildCuteButtonFooter([
      {
        key: "bind",
        label: renderLivestreamReplyTemplate(templates.bind_button_bind),
        action: { type: "uri", label: renderLivestreamReplyTemplate(templates.bind_button_bind), uri: bindUrl },
      },
    ]),
  };

  if (replyToken) {
    await sendLineReply(replyToken, [
      { type: "flex", altText: renderLivestreamReplyTemplate(templates.order_requires_bind_title), contents: bubble },
    ]);
  }
}

// ---------------------------------------------------------------------------
// 功能二：LINE 圖片下單——2026-12-03 連線下單視窗上線後，這個「聊天室
// 直接傳照片」的舊下單方式整個停用（只關入口，不刪程式碼，見下面
// handleImageMessageLegacyStaging 原樣保留）。客人在聊天室傳照片時
// 一律回覆「下單改用視窗」提示卡，引導去新視窗的「下單」分頁；同一位
// 客人 10 分鐘內只回覆一次（legacy_photo_notice_sent_at），避免連續
// 傳多張照片時洗版。刻意不檢查 order_mode/resolveOrderingGate——這些
// 是舊流程才有意義的狀態，新行為對任何客人傳任何照片都一樣，不管他
// 有沒有按過舊的「我要下單」。
// ---------------------------------------------------------------------------

async function handleImageMessage(
  supabase: SupabaseService,
  userId: string,
  replyToken: string | undefined,
  messageId: string,
) {
  if (!messageId) return;
  if (!replyToken) return;

  const state = await getBotState(supabase, userId);
  const lastNoticeAt = state.legacy_photo_notice_sent_at;
  if (lastNoticeAt && Date.now() - new Date(lastNoticeAt).getTime() < 10 * 60 * 1000) return;

  const templates = await getLivestreamReplyTemplates();
  const token = createLivestreamMagicLink(userId, "order-window");
  const url = buildLiveLiffUrl("order", token);

  const bubble = {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      spacing: "md",
      contents: [
        { type: "text", text: renderLivestreamReplyTemplate(templates.order_window_legacy_photo_title), weight: "bold", size: "lg" },
        { type: "text", text: renderLivestreamReplyTemplate(templates.order_window_legacy_photo_body), wrap: true, size: "sm", color: "#6b7280" },
      ],
    },
    footer: buildCuteButtonFooter([
      {
        key: "order-window",
        label: renderLivestreamReplyTemplate(templates.order_window_button_open),
        action: { type: "uri", label: renderLivestreamReplyTemplate(templates.order_window_button_open), uri: url },
      },
    ]),
  };

  await sendLineReply(replyToken, [
    { type: "flex", altText: renderLivestreamReplyTemplate(templates.order_window_legacy_photo_title), contents: bubble },
  ]);
  await setBotState(supabase, userId, { legacy_photo_notice_sent_at: new Date().toISOString() });
}

// 舊版「聊天室直接傳照片」下單——2026-12-03 起不再被呼叫（上面的新
// handleImageMessage 取代了它在 webhook 分派裡的位置），但程式碼完整
// 保留，只是改個名字避免跟新函式同名：舊流程還沒驗證穩定前不刪除，
// 真的要還原「傳照片直接暫存」這個行為的話，把 webhook 分派（功能二
// 區塊最前面那個呼叫點）改回呼叫這支就好，不用重寫。照片暫存成
// order_status='staged' 的客人端清理邏輯（場次結束清暫存照片等）
// 完全沒有跟著動，跟這支函式有沒有被呼叫無關。
async function handleImageMessageLegacyStaging(
  supabase: SupabaseService,
  userId: string,
  replyToken: string | undefined,
  messageId: string,
) {
  if (!messageId) return;

  const templates = await getLivestreamReplyTemplates();
  const { keywords } = await getLivestreamKeywordSettings();
  const state = await getBotState(supabase, userId);

  const shouldProceed = await resolveOrderingGate(supabase, userId, replyToken, templates, state, keywords);
  if (!shouldProceed) return;

  // 沒有在下單模式（沒按過「我要下單」，或已經被上面的惰性判斷清掉）：
  // 完全不處理、不下載、不存檔、不回覆。
  if (state.order_mode !== "ordering") return;

  const content = await downloadLineMessageContent(messageId);
  if (!content) {
    await reply(replyToken, "圖片下載失敗，請重新傳送一次。");
    return;
  }

  const storagePath = `${userId}/${messageId}.jpg`;
  try {
    await uploadPrivateFile(PHOTO_BUCKET, storagePath, content.buffer, content.contentType);
  } catch {
    await reply(replyToken, "圖片儲存失敗，請稍後再試一次。");
    return;
  }

  const displayName = await getLineDisplayName(userId);

  // product_name/unit_price 保持 null——不再辨識，交給客人在確認頁填；
  // 商品編號（{LINE顯示名稱}-商品{N}）也延後到「送出訂單」當下才產生
  // （見 submit_livestream_order RPC），避免客人移除照片後編號出現空洞。
  const { error: insertError } = await supabase.from("community_livestream_orders").insert({
    line_user_id: userId,
    line_display_name: displayName,
    nickname: displayName,
    quantity: 1,
    photo_storage_path: storagePath,
    source: "line",
    order_status: "staged",
  });
  if (insertError) {
    await reply(replyToken, "圖片處理失敗，請稍後再試一次。");
    return;
  }

  await setBotState(supabase, userId, { order_last_activity_at: new Date().toISOString() });

  // 原子「搶」這一輪第一張的回覆權：UPDATE ... WHERE order_burst_replied
  // = false ... RETURNING 本身是單一 SQL 陳述式，客人一次傳很多張、LINE
  // 同時打來多個 webhook 事件時，Postgres 對同一列的並行寫入會自動
  // 排隊，只有一次呼叫會真的把 false 改成 true、拿回非空結果——那一次
  // 才負責回覆，其餘完全安靜。
  const { data: claimed } = await supabase
    .from("community_line_bot_states")
    .update({ order_burst_replied: true })
    .eq("line_user_id", userId)
    .eq("order_burst_replied", false)
    .select("line_user_id");

  if (claimed && claimed.length > 0 && replyToken) {
    const photoFirstText = renderLivestreamReplyTemplate(templates.order_photo_first);
    await sendLineReply(replyToken, [
      { type: "flex", altText: photoFirstText, contents: buildPhotoConfirmBubble(photoFirstText, keywords) },
    ]);
  }
}

type PhotoNameOrderRow = {
  id: string;
  product_name: string | null;
  photo_storage_path: string | null;
};

// 共用清單項目樣式：小縮圖在左、商品名稱在右的橫向排列——比照舊版
// （還有數量按鈕時）buildOrderItemBlock 用過的尺寸（60px 小圖），只是
// 拿掉了數量/按鈕，純粹是圖片+名稱。「傳好了」確認清單跟「我要匯款」
// 清單都呼叫這同一支函式，不要各自維護一份——兩邊樣式理應完全一致。
// 跟 buildOrderListBubble 的 separator 搭配組成一項接一項往下排的直向
// 清單（不是橫向滑動的 Carousel，橫向排列只發生在單一項目內部）。
// 沒有照片的訂單不顯示壞圖——直接省略圖片，整列只剩商品名稱文字。
async function buildPhotoNameItemBlock(row: PhotoNameOrderRow): Promise<object> {
  const imageUrl = row.photo_storage_path
    ? await createSignedUrl(PHOTO_BUCKET, row.photo_storage_path, CAROUSEL_IMAGE_SIGNED_URL_TTL_SECONDS)
    : null;

  const rowContents: object[] = [];
  if (imageUrl) {
    rowContents.push({ type: "image", url: imageUrl, size: "60px", aspectMode: "cover", aspectRatio: "1:1", flex: 0 });
  }
  rowContents.push({
    type: "box",
    layout: "vertical",
    flex: 1,
    justifyContent: "center",
    contents: [{ type: "text", text: row.product_name || "商品", weight: "bold", wrap: true, size: "sm" }],
  });

  return { type: "box", layout: "horizontal", spacing: "md", contents: rowContents };
}

// 「傳好了」（功能四）：客人傳完照片後觸發，查這個人目前 order_status=
// 'staged' 的筆數——沒有就回「還沒收到照片」；有的話產生一個免登入的
// 確認頁簽章連結（60 分鐘內有效，見 livestream-magic-link.ts），回一張
// Flex 卡片附「確認數量」按鈕開網頁，照片要等客人在那個網頁按「送出
// 訂單」才真的變成正式訂單（見 /api/live/confirm/submit）。
// order_burst_replied 重置成 false，讓客人之後如果還會繼續傳新照片，
// 下一輪的「第一張」能再回覆一次「收到囉」——order_mode 不在這裡清除，
// 客人可能還會繼續傳照片，要撐到閒置逾時或場次結束才清掉（見
// resolveOrderingGate）。
async function handlePhotoConfirmTrigger(
  supabase: SupabaseService,
  userId: string,
  replyToken: string | undefined,
  templates: LivestreamReplyTemplates,
) {
  const { count, error } = await supabase
    .from("community_livestream_orders")
    .select("id", { count: "exact", head: true })
    .eq("line_user_id", userId)
    .eq("order_status", "staged");

  if (error) {
    await reply(replyToken, "查詢失敗，請稍後再試一次。");
    return;
  }

  if (!count) {
    await replyTemplate(replyToken, templates, "photo_confirm_empty");
    return;
  }

  await setBotState(supabase, userId, { order_burst_replied: false });

  const token = createLivestreamMagicLink(userId, "order-confirm");
  const confirmUrl = buildLiveLiffUrl("confirm", token);

  const bubble = {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      spacing: "md",
      contents: [
        { type: "text", text: `收到 ${count} 張照片`, weight: "bold", size: "lg" },
        {
          type: "text",
          text: renderLivestreamReplyTemplate(templates.order_photo_confirm_card),
          wrap: true,
          size: "sm",
          color: "#6b7280",
        },
      ],
    },
    footer: buildCuteButtonFooter([
      { key: "confirm_quantity", label: "確認數量", action: { type: "uri", label: "確認數量", uri: confirmUrl } },
    ]),
  };

  if (replyToken) {
    await sendLineReply(replyToken, [{ type: "flex", altText: `收到 ${count} 張照片`, contents: bubble }]);
  }
}

// 匯款/取消訂單清單共用的 Flex 容器——把已經組好的 item block 陣列接上
// separator 包成一個直向堆疊的 bubble。原本也被「好了」的數量確認清單
// 共用，那個功能整組移除後，這支純容器函式本身還有用（匯款清單繼續
// 靠它），所以留著。
function buildOrderListBubble(itemBlocks: object[]) {
  const bodyContents: object[] = [];
  itemBlocks.forEach((block, index) => {
    if (index > 0) bodyContents.push({ type: "separator", margin: "lg" });
    bodyContents.push(block);
  });
  return {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      spacing: "lg",
      contents: bodyContents,
    },
  };
}

// ---------------------------------------------------------------------------
// 功能六/七：查詢訂單／取消訂單 — 第三版 階段二全面改版：把「目前這一波
// 連線」（跟 /live/orders 網頁同一個 getCurrentOrMostRecentSession 定義）
// 的全部 submitted 訂單用 Flex carousel 列在聊天室裡，每項同時顯示「採買
// 狀態」與「付款狀態」兩個標籤（舊版只有一個狀態標籤，已匯款會蓋掉採買
// 狀態，是這輪要修的問題）；再依付款狀態分成「還沒匯款」「已匯款」兩組
// 卡片。容量保護沿用上一輪「筆數上限 + 位元組上限」的精神，擴大成「多
// 筆縮圖/多張卡片/多則訊息」三層：前 QUERY_PHOTO_CUTOFF 筆帶縮圖，之後
// 改用不帶縮圖的精簡列；每張 bubble 筆數上限依是否帶縮圖而不同；多張
// bubble 依實測位元組大小切分成最多 QUERY_MAX_MESSAGES 則訊息；真的放不
// 下的部分併入最後一張「還有 N 樣」提示卡；任何一則訊息組好後仍超過
// QUERY_HARD_FALLBACK_BYTES 就整個退回最精簡的純文字＋按鈕訊息，確保
// 客人一定會收到東西。
// order_manage_card 這個文案 key 不再被使用（新卡片是直接列商品，沒有
// 一句說明文字可以放）——刻意保留 key 本身不刪，避免後台已存的設定/
// 畫面跟著報錯。
// ---------------------------------------------------------------------------

type OrderManageRow = {
  id: string;
  product_name: string | null;
  photo_storage_path: string | null;
  quantity: number;
  customer_unit_price: number | null;
  seller_unit_price: number | null;
  unit_price: number | null;
  purchased_quantity: number | null;
  paid_amount: number;
  refunded_at: string | null;
  refunded_amount: number | null;
  product_category: string | null;
  gacha_result_image_url: string | null;
};

// 兩個標籤的底色——tone 名稱跟 livestream-pricing.ts 的
// LivestreamPurchaseChipTone/LivestreamPaymentChipTone 共用同一組字面值，
// 顏色跟 /live/orders 網頁（live-orders-view.tsx 的 CHIP_TONE_STYLE）故意
// 保持一致，讓客人在聊天室跟網頁看到的顏色不會對不起來。
const QUERY_CHIP_TONE_BG: Record<string, string> = {
  pending: "#eef0f4",
  done: "#e9f8ef",
  out: "#ffe9e9",
  partial: "#fff9df",
  paid: "#ffebf1",
  attention: "#fff4e6",
  confirming: "#fff4e6",
};

// 「看扭到什麼」小按鈕——比 flex-buttons.ts 的 buildCuteButton 更小一號
// （那支是整張卡片 footer 用的大按鈕），刻意不共用：這顆要塞進每一筆
// 商品列裡面，筆數多時大按鈕的 padding 會明顯拖累位元組大小。
// displayText 故意不給，避免客人聊天室多一句自己的發言（跟使用者這輪
// 的要求一致）。
function buildGachaResultButtonBox(orderId: string): object {
  return {
    type: "box",
    layout: "vertical",
    backgroundColor: "#ffebf1",
    borderColor: "#ff8fb3",
    borderWidth: "1px",
    cornerRadius: "xxl",
    paddingTop: "4px",
    paddingBottom: "4px",
    paddingStart: "10px",
    paddingEnd: "10px",
    flex: 0,
    margin: "xs",
    action: { type: "postback", label: "看扭到什麼", data: `action=gacha_result&id=${orderId}` },
    contents: [{ type: "text", text: "看扭到什麼", size: "xxs", color: "#111111", weight: "bold", align: "center", wrap: false }],
  };
}

function buildQueryChipBox(label: string, tone: string): object {
  return {
    type: "box",
    layout: "vertical",
    backgroundColor: QUERY_CHIP_TONE_BG[tone] || QUERY_CHIP_TONE_BG.pending,
    cornerRadius: "xxl",
    paddingTop: "3px",
    paddingBottom: "3px",
    paddingStart: "10px",
    paddingEnd: "10px",
    flex: 0,
    contents: [{ type: "text", text: label, size: "xxs", color: "#111111", weight: "bold", align: "center", wrap: false }],
  };
}

// 每一項商品一列：有縮圖時跟原本排版一樣；超過 QUERY_PHOTO_CUTOFF 筆之後
// hasPhoto=false，整個跳過圖片元件組出精簡列（商品名稱/單價×數量/兩個
// 狀態標籤仍然齊全，只是少了縮圖），讓同一次回覆能塞進更多筆。縮圖永遠
// 是商品原圖（photo_storage_path），不會被扭蛋照片覆蓋——扭蛋照片改成
// 用 shouldShowGachaResultButton 判斷要不要多顯示一顆「看扭到什麼」
// postback 按鈕，點了才用另一個 postback（action=gacha_result）回傳
// 圖片訊息，不在這裡處理。
async function buildQueryItemRow(row: OrderManageRow, hasPhoto: boolean, unreviewedOrderIds: Set<string>): Promise<object> {
  const imageUrl =
    hasPhoto && row.photo_storage_path
      ? await createSignedUrl(PHOTO_BUCKET, row.photo_storage_path, CAROUSEL_IMAGE_SIGNED_URL_TTL_SECONDS)
      : null;
  const effectiveUnitPrice = effectiveLivestreamUnitPrice(row.seller_unit_price, row.customer_unit_price, row.unit_price);
  const isPartial = row.purchased_quantity !== null && row.purchased_quantity > 0 && row.purchased_quantity < row.quantity;
  const quantityText = isPartial ? `買到 ${row.purchased_quantity}` : String(row.quantity);
  const priceText = effectiveUnitPrice === null ? `單價未定 × ${quantityText}` : `NT$${effectiveUnitPrice} × ${quantityText}`;

  const purchaseChip = computeLivestreamPurchaseChip(row.purchased_quantity, row.quantity);
  const settlement = applyRemittanceReviewStatus(
    computeLivestreamSettlement({
      effectiveUnitPrice,
      quantity: row.quantity,
      purchasedQuantity: row.purchased_quantity,
      paidAmount: row.paid_amount,
      refundedAt: row.refunded_at,
      refundedAmount: row.refunded_amount,
    }),
    unreviewedOrderIds.has(row.id),
  );

  const rowContents: object[] = [];
  if (imageUrl) {
    rowContents.push({ type: "image", url: imageUrl, size: "52px", aspectMode: "cover", aspectRatio: "1:1", flex: 0 });
  }
  const detailContents: object[] = [
    { type: "text", text: row.product_name || "商品", weight: "bold", size: "sm", wrap: true },
    {
      type: "box",
      layout: "horizontal",
      margin: "xs",
      alignItems: "center",
      contents: [
        { type: "text", text: priceText, size: "xs", color: "#6b7280", wrap: true, flex: 1 },
        {
          type: "box",
          layout: "horizontal",
          spacing: "xs",
          flex: 0,
          contents: [
            buildQueryChipBox(purchaseChip.label, purchaseChip.tone),
            buildQueryChipBox(settlement.paymentChip.label, settlement.paymentChip.tone),
          ],
        },
      ],
    },
  ];
  if (shouldShowGachaResultButton({ productCategory: row.product_category, gachaResultImageUrl: row.gacha_result_image_url })) {
    detailContents.push({ type: "box", layout: "horizontal", contents: [buildGachaResultButtonBox(row.id)] });
  }
  rowContents.push({
    type: "box",
    layout: "vertical",
    flex: 1,
    justifyContent: "center",
    contents: detailContents,
  });

  return { type: "box", layout: "horizontal", spacing: "sm", alignItems: "center", contents: rowContents };
}

// 容量參數：
// - QUERY_PHOTO_CUTOFF：全部（兩組合計）排在前面的筆數才帶縮圖，之後
//   改精簡列，讓整次回覆能塞進更多筆（目標 250 筆以上）。
// - QUERY_ITEMS_PER_BUBBLE_PHOTO/COMPACT：每張 bubble 的筆數上限，精簡列
//   因為少了圖片元件、單筆體積小很多，可以放更多筆。
// - QUERY_MAX_BYTES_PER_MESSAGE：每則訊息 JSON 的目標上限（LINE 單則
//   Flex 訊息硬限制是 50KB，這裡抓更保守的門檻留餘裕）。
// - QUERY_MAX_MESSAGES：一次 reply 最多幾則訊息。
// - QUERY_HARD_FALLBACK_BYTES：任何一則訊息組好後實測仍超過這個門檻，
//   代表容量保護機制本身出了狀況（理論上不該發生），整個回覆退回最精簡
//   的純文字＋按鈕，絕對不能讓客人完全沒反應。
const QUERY_PHOTO_CUTOFF = 60;
const QUERY_ITEMS_PER_BUBBLE_PHOTO = 8;
const QUERY_ITEMS_PER_BUBBLE_COMPACT = 24;
const QUERY_MAX_BYTES_PER_MESSAGE = 35_000;
const QUERY_MAX_MESSAGES = 5;
const QUERY_HARD_FALLBACK_BYTES = 45_000;

function flexJsonByteSize(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), "utf8");
}

// 把排好順序的兩組 rows（unpaidRows 已經把「不需匯款」的缺貨項目排到組
// 內最後）組成一串 bubble：第一張 bubble 頂端加場次名稱＋「共 N 樣商品」
// （整次回覆只加一次，不是每組都加）；每組第一張 bubble 加組標題；每組
// 最後一張 bubble 加這組的金額摘要；「還沒匯款」組的每張 bubble 都附上
// 按鈕（兩個按鈕的顯示條件是全域的，不是逐張 bubble 各自判斷）。回傳值
// 同時附上每張 bubble 代表的筆數，方便之後算「還有 N 樣」要算進去的筆數。
async function buildQueryBubbles(
  sessionName: string,
  totalCount: number,
  unpaidRows: OrderManageRow[],
  paidRows: OrderManageRow[],
  unpaidFooter: object | null,
  unpaidFooterLines: object[],
  paidFooterLines: object[],
  unreviewedOrderIds: Set<string>,
): Promise<{ bubble: Record<string, unknown>; rowCount: number }[]> {
  const result: { bubble: Record<string, unknown>; rowCount: number }[] = [];
  let globalIndex = 0;
  let isVeryFirstBubble = true;

  async function buildGroup(rows: OrderManageRow[], title: string, titleColor: string, isUnpaidGroup: boolean, footerLines: object[]) {
    if (!rows.length) return;
    let i = 0;
    let isFirstInGroup = true;
    while (i < rows.length) {
      const hasPhoto = globalIndex < QUERY_PHOTO_CUTOFF;
      const chunkSize = hasPhoto ? QUERY_ITEMS_PER_BUBBLE_PHOTO : QUERY_ITEMS_PER_BUBBLE_COMPACT;
      const chunk = rows.slice(i, i + chunkSize);
      const isLastInGroup = i + chunk.length >= rows.length;

      const itemBlocks = await Promise.all(
        chunk.map((row) => {
          const photoForThisRow = globalIndex < QUERY_PHOTO_CUTOFF;
          globalIndex += 1;
          return buildQueryItemRow(row, photoForThisRow, unreviewedOrderIds);
        }),
      );

      const bodyContents: object[] = [];
      if (isVeryFirstBubble) {
        bodyContents.push({ type: "text", text: sessionName, weight: "bold", size: "md", wrap: true });
        bodyContents.push({ type: "text", text: `共 ${totalCount} 樣商品`, size: "xs", color: "#6b7280" });
        bodyContents.push({ type: "separator", margin: "md" });
        isVeryFirstBubble = false;
      }
      if (isFirstInGroup) {
        bodyContents.push({ type: "text", text: title, weight: "bold", size: "sm", color: titleColor });
        bodyContents.push({ type: "separator", margin: "sm" });
        isFirstInGroup = false;
      }
      itemBlocks.forEach((block, index) => {
        if (index > 0) bodyContents.push({ type: "separator", margin: "md" });
        bodyContents.push(block);
      });
      if (isLastInGroup && footerLines.length) {
        bodyContents.push({ type: "separator", margin: "lg" });
        footerLines.forEach((line) => bodyContents.push(line));
      }

      const bubble: Record<string, unknown> = { type: "bubble", body: { type: "box", layout: "vertical", spacing: "md", contents: bodyContents } };
      if (isUnpaidGroup && unpaidFooter) bubble.footer = unpaidFooter;

      result.push({ bubble, rowCount: chunk.length });
      i += chunk.length;
    }
  }

  await buildGroup(unpaidRows, "還沒匯款", "#b3443f", true, unpaidFooterLines);
  await buildGroup(paidRows, "已匯款", "#2f6b48", false, paidFooterLines);

  return result;
}

function buildQueryOverflowBubble(count: number, adjustButton: object | null): Record<string, unknown> {
  return {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      spacing: "md",
      contents: [{ type: "text", text: `還有 ${count} 樣，請按下面的按鈕查看全部`, wrap: true, size: "sm" }],
    },
    ...(adjustButton ? { footer: adjustButton } : {}),
  };
}

async function handleOrderManageTrigger(
  supabase: SupabaseService,
  userId: string,
  replyToken: string | undefined,
  templates: LivestreamReplyTemplates,
) {
  const session = await getCurrentOrMostRecentSession(supabase);

  let query = supabase
    .from("community_livestream_orders")
    .select(
      "id, product_name, photo_storage_path, quantity, customer_unit_price, seller_unit_price, unit_price, purchased_quantity, paid_amount, refunded_at, refunded_amount, product_category, gacha_result_image_url",
    )
    .eq("line_user_id", userId)
    .eq("order_status", "submitted")
    .order("created_at", { ascending: true });
  query = session ? query.eq("session_id", session.id) : query;

  const { data, error } = await query;
  if (error) {
    await reply(replyToken, "查詢訂單失敗，請稍後再試一次。");
    return;
  }

  const rows = (data as OrderManageRow[] | null) || [];
  if (!rows.length) {
    await replyTemplate(replyToken, templates, "order_query_empty");
    return;
  }

  const unreviewedOrderIds = await getUnreviewedRemittanceOrderIds(supabase, userId);

  type Enriched = { row: OrderManageRow; settlement: ReturnType<typeof computeLivestreamSettlement> };
  const enriched: Enriched[] = rows.map((row) => {
    const effectiveUnitPrice = effectiveLivestreamUnitPrice(row.seller_unit_price, row.customer_unit_price, row.unit_price);
    return {
      row,
      settlement: applyRemittanceReviewStatus(
        computeLivestreamSettlement({
        effectiveUnitPrice,
        quantity: row.quantity,
        purchasedQuantity: row.purchased_quantity,
        paidAmount: row.paid_amount,
        refundedAt: row.refunded_at,
        refundedAmount: row.refunded_amount,
        }),
        unreviewedOrderIds.has(row.id),
      ),
    };
  });

  // 「還沒匯款」組：owed>0 的項目在前（保持原本下單時間順序），缺貨且
  // 從未付款（「不需匯款」）的項目排在這組最後。「已匯款」組：其餘
  // paid>0（或已退款）的項目。
  const unpaidEnriched = enriched.filter((e) => e.settlement.group === "unpaid");
  const paidEnriched = enriched.filter((e) => e.settlement.group === "paid");
  const unpaidNormal = unpaidEnriched.filter((e) => e.settlement.paymentChip.label !== "不需匯款").map((e) => e.row);
  const unpaidShortage = unpaidEnriched.filter((e) => e.settlement.paymentChip.label === "不需匯款").map((e) => e.row);
  const unpaidRows = [...unpaidNormal, ...unpaidShortage];
  const paidRows = paidEnriched.map((e) => e.row);

  const sumOwed = unpaidEnriched.reduce((sum, e) => sum + e.settlement.owed, 0);
  const sumPaid = paidEnriched.reduce((sum, e) => sum + e.row.paid_amount, 0);
  const sumRefundDue = paidEnriched.reduce((sum, e) => sum + e.settlement.refundDue, 0);
  const sumRefunded = paidEnriched.reduce((sum, e) => sum + Number(e.row.refunded_amount || 0), 0);
  // 用「這筆目前算出來的標籤是不是已退款」判斷，不是單看 refunded_at
  // 是否有值——退款標記之後賣家可能又改價/補採買結果，讓這筆重新出現
  // 需補款或預計退款（見 computeLivestreamSettlement 的審查修正），這種
  // 情況下 refunded_at 仍然有值，但這筆已經不該算進「全部都已退款」。
  const allPaidRefunded = paidEnriched.length > 0 && paidEnriched.every((e) => e.settlement.paymentChip.label.startsWith("已退款"));

  // 【調整訂單】只在還有「未採買且未付款」（在 /live/orders 上真的能改）
  // 的商品時才顯示；【我要匯款】只在還有欠款（Σowed>0）時才顯示。兩者
  // 都是全域判斷，不是逐張 bubble 各自判斷。
  const canAdjust = rows.some((row) => row.purchased_quantity === null && row.paid_amount === 0);
  const canRemit = sumOwed > 0;

  const token = createLivestreamMagicLink(userId, "order-edit");
  const ordersUrl = buildLiveLiffUrl("orders", token);
  const adjustButtonSpec: CuteButtonSpec | null = canAdjust
    ? { key: "adjust_orders", label: "調整訂單", action: { type: "uri", label: "調整訂單", uri: ordersUrl } }
    : null;
  const remitButtonSpec: CuteButtonSpec | null = canRemit
    ? {
        key: "remit_quickstart",
        label: "我要匯款",
        action: { type: "postback", label: "我要匯款", data: "action=remit_quickstart", displayText: "我要匯款" },
      }
    : null;
  const adjustButton = adjustButtonSpec ? buildCuteButtonFooter([adjustButtonSpec]) : null;
  const unpaidFooter =
    adjustButtonSpec && remitButtonSpec
      ? buildCuteButtonFooter([adjustButtonSpec, remitButtonSpec])
      : adjustButtonSpec
        ? buildCuteButtonFooter([adjustButtonSpec])
        : remitButtonSpec
          ? buildCuteButtonFooter([remitButtonSpec])
          : null;

  const sessionName = session?.name || "連線訂單";

  const unpaidFooterLines: object[] = unpaidRows.length
    ? [
        {
          type: "box",
          layout: "horizontal",
          contents: [
            { type: "text", text: "還沒匯款", size: "sm", weight: "bold", flex: 1 },
            { type: "text", text: `NT$${Math.round(sumOwed)}`, size: "sm", weight: "bold", align: "end" },
          ],
        },
      ]
    : [];

  const paidFooterLines: object[] = [];
  if (paidRows.length) {
    if (allPaidRefunded) {
      paidFooterLines.push({
        type: "box",
        layout: "horizontal",
        contents: [
          { type: "text", text: "已退款", size: "sm", weight: "bold", flex: 1 },
          { type: "text", text: `NT$${Math.round(sumRefunded)}`, size: "sm", weight: "bold", align: "end" },
        ],
      });
    } else {
      paidFooterLines.push({
        type: "box",
        layout: "horizontal",
        contents: [
          { type: "text", text: "已匯款", size: "sm", weight: "bold", flex: 1 },
          { type: "text", text: `NT$${Math.round(sumPaid)}`, size: "sm", weight: "bold", align: "end" },
        ],
      });
      if (sumRefundDue > 0) {
        paidFooterLines.push({
          type: "box",
          layout: "horizontal",
          contents: [
            { type: "text", text: "預計退款", size: "sm", weight: "bold", flex: 1, color: "#9a5b1f" },
            { type: "text", text: `NT$${Math.round(sumRefundDue)}`, size: "sm", weight: "bold", align: "end", color: "#9a5b1f" },
          ],
        });
      }
    }
  }

  const built = await buildQueryBubbles(sessionName, rows.length, unpaidRows, paidRows, unpaidFooter, unpaidFooterLines, paidFooterLines, unreviewedOrderIds);

  // 把 bubble 依實測位元組大小切成最多 QUERY_MAX_MESSAGES 則訊息：目前這
  // 則訊息加上下一張 bubble 會超過門檻，就把目前這則收起來、從下一張
  // bubble 開始組新的一則；訊息數量到上限之後，剩下的 bubble 全部算進
  // 「還有 N 樣」。
  const messages: Record<string, unknown>[][] = [];
  let current: Record<string, unknown>[] = [];
  let consumedCount = 0;
  for (const item of built) {
    if (messages.length >= QUERY_MAX_MESSAGES) break;
    const candidate = [...current, item.bubble];
    const size = flexJsonByteSize(candidate.length === 1 ? candidate[0] : { type: "carousel", contents: candidate });
    if (size > QUERY_MAX_BYTES_PER_MESSAGE && current.length > 0) {
      messages.push(current);
      current = [];
      if (messages.length >= QUERY_MAX_MESSAGES) break;
    }
    current = [...current, item.bubble];
    consumedCount += 1;
  }
  if (messages.length < QUERY_MAX_MESSAGES && current.length) {
    messages.push(current);
    current = [];
  }

  const overflowRowCount = built.slice(consumedCount).reduce((sum, item) => sum + item.rowCount, 0);
  if (overflowRowCount > 0) {
    const overflowBubble = buildQueryOverflowBubble(overflowRowCount, adjustButton);
    if (!messages.length) {
      messages.push([overflowBubble]);
    } else {
      const lastIndex = messages.length - 1;
      const lastMessage = [...messages[lastIndex], overflowBubble];
      let size = flexJsonByteSize(lastMessage.length === 1 ? lastMessage[0] : { type: "carousel", contents: lastMessage });
      // 塞進提示卡後若超過門檻，從這則訊息尾端（提示卡之前）移除 bubble
      // 直到低於門檻，被移除的筆數一併算進提示卡的「還有 N 樣」。
      while (size > QUERY_MAX_BYTES_PER_MESSAGE && lastMessage.length > 1) {
        const removedIndex = lastMessage.length - 2;
        lastMessage.splice(removedIndex, 1);
        size = flexJsonByteSize(lastMessage.length === 1 ? lastMessage[0] : { type: "carousel", contents: lastMessage });
      }
      messages[lastIndex] = lastMessage;
    }
  }

  const flexMessages = messages
    .filter((bubbles) => bubbles.length > 0)
    .map((bubbles) => ({
      type: "flex" as const,
      altText: "你的訂單",
      contents: bubbles.length === 1 ? bubbles[0] : { type: "carousel", contents: bubbles },
    }));

  // 最終防線：任何一則訊息實測仍超過 QUERY_HARD_FALLBACK_BYTES（理論上
  // 不該發生，容量保護機制本身出狀況才會走到這裡），整個回覆退回最精簡
  // 的純文字＋按鈕，絕對不能讓客人完全沒反應。
  const anyTooLarge = flexMessages.some((message) => flexJsonByteSize(message.contents) > QUERY_HARD_FALLBACK_BYTES);
  if (!flexMessages.length || anyTooLarge) {
    if (!replyToken) return;
    if (adjustButton) {
      await sendLineReply(replyToken, [
        {
          type: "flex",
          altText: "你的訂單比較多，請按下面的按鈕查看全部",
          contents: {
            type: "bubble",
            body: {
              type: "box",
              layout: "vertical",
              contents: [{ type: "text", text: "你的訂單比較多，請按下面的按鈕查看全部", wrap: true, size: "sm" }],
            },
            footer: adjustButton,
          },
        },
      ]);
    } else {
      await reply(replyToken, "你的訂單比較多，請按下面的按鈕查看全部。");
    }
    return;
  }

  if (replyToken) {
    await sendLineReply(replyToken, flexMessages.slice(0, QUERY_MAX_MESSAGES));
  }
}

// ---------------------------------------------------------------------------
// 功能五：自助匯款申報 — 第三階段全面改版，審查後再修正一輪。固定格式
// 文字回報整個拿掉，改成「連線/預購」兩顆按鈕 → 選銀行（Quick Reply）→
// 秀收款帳號 +「我已經完成轉帳」→ 確認金額「應匯金額 NT$X，你匯的是
// 這個嗎？」+「金額正確」/「我匯的不一樣」→（選「我匯的不一樣」才會
// 多出）輸入實際金額 → 回覆末五碼 → 完成卡片。選「連線」那一刻系統算好
// 的金額（Σ 有效數量 × 有效單價）只是拿來問客人「是不是這個數字」，
// 客人確認不同的話會改用自己輸入的金額——最終送進資料庫的 amount 是
// 客人回報的金額，不是永遠信任系統算出來的數字（這樣後台的「金額不符」
// 標示才有意義）。狀態機用 community_line_bot_states 的
// remit_step/remit_kind/remit_bank/remit_expected_amount/remit_order_ids
// （第一階段就建好、這輪第一次真的讀寫）。送出當下呼叫
// submit_livestream_remittance RPC（202610280002 migration），在單一
// 交易裡鎖定+檢查訂單資格、即時重算一次系統應收金額存成
// expected_amount_at_submit 參考紀錄、insert 匯款紀錄、更新訂單狀態，
// 避免 LINE webhook 重送或客人連點造成重複送出。只動
// community_livestream_orders 自己的 remittance_id/payment_status 欄位
// 和 community_livestream_remittances 表，不碰
// community_orders/community_remittance_submissions（那組是舊的記事本
// 系統，跟這裡完全是兩回事）。
// ---------------------------------------------------------------------------

// 收款帳號複製按鈕——LINE Flex 原生 clipboard 按鈕，點了直接把帳號文字
// 複製到客人剪貼簿（只放帳號本身，不加銀行代號，避免複製出去的字串
// 跟客人網銀/ATM 要貼的帳號不一致）；按鈕上的文字加銀行代號方便客人
// 核對是哪一家。onlyKey 給定時只顯示那一家（客人選完銀行之後），不給
// 時列出全部已填帳號的銀行。
function buildBankAccountButtonsBubble(accounts: LivestreamBankAccounts, onlyKey?: LivestreamBankAccountKey) {
  const keys = onlyKey ? [onlyKey] : LIVESTREAM_BANK_ACCOUNT_KEYS;
  const buttons: CuteButtonSpec[] = keys
    .filter((key) => accounts[key])
    .map((key) => {
      const label = `複製${LIVESTREAM_BANK_ACCOUNT_LABELS[key]} ${LIVESTREAM_BANK_ACCOUNT_CODES[key]}帳號`;
      return {
        key: "copy_bank_account",
        label,
        action: {
          type: "clipboard",
          label,
          clipboardText: accounts[key],
        },
      };
    });
  if (!buttons.length) return null;

  return {
    type: "bubble",
    body: buildCuteButtonFooter(buttons),
  };
}

type RemitEligibleRow = {
  id: string;
  product_name: string | null;
  photo_storage_path: string | null;
  quantity: number;
  purchased_quantity: number | null;
  customer_unit_price: number | null;
  seller_unit_price: number | null;
  unit_price: number | null;
  paid_amount: number;
};

// 匯款清單項目：圖片+商品名稱（跟 buildPhotoNameItemBlock 同一套排版）
// 再加一行「NT$單價 × 數量 = NT$小計」（不管有沒有採買都用同一種顯示，
// 不再額外標「還沒採買，用訂購數量估算」）；owed>0 且 paid_amount>0
// （補差額：之前已經匯過一部分，這次只是補差額）再多補一句「補差額
// NT$owed」。這三種清單項目長得很像但內容不同，不跟 buildPhotoNameItemBlock
// 合併，避免把「傳好了」確認清單跟匯款清單的排版耦合在一起。
// compact=true 時完全不查/不放縮圖——給 buildRemitListMessages 用，筆數
// 多時超過 REMIT_PHOTO_CUTOFF 的項目改用精簡列，讓同一次回覆能塞進更多筆。
async function buildRemitItemBlock(
  row: RemitEligibleRow,
  effectiveUnitPrice: number | null,
  owed: number,
  compact: boolean = false,
): Promise<object> {
  const imageUrl =
    !compact && row.photo_storage_path
      ? await createSignedUrl(PHOTO_BUCKET, row.photo_storage_path, CAROUSEL_IMAGE_SIGNED_URL_TTL_SECONDS)
      : null;
  const quantity = effectiveLivestreamQuantity(row.purchased_quantity, row.quantity);
  const isTopup = row.paid_amount > 0 && owed > 0;

  const rowContents: object[] = [];
  if (imageUrl) {
    rowContents.push({ type: "image", url: imageUrl, size: "60px", aspectMode: "cover", aspectRatio: "1:1", flex: 0 });
  }
  const textContents: object[] = [{ type: "text", text: row.product_name || "商品", weight: "bold", wrap: true, size: "sm" }];
  const quantityText =
    effectiveUnitPrice === null
      ? `數量 ${quantity}`
      : `NT$${Math.round(effectiveUnitPrice)} × ${quantity} = NT$${Math.round(effectiveUnitPrice * quantity)}`;
  textContents.push({
    type: "text",
    text: quantityText,
    size: "xs",
    color: "#6b7280",
    wrap: true,
  });
  if (isTopup) {
    textContents.push({ type: "text", text: `補差額 NT$${Math.round(owed)}`, size: "xs", color: "#9a5b1f", wrap: true });
  }
  rowContents.push({ type: "box", layout: "vertical", flex: 1, justifyContent: "center", contents: textContents });

  return { type: "box", layout: "horizontal", spacing: "md", contents: rowContents };
}

type RemitListEntry = { row: RemitEligibleRow; effectiveUnitPrice: number | null; owed: number };

// 匯款商品清單的容量保護——修正「愛咪 40 筆訂單按『我要匯款』完全沒反應」
// 這個 bug：原本不管筆數多寡，整份清單永遠塞進單一一則 Flex 訊息（單一
// buildOrderListBubble），超過 LINE 單則 Flex 50KB 上限時 LINE 直接回
// 400，客人什麼都收不到。這裡沿用查詢訂單（buildQueryBubbles/
// handleOrderManageTrigger）同一套「依位元組大小切成多則訊息＋超過
// QUERY_PHOTO_CUTOFF 筆之後拿掉縮圖」的保護邏輯，但輸出的每一則訊息固定
// 是「一張 buildOrderListBubble 的直向清單」，不像查詢訂單那樣把多張
// bubble 包進 carousel——因為呼叫端（選銀行按鈕那則/完成文字那則）要求
// 清單一律是直向排列，不要變成橫向卡片。
//
// 呼叫端自己還有一則「一定要送出」的訊息（選銀行按鈕、或完成提示文字），
// 所以這裡的訊息數上限是 REMIT_LIST_MAX_MESSAGES（= QUERY_MAX_MESSAGES
// 扣掉保留給那則訊息的 1 則），不是 QUERY_MAX_MESSAGES 本身。
const REMIT_LIST_MAX_MESSAGES = QUERY_MAX_MESSAGES - 1;

async function buildRemitListMessages(
  entries: RemitListEntry[],
  altText: string,
  overflowText: (notShownCount: number) => string,
): Promise<{ messages: LineReplyMessage[]; hardFallback: boolean }> {
  const chunks: object[][] = [];
  let currentChunk: object[] = [];
  let shownCount = 0;

  for (let i = 0; i < entries.length; i++) {
    if (chunks.length >= REMIT_LIST_MAX_MESSAGES) break;
    const hasPhoto = i < QUERY_PHOTO_CUTOFF;
    const block = await buildRemitItemBlock(entries[i].row, entries[i].effectiveUnitPrice, entries[i].owed, !hasPhoto);
    const candidate = [...currentChunk, block];
    const size = flexJsonByteSize(buildOrderListBubble(candidate));
    if (size > QUERY_MAX_BYTES_PER_MESSAGE && currentChunk.length > 0) {
      chunks.push(currentChunk);
      currentChunk = [];
      if (chunks.length >= REMIT_LIST_MAX_MESSAGES) break;
    }
    currentChunk = [...currentChunk, block];
    shownCount = i + 1;
  }
  if (chunks.length < REMIT_LIST_MAX_MESSAGES && currentChunk.length) {
    chunks.push(currentChunk);
    currentChunk = [];
  }

  // 4 則還是放不下：不硬塞——把排到的最後一則整個換成一行摘要，「還有
  // N 樣」要把那一則原本裝的項目也算進去，不是只算 4 則都排滿之後才溢出
  // 的部分（否則客人會覺得那幾樣商品憑空消失）。
  const overflowCount = entries.length - shownCount;
  if (overflowCount > 0) {
    const lastChunk = chunks[REMIT_LIST_MAX_MESSAGES - 1] || [];
    const notShown = overflowCount + lastChunk.length;
    chunks[REMIT_LIST_MAX_MESSAGES - 1] = [
      { type: "box", layout: "vertical", contents: [{ type: "text", text: overflowText(notShown), wrap: true, size: "sm" }] },
    ];
  }

  const messages: LineReplyMessage[] = chunks
    .filter((items) => items.length > 0)
    .map((items) => ({ type: "flex", altText, contents: buildOrderListBubble(items) }));

  // 最終防線：容量保護機制本身出狀況（理論上不該發生）才會有任何一則
  // 仍超過 QUERY_HARD_FALLBACK_BYTES，呼叫端據此決定要不要整個退回純
  // 文字摘要。
  const hardFallback = messages.some(
    (message) => "contents" in message && flexJsonByteSize((message as { contents: unknown }).contents) > QUERY_HARD_FALLBACK_BYTES,
  );
  return { messages, hardFallback };
}

// 功能五：「我要匯款」觸發——【一般商品／扭蛋 分類 v2】這輪起，兩種都
// 是連線商品、匯款不分類，不再問「連線／預購」，直接進連線匯款流程
// （等同查詢訂單卡片上的【我要匯款】按鈕，見下面 handleRemitStartLive）。
// 「連線／預購」選擇卡片（原 handleRemittanceTrigger）、
// remittance_choose_kind 範本、handleRemitStartPreorder、postback
// remit_start&kind=preorder 的處理全部保留不刪，只是畫面上不再觸發，
// 保留以後要重新開放「預購」匯款時可以直接接回來。

// postback action=remit_start&kind=preorder — 這輪只做「連線」，預購
// 清單的資料來源（網站 orders 表 × member_line_accounts 綁定）還沒
// 設計，先回覆「尚未開放」，不異動任何狀態（已跟使用者確認這個範圍）。
async function handleRemitStartPreorder(replyToken: string | undefined, templates: LivestreamReplyTemplates) {
  await replyTemplate(replyToken, templates, "remittance_preorder_unavailable");
}

// 「owed>0」是用有效單價/有效數量/已付金額算出來的，沒辦法直接寫成一個
// Supabase 欄位過濾條件（不是單一欄位比較），所以這裡只能先撈出候選列再
// 在 JS 端算——為了不要把這個客人全部歷史訂單都撈回來，欄位限制在算
// owed 需要的最小集合（不含圖片/商品名稱），且用 .some() 找到第一筆
// owed>0 就停，不會把其他場次全部算完才回傳。這裡只回答「有沒有」，不
// 回傳清單，也不影響本次連線清單/金額的計算。
async function hasOtherSessionRemittanceDue(
  supabase: SupabaseService,
  userId: string,
  currentSessionId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("community_livestream_orders")
    .select("quantity, purchased_quantity, customer_unit_price, seller_unit_price, unit_price, paid_amount, refunded_at, refunded_amount")
    .eq("line_user_id", userId)
    .eq("order_status", "submitted")
    .or(`session_id.is.null,session_id.neq.${currentSessionId}`);
  if (error || !data) return false;

  type OtherSessionRow = {
    quantity: number;
    purchased_quantity: number | null;
    customer_unit_price: number | null;
    seller_unit_price: number | null;
    unit_price: number | null;
    paid_amount: number;
    refunded_at: string | null;
    refunded_amount: number | null;
  };
  return (data as OtherSessionRow[]).some((row) => {
    const effectiveUnitPrice = effectiveLivestreamUnitPrice(row.seller_unit_price, row.customer_unit_price, row.unit_price);
    const settlement = computeLivestreamSettlement({
      effectiveUnitPrice,
      quantity: row.quantity,
      purchasedQuantity: row.purchased_quantity,
      paidAmount: row.paid_amount,
      refundedAt: row.refunded_at,
      refundedAmount: row.refunded_amount,
    });
    return settlement.owed > 0;
  });
}

// postback action=remit_start&kind=live（或聊天室「查詢訂單」卡片上的
// 【我要匯款】按鈕，action=remit_quickstart，等同直接呼叫這支）— 查這個
// 客人「本次連線」（getCurrentOrMostRecentSession，跟查詢訂單
// handleOrderManageTrigger 同一個定義，不是不限場次）的可匯款訂單：
// order_status='submitted'。階段二（結算模型）起改用「owed>0」判斷資格，
// 取代原本的「remittance_id is null」——同一筆訂單可能已經匯過一次，
// 賣家事後調高單價又產生新的欠款，這種「補差額」的訂單這次也要能再被
// 列進來（買到一部分或全部都算欠款，缺貨（買到 0 個，且從未付款）不
// 列入清單，只計入提示筆數），數量用「買到幾個（還沒採買就用訂購
// 數量）」，單價用「賣家單價 ?? 客人單價 ?? 舊欄位」。只能整批一起
// 匯款，沒有挑選——這裡查到的全部 id 直接存進 remit_order_ids 快照，
// 送出當下 RPC 會再重新鎖定+計算一次 owed，不會因為這份快照是舊的
// 而多扣或少扣。
async function handleRemitStartLive(
  supabase: SupabaseService,
  userId: string,
  replyToken: string | undefined,
  templates: LivestreamReplyTemplates,
) {
  const session = await getCurrentOrMostRecentSession(supabase);

  let query = supabase
    .from("community_livestream_orders")
    .select(
      "id, product_name, photo_storage_path, quantity, purchased_quantity, customer_unit_price, seller_unit_price, unit_price, paid_amount, refunded_at, refunded_amount",
    )
    .eq("line_user_id", userId)
    .eq("order_status", "submitted");
  query = session ? query.eq("session_id", session.id) : query;

  const { data, error } = await query;

  if (error) {
    await reply(replyToken, "查詢訂單失敗，請稍後再試一次。");
    return;
  }

  const rows = (data as (RemitEligibleRow & { refunded_at: string | null; refunded_amount: number | null })[] | null) || [];
  const enriched = rows.map((row) => {
    const effectiveUnitPrice = effectiveLivestreamUnitPrice(row.seller_unit_price, row.customer_unit_price, row.unit_price);
    const settlement = computeLivestreamSettlement({
      effectiveUnitPrice,
      quantity: row.quantity,
      purchasedQuantity: row.purchased_quantity,
      paidAmount: row.paid_amount,
      refundedAt: row.refunded_at,
      refundedAmount: row.refunded_amount,
    });
    return { row, settlement, effectiveUnitPrice };
  });
  const shortageCount = enriched.filter((e) => e.settlement.paymentChip.label === "不需匯款").length;
  const eligible = enriched.filter((e) => e.settlement.owed > 0);

  if (!eligible.length) {
    // 本次連線沒有可匯款的——但客人可能在「其他場次」還有未付清的訂單
    // （場次篩選上線前的舊資料，或單純忘了之前某場還沒匯款），這種情況
    // 不能回「目前沒有要匯款的訂單」，會讓客人以為全部都結清了。這裡只
    // 查其他場次是否「存在」owed>0 的訂單（不撈全部欄位、找到第一筆就
    // 停），不影響本次清單/金額的計算。
    if (session && (await hasOtherSessionRemittanceDue(supabase, userId, session.id))) {
      await replyTemplate(replyToken, templates, "remittance_empty_other_session");
      return;
    }
    if (shortageCount) {
      await replyTemplate(replyToken, templates, "remittance_all_shortage", { 數量: String(shortageCount) });
    } else {
      await replyTemplate(replyToken, templates, "remittance_empty");
    }
    return;
  }

  const bankAccounts = await getLivestreamBankAccounts();
  const availableBankKeys = LIVESTREAM_BANK_ACCOUNT_KEYS.filter((key) => bankAccounts[key]);
  if (!availableBankKeys.length) {
    // 後台還沒填任何收款帳號——這個流程沒辦法繼續，不設定 remit_step，
    // 客人之後重新輸入「我要匯款」可以直接重來（不會卡在半途的狀態）。
    await reply(replyToken, "目前尚未設定收款帳號，請直接聯繫賣家協助處理，謝謝。");
    return;
  }

  let rawExpectedAmount = 0;
  const listEntries: RemitListEntry[] = eligible.map((e) => {
    rawExpectedAmount += e.settlement.owed;
    return { row: e.row, effectiveUnitPrice: e.effectiveUnitPrice, owed: e.settlement.owed };
  });
  rawExpectedAmount = Math.round(rawExpectedAmount);

  // 階段五：跟 submit_livestream_remittance（supabase/migrations/
  // 202612290001）同一套「一場只扣一次 $20 賣貨便預留」規則先算一次，
  // 讓客人在這裡看到的應匯金額已經是扣完的——不然客人照這裡顯示的數字
  // 匯款，送出時 RPC 算出的 expected_amount_at_submit 會跟客人實際匯的
  // 金額對不起來，後台核對會看到一筆莫名其妙的落差。
  const { deductionAmount, payable } = await resolveLivestreamPayable(
    supabase,
    userId,
    session?.id ?? null,
    rawExpectedAmount,
  );
  if (payable <= 0) {
    // 全部加起來連 $20 賣貨便預留都不夠扣，這筆還不能匯款（RPC 那邊也
    // 會用同一個理由擋下來：non_positive_payable）。這裡先擋，客人才不
    // 會走到選銀行、填末五碼之後才被拒絕，不設定 remit_step，之後重新
    // 輸入「我要匯款」可以直接重來。
    await reply(
      replyToken,
      "目前應匯金額還不足以扣除賣貨便預留款，請等之後有更多商品一起匯款，或直接聯繫賣家協助處理，謝謝。",
    );
    return;
  }
  const expectedAmount = Math.round(payable);

  const bankButtons: CuteButtonSpec[] = availableBankKeys.map((key) => ({
    key: "select_bank",
    label: `${LIVESTREAM_BANK_ACCOUNT_LABELS[key]} ${LIVESTREAM_BANK_ACCOUNT_CODES[key]}`,
    action: {
      type: "postback",
      label: LIVESTREAM_BANK_ACCOUNT_LABELS[key],
      data: `action=remit_bank&bank=${key}`,
      displayText: `選擇 ${LIVESTREAM_BANK_ACCOUNT_LABELS[key]}`,
    },
  }));

  const introText =
    renderLivestreamReplyTemplate(templates.remittance_items_intro, { 金額: String(expectedAmount) }) +
    (deductionAmount > 0 ? `（已扣除賣貨便預留款 $${deductionAmount}）` : "") +
    (shortageCount ? renderLivestreamReplyTemplate(templates.remittance_shortage_note, { 數量: String(shortageCount) }) : "");

  // 選銀行這輪改成跟其他卡片一樣的一般 Flex 按鈕（原本是 Quick Reply），
  // 放在獨立的一則訊息裡（說明文字在上、按鈕在下），跟商品清單完全分開
  // ——這則一定排在整次回覆的最後一則，且不管商品清單筆數多寡/有沒有
  // 退回純文字摘要都一定要送出（見下方 bug 修正說明）。
  const bankSelectMessage: LineReplyMessage = {
    type: "flex",
    altText: introText,
    contents: {
      type: "bubble",
      body: { type: "box", layout: "vertical", spacing: "md", contents: [{ type: "text", text: introText, wrap: true, size: "sm" }] },
      footer: buildCuteButtonFooter(bankButtons, 3),
    },
  };

  // bug 修正：原本不分筆數永遠把全部商品塞進單一一則 Flex 訊息，筆數多
  // （例如 40 筆）時整份 JSON 超過 LINE 單則 Flex 的 50KB 上限，LINE 回
  // 400，客人完全沒反應。改用 buildRemitListMessages 依位元組大小切成
  // 最多 REMIT_LIST_MAX_MESSAGES 則直向清單訊息（超過 QUERY_PHOTO_CUTOFF
  // 筆之後拿掉縮圖、放不下的部分併入最後一則「還有 N 樣」摘要）；
  // remit_expected_amount/remit_order_ids 永遠用「全部」eligible 訂單計算
  // ／存入，不受清單顯示被截斷影響。任何一則清單訊息組好後實測仍超過
  // QUERY_HARD_FALLBACK_BYTES（容量保護機制本身出狀況，理論上不該發生）
  // 就整個清單退回一行純文字摘要，但選銀行按鈕那則不受影響、一定送出。
  const { messages: listMessages, hardFallback } = await buildRemitListMessages(
    listEntries,
    "本次要匯款的商品",
    (notShown) => `還有 ${notShown} 樣商品，已包含在應匯金額內`,
  );
  const messages: LineReplyMessage[] = hardFallback
    ? [{ type: "text", text: `共 ${listEntries.length} 樣商品，應匯 NT$${expectedAmount}` }, bankSelectMessage]
    : [...listMessages, bankSelectMessage];

  // 狀態順序修正：原本在送出訊息「之前」就把 remit_step 寫成
  // select_bank，LINE 回 400 時客人畫面完全沒東西、但狀態已經卡在選銀行
  // （下次輸入「我要匯款」會被當成已經在跑流程中）。改成先送出、確認
  // sendLineReply 真的成功（回傳的 id 非 null）才寫入狀態；送出失敗時
  // 不寫入任何 remit_* 狀態，讓客人重新輸入「我要匯款」可以直接重來。
  const sendResult = replyToken ? await sendLineReply(replyToken, messages) : null;
  if (sendResult && sendResult.id !== null) {
    await setBotState(supabase, userId, {
      remit_step: "select_bank",
      remit_kind: "live",
      remit_bank: null,
      remit_expected_amount: expectedAmount,
      remit_order_ids: eligible.map((e) => e.row.id),
    });
    return;
  }

  // 送出失敗（含 LINE 回 400）——官方文件沒有明確說「訊息內容不合法」
  // 這類 400 是否也會讓 replyToken 失效（文件只明確說「已經用過的
  // replyToken」才是 Invalid reply token），保守起見用同一個 replyToken
  // 再試一次最精簡的純文字訊息：sendLineReply 本身永遠不丟例外，失敗只
  // 會記 log、回傳 disabled，這次重試不管 token 還能不能用都不會比現狀
  // 更糟。不寫入 remit_step，客人之後重新輸入「我要匯款」可以直接重來。
  if (replyToken) {
    await sendLineReply(replyToken, [{ type: "text", text: "系統忙碌，請再按一次「我要匯款」。" }]);
  }
}

// postback action=remit_bank&bank=<key> — 只有 remit_step==='select_bank'
// 時生效，避免舊卡片上的按鈕被重複點擊或在錯誤的時機點擊造成狀態錯亂。
// 這一步只秀收款帳號跟「我已經完成轉帳」按鈕——不在這裡問金額，金額
// 確認是點了「我已經完成轉帳」之後才出現的獨立下一步（見
// handleRemitTransferConfirm），避免客人覺得兩個問題被混在一起問。
async function handleRemitBankSelect(
  supabase: SupabaseService,
  userId: string,
  replyToken: string | undefined,
  state: BotState,
  bankKey: string,
  templates: LivestreamReplyTemplates,
) {
  if (state.remit_step !== "select_bank" || !(LIVESTREAM_BANK_ACCOUNT_KEYS as string[]).includes(bankKey)) return;

  const key = bankKey as LivestreamBankAccountKey;
  await setBotState(supabase, userId, { remit_step: "confirm_transfer", remit_bank: key });

  const bankAccounts = await getLivestreamBankAccounts();
  const bankButtonsBubble = buildBankAccountButtonsBubble(bankAccounts, key);

  const messages: LineReplyMessage[] = [];
  if (bankButtonsBubble) messages.push({ type: "flex", altText: "收款帳號", contents: bankButtonsBubble });
  messages.push({
    type: "flex",
    altText: "請完成轉帳",
    contents: {
      type: "bubble",
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        contents: [
          { type: "text", text: renderLivestreamReplyTemplate(templates.remittance_transfer_instruction), wrap: true, size: "sm" },
        ],
      },
      footer: buildCuteButtonFooter([
        {
          key: "transfer_done",
          label: "我已經完成轉帳",
          action: { type: "postback", label: "我已經完成轉帳", data: "action=remit_confirm", displayText: "我已經完成轉帳" },
        },
      ]),
    },
  });
  if (replyToken) await sendLineReply(replyToken, messages);
}

// postback action=remit_confirm — 只有 remit_step==='confirm_transfer'
// 時生效。這裡才真的問金額（獨立一步，不是跟上一步的「完成轉帳」問同
// 一件事）：秀出系統算好的應匯金額，請客人確認是不是匯了這個數字。
async function handleRemitTransferConfirm(
  supabase: SupabaseService,
  userId: string,
  replyToken: string | undefined,
  state: BotState,
  templates: LivestreamReplyTemplates,
) {
  if (state.remit_step !== "confirm_transfer") return;
  await setBotState(supabase, userId, { remit_step: "confirm_amount" });

  const amountText = renderLivestreamReplyTemplate(templates.remittance_confirm_amount_question, {
    金額: String(state.remit_expected_amount ?? 0),
  });
  const bubble = {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      spacing: "sm",
      contents: [{ type: "text", text: amountText, wrap: true, size: "sm" }],
    },
    footer: buildCuteButtonFooter([
      { key: "amount_correct", label: "金額正確", action: { type: "postback", label: "金額正確", data: "action=remit_amount_correct", displayText: "金額正確" } },
      { key: "amount_different", label: "我匯的不一樣", action: { type: "postback", label: "我匯的不一樣", data: "action=remit_amount_different", displayText: "我匯的不一樣" } },
    ]),
  };
  if (replyToken) await sendLineReply(replyToken, [{ type: "flex", altText: "請確認金額", contents: bubble }]);
}

// postback action=remit_amount_correct — 客人確認匯的就是系統算的金額，
// remit_expected_amount 維持原值（已經是系統算的），直接進末五碼步驟。
async function handleRemitAmountCorrect(
  supabase: SupabaseService,
  userId: string,
  replyToken: string | undefined,
  state: BotState,
  templates: LivestreamReplyTemplates,
) {
  if (state.remit_step !== "confirm_amount") return;
  await setBotState(supabase, userId, { remit_step: "await_last5" });
  await replyTemplate(replyToken, templates, "remittance_ask_last5");
}

// postback action=remit_amount_different — 客人匯的金額跟系統算的不同，
// 改問客人實際匯了多少。
async function handleRemitAmountDifferent(
  supabase: SupabaseService,
  userId: string,
  replyToken: string | undefined,
  state: BotState,
  templates: LivestreamReplyTemplates,
) {
  if (state.remit_step !== "confirm_amount") return;
  await setBotState(supabase, userId, { remit_step: "await_custom_amount" });
  await replyTemplate(replyToken, templates, "remittance_ask_custom_amount");
}

// 文字訊息、remit_step==='await_custom_amount' 時觸發——把輸入文字當
// 客人實際匯款金額解析（純正整數），不是固定格式整段解析。驗證通過後
// 覆蓋 remit_expected_amount（這個欄位到這一步已經不需要保留原本系統
// 算的值，往後的語意就是「客人這次要回報的金額」，送出匯款當下
// （handleRemitLast5Submission 呼叫的 RPC）會另外即時重算一次系統應收
// 金額存成參考紀錄，不會跟這裡混淆）。
async function handleRemitCustomAmountSubmission(
  supabase: SupabaseService,
  userId: string,
  replyToken: string | undefined,
  rawText: string,
  templates: LivestreamReplyTemplates,
) {
  const digitsOnly = rawText.trim().replace(/,/g, "");
  const amount = /^\d+$/.test(digitsOnly) ? Number(digitsOnly) : NaN;
  if (!Number.isFinite(amount) || amount <= 0) {
    await replyTemplate(replyToken, templates, "remittance_custom_amount_invalid");
    return; // 留在 await_custom_amount，客人可以直接重新輸入
  }
  // 上限 1,000,000——避免手誤多打幾個零，順便擋掉 remittances.amount
  // numeric(12,2) 實際上放不下的誇張數字（那種情況送出當下 RPC 會
  // insert 失敗，客人只會看到不明確的「匯款申報失敗」，不如在這裡先
  // 擋下給明確提示）。
  if (amount > 1_000_000) {
    await replyTemplate(replyToken, templates, "remittance_custom_amount_too_large");
    return; // 留在 await_custom_amount，客人可以直接重新輸入
  }

  await setBotState(supabase, userId, { remit_step: "await_last5", remit_expected_amount: amount });
  await replyTemplate(replyToken, templates, "remittance_ask_last5");
}

// 文字訊息、remit_step==='await_last5' 時觸發——把輸入文字當末五碼
// 解析（純 5 碼數字，不是固定格式整段解析），驗證通過才呼叫
// submit_livestream_remittance RPC 真的寫入資料庫。這支 RPC 把「鎖定
// 這批訂單、檢查資格、insert 匯款紀錄、更新訂單狀態」全部包在同一個
// 交易裡（202610280002 migration）——LINE webhook 重送或客人連點末五碼
// 這則訊息，第二次呼叫一定會因為訂單已經連到第一次建立的匯款紀錄而被
// RPC 擋下（already_remitted），不會產生兩筆匯款紀錄。
async function handleRemitLast5Submission(
  supabase: SupabaseService,
  userId: string,
  replyToken: string | undefined,
  rawText: string,
  state: BotState,
  templates: LivestreamReplyTemplates,
) {
  const last5 = rawText.replace(/\D/g, "");
  if (!/^\d{5}$/.test(last5)) {
    await replyTemplate(replyToken, templates, "remittance_last5_invalid");
    return; // 留在 await_last5，客人可以直接重新輸入
  }

  const orderIds = state.remit_order_ids || [];
  const bankKey = state.remit_bank;
  const reportedAmount = state.remit_expected_amount;
  if (!orderIds.length || !bankKey || reportedAmount === null) {
    await setBotState(supabase, userId, clearRemitState());
    await reply(replyToken, "找不到待申報的匯款資料，請重新輸入「我要匯款」。");
    return;
  }

  const displayName = await getLineDisplayName(userId);
  const { data: remittanceData, error: rpcError } = await supabase
    .rpc("submit_livestream_remittance", {
      p_line_user_id: userId,
      p_nickname: displayName,
      p_order_ids: orderIds,
      p_bank_name: LIVESTREAM_BANK_ACCOUNT_LABELS[bankKey],
      p_account_last5: last5,
      p_reported_amount: reportedAmount,
    })
    .single();
  // submit_livestream_remittance 沒有在 Supabase 產生的型別清單裡登記
  // 回傳形狀，rpc() 推論出來的型別是空物件——這裡手動標註成實際的
  // community_livestream_remittances 列形狀（只列出這支函式用得到的欄位）。
  const remittance = remittanceData as { id: string } | null;

  if (rpcError || !remittance) {
    await setBotState(supabase, userId, clearRemitState());
    if (rpcError?.message?.includes("already_remitted")) {
      await reply(replyToken, "這批商品已經申報過匯款了，請按「查詢訂單」查看。");
    } else if (rpcError?.message?.includes("pending_review")) {
      // 核對中工作流程（202612280002 migration）：這批商品已經有一筆還
      // 沒核對完成的申報，不能重複申報，等賣家核對完成或退回後才能再送。
      await reply(replyToken, "這批商品已經申報過匯款、正在核對中，請耐心等候賣家核對，不用重新申報。");
    } else if (rpcError?.message?.includes("multiple_sessions")) {
      // 階段五（202612290001 migration）：防呆層，正常聊天室流程不會踩
      // 到（remit_order_ids 本來就只會是同一場的訂單），只有在兩個步驟
      // 之間訂單被改了場次之類的罕見情況才可能發生。
      await reply(replyToken, "這批訂單橫跨不同場次，請重新輸入「我要匯款」再試一次。");
    } else if (rpcError?.message?.includes("non_positive_payable")) {
      // 階段五：跟上面 handleRemitStartLive 的預先擋重複，這裡是在兩個
      // 步驟之間（例如客人同時在別的地方又送出一筆同場次的申報）才可能
      // 補到的情況。
      await reply(replyToken, "目前應匯金額還不足以扣除賣貨便預留款，請直接聯繫賣家協助處理，謝謝。");
    } else {
      await reply(replyToken, "匯款申報失敗，請稍後再試一次。");
    }
    return;
  }

  await setBotState(supabase, userId, clearRemitState());

  // 這批 orderIds 裡任何一筆的 paid_amount 在這次 RPC 呼叫之前就已經
  // >0（即 RPC 回傳前的舊值），代表這次至少有一筆是「補差額」——用這批
  // id 重新查一次目前的 paid_amount 跟這次送出的 expected_amount_at_submit
  // 沒辦法直接分辨「之前有沒有付過」（RPC 執行完 paid_amount 已經是新值），
  // 所以改用 remittance.order_ids 搭配 remittance.expected_amount_at_submit
  // 之外，直接記錄「這批 id 送出前，是否曾經有任何一筆已經連過
  // remittance_id」最可靠——但送出前的狀態已經不存在，這裡改用更簡單
  // 可靠的訊號：remittance 本身若不是這批訂單「第一次」的匯款紀錄（也就
  // 是這批裡有任何一筆訂單的 remittance_id 不等於這筆新紀錄的 id，代表
  // 那筆訂單原本就連著更早的一筆匯款紀錄），就是補差額。
  const { data: doneRows } = await supabase
    .from("community_livestream_orders")
    .select(
      "id, product_name, photo_storage_path, quantity, purchased_quantity, customer_unit_price, seller_unit_price, unit_price, paid_amount, remittance_id",
    )
    .in("id", orderIds);
  const doneRowsTyped = (doneRows as (RemitEligibleRow & { remittance_id: string | null })[] | null) || [];
  const hasTopup = doneRowsTyped.some((row) => row.remittance_id !== remittance.id);
  // 完成清單這裡 owed 固定傳 0——paid_amount 在 RPC 執行完已經是這次
  // 匯款後的新值，用它判斷「補差額」只會永遠誤判成補差額（isTopup 要求
  // owed>0），傳 0 讓 buildRemitItemBlock 單純顯示「單價 × 數量 = 小計」，
  // 不要再多顯示「補差額」那行（這筆款項已經匯完，不是還欠的金額）。
  const doneListEntries: RemitListEntry[] = doneRowsTyped.map((row) => ({
    row,
    effectiveUnitPrice: effectiveLivestreamUnitPrice(row.seller_unit_price, row.customer_unit_price, row.unit_price),
    owed: 0,
  }));

  const doneTemplateKey = hasTopup ? "remittance_done_topup" : "remittance_done";
  const doneText = renderLivestreamReplyTemplate(templates[doneTemplateKey], { 金額: String(reportedAmount) });

  // 跟 handleRemitStartLive 同一個 bug、同一套修法：這份「本次匯款涵蓋
  // 的商品」完成清單筆數一樣沒有上限（愛咪現在 40 筆，匯完款一樣會遇到
  // 同一個 400），改用同一支 buildRemitListMessages 切分，完成文字那則
  // 固定排在最後、一定要送出。
  const { messages: doneListMessages, hardFallback: doneHardFallback } = await buildRemitListMessages(
    doneListEntries,
    "本次匯款涵蓋的商品",
    (notShown) => `還有 ${notShown} 樣商品，已包含在這次匯款金額內`,
  );
  const messages: LineReplyMessage[] = doneHardFallback
    ? [{ type: "text", text: `共 ${doneListEntries.length} 樣商品` }, { type: "text", text: doneText }]
    : [...doneListMessages, { type: "text", text: doneText }];
  if (replyToken) await sendLineReply(replyToken, messages);
}

// ---------------------------------------------------------------------------
// 功能九：社群綁定——客人輸入 bind 組關鍵字，回一張 Flex 卡片，兩顆
// 並排的 URI 按鈕各自開 LIFF 網頁（/live/bind?mode=bind 或 ?mode=edit），
// 真正的填寫/驗證/衝突檢查都在那個網頁跟 /api/live/bind 完成（見
// live-bind-form.tsx、live-identity-rpc.ts）。這裡只負責：查目前有沒有
// 綁定（決定卡片內文要顯示哪一種）、組出兩顆按鈕的連結。不寫入任何
// 狀態——跟查詢訂單/修改訂單那兩個入口一樣，單純是「開一張帶簽章連結
// 的卡片」，沒有自己的對話狀態機。
// ---------------------------------------------------------------------------

async function handleBindTrigger(
  supabase: SupabaseService,
  userId: string,
  replyToken: string | undefined,
  templates: LivestreamReplyTemplates,
) {
  const binding = await getLineUserBindingLabel(userId);

  const bindToken = createLivestreamMagicLink(userId, "bind");
  const bindUrl = buildLiveLiffUrl("bind", bindToken, { mode: "bind" });
  const editUrl = buildLiveLiffUrl("bind", bindToken, { mode: "edit" });

  const bodyText = binding
    ? renderLivestreamReplyTemplate(templates.bind_card_body_bound, {
        值: binding.type === "ig" ? `@${binding.value}` : binding.value,
      })
    : renderLivestreamReplyTemplate(templates.bind_card_body_unbound);

  const bubble = {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      spacing: "md",
      contents: [
        { type: "text", text: renderLivestreamReplyTemplate(templates.bind_card_title), weight: "bold", size: "lg" },
        { type: "text", text: bodyText, wrap: true, size: "sm", color: "#6b7280" },
      ],
    },
    footer: buildCuteButtonFooter([
      {
        key: "bind",
        label: renderLivestreamReplyTemplate(templates.bind_button_bind),
        action: { type: "uri", label: renderLivestreamReplyTemplate(templates.bind_button_bind), uri: bindUrl },
      },
      {
        key: "edit",
        label: renderLivestreamReplyTemplate(templates.bind_button_edit),
        action: { type: "uri", label: renderLivestreamReplyTemplate(templates.bind_button_edit), uri: editUrl },
      },
    ]),
  };

  if (replyToken) {
    await sendLineReply(replyToken, [{ type: "flex", altText: renderLivestreamReplyTemplate(templates.bind_card_title), contents: bubble }]);
  }
}

// LINE 許願功能：不需要先綁定——跟 handleBindTrigger 同一套簽章連結機制
// （createLivestreamMagicLink + buildLiveLiffUrl），purpose 用新的
// "wish"，不跟 bind/order-confirm/order-edit 共用 token。這支完全不碰
// community_line_bot_states，許願是無狀態的一次性動作，不需要任何多
// 步驟狀態機。但「許願」本身需要有場次可歸屬（見 resolveCurrentOrUpcomingSession，
// 現在等同 getActiveSession：只看後台有沒有手動開啟一場，不再看時間）：
// 沒有任何場次開啟時，使用者明確決定整個擋住，不給按鈕，直接回純文字
// 「目前沒有開放許願的連線」。
async function handleWishTrigger(
  supabase: SupabaseService,
  userId: string,
  replyToken: string | undefined,
  templates: LivestreamReplyTemplates,
) {
  const session = await resolveCurrentOrUpcomingSession(supabase);
  if (!session) {
    if (replyToken) {
      await sendLineReply(replyToken, [{ type: "text", text: "目前沒有開放許願的連線" }]);
    }
    return;
  }

  const wishToken = createLivestreamMagicLink(userId, "wish");
  const wishUrl = buildLiveLiffUrl("wish", wishToken);

  const bubble = {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      spacing: "md",
      contents: [
        { type: "text", text: renderLivestreamReplyTemplate(templates.wish_card_title), weight: "bold", size: "lg" },
        { type: "text", text: renderLivestreamReplyTemplate(templates.wish_card_body), wrap: true, size: "sm", color: "#6b7280" },
      ],
    },
    footer: buildCuteButtonFooter([
      {
        key: "wish",
        label: renderLivestreamReplyTemplate(templates.wish_button_open),
        action: { type: "uri", label: renderLivestreamReplyTemplate(templates.wish_button_open), uri: wishUrl },
      },
    ]),
  };

  if (replyToken) {
    await sendLineReply(replyToken, [{ type: "flex", altText: renderLivestreamReplyTemplate(templates.wish_card_title), contents: bubble }]);
  }
}

// 連線下單視窗（2026-12-03 新增）：「我要下單」「查詢訂單」「取消
// 訂單」「我要匯款」四組關鍵字現在都回同一張卡片（文字可後台編輯），
// 按鈕用簽章連結+LIFF 開視窗，差別只在 tab 參數決定開哪個分頁——跟
// 許願卡片同一套做法（resolveCurrentOrUpcomingSession 判斷場次、
// 沒有場次時回純文字，不給按鈕）。綁定提示在視窗內部處理（視窗自己的
// bootstrap API 會回報綁定狀態），這裡的卡片不用先檢查綁定，跟許願
// 視窗的做法一致。
async function handleOrderWindowTrigger(
  supabase: SupabaseService,
  userId: string,
  replyToken: string | undefined,
  templates: LivestreamReplyTemplates,
  tab: "order" | "mine" | "pay",
) {
  const session = await resolveCurrentOrUpcomingSession(supabase);
  if (!session) {
    if (replyToken) {
      await sendLineReply(replyToken, [{ type: "text", text: "目前沒有開放下單的連線" }]);
    }
    return;
  }

  const orderToken = createLivestreamMagicLink(userId, "order-window");
  const orderUrl = buildLiveLiffUrl("order", orderToken, tab === "order" ? undefined : { tab });

  const bubble = {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      spacing: "md",
      contents: [
        { type: "text", text: renderLivestreamReplyTemplate(templates.order_window_card_title), weight: "bold", size: "lg" },
        { type: "text", text: renderLivestreamReplyTemplate(templates.order_window_card_body), wrap: true, size: "sm", color: "#6b7280" },
      ],
    },
    footer: buildCuteButtonFooter([
      {
        key: "order-window",
        label: renderLivestreamReplyTemplate(templates.order_window_button_open),
        action: { type: "uri", label: renderLivestreamReplyTemplate(templates.order_window_button_open), uri: orderUrl },
      },
    ]),
  };

  if (replyToken) {
    await sendLineReply(replyToken, [
      { type: "flex", altText: renderLivestreamReplyTemplate(templates.order_window_card_title), contents: bubble },
    ]);
  }
}

async function handleTextMessage(
  supabase: SupabaseService,
  userId: string,
  replyToken: string | undefined,
  rawText: string,
) {
  const text = rawText.trim();
  if (!text) return;

  const state = await getBotState(supabase, userId);
  const templates = await getLivestreamReplyTemplates();
  const { keywords, enabled } = await getLivestreamKeywordSettings();

  // LINE 許願功能：比對順序刻意排在 resolveOrderingGate 之前——如果放
  // 在它後面，場次閒置/結束的惰性判斷可能先把這則訊息吃掉（回覆閒置/
  // 結束提示、return false），客人的「許願」會完全沒有反應。命中就直接
  // 回卡片（或無場次時的純文字提示）；順便清掉下單模式（order_mode）
  // 跟匯款流程（remit_step）兩種狀態（如果客人剛好卡在其中之一），真正
  // 做到「逃生」而不是只在這一則訊息繞過去，不然客人看完許願牆回來，
  // 下一則訊息還是會被原本卡住的流程攔截。許願本身是無狀態的一次性
  // 動作，不需要再往下走任何分派。是否真的能許願（有沒有場次可歸屬）
  // 由 handleWishTrigger 內部的 resolveCurrentOrUpcomingSession 判斷，這裡不重複判斷。
  if (matchesEnabledGroup(text, keywords, enabled, "wish")) {
    if (state.order_mode !== null || state.remit_step !== null) {
      await setBotState(supabase, userId, { order_mode: null, ...clearRemitState() });
    }
    await handleWishTrigger(supabase, userId, replyToken, templates);
    return;
  }

  // LINE 預購 LIFF 視窗（2026-12-04 新增，獨立功能）：比對順序跟許願
  // 一樣排在最前面——同樣是跟「連線場次」完全無關的獨立功能，命中就
  // 直接回卡片並清掉下單/匯款流程的中途狀態（逃生），不需要再往下走
  // 任何既有的連線代購分派。這組關鍵字是全新的，跟其他七組的既有詞庫
  // 不會重疊，也跟「官方LINE預購流程」自己的觸發格式（精確比對/
  // 「批次名稱｜文案」格式，見 preorder-messaging.ts）完全不同字串，
  // 兩邊不會互相誤判。
  if (matchesEnabledGroup(text, keywords, enabled, "preorder_window")) {
    if (state.order_mode !== null || state.remit_step !== null) {
      await setBotState(supabase, userId, { order_mode: null, ...clearRemitState() });
    }
    await handlePreorderWindowTrigger(userId, replyToken, templates);
    return;
  }

  // 連線代購下單改版：閒置／場次結束的惰性判斷放在最前面，只有
  // order_mode==="ordering" 才會真的做事，其餘情況直接通過，對下面的
  // 查詢/取消/匯款/一般關鍵字完全沒有行為改變。
  const shouldProceed = await resolveOrderingGate(supabase, userId, replyToken, templates, state, keywords);
  if (!shouldProceed) return;

  // 明確的「取消匯款」逃生指令——檢查順序刻意放在最前面：預設詞「取消
  // 匯款」本身同時包含「取消」「匯款」兩個字，如果放給下面一般的關鍵字
  // 比對，客人在非匯款流程中打這個詞會被 substring 比對誤判成「我要
  // 匯款」（或「取消訂單」），反而意外觸發一個全新的流程。有在跑匯款
  // 流程（remit_step 不是 null，不管在哪一步）才真的執行取消、回覆
  // 確認；沒有在跑就單純不處理，不落入下面任何一般指令的分派。
  if (matchesEnabledGroup(text, keywords, enabled, "remittance_cancel")) {
    if (state.remit_step !== null) {
      await setBotState(supabase, userId, clearRemitState());
      await replyTemplate(replyToken, templates, "remittance_cancelled");
    }
    return;
  }

  // 已知指令優先於匯款流程中途的任何一步：客人可能是不小心點到/打到
  // 「我要匯款」才卡在這裡，根本沒有要匯款。只要這則文字符合
  // order/remittance/cancel/order_query/photo_confirm 任一組**已啟用**
  // 的關鍵字，就視為客人其實是要做別的事——自動清掉匯款狀態，直接照
  // 該指令執行，客人完全不會感覺到有「卡住」這回事。停用的組一律不算數
  // （matchesEnabledGroup 內部已經處理）。
  const matchesKnownCommand = () =>
    matchesEnabledGroup(text, keywords, enabled, "bind") ||
    matchesOrderGroupExcludingBindWords(text, keywords, enabled) ||
    matchesEnabledGroup(text, keywords, enabled, "remittance") ||
    matchesEnabledGroup(text, keywords, enabled, "cancel") ||
    matchesEnabledGroup(text, keywords, enabled, "order_query") ||
    matchesEnabledGroup(text, keywords, enabled, "photo_confirm");

  if (state.remit_step === "await_last5" || state.remit_step === "await_custom_amount") {
    // 真的在等客人打字回答（末五碼或自填金額）——已知指令才清狀態改走
    // 別的分派，否則當成該步驟期待的文字解析（格式不對會回提醒，留在
    // 原步驟讓客人重試）。
    if (matchesKnownCommand()) {
      await setBotState(supabase, userId, clearRemitState());
    } else if (state.remit_step === "await_custom_amount") {
      await handleRemitCustomAmountSubmission(supabase, userId, replyToken, text, templates);
      return;
    } else {
      await handleRemitLast5Submission(supabase, userId, replyToken, text, state, templates);
      return;
    }
  } else if (state.remit_step !== null) {
    // 卡在等按鈕的步驟（select_bank/confirm_transfer/confirm_amount）——
    // 這些步驟是按鈕導向，客人打字通常是別的意圖。已知指令照樣讓它
    // 逃生，其餘文字直接忽略、不特別回覆，維持跟下單模式一致的低干擾
    // 原則。
    if (matchesKnownCommand()) {
      await setBotState(supabase, userId, clearRemitState());
    } else {
      return;
    }
  }

  // bind 組排在 order 組之前檢查——「綁定」這類詞這輪從 order 的預設值
  // 移除、改放進 bind，但正式環境資料庫可能還留著舊設定，兩層保護
  // （這裡的優先順序 + matchesOrderGroupExcludingBindWords 排除同名詞）
  // 疊在一起才完全擋得住。
  if (matchesEnabledGroup(text, keywords, enabled, "bind")) {
    await handleBindTrigger(supabase, userId, replyToken, templates);
    return;
  }

  // 2026-12-03：「我要下單」「查詢訂單」「取消訂單」「我要匯款」四組
  // 關鍵字改成都開連線下單視窗（分別導到下單/我的訂單/我的訂單/匯款
  // 分頁），不再各自維持原本的逐步問答邏輯（handleOrderTrigger／
  // handleRemitStartLive／handleOrderManageTrigger 三支函式完整保留，
  // 只是不再從這裡被呼叫——舊的 postback，例如查詢訂單卡片上的
  // 【我要匯款】按鈕 action=remit_quickstart、匯款卡片的
  // action=remit_start，走的是 handlePostback 另外的分派路徑，不是
  // 這裡的文字關鍵字比對，所以舊卡片按鈕不受這次改動影響，繼續能用）。
  if (matchesOrderGroupExcludingBindWords(text, keywords, enabled)) {
    await handleOrderWindowTrigger(supabase, userId, replyToken, templates, "order");
    return;
  }

  if (matchesEnabledGroup(text, keywords, enabled, "remittance")) {
    await handleOrderWindowTrigger(supabase, userId, replyToken, templates, "pay");
    return;
  }

  if (
    matchesEnabledGroup(text, keywords, enabled, "cancel") ||
    matchesEnabledGroup(text, keywords, enabled, "order_query")
  ) {
    await handleOrderWindowTrigger(supabase, userId, replyToken, templates, "mine");
    return;
  }

  if (matchesEnabledGroup(text, keywords, enabled, "photo_confirm")) {
    await handlePhotoConfirmTrigger(supabase, userId, replyToken, templates);
    return;
  }

  // Anything else: intentionally silent, to avoid noisy/unexpected bot
  // chatter for normal conversation the customer wasn't directing at us.
}

// Cloudinary 網址轉換：f_jpg 統一輸出 JPG（LINE 的 originalContentUrl/
// previewImageUrl 規定要是 jpg/png，不管扭蛋照片原本上傳時是什麼格式都
// 轉成 jpg）、q_auto 自動壓縮、w_ 限制寬度。轉換參數插在 "/image/upload/"
// 後面，不用另外上傳一張新圖到 Cloudinary；PATCH 路由已經驗證過這個
// 網址一定是 res.cloudinary.com 的 /image/upload/ 網址，這裡不用再檢查
// 一次。
function cloudinaryTransformedUrl(url: string, transform: string): string {
  return url.replace("/image/upload/", `/image/upload/${transform}/`);
}

// postback action=gacha_result&id=<訂單id>——查詢訂單卡片／/live/orders
// 上「看扭到什麼」按鈕。刻意不依賴、也不寫入任何 bot state（跟下單
// 模式/匯款流程完全無關，單純一次性查詢 + 回覆）。驗證條件全部收在
// 同一次查詢的 WHERE 裡（客人本人、order_status='submitted'、分類扭蛋、
// 真的有照片）——任一不符都回同一句「這筆目前沒有扭蛋照片」，不透露
// 是訂單不存在/不是本人/還沒上傳的哪一種，避免被拿來猜 id 探測別人的
// 訂單。
async function handleGachaResultRequest(
  supabase: SupabaseService,
  userId: string,
  replyToken: string | undefined,
  orderId: string,
) {
  if (!orderId) {
    await reply(replyToken, "這筆目前沒有扭蛋照片。");
    return;
  }

  const { data } = await supabase
    .from("community_livestream_orders")
    .select("gacha_result_image_url")
    .eq("id", orderId)
    .eq("line_user_id", userId)
    .eq("order_status", "submitted")
    .eq("product_category", "gacha")
    .not("gacha_result_image_url", "is", null)
    .maybeSingle();

  const imageUrl = data?.gacha_result_image_url ? String(data.gacha_result_image_url) : "";
  if (!imageUrl) {
    await reply(replyToken, "這筆目前沒有扭蛋照片。");
    return;
  }

  const message: LineReplyMessage = {
    type: "image",
    originalContentUrl: cloudinaryTransformedUrl(imageUrl, "f_jpg,q_auto,w_1600"),
    previewImageUrl: cloudinaryTransformedUrl(imageUrl, "f_jpg,q_auto,w_400"),
  };

  const sendResult = replyToken ? await sendLineReply(replyToken, [message]) : null;
  if (!sendResult || sendResult.id === null) {
    await reply(replyToken, "照片暫時無法顯示，請稍後再試。");
  }
}

// 第三階段起匯款流程改用按鈕 + postback 引導（取消訂單那組 postback 在
// 第二階段已經整個移除，這裡是這輪重新引入的唯一一組 postback action）。
// 不經過 resolveOrderingGate——postback 是客人點擊機器人稍早送出的按鈕，
// 語意上跟「下單模式」閒置與否無關（沿用第二階段以前就有的既有判斷）。
async function handlePostback(
  supabase: SupabaseService,
  userId: string,
  replyToken: string | undefined,
  data: string,
) {
  const params = new URLSearchParams(data);
  const action = params.get("action") || "";

  if (action === "gacha_result") {
    await handleGachaResultRequest(supabase, userId, replyToken, params.get("id") || "");
    return;
  }

  const templates = await getLivestreamReplyTemplates();

  if (action === "remit_start") {
    const kind = params.get("kind");
    if (kind === "preorder") {
      await handleRemitStartPreorder(replyToken, templates);
    } else if (kind === "live") {
      await handleRemitStartLive(supabase, userId, replyToken, templates);
    }
    return;
  }

  // 查詢訂單卡片上的【我要匯款】按鈕——直接進「連線」匯款流程，不再問
  // 「連線／預購」（見第三版 階段二 第六節 3）。
  if (action === "remit_quickstart") {
    await handleRemitStartLive(supabase, userId, replyToken, templates);
    return;
  }

  if (action === "remit_bank") {
    const state = await getBotState(supabase, userId);
    await handleRemitBankSelect(supabase, userId, replyToken, state, params.get("bank") || "", templates);
    return;
  }

  if (action === "remit_confirm") {
    const state = await getBotState(supabase, userId);
    await handleRemitTransferConfirm(supabase, userId, replyToken, state, templates);
    return;
  }

  if (action === "remit_amount_correct") {
    const state = await getBotState(supabase, userId);
    await handleRemitAmountCorrect(supabase, userId, replyToken, state, templates);
    return;
  }

  if (action === "remit_amount_different") {
    const state = await getBotState(supabase, userId);
    await handleRemitAmountDifferent(supabase, userId, replyToken, state, templates);
    return;
  }
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export async function handleLineEvent(event: LineWebhookEvent): Promise<void> {
  const userId = event.source?.userId;
  if (!userId || event.source?.type !== "user") return; // ignore group/room events for this feature

  const supabase = createSupabaseServiceClient();
  const replyToken = event.replyToken;

  if (event.type === "message" && event.message?.type === "text") {
    await handleTextMessage(supabase, userId, replyToken, String(event.message.text || ""));
    return;
  }
  if (event.type === "message" && event.message?.type === "image") {
    await handleImageMessage(supabase, userId, replyToken, String(event.message.id || ""));
    return;
  }
  if (event.type === "postback") {
    await handlePostback(supabase, userId, replyToken, String(event.postback?.data || ""));
    return;
  }
  // follow/unfollow/other event types: no-op for this feature.
}
