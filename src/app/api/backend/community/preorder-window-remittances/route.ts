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
  resolvePrivateAwareSeriesKey,
  UNASSIGNED_SERIES_ID,
  type RemittanceItemInput,
  type RemittanceRecordInput,
  type FulfillmentStatus,
  type CellItem,
} from "@/lib/line/preorder-remittance-core";
import { LIVESTREAM_BANK_ACCOUNT_KEYS, LIVESTREAM_BANK_ACCOUNT_LABELS, getLivestreamBankAccounts, type LivestreamBankAccountKey } from "@/lib/line/livestream-bank-info";

type ManualBankKey = LivestreamBankAccountKey | "other";
function isManualBankKey(value: unknown): value is ManualBankKey {
  return typeof value === "string" && ((LIVESTREAM_BANK_ACCOUNT_KEYS as string[]).includes(value) || value === "other");
}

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

type CatalogProduct = { id: string; series_id: string | null; product_series: { name: string; is_private_bucket: boolean } | { name: string; is_private_bucket: boolean }[] | null };
type FulfillmentRow = {
  status: string;
  paid_amount: number;
  remittance_id: string | null;
  catalog_snapshot: { seriesId?: string | null; seriesName?: string | null; imageUrl?: string | null } | null;
  is_budan: boolean;
};
type ItemRow = {
  id: string;
  product_name: string;
  variant_spec: string | null;
  quantity: number;
  unit_price: number;
  orders: { order_no: string; user_id: string | null; unbound_customer_name: string | null } | { order_no: string; user_id: string | null; unbound_customer_name: string | null }[] | null;
  preorder_item_fulfillments: FulfillmentRow | FulfillmentRow[] | null;
  products: CatalogProduct | CatalogProduct[] | null;
};

// 沒有綁定 LINE 的客人（老闆娘用「幫客人補單」直接打名字建立，沒有
// user_id）要用一個穩定的合成 key 分組——同一個打字名字可能橫跨好幾張
// 訂單（例如補了好幾次單），用「unbound:姓名」當 key 把它們合併成同一張
// 客人卡，之後「綁定LINE」會把這個名字底下所有訂單一次轉過去。
function unboundCustomerKey(name: string): string {
  return `unbound:${name}`;
}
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
  source: string | null;
  admin_note: string | null;
  original_reported_amount: number | null;
  amount_edit_note: string | null;
  amount_edited_at: string | null;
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
    const { deductionAmount, reminderTemplate, reminderDefaultDays, legacyReminderTemplate, legacyReminderDays } = await getPreorderRemittanceSettings();

    const [{ data: itemRows, error: itemError }, { data: remittanceRows }] = await Promise.all([
      supabase
        .from("order_items")
        .select(
          "id,product_name,variant_spec,quantity,unit_price,orders!inner(order_no,user_id,unbound_customer_name),preorder_item_fulfillments(status,paid_amount,remittance_id,catalog_snapshot,is_budan),products(id,series_id,product_series(name,is_private_bucket))",
        )
        .eq("orders.order_type", "preorder")
        .neq("orders.source", "legacy_import")
        .is("orders.preorder_deleted_at", null)
        .limit(5000),
      supabase.from("preorder_remittances").select("*").order("created_at", { ascending: false }).limit(1000),
    ]);
    if (itemError) throw itemError;

    const allRemittanceRows = (remittanceRows as RemittanceDbRow[] | null) || [];
    const pendingRemittanceCount = allRemittanceRows.filter((row) => row.status === "pending").length;

    // user_id → 這個客人涉及的所有商品（跨訂單），先分組，再各自依系列
    // 分組一次——跟 buildSeriesCell 要的輸入形狀一致（核心函式本身不管
    // 「哪個客人」，只管「一組商品＋一組申報」）。沒有 user_id、只有
    // 老闆娘手動打字建立的「沒連LINE」客人，改用 unboundCustomerKey() 這個
    // 合成 key 分組——跟有綁定的客人一樣可以在這頁看到、只是不能自己
    // 申報匯款（沒有登入權限），要老闆娘先幫忙「綁定LINE」。
    const itemsByCustomer = new Map<string, RemittanceItemInput[]>();
    const unboundNameByCustomerKey = new Map<string, string>();
    const rows = (itemRows as unknown as ItemRow[] | null) || [];
    for (const row of rows) {
      const order = firstOf(row.orders);
      const userId = order?.user_id || null;
      const unboundName = !userId ? order?.unbound_customer_name?.trim() || "" : "";
      if (!userId && !unboundName) continue;
      const customerKey = userId || unboundCustomerKey(unboundName);
      if (!userId) unboundNameByCustomerKey.set(customerKey, unboundName);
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
      const input: RemittanceItemInput = {
        id: row.id,
        seriesId,
        seriesName,
        orderNo: order?.order_no || "",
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
      if (!itemsByCustomer.has(customerKey)) itemsByCustomer.set(customerKey, []);
      itemsByCustomer.get(customerKey)!.push(input);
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
        source: row.source === "admin" ? "admin" : "customer",
        adminNote: row.admin_note,
        originalReportedAmount: row.original_reported_amount,
        amountEditNote: row.amount_edit_note,
        amountEditedAt: row.amount_edited_at,
      };
      if (!remittancesByCustomer.has(row.user_id)) remittancesByCustomer.set(row.user_id, []);
      remittancesByCustomer.get(row.user_id)!.push(record);
    }

    // itemsByCustomer 的 key 對有綁定的客人是真的 user_id（uuid），對沒
    // 綁定的客人是 unboundCustomerKey() 合成出來的字串——後面查
    // member_line_accounts 只能拿真的 uuid 去查，不然整條 in() 查詢會出錯。
    const boundCustomerIds = [...itemsByCustomer.keys()].filter((id) => !id.startsWith("unbound:"));
    const lineUserIdByUserId = new Map<string, string>();
    if (boundCustomerIds.length) {
      const { data: links } = await supabase.from("member_line_accounts").select("user_id,line_user_id").in("user_id", boundCustomerIds);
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
      unbound: boolean;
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
      paidPortion: number;
      isBudanPending: boolean;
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
        source: string;
        adminNote: string | null;
        originalReportedAmount: number | null;
        amountEditNote: string | null;
        amountEditedAt: string | null;
        seriesBreakdown: { id: string; name: string; subtotal: number; deduction: number; payable: number }[];
      }>;
    }> = [];

    for (const [customerId, customerItems] of itemsByCustomer) {
      const isUnbound = customerId.startsWith("unbound:");
      const lineUserId = lineUserIdByUserId.get(customerId);
      const binding = lineUserId ? bindingLabels.get(lineUserId) : undefined;
      // 「沒連LINE」的客人固定顯示老闆娘當初打的名字，不是「（尚未
      // 綁定）」——那個文字是給「有 user_id 但 community_line_identities
      // 查不到暱稱」這種另一種邊界情況用的，兩者語意不一樣。
      const customerName = isUnbound ? unboundNameByCustomerKey.get(customerId) || "（未命名客人）" : binding?.value || "（尚未綁定）";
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
          unbound: isUnbound,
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
          paidPortion: cell.paidPortion,
          isBudanPending: cell.isBudanPending,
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
            source: r.source,
            adminNote: r.adminNote,
            originalReportedAmount: r.originalReportedAmount ?? null,
            amountEditNote: r.amountEditNote ?? null,
            amountEditedAt: r.amountEditedAt ?? null,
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

    return NextResponse.json({ ok: true, deductionAmount, reminderTemplate, reminderDefaultDays, legacyReminderTemplate, legacyReminderDays, pendingRemittanceCount, cells });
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

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  if (body.action === "manual") {
    return handleManualRegister(body);
  }

  if (body.action === "edit_amount") {
    return handleEditAmount(body);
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

// 後台「改申報金額」——客人申報匯款時「你匯的金額」自己填，偶爾會填
// 錯，老闆娘核對時可以在這裡改掉。只改 preorder_remittances 這筆記錄的
// reported_amount（顯示用），完全不碰 review_preorder_remittance 的核對
// 邏輯（核對完成是照勾選商品補 paid_amount 到全額，不看 reported_amount）
// ——改金額跟核對結果互不影響。只有 status='pending' 的申報能改，SQL
// 層（update_preorder_remittance_amount）自己擋已核對/已退回的申報，
// 不是只靠前端藏編輯按鈕。
async function handleEditAmount(body: Record<string, unknown>) {
  const id = typeof body.id === "string" ? body.id : "";
  if (!id) {
    return NextResponse.json({ ok: false, error: "缺少匯款紀錄編號。" }, { status: 400 });
  }
  const amount = Math.floor(Number(body.amount));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
    return NextResponse.json({ ok: false, error: "請輸入正確的正整數金額。" }, { status: 400 });
  }
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 300) : "";

  try {
    const supabase = createSupabaseServiceClient();
    const { error } = await supabase.rpc("update_preorder_remittance_amount", {
      p_remittance_id: id,
      p_amount: amount,
      p_note: note || null,
    });
    if (error) {
      console.error("update_preorder_remittance_amount RPC failed:", error.code, error.message);
      if (error.message?.includes("already_reviewed")) {
        return NextResponse.json({ ok: false, error: "這筆已經處理過了，不能改金額。" }, { status: 409 });
      }
      if (error.message?.includes("invalid_amount")) {
        return NextResponse.json({ ok: false, error: "請輸入正確的正整數金額。" }, { status: 400 });
      }
      if (error.message?.includes("remittance_not_found")) {
        return NextResponse.json({ ok: false, error: "找不到這筆申報，請重新整理頁面後再試。" }, { status: 404 });
      }
      throw error;
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("backend preorder-window-remittances edit_amount failed", error);
    return NextResponse.json({ ok: false, error: "操作失敗，請稍後再試。" }, { status: 500 });
  }
}

// 後台「手動登記匯款」——跟客人端送出申報（submit/route.ts）同一套防呆
// 原則：前端只傳「客人實際匯款金額」跟要登記哪些系列，應匯金額／扣款
// 一律由伺服器自己用 buildSeriesCell 現查現算，絕不信任前端算好的數字。
// 跟客人送出不同的地方只有兩點：(1) 直接核對完成（status='approved'），
// 不用再等老闆娘按一次；(2) 多一個「扣不扣賣貨便預留」的切換。
async function handleManualRegister(body: Record<string, unknown>) {
  const userId = typeof body.userId === "string" ? body.userId : "";
  if (!userId) {
    return NextResponse.json({ ok: false, error: "缺少客人資料，請重新整理頁面後再試。" }, { status: 400 });
  }
  const requestedSeriesIds = Array.isArray(body.seriesIds)
    ? [...new Set(body.seriesIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0))]
    : [];
  if (!requestedSeriesIds.length) {
    return NextResponse.json({ ok: false, error: "請先勾選要登記的系列。" }, { status: 400 });
  }
  if (!isManualBankKey(body.bankKey)) {
    return NextResponse.json({ ok: false, error: "請選擇匯到哪個帳戶。" }, { status: 400 });
  }
  const bankKey = body.bankKey as ManualBankKey;
  const last5 = typeof body.last5 === "string" ? body.last5.trim() : "";
  if (last5 && !/^\d{5}$/.test(last5)) {
    return NextResponse.json({ ok: false, error: "客人帳號末五碼要是 5 位數字，不填可以留空。" }, { status: 400 });
  }
  const amount = Math.floor(Number(body.amount));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
    return NextResponse.json({ ok: false, error: "請輸入客人實際匯款的正整數金額。" }, { status: 400 });
  }
  const deduct = body.deduct !== false;
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 300) : "";

  try {
    const supabase = createSupabaseServiceClient();
    const { deductionAmount } = await getPreorderRemittanceSettings();

    const [{ data: itemRows, error: itemError }, { data: remittanceRows }] = await Promise.all([
      supabase
        .from("order_items")
        .select(
          "id,product_name,variant_spec,quantity,unit_price,orders!inner(user_id,order_type),preorder_item_fulfillments(status,paid_amount,remittance_id,catalog_snapshot,is_budan),products(id,series_id,product_series(name,is_private_bucket))",
        )
        .eq("orders.user_id", userId)
        .eq("orders.order_type", "preorder")
        .neq("orders.source", "legacy_import")
        .is("orders.preorder_deleted_at", null),
      supabase.from("preorder_remittances").select("id,status,series_breakdown,deduction_amount").eq("user_id", userId).in("status", ["pending", "approved"]),
    ]);
    if (itemError) throw itemError;

    type ManualItemRow = {
      id: string;
      product_name: string;
      variant_spec: string | null;
      quantity: number;
      unit_price: number;
      preorder_item_fulfillments: { status: string; paid_amount: number; remittance_id: string | null; catalog_snapshot: { seriesId?: string | null; seriesName?: string | null } | null; is_budan: boolean } | { status: string; paid_amount: number; remittance_id: string | null; catalog_snapshot: { seriesId?: string | null; seriesName?: string | null } | null; is_budan: boolean }[] | null;
      products: { id: string; series_id: string | null; product_series: { name: string; is_private_bucket: boolean } | { name: string; is_private_bucket: boolean }[] | null } | { id: string; series_id: string | null; product_series: { name: string; is_private_bucket: boolean } | { name: string; is_private_bucket: boolean }[] | null }[] | null;
    };
    type ManualRemittanceRow = { id: string; status: string; series_breakdown: { id?: string; deduction?: number }[] | null; deduction_amount: number | null };

    const items: RemittanceItemInput[] = ((itemRows as unknown as ManualItemRow[] | null) || []).map((row) => {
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

    const remittances: RemittanceRecordInput[] = ((remittanceRows as ManualRemittanceRow[] | null) || []).map((row) => {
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
        return NextResponse.json({ ok: false, error: "找不到這個系列，請重新整理頁面後再試。" }, { status: 404 });
      }
      const cell = buildSeriesCell({ id: group.id, name: group.name }, group.items, remittances, deductionAmount);
      if (!cell || cell.state === "wait") {
        return NextResponse.json({ ok: false, error: `「${group.name}」還有搶購中的商品，不能登記。` }, { status: 409 });
      }
      if (cell.state === "review") {
        return NextResponse.json({ ok: false, error: `「${group.name}」客人已經申報了，請直接核對。` }, { status: 409 });
      }
      if (cell.state !== "unpaid") {
        return NextResponse.json({ ok: false, error: `「${group.name}」目前無法登記，請重新整理頁面確認狀態。` }, { status: 409 });
      }
      if (cell.payable <= 0) {
        return NextResponse.json({ ok: false, error: `「${group.name}」應匯金額不正確，請重新整理頁面後再試。` }, { status: 400 });
      }
      const deduction = deduct ? cell.deduction : 0;
      const payable = cell.subtotal - deduction;
      seriesBreakdown.push({ id: cell.seriesId, name: cell.seriesName, subtotal: cell.subtotal, deduction, payable });
      whitelistItemIds.push(...cell.liveItemIds);
    }

    const totalDeduction = seriesBreakdown.reduce((sum, entry) => sum + entry.deduction, 0);
    const totalPayable = seriesBreakdown.reduce((sum, entry) => sum + entry.payable, 0);
    if (totalPayable <= 0) {
      return NextResponse.json({ ok: false, error: "應匯金額不正確，請重新整理頁面後再試。" }, { status: 400 });
    }
    if (!whitelistItemIds.length) {
      return NextResponse.json({ ok: false, error: "找不到可以登記的商品，請重新整理頁面後再試。" }, { status: 400 });
    }

    let bankLabel = "其他";
    if (bankKey !== "other") {
      const banks = await getLivestreamBankAccounts();
      bankLabel = `${LIVESTREAM_BANK_ACCOUNT_LABELS[bankKey]}（${banks[bankKey] || ""}）`;
    }

    const { error } = await supabase.rpc("record_manual_preorder_remittance", {
      p_user_id: userId,
      p_order_item_ids: whitelistItemIds,
      p_bank_name: bankLabel,
      p_account_last5: last5,
      p_reported_amount: amount,
      p_deduction_amount: totalDeduction,
      p_series_breakdown: seriesBreakdown,
      p_admin_note: note || null,
    });

    if (error) {
      console.error("record_manual_preorder_remittance RPC failed:", error.code, error.message);
      if (error.message?.includes("already_remitted")) {
        return NextResponse.json({ ok: false, error: "這些系列已經完成匯款了，請重新整理頁面確認。" }, { status: 409 });
      }
      if (error.message?.includes("pending_review")) {
        return NextResponse.json({ ok: false, error: "這些系列已經申報過，正在核對中。" }, { status: 409 });
      }
      if (error.message?.includes("not_eligible")) {
        return NextResponse.json({ ok: false, error: "找不到可以登記的商品，請重新整理頁面確認。" }, { status: 409 });
      }
      return NextResponse.json({ ok: false, error: "登記失敗，請稍後再試一次。" }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("backend preorder manual remittance register failed", error);
    return NextResponse.json({ ok: false, error: "登記失敗，請稍後再試一次。" }, { status: 500 });
  }
}
