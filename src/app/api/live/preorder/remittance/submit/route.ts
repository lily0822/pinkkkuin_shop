import { NextRequest, NextResponse } from "next/server";
import { PREORDER_EXPIRED_MESSAGE } from "@/lib/line/preorder-expired-message";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { LIVESTREAM_BANK_ACCOUNT_KEYS, LIVESTREAM_BANK_ACCOUNT_LABELS, getLivestreamBankAccounts, type LivestreamBankAccountKey } from "@/lib/line/livestream-bank-info";
import { notifyAdminCommunityPreorderRemittanceSubmitted } from "@/lib/line/preorder-admin-push";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";
import { getPreorderRemittanceSettings } from "@/lib/line/preorder-remittance-settings";
import {
  buildSeriesCell,
  groupItemsBySeries,
  resolvePrivateAwareSeriesKey,
  type RemittanceItemInput,
  type RemittanceRecordInput,
  type FulfillmentStatus,
} from "@/lib/line/preorder-remittance-core";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function isBankKey(value: unknown): value is LivestreamBankAccountKey {
  return typeof value === "string" && (LIVESTREAM_BANK_ACCOUNT_KEYS as string[]).includes(value);
}

type CatalogProduct = { id: string; series_id: string | null; product_series: { name: string; is_private_bucket: boolean } | { name: string; is_private_bucket: boolean }[] | null };
type FulfillmentRow = {
  status: string;
  paid_amount: number;
  remittance_id: string | null;
  catalog_snapshot: { seriesId?: string | null; seriesName?: string | null } | null;
  is_budan: boolean;
};
type ItemRow = {
  id: string;
  product_name: string;
  variant_spec: string | null;
  quantity: number;
  unit_price: number;
  preorder_item_fulfillments: FulfillmentRow | FulfillmentRow[] | null;
  products: CatalogProduct | CatalogProduct[] | null;
};
type RemittanceRow = { id: string; status: string; series_breakdown: { id?: string; deduction?: number }[] | null; deduction_amount: number | null };

function firstOf<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] || null : value;
}

// 匯款申報（改成勾系列）——客人傳 seriesIds，伺服器自己重新查一次這個
// 客人「所有狀態」的商品（不只搶購成功的，搶購中的也要查出來，才能擋
// 「系列裡還有搶購中就整筆擋」），用 preorder-remittance-core.ts 共用的
// buildSeriesCell 算出每個系列目前真正的狀態/欠款/扣款金額——絕對不信任
// 前端傳來的任何金額，只信任這裡自己從資料庫現查現算的結果。
export async function POST(request: NextRequest) {
  let body: { token?: unknown; seriesIds?: unknown; bankKey?: unknown; amount?: unknown; last5?: unknown };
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

  const rate = await checkRateLimit("live_preorder_remittance_submit", clientIpKey(request), 10, 600);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  const requestedSeriesIds = Array.isArray(body.seriesIds)
    ? [...new Set(body.seriesIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0))]
    : [];
  if (!requestedSeriesIds.length) {
    return NextResponse.json({ ok: false, error: "請先勾選要匯款的系列。" }, { status: 400 });
  }
  if (!isBankKey(body.bankKey)) {
    return NextResponse.json({ ok: false, error: "請選擇匯款銀行。" }, { status: 400 });
  }
  const last5 = typeof body.last5 === "string" ? body.last5.trim() : "";
  if (!/^\d{5}$/.test(last5)) {
    return NextResponse.json({ ok: false, error: "轉帳帳號末五碼要是 5 位數字。" }, { status: 400 });
  }
  const reportedAmount = Math.floor(Number(body.amount));
  if (!Number.isFinite(reportedAmount) || reportedAmount <= 0 || reportedAmount > 1_000_000) {
    return NextResponse.json({ ok: false, error: "請輸入你實際匯款的正整數金額。" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { data: memberLink } = await supabase
      .from("member_line_accounts")
      .select("user_id")
      .eq("line_user_id", payload.lineUserId)
      .maybeSingle();
    if (!memberLink?.user_id) {
      return NextResponse.json({ ok: false, error: "找不到可以匯款的系列，請重新整理頁面後再試。" }, { status: 404 });
    }

    const { deductionAmount } = await getPreorderRemittanceSettings();

    const [{ data: itemRows, error: itemError }, { data: remittanceRows }] = await Promise.all([
      supabase
        .from("order_items")
        .select(
          "id,product_name,variant_spec,quantity,unit_price,orders!inner(user_id,order_type),preorder_item_fulfillments(status,paid_amount,remittance_id,catalog_snapshot,is_budan),products(id,series_id,product_series(name,is_private_bucket))",
        )
        .eq("orders.user_id", memberLink.user_id)
        .eq("orders.order_type", "preorder")
        .is("orders.preorder_deleted_at", null),
      supabase
        .from("preorder_remittances")
        .select("id,status,series_breakdown,deduction_amount")
        .eq("user_id", memberLink.user_id)
        .in("status", ["pending", "approved"]),
    ]);
    if (itemError) throw itemError;

    const items: RemittanceItemInput[] = ((itemRows as unknown as ItemRow[] | null) || []).map((row) => {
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
      return {
        id: row.id,
        seriesId,
        seriesName,
        orderNo: "",
        productName: row.product_name,
        variantSpec: row.variant_spec,
        imageUrl: "",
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

    const grouped = groupItemsBySeries(items);

    const seriesBreakdown: { id: string; name: string; subtotal: number; deduction: number; payable: number }[] = [];
    const whitelistItemIds: string[] = [];

    for (const seriesId of requestedSeriesIds) {
      const group = grouped.get(seriesId);
      if (!group) {
        return NextResponse.json({ ok: false, error: "找不到可以匯款的系列，請重新整理頁面後再試。" }, { status: 404 });
      }
      const cell = buildSeriesCell({ id: group.id, name: group.name }, group.items, remittances, deductionAmount);
      if (!cell || cell.state === "wait") {
        return NextResponse.json({ ok: false, error: `「${group.name}」裡還有搶購中的商品，全部確定後才能匯款。` }, { status: 409 });
      }
      if (cell.state !== "unpaid") {
        // review（已經申報過、核對中）／paid（已付清）／none（不用付款）
        // 都不是可以重新送出的狀態——涵蓋「重複送出要被擋」「已核對過的
        // 系列不會被重複收錢」。
        return NextResponse.json({ ok: false, error: `「${group.name}」目前無法匯款，請重新整理頁面確認狀態。` }, { status: 409 });
      }
      if (cell.payable <= 0) {
        return NextResponse.json({ ok: false, error: `「${group.name}」應匯金額不正確，請重新整理頁面後再試。` }, { status: 400 });
      }
      seriesBreakdown.push({ id: cell.seriesId, name: cell.seriesName, subtotal: cell.subtotal, deduction: cell.deduction, payable: cell.payable });
      whitelistItemIds.push(...cell.liveItemIds);
    }

    const totalDeduction = seriesBreakdown.reduce((sum, entry) => sum + entry.deduction, 0);
    const totalPayable = seriesBreakdown.reduce((sum, entry) => sum + entry.payable, 0);
    if (totalPayable <= 0) {
      return NextResponse.json({ ok: false, error: "應匯金額不正確，請重新整理頁面後再試。" }, { status: 400 });
    }
    if (!whitelistItemIds.length) {
      return NextResponse.json({ ok: false, error: "找不到可以匯款的商品，請重新整理頁面後再試。" }, { status: 400 });
    }

    const banks = await getLivestreamBankAccounts();
    const bankKey = body.bankKey as LivestreamBankAccountKey;
    const bankLabel = `${LIVESTREAM_BANK_ACCOUNT_LABELS[bankKey]}（${banks[bankKey] || ""}）`;

    const { error } = await supabase.rpc("submit_preorder_remittance", {
      p_user_id: memberLink.user_id,
      p_order_item_ids: whitelistItemIds,
      p_bank_name: bankLabel,
      p_account_last5: last5,
      p_reported_amount: reportedAmount,
      p_deduction_amount: totalDeduction,
      p_series_breakdown: seriesBreakdown,
    });

    if (error) {
      // 只記錯誤代碼/訊息，不記客人資料（line_user_id、金額等）。
      console.error("submit_preorder_remittance RPC failed:", error.code, error.message);
      if (error.message?.includes("already_remitted")) {
        return NextResponse.json({ ok: false, error: "這些系列已經完成匯款了，請重新整理頁面確認。" }, { status: 409 });
      }
      if (error.message?.includes("pending_review")) {
        return NextResponse.json({ ok: false, error: "這些系列已經申報過，正在核對中。" }, { status: 409 });
      }
      if (error.message?.includes("not_eligible")) {
        return NextResponse.json({ ok: false, error: "找不到可以匯款的商品，請重新整理頁面確認。" }, { status: 409 });
      }
      return NextResponse.json({ ok: false, error: "匯款申報失敗，請稍後再試一次。" }, { status: 500 });
    }

    await notifyAdminCommunityPreorderRemittanceSubmitted(payload.lineUserId, reportedAmount);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("preorder remittance submit failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: "匯款申報失敗，請稍後再試一次。" }, { status: 500 });
  }
}
