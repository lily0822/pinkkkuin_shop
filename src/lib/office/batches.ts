import "server-only";

import { createSupabaseServiceClient } from "@/lib/supabase/service";
import type {
  OfficeBatch, OfficeBatchStatus, OfficeProduct, OfficeProductType, OfficePublishState, OfficeSource,
} from "@/app/ai-office/office-batch-types";

// office_import_batches（202612170002）的讀寫。只有伺服器端 service_role 用。

type BatchRow = {
  id: string;
  batch_no: number;
  status: OfficeBatchStatus;
  product_type: OfficeProductType | null;
  source_urls: unknown;
  sources: unknown;
  products: unknown;
  publish: unknown;
  error: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};

const COLUMNS = "id,batch_no,status,product_type,source_urls,sources,products,publish,error,created_at,updated_at,completed_at";

export class BatchStateError extends Error {}

function mapRow(row: BatchRow): OfficeBatch {
  return {
    id: row.id,
    batchNo: Number(row.batch_no),
    status: row.status,
    productType: row.product_type,
    sourceUrls: Array.isArray(row.source_urls) ? row.source_urls as string[] : [],
    sources: Array.isArray(row.sources) ? row.sources as OfficeSource[] : [],
    products: Array.isArray(row.products) ? row.products as OfficeProduct[] : [],
    publish: row.publish && typeof row.publish === "object" ? row.publish as OfficePublishState : null,
    error: row.error || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at || "",
  };
}

export async function listBatches(limit = 60) {
  const { data, error } = await createSupabaseServiceClient().from("office_import_batches")
    .select(COLUMNS).order("created_at", { ascending: false }).limit(limit).returns<BatchRow[]>();
  if (error) throw error;
  return (data ?? []).map(mapRow);
}

export async function getBatch(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BatchStateError("找不到這張批次單。");
  const { data, error } = await createSupabaseServiceClient().from("office_import_batches")
    .select(COLUMNS).eq("id", id).maybeSingle<BatchRow>();
  if (error) throw error;
  if (!data) throw new BatchStateError("找不到這張批次單。");
  return mapRow(data);
}

export async function createBatch(urls: string[]) {
  const sources: OfficeSource[] = urls.map((url) => ({ url, status: "pending" }));
  const { data, error } = await createSupabaseServiceClient().from("office_import_batches")
    .insert({ status: "collecting", source_urls: urls, sources, products: [] })
    .select(COLUMNS).single<BatchRow>();
  if (error) throw error;
  return mapRow(data);
}

// 上一批預購上架用的匯率（有成功上架至少一筆的才算），讓下一批預設帶這個值。
export async function lastPreorderRate() {
  const { data, error } = await createSupabaseServiceClient().from("office_import_batches")
    .select("publish").eq("product_type", "preorder").in("status", ["done", "failed"])
    .not("completed_at", "is", null).order("completed_at", { ascending: false }).limit(10)
    .returns<Array<{ publish: unknown }>>();
  if (error) throw error;
  for (const row of data ?? []) {
    const publish = row.publish && typeof row.publish === "object" ? row.publish as OfficePublishState : null;
    const rate = Number(publish?.exchangeRate);
    if (publish && rate > 0 && rate <= 10 && Object.values(publish.results ?? {}).some((result) => result.ok)) return rate;
  }
  return null;
}

type BatchPatch = Partial<{
  status: OfficeBatchStatus;
  productType: OfficeProductType | null;
  sources: OfficeSource[];
  products: OfficeProduct[];
  publish: OfficePublishState | null;
  error: string;
  completedAt: string | null;
}>;

// expected：只有在批次目前是這幾種狀態時才更新（避免兩個分頁同時操作同一張）
export async function updateBatch(id: string, patch: BatchPatch, expected: OfficeBatchStatus[]) {
  const row: Record<string, unknown> = {};
  if (patch.status) row.status = patch.status;
  if (patch.productType !== undefined) row.product_type = patch.productType;
  if (patch.sources) row.sources = patch.sources;
  if (patch.products) row.products = patch.products;
  if (patch.publish !== undefined) row.publish = patch.publish;
  if (patch.error !== undefined) row.error = patch.error || null;
  if (patch.completedAt !== undefined) row.completed_at = patch.completedAt;
  const { data, error } = await createSupabaseServiceClient().from("office_import_batches")
    .update(row).eq("id", id).in("status", expected).select(COLUMNS).maybeSingle<BatchRow>();
  if (error) throw error;
  if (!data) throw new BatchStateError("批次單狀態已經變更，請重新整理後再試。");
  return mapRow(data);
}

export async function deleteBatch(id: string) {
  const { data, error } = await createSupabaseServiceClient().from("office_import_batches")
    .delete().eq("id", id).neq("status", "publishing").select("id");
  if (error) throw error;
  if (!data?.length) throw new BatchStateError("上架中的批次單不能移除。");
}
