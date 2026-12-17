import { NextRequest, NextResponse } from "next/server";
import { PREORDER_EXPIRED_MESSAGE } from "@/lib/line/preorder-expired-message";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";
import { isPreorderDeadlinePassed } from "@/lib/preorder-deadline";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type CatalogProduct = {
  deadline: string | null;
  image_url: string | null;
  product_series: { name: string } | { name: string }[] | null;
  product_variants: { count: number }[] | null;
};

type Fulfillment = {
  status: string;
  catalog_snapshot: { seriesName?: string | null; imageUrl?: string | null } | null;
  remittance_id: string | null;
  preorder_remittances: { status: string } | { status: string }[] | null;
};

type ItemRow = {
  id: string;
  product_name: string;
  variant_spec: string | null;
  quantity: number;
  unit_price: number;
  orders: { status: string } | { status: string }[] | null;
  preorder_item_fulfillments: Fulfillment | Fulfillment[] | null;
  products: CatalogProduct | CatalogProduct[] | null;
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
    return NextResponse.json({ ok: false, error: PREORDER_EXPIRED_MESSAGE }, { status: 401 });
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

    const { data, error } = await supabase
      .from("order_items")
      .select(
        "id,product_name,variant_spec,quantity,unit_price,orders!inner(status,user_id,order_type),preorder_item_fulfillments(status,catalog_snapshot,remittance_id,preorder_remittances(status)),products(deadline,image_url,product_series(name),product_variants(count))",
      )
      .eq("orders.user_id", memberLink.user_id)
      .eq("orders.order_type", "preorder")
      .is("orders.preorder_deleted_at", null)
      .order("created_at", { ascending: false });
    if (error) throw error;

    const rows = (data as unknown as ItemRow[] | null) || [];

    const items = rows.map((row) => {
      const order = firstOf(row.orders);
      const fulfillment = firstOf(row.preorder_item_fulfillments);
      const product = firstOf(row.products);
      const snapshot = fulfillment?.catalog_snapshot;
      const variantCount = product?.product_variants?.[0]?.count ?? 0;
      const status = order?.status === "cancelled" ? "cancelled" : fulfillment?.status || "pending";
      const cancellable = status === "pending" && !isPreorderDeadlinePassed(product?.deadline);
      const remittance = fulfillment ? firstOf(fulfillment.preorder_remittances) : null;
      // 核對中：這個商品項目掛著一筆還沒核對完成的匯款申報——跟匯款
      // 分頁「核對中」區塊同一個判斷依據（remittance_id 指到的申報還是
      // pending），不是另外發明一套狀態。只在列表上加標籤，不影響
      // status/statusLabel 本身（篩選下拉選單還是照「已確認購買／
      // 已到貨」那組既有狀態做）。
      const paymentPending = !!fulfillment?.remittance_id && remittance?.status === "pending";
      return {
        id: row.id,
        status,
        statusLabel: STATUS_LABELS[status] || "預購中",
        statusTone: STATUS_TONES[status] || "pending",
        paymentPending,
        productName: row.product_name,
        variantSpec: variantCount > 1 ? row.variant_spec?.trim() || null : null,
        seriesName: snapshot?.seriesName || firstOf(product?.product_series || null)?.name || "",
        imageUrl: snapshot?.imageUrl || product?.image_url || "",
        quantity: row.quantity,
        unitPrice: Number(row.unit_price || 0),
        cancellable,
      };
    });

    return NextResponse.json({ ok: true, items });
  } catch {
    return NextResponse.json({ ok: false, error: "訂單讀取失敗，請稍後再試。" }, { status: 500 });
  }
}
