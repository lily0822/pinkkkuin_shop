import { NextRequest, NextResponse } from "next/server";
import { PREORDER_EXPIRED_MESSAGE } from "@/lib/line/preorder-expired-message";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { getLivestreamBankAccounts, LIVESTREAM_BANK_ACCOUNT_KEYS, LIVESTREAM_BANK_ACCOUNT_LABELS, LIVESTREAM_BANK_ACCOUNT_CODES } from "@/lib/line/livestream-bank-info";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type CatalogProduct = {
  image_url: string | null;
  product_series: { name: string } | { name: string }[] | null;
};

type FulfillmentRow = {
  status: string;
  paid_amount: number;
  remittance_id: string | null;
  catalog_snapshot: { seriesName?: string | null; imageUrl?: string | null } | null;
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
  products: CatalogProduct | CatalogProduct[] | null;
};

function firstOf<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] || null : value;
}

// 匯款分頁（改版後）：只回傳一份攤平的 items 陣列（每一筆都是「搶購
// 成功」的商品項目，帶 payStatus: unpaid/review/paid），不再由後端先
// 分組／先加總——四個頂部金額框、篩選後的清單，都交給前端對這份陣列
// 自己 reduce／filter，這樣客人送出匯款之後可以直接在本地把剛送出的
// 那幾筆 payStatus 從 unpaid 改成 review（樂觀更新），畫面上的四個框
// 跟著即時變動，不用等重新打 API 才看得到數字變化。
//
// 已確認購買/已到貨都算「搶購成功」（客人端只看得到這四個字：搶購中／
// 搶購成功／搶購失敗／取消），這裡維持原本放寬到連已到貨也算可以匯款
// 的判斷，避免後台把商品標成已到貨之後，客人反而永遠沒有管道付款。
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
      return NextResponse.json({ ok: true, items: [], banks: bankList });
    }

    const { data, error } = await supabase
      .from("order_items")
      .select(
        "id,product_name,quantity,unit_price,orders!inner(order_no,user_id,order_type),preorder_item_fulfillments!inner(status,paid_amount,remittance_id,catalog_snapshot,preorder_remittances(status)),products(image_url,product_series(name))",
      )
      .eq("orders.user_id", memberLink.user_id)
      .eq("orders.order_type", "preorder")
      .is("orders.preorder_deleted_at", null)
      .in("preorder_item_fulfillments.status", ["confirmed", "arrived"])
      .order("created_at", { ascending: false });
    if (error) throw error;

    const rows = (data as unknown as ItemRow[] | null) || [];

    const items = rows.map((row) => {
      const order = firstOf(row.orders);
      const fulfillment = firstOf(row.preorder_item_fulfillments);
      const product = firstOf(row.products);
      const snapshot = fulfillment?.catalog_snapshot;
      const remittance = fulfillment ? firstOf(fulfillment.preorder_remittances) : null;
      const paidAmount = Number(fulfillment?.paid_amount || 0);
      const shouldPay = Number(row.unit_price || 0) * Number(row.quantity || 0);
      const owed = Math.max(0, shouldPay - paidAmount);
      const isPending = !!fulfillment?.remittance_id && remittance?.status === "pending";
      const payStatus: "unpaid" | "review" | "paid" = owed <= 0 ? "paid" : isPending ? "review" : "unpaid";
      return {
        id: row.id,
        orderNo: order?.order_no || "",
        productName: row.product_name,
        seriesName: snapshot?.seriesName || firstOf(product?.product_series || null)?.name || "",
        imageUrl: snapshot?.imageUrl || product?.image_url || "",
        quantity: row.quantity,
        unitPrice: Number(row.unit_price || 0),
        payStatus,
        owed,
        paidAmount,
      };
    });

    return NextResponse.json({ ok: true, items, banks: bankList });
  } catch (error) {
    // 只記錯誤代碼/訊息，不記客人資料（不印 order_items 內容或 user_id）。
    if (error && typeof error === "object" && "message" in error) {
      console.error("live preorder remittance read failed", { code: (error as { code?: string }).code, message: (error as { message?: string }).message });
    } else {
      console.error("live preorder remittance read failed", error instanceof Error ? error.message : "unknown error");
    }
    return NextResponse.json({ ok: false, error: "匯款資料讀取失敗，請稍後再試。" }, { status: 500 });
  }
}
