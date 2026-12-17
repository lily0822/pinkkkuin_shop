import "server-only";

import { createSupabaseServiceClient } from "@/lib/supabase/service";

// 📦 箱箱「預購訂單統整」：把 LINE 預購訂單按系列統整（給她看、跟廠商叫貨）。
// 只讀：service_role 查需要的欄位；不經過 AI。客人只給「名稱」（LINE 綁定的
// 暱稱／IG，沒有就用訂單上的名字），不給電話、地址、Email。
// 算法跟後台「LINE 預購訂單」頁一樣：orders.order_type='preorder'、沒被刪除
// （preorder_deleted_at 是空的），而且商品有 preorder_item_fulfillments 列
// （＝LINE 預購）。不算：訂單取消、商品狀態「取消」「缺貨不能買」。
// 已付＝這件商品掛的匯款回報後台核對完成（preorder_remittances.status='approved'）。

export type SeriesOption = { id: string; name: string; deadline: string | null; open: boolean; isActive: boolean };

export type SummaryBuyer = { name: string; quantity: number; paid: boolean; orderNo: string };
export type SummaryRow = {
  key: string;
  productName: string;
  spec: string;
  imageUrl: string;
  quantity: number;
  paid: number;
  unpaid: number;
  jpy: number | null;
  jpySubtotal: number | null;
  twd: number | null;
  buyers: SummaryBuyer[];
};
export type SummarySeries = {
  id: string;
  name: string;
  deadline: string | null;
  orderCount: number;
  quantity: number;
  jpyTotal: number;
  missingJpy: number;
  rows: SummaryRow[];
};

type Fulfillment = { status: string; remittance_id: string | null; paid_amount: number | null; catalog_snapshot: { seriesId?: string | null; seriesName?: string | null; imageUrl?: string | null } | null };
type ItemProduct = { series_id: string | null; image_url: string | null; original_price_jpy: number | null; base_price: number | null };
type ItemRow = {
  id: string; product_id: string | null; product_name: string; variant_id: string | null; variant_spec: string | null; quantity: number;
  preorder_item_fulfillments: Fulfillment | Fulfillment[] | null;
  products: ItemProduct | ItemProduct[] | null;
};
type OrderRow = { id: string; order_no: string; customer_name: string | null; user_id: string | null; status: string; order_items: ItemRow[] };

const PAGE = 500;
const MAX_ORDERS = 10_000;
const EXCLUDED = new Set(["cancelled", "unavailable"]);

function firstOf<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

const money = (value: unknown) => {
  const number = Number(value);
  return value === null || value === undefined || value === "" || !Number.isFinite(number) || number <= 0 ? null : number;
};

/** 預購系列清單（收單中＝已上架而且收單時間還沒到，排前面）。 */
export async function listSeriesOptions(): Promise<SeriesOption[]> {
  const { data, error } = await createSupabaseServiceClient().from("product_series")
    .select("id,name,deadline,is_active,created_at").order("created_at", { ascending: false }).limit(500);
  if (error) throw error;
  const now = Date.now();
  return ((data ?? []) as { id: string; name: string; deadline: string | null; is_active: boolean | null }[])
    .map((row) => {
      const isActive = row.is_active !== false;
      return { id: row.id, name: row.name, deadline: row.deadline, isActive, open: isActive && (!row.deadline || Date.parse(row.deadline) > now) };
    })
    .sort((a, b) => Number(b.open) - Number(a.open));
}

async function readOrders() {
  const supabase = createSupabaseServiceClient();
  const orders: OrderRow[] = [];
  for (let offset = 0; offset < MAX_ORDERS; offset += PAGE) {
    const { data, error } = await supabase.from("orders")
      .select("id,order_no,customer_name,user_id,status,order_items(id,product_id,product_name,variant_id,variant_spec,quantity,preorder_item_fulfillments(status,remittance_id,paid_amount,catalog_snapshot),products(series_id,image_url,original_price_jpy,base_price))")
      .eq("order_type", "preorder")
      .is("preorder_deleted_at", null)
      .neq("status", "cancelled")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as unknown as OrderRow[];
    orders.push(...rows);
    if (rows.length < PAGE) break;
  }
  return orders;
}

/** 已核對完成的匯款回報 id。舊資料庫還沒有 status 欄位時，退回「有付款金額就算已付」。 */
async function approvedRemittances(ids: string[]) {
  const approved = new Set<string>();
  if (!ids.length) return { approved, fallback: false };
  const supabase = createSupabaseServiceClient();
  for (let start = 0; start < ids.length; start += 200) {
    const { data, error } = await supabase.from("preorder_remittances").select("id,status").in("id", ids.slice(start, start + 200));
    if (error) return { approved, fallback: true };
    for (const row of (data ?? []) as { id: string; status: string }[]) if (row.status === "approved") approved.add(row.id);
  }
  return { approved, fallback: false };
}

async function variantsOf(ids: string[]) {
  const map = new Map<string, { price: number | null; jpy: number | null }>();
  const supabase = createSupabaseServiceClient();
  let columns = "id,price,original_price_jpy";
  for (let start = 0; start < ids.length; start += 200) {
    let { data, error } = await supabase.from("product_variants").select(columns).in("id", ids.slice(start, start + 200));
    // 還沒跑 202612170008（規格日幣原價欄位）的資料庫：規格日幣先當沒有，改用商品的
    if (error && columns.includes("original_price_jpy") && /original_price_jpy/.test(error.message)) {
      columns = "id,price";
      ({ data, error } = await supabase.from("product_variants").select(columns).in("id", ids.slice(start, start + 200)));
    }
    if (error) throw error;
    for (const row of (data ?? []) as unknown as { id: string; price: number | null; original_price_jpy?: number | null }[]) {
      map.set(row.id, { price: money(row.price), jpy: money(row.original_price_jpy) });
    }
  }
  return map;
}

/** 訂購人名稱：跟後台一樣用 LINE 綁定的暱稱／IG；沒有就用訂單上的名字。只回名稱。 */
async function buyerNames(userIds: string[]) {
  const names = new Map<string, string>();
  if (!userIds.length) return names;
  const supabase = createSupabaseServiceClient();
  const lineOf = new Map<string, string>();
  for (let start = 0; start < userIds.length; start += 200) {
    const { data } = await supabase.from("member_line_accounts").select("user_id,line_user_id").in("user_id", userIds.slice(start, start + 200));
    for (const row of (data ?? []) as { user_id: string; line_user_id: string }[]) lineOf.set(row.user_id, row.line_user_id);
  }
  const lineIds = [...new Set(lineOf.values())];
  const labelOf = new Map<string, string>();
  for (let start = 0; start < lineIds.length; start += 200) {
    const { data } = await supabase.from("community_line_identities").select("line_user_id,binding_type,binding_value").in("line_user_id", lineIds.slice(start, start + 200));
    for (const row of (data ?? []) as { line_user_id: string; binding_type: string; binding_value: string }[]) {
      if ((row.binding_type === "nickname" || row.binding_type === "ig") && row.binding_value) labelOf.set(row.line_user_id, row.binding_value);
    }
  }
  for (const [userId, lineId] of lineOf) {
    const label = labelOf.get(lineId);
    if (label) names.set(userId, label);
  }
  return names;
}

export async function summarizeSeries(seriesIds: string[]): Promise<{ series: SummarySeries[]; paidFallback: boolean }> {
  const wanted = new Set(seriesIds);
  const { data: seriesRows, error } = await createSupabaseServiceClient().from("product_series")
    .select("id,name,deadline").in("id", seriesIds);
  if (error) throw error;

  const orders = await readOrders();
  type Line = { order: OrderRow; item: ItemRow; fulfillment: Fulfillment; product: ItemProduct | null; seriesId: string };
  const lines: Line[] = [];
  for (const order of orders) {
    for (const item of order.order_items ?? []) {
      const fulfillment = firstOf(item.preorder_item_fulfillments);
      if (!fulfillment || EXCLUDED.has(fulfillment.status)) continue;
      const product = firstOf(item.products);
      const seriesId = fulfillment.catalog_snapshot?.seriesId || product?.series_id || "";
      if (!wanted.has(seriesId) || !(Number(item.quantity) > 0)) continue;
      lines.push({ order, item, fulfillment, product, seriesId });
    }
  }

  const [variants, remittances, names] = await Promise.all([
    variantsOf([...new Set(lines.flatMap(({ item }) => item.variant_id ? [item.variant_id] : []))]),
    approvedRemittances([...new Set(lines.flatMap(({ fulfillment }) => fulfillment.remittance_id ? [fulfillment.remittance_id] : []))]),
    buyerNames([...new Set(lines.flatMap(({ order }) => order.user_id ? [order.user_id] : []))]),
  ]);

  const series = ((seriesRows ?? []) as { id: string; name: string; deadline: string | null }[])
    .sort((a, b) => seriesIds.indexOf(a.id) - seriesIds.indexOf(b.id))
    .map((row): SummarySeries => {
      const mine = lines.filter((line) => line.seriesId === row.id);
      const rows = new Map<string, SummaryRow>();
      for (const { order, item, fulfillment, product } of mine) {
        const spec = (item.variant_spec ?? "").trim();
        const key = `${item.product_id ?? item.product_name}|${item.variant_id ?? spec}`;
        const variant = item.variant_id ? variants.get(item.variant_id) : undefined;
        const jpy = variant?.jpy ?? money(product?.original_price_jpy);
        const paid = remittances.fallback
          ? Number(fulfillment.paid_amount) > 0
          : Boolean(fulfillment.remittance_id && remittances.approved.has(fulfillment.remittance_id));
        const quantity = Number(item.quantity);
        const current = rows.get(key) ?? {
          key, productName: item.product_name, spec: spec === "預設款" ? "" : spec,
          imageUrl: fulfillment.catalog_snapshot?.imageUrl || product?.image_url || "",
          quantity: 0, paid: 0, unpaid: 0, jpy, jpySubtotal: null, twd: variant?.price ?? money(product?.base_price), buyers: [],
        };
        current.quantity += quantity;
        if (paid) current.paid += quantity; else current.unpaid += quantity;
        current.buyers.push({
          name: (order.user_id && names.get(order.user_id)) || order.customer_name?.trim() || "（尚未綁定）",
          quantity, paid, orderNo: order.order_no,
        });
        rows.set(key, current);
      }
      const list = [...rows.values()].map((entry) => ({ ...entry, jpySubtotal: entry.jpy === null ? null : entry.jpy * entry.quantity }))
        .sort((a, b) => a.productName.localeCompare(b.productName, "ja") || a.spec.localeCompare(b.spec, "zh-Hant"));
      return {
        id: row.id, name: row.name, deadline: row.deadline,
        orderCount: new Set(mine.map(({ order }) => order.id)).size,
        quantity: list.reduce((sum, entry) => sum + entry.quantity, 0),
        jpyTotal: list.reduce((sum, entry) => sum + (entry.jpySubtotal ?? 0), 0),
        missingJpy: list.filter((entry) => entry.jpy === null).length,
        rows: list,
      };
    });
  return { series, paidFallback: remittances.fallback };
}
