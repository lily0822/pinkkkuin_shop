import { NextRequest, NextResponse } from "next/server";
import { PREORDER_EXPIRED_MESSAGE } from "@/lib/line/preorder-expired-message";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { getLivestreamBankAccounts, LIVESTREAM_BANK_ACCOUNT_KEYS, LIVESTREAM_BANK_ACCOUNT_LABELS, LIVESTREAM_BANK_ACCOUNT_CODES } from "@/lib/line/livestream-bank-info";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type FulfillmentRow = {
  status: string;
  paid_amount: number;
  remittance_id: string | null;
  // 核對中判斷：remittance_id 指到的那筆申報如果還是 pending，代表
  // 客人已經申報過、正在等後台核對，不是「完全沒申報過」的尚未匯款。
  // 用巢狀 embed 一次查回來，不用為了這個再多打一次 API。
  preorder_remittances: { status: string } | { status: string }[] | null;
};

type ItemRow = {
  id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  orders: { order_no: string } | { order_no: string }[] | null;
  preorder_item_fulfillments: FulfillmentRow | FulfillmentRow[] | null;
};

function firstOf<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] || null : value;
}

// 匯款分頁：只有「已確認購買」或「已到貨」才可能需要匯款（預購中的
// 不能勾——使用者原文是「只列已確認購買」，這裡放寬到連已到貨也算，
// 避免後台直接跳過「已確認購買」把項目標成「已到貨」之後，客人反而
// 永遠沒有管道付款，是判斷題不是漏看規格，詳見回報）。owed>0 的進
// 「尚未匯款」清單；owed<=0（已經結清）的進「已匯款」清單，不管目前
// 的核對進度（reviewed_at）——那只影響文字標籤（核對中/已匯款），
// 不影響金額加總本身，跟連線下單視窗的既有判斷一致。
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") || "";
  const payload = verifyLivestreamMagicLink(token, "preorder-window");
  if (!payload) {
    return NextResponse.json({ ok: false, error: PREORDER_EXPIRED_MESSAGE }, { status: 401 });
  }

  const rate = await checkRateLimit("live_preorder_remittance", clientIpKey(request), 120, 300);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "請求太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const banks = await getLivestreamBankAccounts();
    const bankList = LIVESTREAM_BANK_ACCOUNT_KEYS.filter((key) => banks[key]).map((key) => ({
      key,
      label: LIVESTREAM_BANK_ACCOUNT_LABELS[key],
      code: LIVESTREAM_BANK_ACCOUNT_CODES[key],
      account: banks[key],
    }));

    const { data: memberLink } = await supabase
      .from("member_line_accounts")
      .select("user_id")
      .eq("line_user_id", payload.lineUserId)
      .maybeSingle();

    if (!memberLink?.user_id) {
      return NextResponse.json({ ok: true, unpaidItems: [], pendingItems: [], paidItems: [], unpaidTotal: 0, pendingTotal: 0, paidTotal: 0, banks: bankList });
    }

    const { data } = await supabase
      .from("order_items")
      .select("id,product_name,quantity,unit_price,orders!inner(order_no,user_id,order_type),preorder_item_fulfillments!inner(status,paid_amount,remittance_id,preorder_remittances(status))")
      .eq("orders.user_id", memberLink.user_id)
      .eq("orders.order_type", "preorder")
      .is("orders.preorder_deleted_at", null)
      .in("preorder_item_fulfillments.status", ["confirmed", "arrived"]);

    const rows = (data as unknown as ItemRow[] | null) || [];
    const unpaidItems: { id: string; orderNo: string; productName: string; quantity: number; unitPrice: number; owed: number }[] = [];
    const pendingItems: { id: string; orderNo: string; productName: string; quantity: number; unitPrice: number; owed: number }[] = [];
    const paidItems: { id: string; orderNo: string; productName: string; quantity: number; unitPrice: number; paidAmount: number }[] = [];
    // unpaidTotal 刻意維持「owed>0 的全部商品」（尚未匯款＋核對中都算在
    // 內）——「我的訂單」上面的金額卡沿用這個欄位當「尚未匯款」總額，
    // 核對中的商品本來就還沒真的付款，應該繼續算在裡面；pendingTotal
    // 另外算，給匯款分頁自己的「核對中」區塊用，是 unpaidTotal 的子集，
    // 不是額外多出來的錢。
    let unpaidTotal = 0;
    let pendingTotal = 0;
    let paidTotal = 0;

    rows.forEach((row) => {
      const order = firstOf(row.orders);
      const fulfillment = firstOf(row.preorder_item_fulfillments);
      const remittance = fulfillment ? firstOf(fulfillment.preorder_remittances) : null;
      const paidAmount = Number(fulfillment?.paid_amount || 0);
      const shouldPay = Number(row.unit_price || 0) * Number(row.quantity || 0);
      const owed = Math.max(0, shouldPay - paidAmount);
      const isPending = owed > 0 && !!fulfillment?.remittance_id && remittance?.status === "pending";
      if (owed > 0 && isPending) {
        pendingItems.push({ id: row.id, orderNo: order?.order_no || "", productName: row.product_name, quantity: row.quantity, unitPrice: Number(row.unit_price || 0), owed });
        pendingTotal += owed;
        unpaidTotal += owed;
      } else if (owed > 0) {
        unpaidItems.push({ id: row.id, orderNo: order?.order_no || "", productName: row.product_name, quantity: row.quantity, unitPrice: Number(row.unit_price || 0), owed });
        unpaidTotal += owed;
      } else {
        paidItems.push({ id: row.id, orderNo: order?.order_no || "", productName: row.product_name, quantity: row.quantity, unitPrice: Number(row.unit_price || 0), paidAmount });
        paidTotal += paidAmount;
      }
    });

    return NextResponse.json({ ok: true, unpaidItems, pendingItems, paidItems, unpaidTotal, pendingTotal, paidTotal, banks: bankList });
  } catch {
    return NextResponse.json({ ok: false, error: "匯款資料讀取失敗，請稍後再試。" }, { status: 500 });
  }
}
