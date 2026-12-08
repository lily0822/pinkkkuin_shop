import { NextRequest, NextResponse } from "next/server";
import { PREORDER_EXPIRED_MESSAGE } from "@/lib/line/preorder-expired-message";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { getLineUserBindingLabel } from "@/lib/line/live-bindings";
import { resolvePreorderWindowUser } from "@/lib/line/preorder-window-identity";
import { notifyAdminCommunityPreorderSubmitted } from "@/lib/line/preorder-admin-push";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_ITEMS = 20;

type SubmitItemInput = { productId?: unknown; variantId?: unknown; quantity?: unknown };
type SanitizedItem = { productId: string; variantId: string | null; quantity: number };

function sanitizeItems(input: unknown): SanitizedItem[] {
  if (!Array.isArray(input)) return [];
  const result: SanitizedItem[] = [];
  for (const raw of input as SubmitItemInput[]) {
    const productId = typeof raw.productId === "string" && raw.productId.trim() ? raw.productId.trim() : "";
    const variantId = typeof raw.variantId === "string" && raw.variantId.trim() ? raw.variantId.trim() : null;
    const quantity = Math.floor(Number(raw.quantity));
    if (!productId || !Number.isFinite(quantity) || quantity < 1 || quantity > 99) continue;
    result.push({ productId, variantId, quantity });
  }
  return result;
}

// 預購視窗「送出預購」——伺服器端用 line_user_id 找到/建立對應會員
// 帳號（跟官方LINE預購流程共用 member_line_accounts，見
// preorder-window-identity.ts），呼叫新的
// create_preorder_registration_for_line_user() RPC（不是修改既有的
// create_preorder_registration()，那支維持給舊流程用，見 migration
// 202612040001 開頭說明）。所有驗證（系列截止、商品上架、庫存、限購、
// 價格）都在 RPC 裡用伺服器當下查到的資料重做一次，完全不信任這裡
// 收到的任何數字。
export async function POST(request: NextRequest) {
  let body: { token?: unknown; items?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  const token = typeof body.token === "string" ? body.token : "";
  const payload = verifyLivestreamMagicLink(token, "preorder-window");
  if (!payload) {
    return NextResponse.json({ ok: false, error: PREORDER_EXPIRED_MESSAGE }, { status: 401 });
  }

  const rate = await checkRateLimit("live_preorder_submit", clientIpKey(request), 10, 600);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  const myBinding = await getLineUserBindingLabel(payload.lineUserId);
  if (!myBinding) {
    return NextResponse.json({ ok: false, error: "請先綁定社群帳號才能預購。" }, { status: 403 });
  }

  const items = sanitizeItems(body.items);
  if (!items.length) {
    return NextResponse.json({ ok: false, error: "請至少選擇一樣商品。" }, { status: 400 });
  }
  if (items.length > MAX_ITEMS) {
    return NextResponse.json({ ok: false, error: `一次最多只能預購 ${MAX_ITEMS} 樣商品。` }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const identity = await resolvePreorderWindowUser(supabase, payload.lineUserId);
    if (!identity.ok) {
      return NextResponse.json({ ok: false, error: identity.error }, { status: identity.disabled ? 403 : 500 });
    }

    const rpcItems = items.map((item) => ({ productId: item.productId, variantId: item.variantId, quantity: item.quantity }));
    const { data, error } = await supabase.rpc("create_preorder_registration_for_line_user", {
      p_user_id: identity.userId,
      p_items: rpcItems,
    });

    if (error) {
      // P0001 是我們自己在 RPC 裡 raise 的、已經是給客人看的友善訊息
      // （系列截止/商品無法登記/名額不足/限購），直接原樣回傳；其他
      // （連線、未知欄位等）才收斂成通用訊息，不要把資料庫內部錯誤
      // 細節露給客人看。
      const message = (error as { code?: string; message?: string }).code === "P0001" ? error.message : "送出失敗，請稍後再試一次。";
      return NextResponse.json({ ok: false, error: message || "送出失敗，請稍後再試一次。" }, { status: 400 });
    }

    const result = data as { id: string; orderNo: string; total: number; itemIds: string[] } | null;

    await notifyAdminCommunityPreorderSubmitted(payload.lineUserId, result?.orderNo || "");

    return NextResponse.json({ ok: true, orderNo: result?.orderNo || "", total: result?.total || 0 });
  } catch {
    return NextResponse.json({ ok: false, error: "送出失敗，請稍後再試一次。" }, { status: 500 });
  }
}
