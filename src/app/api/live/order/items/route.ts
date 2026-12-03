import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { createSignedUrl } from "@/lib/supabase/storage";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { getCurrentOrMostRecentSession } from "@/lib/line/livestream-sessions";
import {
  effectiveLivestreamUnitPrice,
  computeLivestreamPurchaseChip,
  computeLivestreamSettlement,
  applyRemittanceReviewStatus,
} from "@/lib/line/livestream-pricing";
import { getUnreviewedRemittanceOrderIds } from "@/lib/line/livestream-remittance-review";
import { shouldShowGachaResultButton } from "@/lib/line/livestream-photos";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PHOTO_BUCKET = "community-livestream-photos";
const SIGNED_URL_TTL_SECONDS = 60 * 60;

type OrderRow = {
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
  product_category: "general" | "gacha";
  gacha_result_image_url: string | null;
  created_at: string;
};

// 商品編號只顯示數字（#12），不顯示商品名稱——product_name 存的其實是
// 「{LINE顯示名稱}-商品{N}」（見 submit_livestream_order RPC），這裡只
// 取尾端數字部分；沒有數字（理論上不會發生，防呆用）就顯示 null，前端
// 自己決定要不要顯示佔位字元。
function extractOrderNumber(productName: string | null): string | null {
  const match = productName?.match(/(\d+)\s*$/);
  return match ? match[1] : null;
}

// 連線下單視窗「我的訂單」分頁——跟 /live/orders 頁（舊流程查詢/取消
// 入口）共用同一套「目前這一波連線」場次範圍定義
// （getCurrentOrMostRecentSession）跟同一套結算/採買狀態計算
// （livestream-pricing.ts），只是這裡回 JSON 給分頁式視窗用，不是整頁
// render。新規格不分「還沒匯款/已匯款」兩區、不顯示金額統計（那些移到
// 匯款分頁），所以這裡回傳單一列表，排序依下單時間新到舊，金額統計
// 另外由 /api/live/order/remittance 提供。
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") || "";
  const payload = verifyLivestreamMagicLink(token, "order-window");
  if (!payload) {
    return NextResponse.json({ ok: false, error: "連結已過期，請回到 LINE 重新輸入「我要下單」。" }, { status: 401 });
  }

  const rate = await checkRateLimit("live_order_items", clientIpKey(request), 120, 300);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "請求太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const session = await getCurrentOrMostRecentSession(supabase);

    let query = supabase
      .from("community_livestream_orders")
      .select(
        "id, product_name, photo_storage_path, quantity, customer_unit_price, seller_unit_price, unit_price, purchased_quantity, paid_amount, refunded_at, refunded_amount, product_category, gacha_result_image_url, created_at",
      )
      .eq("line_user_id", payload.lineUserId)
      .eq("order_status", "submitted")
      .order("created_at", { ascending: false });
    if (session) query = query.eq("session_id", session.id);

    const { data, error } = await query;
    if (error) throw error;
    const rows = (data as OrderRow[] | null) || [];

    const unreviewedOrderIds = await getUnreviewedRemittanceOrderIds(supabase, payload.lineUserId);

    const items = await Promise.all(
      rows.map(async (row) => {
        const effectiveUnitPrice = effectiveLivestreamUnitPrice(row.seller_unit_price, row.customer_unit_price, row.unit_price);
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
        // 還沒採買、還沒進入匯款流程才能取消——跟 /api/live/orders/update
        // 既有的鎖定條件完全一致，不要發明新規則。
        const cancellable = row.purchased_quantity === null && row.paid_amount === 0;
        return {
          id: row.id,
          orderNumber: extractOrderNumber(row.product_name),
          photoUrl: row.photo_storage_path ? await createSignedUrl(PHOTO_BUCKET, row.photo_storage_path, SIGNED_URL_TTL_SECONDS) : null,
          gachaResultImageUrl: shouldShowGachaResultButton({
            productCategory: row.product_category,
            gachaResultImageUrl: row.gacha_result_image_url,
          })
            ? row.gacha_result_image_url
            : null,
          quantity: row.quantity,
          unitPrice: effectiveUnitPrice,
          purchaseChip: computeLivestreamPurchaseChip(row.purchased_quantity, row.quantity),
          paymentChip: settlement.paymentChip,
          cancellable,
          createdAt: row.created_at,
        };
      }),
    );

    return NextResponse.json({ ok: true, sessionName: session?.name || null, items });
  } catch {
    return NextResponse.json({ ok: false, error: "訂單讀取失敗，請稍後再試。" }, { status: 500 });
  }
}
