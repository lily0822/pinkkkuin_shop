import type { Metadata } from "next";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { getLiveCustomerIdentity } from "@/lib/line/live-customer-identity";
import { getLivestreamKeywordSettings } from "@/lib/line/livestream-keywords";
import { LiveErrorScreen } from "@/components/live-error-screen";
import { LiveLiffAuthGate } from "@/components/live-liff-auth-gate";
import { LiveBindForm, type LiveBindCurrent } from "@/components/live-bind-form";
import type { LiveBindingType } from "@/lib/line/live-identity-validation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "綁定社群帳號" };

type IdentityRow = {
  binding_type: string | null;
  binding_value: string | null;
};

export default async function LiveBindPage({
  searchParams,
}: {
  searchParams?: Promise<{ token?: string; mode?: string; next?: string; wishToken?: string; orderToken?: string; preorderToken?: string }>;
}) {
  const params = await searchParams;
  const token = params?.token || "";
  const payload = verifyLivestreamMagicLink(token, "bind");
  if (!payload) {
    // 固定網址（給圖文選單用）沒有帶 token——走 LIFF 認人備援；真的帶了
    // token 但驗證失敗才顯示錯誤畫面。綁定頁的 next/wishToken/
    // orderToken 這些「綁完要導去哪裡」的參數，固定網址進來的情境下
    // 沒有意義（客人是主動要綁定，不是被某個流程導過來），所以這裡
    // 固定導回 /live/bind 本身，不帶任何 next 參數。
    if (!token) {
      return <LiveLiffAuthGate purpose="bind" targetPath="/live/bind" />;
    }
    return <LiveErrorScreen title="連結已過期" message="請回到 LINE 重新輸入「綁定」。" />;
  }

  const mode = params?.mode === "edit" ? "edit" : "bind";
  // next=order：「下單前必須先綁定」那張卡片的【綁定】按鈕（舊流程），
  // 綁定成功後在 LIFF 內自動幫客人傳一次下單關鍵字。next=wish：許願
  // 視窗「請先綁定社群帳號」的【前往綁定】按鈕，綁定成功後帶著
  // wishToken 導回許願頁並自動展開輸入區。next=order-window：2026-12-03
  // 新增的下單視窗同一種提示，帶著 orderToken（原本那個下單視窗頁的
  // 簽章連結，purpose 是 "order-window"，跟這裡的 "bind" token 不是
  // 同一個）導回下單視窗——見 live-bind-form.tsx。三者互斥，故意用不同
  // 字串區分，不共用 "order" 這個值（避免跟舊流程的 next=order 搞混）。
  const next =
    params?.next === "order"
      ? "order"
      : params?.next === "wish"
        ? "wish"
        : params?.next === "order-window"
          ? "order-window"
          : params?.next === "preorder-window"
            ? "preorder-window"
            : null;
  const orderKeyword = next === "order" ? (await getLivestreamKeywordSettings()).keywords.order[0] : null;
  const wishToken = next === "wish" ? params?.wishToken || "" : null;
  const orderWindowToken = next === "order-window" ? params?.orderToken || "" : null;
  const preorderWindowToken = next === "preorder-window" ? params?.preorderToken || "" : null;

  // 這個頁面自己的「目前有沒有綁定」只看新表（community_line_identities）
  // ——跟 submit_community_line_identity RPC 判斷要 bind 還是 edit 的依據
  // 完全一致，不要混進舊表的核准暱稱（避免「頁面說你已經綁定過了」但
  // RPC 卻當成全新綁定這種不一致）。上方客人身分列（LiveIdentityRow）
  // 另外走 getLiveCustomerIdentity() 的新舊表合併邏輯，純粹是展示用途，
  // 跟這裡的表單狀態判斷是兩回事。
  const supabase = createSupabaseServiceClient();
  const { data } = await supabase
    .from("community_line_identities")
    .select("binding_type, binding_value")
    .eq("line_user_id", payload.lineUserId)
    .maybeSingle();
  const row = data as IdentityRow | null;
  const current: LiveBindCurrent | null =
    row?.binding_type && row?.binding_value
      ? { type: row.binding_type as LiveBindingType, value: row.binding_value }
      : null;

  const identity = await getLiveCustomerIdentity(payload.lineUserId);

  return (
    <LiveBindForm
      token={token}
      mode={mode}
      current={current}
      identity={identity}
      next={next}
      orderKeyword={orderKeyword}
      wishToken={wishToken}
      orderWindowToken={orderWindowToken}
      preorderWindowToken={preorderWindowToken}
    />
  );
}
