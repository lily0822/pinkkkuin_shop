import type { SupabaseClient } from "@supabase/supabase-js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

// 查不到對應的 legacy_id 時丟這個，路由端接到就回 400 + 中文訊息，不要
// 讓呼叫端隨便把內部錯誤原樣丟給前端。
export class PreorderBudanLegacyIdError extends Error {
  constructor() {
    super("找不到這個商品，請重新整理後再選");
  }
}

type ResolvableItem = {
  productId?: string | null;
  variantId?: string | null;
};

// 後台「從預購商品挑」傳來的 productId / variantId，實際上是後台商品
// 清單 preorderProducts 的 p.id / variants[].id——跟 storefront-preorder.ts
// 用的是同一套「legacy_id || uuid」混用慣例（legacy_id 格式例如
// "1797328954925-5kmdxl"），不保證是 Supabase 的 uuid。但
// create_admin_preorder_budan / classify_preorder_budan_items 這兩個 RPC
// 的 SQL 直接把 productId / variantId ::uuid cast，legacy_id 格式送進去
// 一定丟 22P02。這裡在 API 層把每一項的 productId / variantId 批次轉成
// 真正的 uuid 再送進 RPC——RPC 本身不用改，使用者也不用另外跑 SQL。
//
// variant 的 legacy_id 只在同一個商品底下唯一（product_variants 是
// unique(product_id, legacy_id)，不是全站唯一），所以用「uuid 商品 id +
// legacy_id」當 key 避免跨商品撞到同一個 legacy_id。
export async function resolvePreorderBudanLegacyIds<T extends ResolvableItem>(
  supabase: SupabaseClient,
  items: T[],
): Promise<T[]> {
  // 不能只轉「不像 uuid」的 id：後台新增規格時 variants[].id 是
  // crypto.randomUUID()，存成 product_variants.legacy_id，跟 Supabase 的
  // id 是兩個不同的 uuid（商品也可能一樣）。所以一律先用 legacy_id 查，
  // 查到就換成真正的 id；查不到、而且本身是 uuid，才當作已經是 Supabase id。
  const productIds = [
    ...new Set(items.map((item) => item.productId).filter((id): id is string => typeof id === "string" && id.length > 0)),
  ];
  const variantIds = [
    ...new Set(items.map((item) => item.variantId).filter((id): id is string => typeof id === "string" && id.length > 0)),
  ];

  const productUuidByLegacyId = new Map<string, string>();
  if (productIds.length) {
    const { data, error } = await supabase.from("products").select("id,legacy_id").in("legacy_id", productIds);
    if (error) throw error;
    (data || []).forEach((row: { id: string; legacy_id: string | null }) => {
      if (row.legacy_id) productUuidByLegacyId.set(row.legacy_id, row.id);
    });
  }

  const variantUuidByProductAndLegacyId = new Map<string, string>();
  if (variantIds.length) {
    const { data, error } = await supabase
      .from("product_variants")
      .select("id,legacy_id,product_id")
      .in("legacy_id", variantIds);
    if (error) throw error;
    (data || []).forEach((row: { id: string; legacy_id: string | null; product_id: string }) => {
      if (row.legacy_id) variantUuidByProductAndLegacyId.set(`${row.product_id}::${row.legacy_id}`, row.id);
    });
  }

  return items.map((item) => {
    let productId = item.productId ?? null;
    let variantId = item.variantId ?? null;

    if (productId) {
      const resolved = productUuidByLegacyId.get(productId) ?? (isUuid(productId) ? productId : undefined);
      if (!resolved) throw new PreorderBudanLegacyIdError();
      productId = resolved;
    }

    if (variantId) {
      const byLegacy = productId ? variantUuidByProductAndLegacyId.get(`${productId}::${variantId}`) : undefined;
      const resolved = byLegacy ?? (isUuid(variantId) ? variantId : undefined);
      if (!resolved) throw new PreorderBudanLegacyIdError();
      variantId = resolved;
    }

    return { ...item, productId, variantId };
  });
}
