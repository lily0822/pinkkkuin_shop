import { NextRequest, NextResponse } from "next/server";
import { PREORDER_EXPIRED_MESSAGE } from "@/lib/line/preorder-expired-message";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { createSignedUrl } from "@/lib/supabase/storage";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { getLivestreamBankAccounts, LIVESTREAM_BANK_ACCOUNT_KEYS, LIVESTREAM_BANK_ACCOUNT_LABELS, LIVESTREAM_BANK_ACCOUNT_CODES } from "@/lib/line/livestream-bank-info";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";
import { getPreorderRemittanceSettings } from "@/lib/line/preorder-remittance-settings";
import {
  buildSeriesCellsForCustomer,
  resolvePrivateAwareSeriesKey,
  type RemittanceItemInput,
  type RemittanceRecordInput,
  type FulfillmentStatus,
} from "@/lib/line/preorder-remittance-core";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const BUDAN_PHOTO_BUCKET = "community-livestream-photos";
const BUDAN_PHOTO_SIGNED_URL_TTL_SECONDS = 60 * 60;

type CatalogProduct = {
  id: string;
  series_id: string | null;
  image_url: string | null;
  product_series: { name: string; is_private_bucket: boolean } | { name: string; is_private_bucket: boolean }[] | null;
};

type FulfillmentRow = {
  status: string;
  paid_amount: number;
  remittance_id: string | null;
  catalog_snapshot: { seriesId?: string | null; seriesName?: string | null; imageUrl?: string | null } | null;
  is_budan: boolean;
  photo_storage_path: string | null;
};

type ItemRow = {
  id: string;
  product_name: string;
  variant_spec: string | null;
  quantity: number;
  unit_price: number;
  orders: { order_no: string } | { order_no: string }[] | null;
  preorder_item_fulfillments: FulfillmentRow | FulfillmentRow[] | null;
  products: CatalogProduct | CatalogProduct[] | null;
};

type RemittanceRow = {
  id: string;
  status: string;
  series_breakdown: { id?: string; name?: string; deduction?: number }[] | null;
  deduction_amount: number | null;
};

function firstOf<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] || null : value;
}

// 匯款分頁（改成以系列為單位）：後端自己把這個客人「搶購中／搶購成功／
// 搶購失敗／取消」的所有商品，依系列分組成一格一格的「系列卡」資料
// （groupItemsBySeries + buildSeriesCell，見 preorder-remittance-core.ts，
// 跟後台「預購訂單→匯款」頁共用同一套分組/狀態/扣款邏輯，不要各自算一
// 次），回傳目前的賣貨便預留設定值。狀態/扣款的真正權威來源是
// buildSeriesCell；這裡只負責把 Supabase 查回來的列轉成它要的輸入形狀。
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
    const { deductionAmount } = await getPreorderRemittanceSettings();

    const { data: memberLink } = await supabase
      .from("member_line_accounts")
      .select("user_id")
      .eq("line_user_id", payload.lineUserId)
      .maybeSingle();

    if (!memberLink?.user_id) {
      return NextResponse.json({ ok: true, series: [], banks: bankList, deductionAmount });
    }

    const [{ data, error }, { data: remittanceRows }] = await Promise.all([
      supabase
        .from("order_items")
        .select(
          "id,product_name,variant_spec,quantity,unit_price,orders!inner(order_no,user_id,order_type),preorder_item_fulfillments(status,paid_amount,remittance_id,catalog_snapshot,is_budan,photo_storage_path),products(id,series_id,image_url,product_series(name,is_private_bucket))",
        )
        .eq("orders.user_id", memberLink.user_id)
        .eq("orders.order_type", "preorder")
        .is("orders.preorder_deleted_at", null)
        .order("created_at", { ascending: false }),
      supabase
        .from("preorder_remittances")
        .select("id,status,series_breakdown,deduction_amount")
        .eq("user_id", memberLink.user_id)
        .in("status", ["pending", "approved"]),
    ]);
    if (error) throw error;

    const rows = (data as unknown as ItemRow[] | null) || [];

    // 補單（待歸類）商品還沒有商品圖，拿客人自己上傳的照片簽網址——
    // 跟「我的訂單」分頁同一個私有 bucket，批次簽好比每筆都 await 快。
    const budanPhotoPaths = [
      ...new Set(
        rows
          .map((row) => firstOf(row.preorder_item_fulfillments))
          .filter((fulfillment): fulfillment is FulfillmentRow => Boolean(fulfillment?.is_budan && fulfillment.photo_storage_path))
          .map((fulfillment) => fulfillment.photo_storage_path as string),
      ),
    ];
    const signedUrlEntries = await Promise.all(
      budanPhotoPaths.map(async (path) => [path, await createSignedUrl(BUDAN_PHOTO_BUCKET, path, BUDAN_PHOTO_SIGNED_URL_TTL_SECONDS).catch(() => null)] as const),
    );
    const signedUrlByPath = new Map(signedUrlEntries);

    const items: RemittanceItemInput[] = rows.map((row) => {
      const order = firstOf(row.orders);
      const fulfillment = firstOf(row.preorder_item_fulfillments);
      const product = firstOf(row.products);
      const series = firstOf(product?.product_series || null);
      const snapshot = fulfillment?.catalog_snapshot;
      const rawSeriesId = snapshot?.seriesId || product?.series_id || null;
      const rawSeriesName = snapshot?.seriesName || series?.name || "";
      const { seriesId, seriesName } = resolvePrivateAwareSeriesKey({
        productId: product?.id || null,
        seriesId: rawSeriesId,
        seriesName: rawSeriesName,
        productName: row.product_name,
        isPrivateBucket: Boolean(series?.is_private_bucket),
      });
      const budanPhotoUrl = fulfillment?.is_budan && fulfillment.photo_storage_path ? signedUrlByPath.get(fulfillment.photo_storage_path) : null;
      return {
        id: row.id,
        seriesId,
        seriesName,
        orderNo: order?.order_no || "",
        productName: row.product_name,
        variantSpec: row.variant_spec,
        imageUrl: snapshot?.imageUrl || product?.image_url || budanPhotoUrl || "",
        unitPrice: Number(row.unit_price || 0),
        quantity: row.quantity,
        status: (fulfillment?.status || "pending") as FulfillmentStatus,
        paidAmount: Number(fulfillment?.paid_amount || 0),
        remittanceId: fulfillment?.remittance_id || null,
        isBudan: Boolean(fulfillment?.is_budan),
      };
    });

    const remittances: RemittanceRecordInput[] = ((remittanceRows as RemittanceRow[] | null) || []).map((row) => {
      const breakdown = row.series_breakdown || [];
      const seriesDeduction: Record<string, number> = {};
      breakdown.forEach((entry) => {
        if (entry?.id) seriesDeduction[entry.id] = Number(entry.deduction || 0);
      });
      return {
        id: row.id,
        status: row.status as "pending" | "approved" | "rejected",
        seriesIds: breakdown.map((entry) => entry.id).filter((id): id is string => Boolean(id)),
        deductionAmount: Number(row.deduction_amount || 0),
        seriesDeduction,
        reportedAmount: 0,
        bankLabel: "",
        accountLast5: "",
        createdAt: "",
        reviewedAt: null,
        reviewNote: null,
        source: "customer",
        adminNote: null,
      };
    });

    const cells = buildSeriesCellsForCustomer(items, remittances, deductionAmount);
    const series = cells.map((cell) => ({
      id: cell.seriesId,
      name: cell.seriesName,
      items: cell.items,
      pendingCount: cell.pendingCount,
      subtotal: cell.subtotal,
      deduction: cell.deduction,
      payable: cell.payable,
      state: cell.state as "wait" | "unpaid" | "review" | "paid",
      paidPortion: cell.paidPortion,
      isBudanPending: cell.isBudanPending,
    }));

    return NextResponse.json({ ok: true, series, banks: bankList, deductionAmount });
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
