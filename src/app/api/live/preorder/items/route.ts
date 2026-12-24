import { NextRequest, NextResponse } from "next/server";
import { PREORDER_EXPIRED_MESSAGE } from "@/lib/line/preorder-expired-message";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { createSignedUrl } from "@/lib/supabase/storage";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";
import { isPreorderDeadlinePassed } from "@/lib/preorder-deadline";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const BUDAN_PHOTO_BUCKET = "community-livestream-photos";
const BUDAN_PHOTO_SIGNED_URL_TTL_SECONDS = 60 * 60;
// 補單（待歸類）在客人端固定顯示成這個假的「系列名」——老闆娘還沒歸類
// 之前，這個商品還沒有真的系列可以掛。
const BUDAN_PENDING_SERIES_LABEL = "補單（待歸類）";

type CatalogProduct = {
  deadline: string | null;
  image_url: string | null;
  product_series: { name: string; is_private_bucket: boolean } | { name: string; is_private_bucket: boolean }[] | null;
  product_variants: { count: number }[] | null;
};

type Fulfillment = {
  status: string;
  paid_amount: number;
  catalog_snapshot: { seriesName?: string | null; imageUrl?: string | null } | null;
  remittance_id: string | null;
  preorder_remittances: { status: string } | { status: string }[] | null;
  is_budan: boolean;
  classify_status: string | null;
  photo_storage_path: string | null;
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

// 客人端只用這四個字，不分「已確認購買」跟「已到貨」（改版定案：兩個
// 都顯示成「搶購成功」，狀態篩選／標籤都只看得到這四種）。
const STATUS_LABELS: Record<string, string> = {
  pending: "搶購中",
  confirmed: "搶購成功",
  arrived: "搶購成功",
  cancelled: "取消",
  unavailable: "搶購失敗",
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
        "id,product_name,variant_spec,quantity,unit_price,orders!inner(status,user_id,order_type),preorder_item_fulfillments(status,paid_amount,catalog_snapshot,remittance_id,is_budan,classify_status,photo_storage_path,preorder_remittances(status)),products(deadline,image_url,product_series(name,is_private_bucket),product_variants(count))",
      )
      .eq("orders.user_id", memberLink.user_id)
      .eq("orders.order_type", "preorder")
      .is("orders.preorder_deleted_at", null)
      .order("created_at", { ascending: false });
    if (error) throw error;

    const rows = (data as unknown as ItemRow[] | null) || [];

    // 補單（待歸類）的照片還沒有對應的商品圖，要另外拿暫存在私有
    // bucket 裡的客人上傳照片簽網址——跟其他商品共用同一份 items 清單，
    // 一次批次簽完比每筆都重新 await 快。
    const budanPhotoPaths = rows
      .map((row) => firstOf(row.preorder_item_fulfillments))
      .filter((fulfillment): fulfillment is Fulfillment => Boolean(fulfillment?.is_budan && fulfillment.photo_storage_path))
      .map((fulfillment) => fulfillment.photo_storage_path as string);
    const uniqueBudanPhotoPaths = [...new Set(budanPhotoPaths)];
    const signedUrlEntries = await Promise.all(
      uniqueBudanPhotoPaths.map(async (path) => [path, await createSignedUrl(BUDAN_PHOTO_BUCKET, path, BUDAN_PHOTO_SIGNED_URL_TTL_SECONDS).catch(() => null)] as const),
    );
    const signedUrlByPath = new Map(signedUrlEntries);

    const items = rows.map((row) => {
      const order = firstOf(row.orders);
      const fulfillment = firstOf(row.preorder_item_fulfillments);
      const product = firstOf(row.products);
      const series = firstOf(product?.product_series || null);
      const snapshot = fulfillment?.catalog_snapshot;
      const variantCount = product?.product_variants?.[0]?.count ?? 0;
      const status = order?.status === "cancelled" ? "cancelled" : fulfillment?.status || "pending";
      const cancellable = status === "pending" && !isPreorderDeadlinePassed(product?.deadline);
      const remittance = fulfillment ? firstOf(fulfillment.preorder_remittances) : null;
      const isBudan = Boolean(fulfillment?.is_budan);
      const classifyStatus = fulfillment?.classify_status ?? null;
      const budanUnclassified = isBudan && classifyStatus === "pending";
      // 匯款狀態只在「搶購成功」的商品上才有意義——跟匯款分頁同一套
      // owed/paid_amount 判斷依據：owed<=0 算已匯款；owed>0 且掛著一筆
      // 還是 pending 的申報算核對中；其餘是尚未匯款。搶購中/失敗/取消
      // 的商品沒有匯款這回事，payStatus 是 null，前端「尚未匯款」不顯示
      // 任何小標籤的規則由 null 自然滿足。
      let payStatus: "unpaid" | "review" | "paid" | null = null;
      if (status === "confirmed" || status === "arrived") {
        const paidAmount = Number(fulfillment?.paid_amount || 0);
        const owed = Math.max(0, Number(row.unit_price || 0) * Number(row.quantity || 0) - paidAmount);
        if (owed <= 0) payStatus = "paid";
        else if (fulfillment?.remittance_id && remittance?.status === "pending") payStatus = "review";
        else payStatus = "unpaid";
      }
      // 補單還沒歸類之前，客人端一律看到固定的假系列名「補單（待歸
      // 類）」；歸到私人訂購 bucket 的，顯示成「私人訂購：{商品名}」；
      // 其餘（歸到真的系列，或本來就不是補單）維持原本的顯示邏輯不變。
      const seriesName = budanUnclassified
        ? BUDAN_PENDING_SERIES_LABEL
        : series?.is_private_bucket
          ? `私人訂購：${row.product_name}`
          : snapshot?.seriesName || series?.name || "";
      const imageUrl = budanUnclassified && fulfillment?.photo_storage_path
        ? signedUrlByPath.get(fulfillment.photo_storage_path) || ""
        : snapshot?.imageUrl || product?.image_url || "";
      return {
        id: row.id,
        status,
        // 補單還沒歸類之前「搶購中」改顯示「待採購」——不是真的在搶，
        // 是等老闆娘確認/歸類。
        statusLabel: budanUnclassified ? "待採購" : STATUS_LABELS[status] || "搶購中",
        statusTone: budanUnclassified ? "budan" : STATUS_TONES[status] || "pending",
        payStatus,
        isBudan,
        productName: row.product_name,
        variantSpec: variantCount > 1 ? row.variant_spec?.trim() || null : null,
        seriesName,
        imageUrl,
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
