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

type SubmitItemInput = { draftId?: unknown; quantity?: unknown; unitPrice?: unknown };
type SanitizedItem = { draftId: string; quantity: number; unitPrice: number };

function sanitizeItems(input: unknown): SanitizedItem[] {
  if (!Array.isArray(input)) return [];
  const result: SanitizedItem[] = [];
  for (const raw of input as SubmitItemInput[]) {
    const draftId = typeof raw.draftId === "string" && raw.draftId.trim() ? raw.draftId.trim() : "";
    const quantity = Math.floor(Number(raw.quantity));
    const unitPrice = Math.floor(Number(raw.unitPrice));
    if (!draftId || !Number.isFinite(quantity) || quantity < 1 || quantity > 99) continue;
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) continue;
    result.push({ draftId, quantity, unitPrice });
  }
  return result;
}

// 客人補單「送出補單」——跟 submit/route.ts（一般預購送出）同一個態度：
// 伺服器端用 line_user_id 找到/建立對應會員帳號，數量/單價雖然是客人
// 填的，但「照片」一定要用資料庫裡這個客人自己上傳過的暫存列
// （preorder_budan_drafts）重新查一次 photo_storage_path，不能相信前端
// 直接傳一個路徑字串——不然任何人都能冒用別人已經上傳的照片路徑。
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

  const rate = await checkRateLimit("live_preorder_budan_submit", clientIpKey(request), 10, 600);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  const myBinding = await getLineUserBindingLabel(payload.lineUserId);
  if (!myBinding) {
    return NextResponse.json({ ok: false, error: "請先綁定社群帳號才能補單。" }, { status: 403 });
  }

  const items = sanitizeItems(body.items);
  if (!items.length) {
    return NextResponse.json({ ok: false, error: "請至少上傳一張照片。" }, { status: 400 });
  }
  if (items.length > MAX_ITEMS) {
    return NextResponse.json({ ok: false, error: `補單一次最多只能送出 ${MAX_ITEMS} 個商品。` }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();

    const draftIds = items.map((item) => item.draftId);
    const { data: draftRows, error: draftError } = await supabase
      .from("preorder_budan_drafts")
      .select("id, photo_storage_path")
      .eq("line_user_id", payload.lineUserId)
      .in("id", draftIds);
    if (draftError) throw draftError;

    const photoPathByDraftId = new Map(((draftRows as { id: string; photo_storage_path: string | null }[] | null) || []).map((row) => [row.id, row.photo_storage_path]));
    if (photoPathByDraftId.size !== new Set(draftIds).size) {
      return NextResponse.json({ ok: false, error: "找不到部分照片，請重新整理頁面確認。" }, { status: 404 });
    }

    const rpcItems: { photoStoragePath: string; quantity: number; unitPrice: number }[] = [];
    for (const item of items) {
      const photoPath = photoPathByDraftId.get(item.draftId);
      if (!photoPath) {
        return NextResponse.json({ ok: false, error: "有商品還沒上傳照片，請重新整理頁面確認。" }, { status: 400 });
      }
      rpcItems.push({ photoStoragePath: photoPath, quantity: item.quantity, unitPrice: item.unitPrice });
    }

    const identity = await resolvePreorderWindowUser(supabase, payload.lineUserId);
    if (!identity.ok) {
      return NextResponse.json({ ok: false, error: identity.error }, { status: identity.disabled ? 403 : 500 });
    }

    const { data, error } = await supabase.rpc("submit_preorder_budan", { p_user_id: identity.userId, p_items: rpcItems });
    if (error) {
      const message = (error as { code?: string; message?: string }).code === "P0001" ? error.message : "送出失敗，請稍後再試一次。";
      return NextResponse.json({ ok: false, error: message || "送出失敗，請稍後再試一次。" }, { status: 400 });
    }

    // 送出成功才清掉暫存列——失敗的話留著讓客人可以重試，不用重新上傳
    // 照片。
    await supabase.from("preorder_budan_drafts").delete().eq("line_user_id", payload.lineUserId).in("id", draftIds);

    const result = data as { id: string; orderNo: string; total: number; itemIds: string[] } | null;
    await notifyAdminCommunityPreorderSubmitted(payload.lineUserId, result?.orderNo || "");

    return NextResponse.json({ ok: true, orderNo: result?.orderNo || "", total: result?.total || 0 });
  } catch {
    return NextResponse.json({ ok: false, error: "送出失敗，請稍後再試一次。" }, { status: 500 });
  }
}
