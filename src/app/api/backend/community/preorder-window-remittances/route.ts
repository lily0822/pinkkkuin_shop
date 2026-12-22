import { NextRequest, NextResponse } from "next/server";
import {
  backendAuthJsonError,
  getBackendRuntime,
  isBackendSessionValid,
  isSameOriginMutation,
  shouldRequireBackendAuth,
} from "@/lib/backend-auth";
import { backendRateLimit } from "@/lib/backend-security";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { getLineUserBindingLabelsBatch } from "@/lib/line/live-bindings";
import { listBackendSeries } from "@/lib/backend/product-series-sync";
import { getPreorderRemittanceSettings } from "@/lib/line/preorder-remittance-settings";
import {
  buildSeriesCell,
  groupItemsBySeries,
  UNASSIGNED_SERIES_ID,
  type RemittanceItemInput,
  type RemittanceRecordInput,
  type FulfillmentStatus,
  type CellItem,
} from "@/lib/line/preorder-remittance-core";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function guardBackendRequest(request: NextRequest, mutation = false) {
  if (getBackendRuntime() === "unknown") {
    return new NextResponse("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  if (!shouldRequireBackendAuth()) return null;
  if (!(await isBackendSessionValid(request))) return backendAuthJsonError();
  if (mutation && !isSameOriginMutation(request)) return backendAuthJsonError("請從後台頁面操作。", 403);
  return null;
}

type CatalogProduct = { series_id: string | null; product_series: { name: string } | { name: string }[] | null };
type FulfillmentRow = {
  status: string;
  paid_amount: number;
  remittance_id: string | null;
  catalog_snapshot: { seriesId?: string | null; seriesName?: string | null; imageUrl?: string | null } | null;
};
type ItemRow = {
  id: string;
  product_name: string;
  variant_spec: string | null;
  quantity: number;
  unit_price: number;
  orders: { order_no: string; user_id: string | null } | { order_no: string; user_id: string | null }[] | null;
  preorder_item_fulfillments: FulfillmentRow | FulfillmentRow[] | null;
  products: CatalogProduct | CatalogProduct[] | null;
};
type RemittanceDbRow = {
  id: string;
  user_id: string;
  status: string;
  bank_name: string;
  account_last5: string;
  reported_amount: number;
  deduction_amount: number | null;
  series_breakdown: { id?: string; name?: string; subtotal?: number; deduction?: number; payable?: number }[] | null;
  created_at: string;
  reviewed_at: string | null;
  review_note: string | null;
};

function firstOf<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] || null : value;
}

// 預購訂單→匯款頁（改版）：以「訂購者×系列」為一格，跟客人端共用同一套
// 分組/狀態/扣款邏輯（preorder-remittance-core.ts）。這裡要查「所有
// 客人、所有狀態」的商品（不像客人端只查自己），所以不能照搬客人端那支
// route，要重新查一次全站範圍的 order_items + preorder_remittances。
// 沒有綁定 user_id 的舊訂單（走其他管道下單、沒有對到 LINE 會員）不會
// 出現在這裡——匯款這整套流程本來就是靠 user_id 對應 member_line_accounts
// 才能運作，沒有 user_id 的訂單永遠不會有人能申報匯款。
export async function GET(request: NextRequest) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_window_remittances_get", 80);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { deductionAmount } = await getPreorderRemittanceSettings();

    const [{ data: itemRows, error: itemError }, { data: remittanceRows }] = await Promise.all([
      supabase
        .from("order_items")
        .select(
          "id,product_name,variant_spec,quantity,unit_price,orders!inner(order_no,user_id),preorder_item_fulfillments(status,paid_amount,remittance_id,catalog_snapshot),products(series_id,product_series(name))",
        )
        .eq("orders.order_type", "preorder")
        .not("orders.user_id", "is", null)
        .is("orders.preorder_deleted_at", null)
        .limit(5000),
      supabase.from("preorder_remittances").select("*").order("created_at", { ascending: false }).limit(1000),
    ]);
    if (itemError) throw itemError;

    const allRemittanceRows = (remittanceRows as RemittanceDbRow[] | null) || [];
    const pendingRemittanceCount = allRemittanceRows.filter((row) => row.status === "pending").length;

    // user_id → 這個客人涉及的所有商品（跨訂單），先分組，再各自依系列
    // 分組一次——跟 buildSeriesCell 要的輸入形狀一致（核心函式本身不管
    // 「哪個客人」，只管「一組商品＋一組申報」）。
    const itemsByCustomer = new Map<string, RemittanceItemInput[]>();
    const rows = (itemRows as unknown as ItemRow[] | null) || [];
    for (const row of rows) {
      const order = firstOf(row.orders);
      const userId = order?.user_id;
      if (!userId) continue;
      const fulfillment = firstOf(row.preorder_item_fulfillments);
      const product = firstOf(row.products);
      const snapshot = fulfillment?.catalog_snapshot;
      const input: RemittanceItemInput = {
        id: row.id,
        seriesId: snapshot?.seriesId || product?.series_id || null,
        seriesName: snapshot?.seriesName || firstOf(product?.product_series || null)?.name || "",
        orderNo: order?.order_no || "",
        productName: row.product_name,
        variantSpec: row.variant_spec,
        imageUrl: "",
        unitPrice: Number(row.unit_price || 0),
        quantity: row.quantity,
        status: (fulfillment?.status || "pending") as FulfillmentStatus,
        paidAmount: Number(fulfillment?.paid_amount || 0),
        remittanceId: fulfillment?.remittance_id || null,
      };
      if (!itemsByCustomer.has(userId)) itemsByCustomer.set(userId, []);
      itemsByCustomer.get(userId)!.push(input);
    }

    const remittancesByCustomer = new Map<string, RemittanceRecordInput[]>();
    for (const row of allRemittanceRows) {
      const breakdown = row.series_breakdown || [];
      const seriesDeduction: Record<string, number> = {};
      breakdown.forEach((entry) => {
        if (entry?.id) seriesDeduction[entry.id] = Number(entry.deduction || 0);
      });
      const record: RemittanceRecordInput = {
        id: row.id,
        status: row.status as "pending" | "approved" | "rejected",
        seriesIds: breakdown.map((entry) => entry.id).filter((id): id is string => Boolean(id)),
        deductionAmount: Number(row.deduction_amount || 0),
        seriesDeduction,
        reportedAmount: Number(row.reported_amount || 0),
        bankLabel: row.bank_name,
        accountLast5: row.account_last5,
        createdAt: row.created_at,
        reviewedAt: row.reviewed_at,
        reviewNote: row.review_note,
      };
      if (!remittancesByCustomer.has(row.user_id)) remittancesByCustomer.set(row.user_id, []);
      remittancesByCustomer.get(row.user_id)!.push(record);
    }

    const customerIds = [...itemsByCustomer.keys()];
    const lineUserIdByUserId = new Map<string, string>();
    if (customerIds.length) {
      const { data: links } = await supabase.from("member_line_accounts").select("user_id,line_user_id").in("user_id", customerIds);
      (links || []).forEach((link) => lineUserIdByUserId.set(link.user_id as string, link.line_user_id as string));
    }
    const lineUserIds = [...new Set([...lineUserIdByUserId.values()])];
    const bindingLabels = lineUserIds.length ? await getLineUserBindingLabelsBatch(lineUserIds) : new Map();

    const seriesIdsNeeded = [...new Set(rows.flatMap((row) => {
      const product = firstOf(row.products);
      const fulfillment = firstOf(row.preorder_item_fulfillments);
      const id = fulfillment?.catalog_snapshot?.seriesId || product?.series_id;
      return id ? [id] : [];
    }))];
    const seriesMeta = new Map((await listBackendSeries(seriesIdsNeeded)).map((row) => [row.id, row]));

    const cells: Array<{
      customerId: string;
      customerName: string;
      customerSub: string;
      seriesId: string;
      seriesName: string;
      seriesDeadline: string | null;
      items: CellItem[];
      pendingCount: number;
      statusCounts: Partial<Record<FulfillmentStatus, number>>;
      subtotal: number;
      deduction: number;
      payable: number;
      state: string;
      hadRejected: boolean;
      remittances: Array<{
        id: string;
        status: string;
        bankLabel: string;
        accountLast5: string;
        reportedAmount: number;
        deductionAmount: number;
        createdAt: string;
        reviewedAt: string | null;
        reviewNote: string | null;
        seriesBreakdown: { id: string; name: string; subtotal: number; deduction: number; payable: number }[];
      }>;
    }> = [];

    for (const [customerId, customerItems] of itemsByCustomer) {
      const lineUserId = lineUserIdByUserId.get(customerId);
      const binding = lineUserId ? bindingLabels.get(lineUserId) : undefined;
      const customerName = binding?.value || "（尚未綁定）";
      const customerSub = binding?.type === "ig" ? "IG" : "LINE";
      const customerRemittances = remittancesByCustomer.get(customerId) || [];
      const grouped = groupItemsBySeries(customerItems);
      for (const group of grouped.values()) {
        const cell = buildSeriesCell({ id: group.id, name: group.name }, group.items, customerRemittances, deductionAmount);
        if (!cell) continue;
        const meta = group.id !== UNASSIGNED_SERIES_ID ? seriesMeta.get(group.id) : undefined;
        cells.push({
          customerId,
          customerName,
          customerSub,
          seriesId: cell.seriesId,
          seriesName: meta?.name || cell.seriesName,
          seriesDeadline: meta?.deadline || null,
          items: cell.items,
          pendingCount: cell.pendingCount,
          statusCounts: cell.statusCounts,
          subtotal: cell.subtotal,
          deduction: cell.deduction,
          payable: cell.payable,
          state: cell.state,
          hadRejected: cell.hadRejected,
          remittances: cell.remittances.map((r) => ({
            id: r.id,
            status: r.status,
            bankLabel: r.bankLabel,
            accountLast5: r.accountLast5,
            reportedAmount: r.reportedAmount,
            deductionAmount: r.deductionAmount,
            createdAt: r.createdAt,
            reviewedAt: r.reviewedAt,
            reviewNote: r.reviewNote,
            seriesBreakdown: r.seriesIds.map((id) => {
              // series_breakdown 原始 jsonb 裡每筆的 name/subtotal/payable
              // 要從資料庫原始列重新找回來（RemittanceRecordInput 精簡過，
              // 只留了 id→deduction 的對照），直接回查 allRemittanceRows。
              const raw = allRemittanceRows.find((row) => row.id === r.id)?.series_breakdown?.find((entry) => entry.id === id);
              return { id, name: raw?.name || "", subtotal: Number(raw?.subtotal || 0), deduction: Number(raw?.deduction || 0), payable: Number(raw?.payable || 0) };
            }),
          })),
        });
      }
    }

    return NextResponse.json({ ok: true, deductionAmount, pendingRemittanceCount, cells });
  } catch (error) {
    console.error("backend preorder-window-remittances GET failed", error);
    return NextResponse.json({ ok: false, error: "讀取失敗，請稍後再試。" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const guard = await guardBackendRequest(request, true);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_window_remittances_post", 40);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  let body: { id?: unknown; action?: unknown; reason?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }
  const id = typeof body.id === "string" ? body.id : "";
  if (!id) {
    return NextResponse.json({ ok: false, error: "缺少匯款紀錄編號。" }, { status: 400 });
  }
  const action = body.action === "approve" || body.action === "reject" ? body.action : "";
  if (!action) {
    return NextResponse.json({ ok: false, error: "請提供正確的操作（核對完成或退回）。" }, { status: 400 });
  }
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 300) : "";

  try {
    const supabase = createSupabaseServiceClient();
    const { error } = await supabase.rpc("review_preorder_remittance", { p_remittance_id: id, p_action: action, p_reason: reason || null });
    if (error) {
      console.error("review_preorder_remittance RPC failed:", error.code, error.message);
      if (error.message?.includes("already_reviewed")) {
        return NextResponse.json({ ok: false, error: "這筆已經處理過了。" }, { status: 409 });
      }
      throw error;
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("backend preorder-window-remittances POST failed", error);
    return NextResponse.json({ ok: false, error: "操作失敗，請稍後再試。" }, { status: 500 });
  }
}
