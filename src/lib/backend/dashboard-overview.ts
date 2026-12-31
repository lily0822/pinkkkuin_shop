import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { getLineUserBindingLabelsBatch } from "@/lib/line/live-bindings";
import { getPreorderRemittanceSettings } from "@/lib/line/preorder-remittance-settings";
import {
  buildDashboardOverview,
  type DashboardOverview,
  type LiveOrderRow,
  type LiveRemittanceRow,
  type LiveSessionRow,
  type MeetupRow,
  type NotebookItemRow,
  type NotebookNotificationRow,
  type NotebookOrderRow,
  type NotebookRefundRow,
  type NotebookRemittanceOrderRow,
  type NotebookRemittanceRow,
  type PreorderRemittanceRow,
  type ShipmentRow,
  type StoreOrderRow,
} from "@/lib/backend/dashboard-overview-core";

const PAGE_SIZE = 1000;
const ID_CHUNK = 100;

type PageResult = { data: unknown; error: { code?: string; message?: string } | null };

// PostgREST 一次最多回 1000 筆，一定要翻頁抓完，不然會少算。用「這頁抓到
// 幾筆就往後移幾筆、抓到空的才停」，不假設每頁一定剛好 1000 筆。
async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<PageResult>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw error;
    const batch = (data || []) as T[];
    if (!batch.length) return rows;
    rows.push(...batch);
  }
}

// 「進入狀態時間」欄位（202612310001 migration）還沒套用時，PostgREST 會回
// 42703（找不到欄位）；改成不帶這幾欄重抓一次，等待時間退回用最後更新時間。
async function fetchTable<T>(
  supabase: SupabaseClient,
  table: string,
  columns: string,
  extra: { stateColumns?: string; order?: string[]; not?: [string, string] } = {},
): Promise<T[]> {
  const run = (select: string) =>
    fetchAll<T>((from, to) => {
      let query = supabase.from(table).select(select);
      if (extra.not) query = query.neq(extra.not[0], extra.not[1]);
      for (const column of extra.order || ["id"]) query = query.order(column, { ascending: true });
      return query.range(from, to);
    });
  if (!extra.stateColumns) return run(columns);
  try {
    return await run(`${columns},${extra.stateColumns}`);
  } catch (error) {
    if ((error as { code?: string })?.code !== "42703") throw error;
    return run(columns);
  }
}

const STORE_ORDER_COLUMNS =
  "id,order_no,order_type,customer_name,unbound_customer_name,user_id,status,source,payment_status,shipping_status,total," +
  "created_at,updated_at,paid_at,cancelled_at,preorder_deleted_at,legacy_remit_status,legacy_payable";
const storeOrderItems = (withStateTime: boolean) =>
  "order_items(id,product_name,quantity,unit_price,product_type,created_at," +
  "products(id,series_id,product_series(id,name,is_private_bucket,shipping_status))," +
  "preorder_item_fulfillments(status,paid_amount,remittance_id,confirmed_at,arrived_at,cancelled_at,created_at,catalog_snapshot" +
  `${withStateTime ? ",status_at" : ""}))`;

async function fetchStoreOrders(supabase: SupabaseClient): Promise<StoreOrderRow[]> {
  const run = (select: string) =>
    fetchAll<StoreOrderRow>((from, to) => supabase.from("orders").select(select).order("id", { ascending: true }).range(from, to));
  try {
    return await run(`${STORE_ORDER_COLUMNS},payment_status_at,legacy_paid_at,${storeOrderItems(true)}`);
  } catch (error) {
    if ((error as { code?: string })?.code !== "42703") throw error;
    return run(`${STORE_ORDER_COLUMNS},${storeOrderItems(false)}`);
  }
}

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

async function bindingNames(lineUserIds: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const maps = await Promise.all(chunk(lineUserIds, ID_CHUNK).map((ids) => getLineUserBindingLabelsBatch(ids)));
  maps.forEach((map) => map.forEach((label, id) => names.set(id, label.value)));
  return names;
}

export async function loadDashboardOverview(): Promise<DashboardOverview> {
  const supabase = createSupabaseServiceClient();
  const [
    settings, liveOrders, liveRemittances, liveSessions, notebookOrders, notebookItems, notebooks,
    notebookRemittances, notebookRemittanceOrders, notebookRefunds, notebookNotifications, shipments, meetups,
    storeOrders, preorderRemittances,
  ] = await Promise.all([
    getPreorderRemittanceSettings(),
    // staged＝客人還沒送出的暫存照片，不是訂單。
    fetchTable<LiveOrderRow>(
      supabase, "community_livestream_orders",
      "id,line_user_id,line_display_name,nickname,session_id,order_status,unit_price,customer_unit_price,seller_unit_price," +
        "quantity,purchased_quantity,paid_amount,refunded_amount,refunded_at,created_at,updated_at",
      { stateColumns: "purchase_state_at,refund_due_at", not: ["order_status", "staged"] },
    ),
    fetchTable<LiveRemittanceRow>(
      supabase, "community_livestream_remittances",
      "id,line_user_id,nickname,session_id,order_ids,amount,expected_amount_at_submit,deduction_amount,status,submitted_at,reviewed_at",
    ),
    fetchTable<LiveSessionRow>(supabase, "community_livestream_sessions", "id,name,starts_at"),
    fetchTable<NotebookOrderRow>(
      supabase, "community_orders", "id,notebook_name,nickname,payment_status,created_at,updated_at",
      { stateColumns: "payment_status_at" },
    ),
    fetchTable<NotebookItemRow>(
      supabase, "community_order_items", "id,order_id,quantity,subtotal,purchase_status,arrival_status,updated_at",
      { stateColumns: "arrival_status_at" },
    ),
    fetchTable<{ notebook_name: string; ordered_date: string | null }>(supabase, "community_notebooks", "id,notebook_name,ordered_date"),
    fetchTable<NotebookRemittanceRow>(
      supabase, "community_remittance_submissions",
      "id,batch_key,nickname,order_ids,amount,expected_amount,status,submitted_at,reviewed_at,meetup_request_id",
    ),
    fetchTable<NotebookRemittanceOrderRow>(
      supabase, "community_remittance_submission_orders", "submission_id,order_id,discount_amount,payable_amount",
      { order: ["submission_id", "order_id"] },
    ),
    fetchTable<NotebookRefundRow>(supabase, "community_payment_refunds", "id,submission_id,order_id,amount,completed_at"),
    fetchTable<NotebookNotificationRow>(supabase, "community_line_notifications", "id,kind,target_id,status"),
    fetchTable<ShipmentRow>(
      supabase, "community_shipment_requests", "id,nickname,order_ids,status,submitted_at,accepted_at,updated_at",
      { stateColumns: "status_at" },
    ),
    fetchTable<MeetupRow>(
      supabase, "community_meetup_requests",
      "id,nickname,order_ids,status,payment_method,submitted_at,confirmed_at,updated_at",
      { stateColumns: "status_at" },
    ),
    fetchStoreOrders(supabase),
    fetchTable<PreorderRemittanceRow>(
      supabase, "preorder_remittances",
      "id,user_id,order_item_ids,reported_amount,expected_amount_at_submit,deduction_amount,series_breakdown,status,created_at,reviewed_at",
    ),
  ]);

  const memberIds = [...new Set([
    ...storeOrders.filter((o) => o.order_type === "preorder").map((o) => o.user_id),
    ...preorderRemittances.map((r) => r.user_id),
  ].filter((id): id is string => Boolean(id)))];
  const memberLinks: { user_id: string; line_user_id: string }[] = [];
  for (const ids of chunk(memberIds, ID_CHUNK)) {
    const { data, error } = await supabase.from("member_line_accounts").select("user_id,line_user_id").in("user_id", ids);
    if (error) throw error;
    memberLinks.push(...((data || []) as { user_id: string; line_user_id: string }[]));
  }
  const lineNames = await bindingNames([...new Set([
    ...liveOrders.map((o) => o.line_user_id),
    ...liveRemittances.map((r) => r.line_user_id),
    ...memberLinks.map((link) => link.line_user_id),
  ].filter((id): id is string => Boolean(id)))]);
  const memberNames = new Map<string, string>();
  memberLinks.forEach((link) => {
    const name = lineNames.get(link.line_user_id);
    if (name) memberNames.set(link.user_id, name);
  });

  return buildDashboardOverview({
    now: new Date().toISOString(),
    deductionAmount: settings.deductionAmount,
    liveOrders, liveRemittances, liveSessions, lineNames,
    notebookOrders, notebookItems,
    notebookDates: new Map(notebooks.map((n) => [n.notebook_name, n.ordered_date])),
    notebookRemittances, notebookRemittanceOrders, notebookRefunds, notebookNotifications, shipments, meetups,
    storeOrders, preorderRemittances, memberNames,
  });
}
