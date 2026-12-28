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
import { resolveLivestreamPayable } from "@/lib/line/livestream-remittance-deduction";
import {
  LIVESTREAM_BANK_ACCOUNT_CODES,
  LIVESTREAM_BANK_ACCOUNT_KEYS,
  LIVESTREAM_BANK_ACCOUNT_LABELS,
  getLivestreamBankAccounts,
} from "@/lib/line/livestream-bank-info";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PHOTO_BUCKET = "community-livestream-photos";
const SIGNED_URL_TTL_SECONDS = 60 * 60;

type OrderRow = {
  id: string;
  photo_storage_path: string | null;
  quantity: number;
  customer_unit_price: number | null;
  seller_unit_price: number | null;
  unit_price: number | null;
  purchased_quantity: number | null;
  paid_amount: number;
  refunded_at: string | null;
  refunded_amount: number | null;
  product_name: string | null;
};

function extractOrderNumber(productName: string | null): string | null {
  const match = productName?.match(/(\d+)\s*$/);
  return match ? match[1] : null;
}

// 連線下單視窗「匯款」分頁——跟聊天室舊流程 handleRemitStartLive 共用
// 同一套「目前這一波連線」場次範圍（getCurrentOrMostRecentSession）、
// 同一套 owed>0 資格判斷跟結算公式（livestream-pricing.ts），只是這裡
// 回 JSON 給新版網頁用，客人不用再逐步問答選銀行/確認金額。
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") || "";
  const payload = verifyLivestreamMagicLink(token, "order-window");
  if (!payload) {
    return NextResponse.json({ ok: false, error: "連結已過期，請回到 LINE 重新輸入「我要下單」。" }, { status: 401 });
  }

  const rate = await checkRateLimit("live_order_remittance_view", clientIpKey(request), 120, 300);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "請求太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const session = await getCurrentOrMostRecentSession(supabase);

    let query = supabase
      .from("community_livestream_orders")
      .select(
        "id, photo_storage_path, quantity, customer_unit_price, seller_unit_price, unit_price, purchased_quantity, paid_amount, refunded_at, refunded_amount, product_name",
      )
      .eq("line_user_id", payload.lineUserId)
      .eq("order_status", "submitted");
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
        return {
          id: row.id,
          orderNumber: extractOrderNumber(row.product_name),
          photoUrl: row.photo_storage_path ? await createSignedUrl(PHOTO_BUCKET, row.photo_storage_path, SIGNED_URL_TTL_SECONDS) : null,
          quantity: row.quantity,
          unitPrice: effectiveUnitPrice,
          purchaseChip: computeLivestreamPurchaseChip(row.purchased_quantity, row.quantity),
          paymentChip: settlement.paymentChip,
          group: settlement.group,
          owed: settlement.owed,
          paidAmount: row.paid_amount,
          // 缺貨（不需匯款）項目要在「未匯款商品」視窗裡淡色排最後面、
          // 不計入合計——跟其他 unpaid 組的項目（owed>0）分開標示。
          isShortage: settlement.paymentChip.label === "不需匯款",
        };
      }),
    );

    const unpaidItems = items.filter((item) => item.group === "unpaid");
    const paidItems = items.filter((item) => item.group === "paid");
    const rawUnpaidTotal = unpaidItems.reduce((sum, item) => sum + item.owed, 0);
    const paidTotal = paidItems.reduce((sum, item) => sum + item.paidAmount, 0);

    // 階段五：跟聊天室舊流程 handleRemitStartLive、submit_livestream_remittance
    // （supabase/migrations/202612290001）同一套「一場只扣一次 $20 賣貨便
    // 預留」規則，讓這個視窗顯示的「尚未匯款」總額已經是扣完的，不會跟
    // 客人實際送出申報後系統記錄的 expected_amount_at_submit 對不起來。
    const { deductionAmount, payable } = await resolveLivestreamPayable(
      supabase,
      payload.lineUserId,
      session?.id ?? null,
      rawUnpaidTotal,
    );
    const unpaidTotal = Math.max(0, payable);

    const bankAccounts = await getLivestreamBankAccounts();
    const banks = LIVESTREAM_BANK_ACCOUNT_KEYS.filter((key) => bankAccounts[key]).map((key) => ({
      key,
      label: LIVESTREAM_BANK_ACCOUNT_LABELS[key],
      code: LIVESTREAM_BANK_ACCOUNT_CODES[key],
      account: bankAccounts[key],
    }));

    return NextResponse.json({
      ok: true,
      unpaidItems,
      paidItems,
      unpaidTotal,
      deductionAmount,
      paidTotal,
      banks,
    });
  } catch {
    return NextResponse.json({ ok: false, error: "匯款資料讀取失敗，請稍後再試。" }, { status: 500 });
  }
}
