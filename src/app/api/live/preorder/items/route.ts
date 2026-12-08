import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";
import { isPreorderDeadlinePassed } from "@/lib/preorder-deadline";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type ItemRow = {
  id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  created_at: string;
  orders: { order_no: string; status: string } | { order_no: string; status: string }[] | null;
  preorder_item_fulfillments: { status: string; paid_amount: number }[] | { status: string; paid_amount: number } | null;
};

const STATUS_LABELS: Record<string, string> = {
  pending: "預購中",
  confirmed: "已確認購買",
  arrived: "已到貨",
  cancelled: "已取消",
  unavailable: "未買到",
};
const STATUS_TONES: Record<string, string> = {
  pending: "pending",
  confirmed: "done",
  arrived: "done",
  cancelled: "cancelled",
  unavailable: "cancelled",
};

function firstOf<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] || null : value;
}

// 我的訂單分頁——只看得到「真的建立成功」的項目，不管客人是從這個新
// 視窗還是舊的官方LINE預購流程送出的（兩條路徑共用同一套 orders/
// order_items，見 migration 說明），對客人來說是同一份預購紀錄，不該
// 因為入口不同而看到兩份清單。
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") || "";
  const payload = verifyLivestreamMagicLink(token, "preorder-window");
  if (!payload) {
    return NextResponse.json({ ok: false, error: "連結已過期，請回到 LINE 重新輸入「我要預購」。" }, { status: 401 });
  }

  const rate = await checkRateLimit("live_preorder_items", clientIpKey(request), 120, 300);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "請求太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { data: memberLink } = await supabase
      .from("member_line_accounts")
      .select("user_id")
      .eq("line_user_id", payload.lineUserId)
      .maybeSingle();

    if (!memberLink?.user_id) {
      return NextResponse.json({ ok: true, items: [] });
    }

    const { data } = await supabase
      .from("order_items")
      .select(
        "id,product_id,product_name,quantity,unit_price,created_at,orders!inner(order_no,status,user_id,order_type),preorder_item_fulfillments(status,paid_amount)",
      )
      .eq("orders.user_id", memberLink.user_id)
      .eq("orders.order_type", "preorder")
      .order("created_at", { ascending: false });

    const rows = (data as unknown as ItemRow[] | null) || [];

    // 商品是不是已經截止（決定能不能取消）要另外查一次 products.deadline
    // ——order_items 本身沒有存這個，商品這時可能都還存在（只是截止了）。
    const productIds = [...new Set(rows.map((row) => row.product_id).filter((id): id is string => Boolean(id)))];
    const deadlineByProductId = new Map<string, string | null>();
    if (productIds.length) {
      const { data: productRows } = await supabase.from("products").select("id,deadline").in("id", productIds);
      (productRows || []).forEach((row) => deadlineByProductId.set(row.id as string, row.deadline as string | null));
    }

    const items = rows.map((row) => {
      const order = firstOf(row.orders);
      const fulfillment = firstOf(row.preorder_item_fulfillments);
      const status = order?.status === "cancelled" ? "cancelled" : fulfillment?.status || "pending";
      const deadline = row.product_id ? deadlineByProductId.get(row.product_id) || null : null;
      const cancellable = status === "pending" && !isPreorderDeadlinePassed(deadline);
      return {
        id: row.id,
        orderNo: order?.order_no || "",
        status,
        statusLabel: STATUS_LABELS[status] || "預購中",
        statusTone: STATUS_TONES[status] || "pending",
        productName: row.product_name,
        quantity: row.quantity,
        unitPrice: Number(row.unit_price || 0),
        createdAt: row.created_at,
        cancellable,
      };
    });

    return NextResponse.json({ ok: true, items });
  } catch {
    return NextResponse.json({ ok: false, error: "訂單讀取失敗，請稍後再試。" }, { status: 500 });
  }
}
