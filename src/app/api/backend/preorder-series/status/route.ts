import { NextRequest, NextResponse } from "next/server";
import {
  backendAuthJsonError,
  getBackendRuntime,
  isBackendSessionValid,
  isSameOriginMutation,
  shouldRequireBackendAuth,
} from "@/lib/backend-auth";
import { backendRateLimit } from "@/lib/backend-security";
import { updateSeriesStatus, type SeriesOrderStatus, type SeriesShippingStatus } from "@/lib/backend/product-series-sync";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ORDER_STATUSES: SeriesOrderStatus[] = ["not_ordered", "ordered", "cancelled_out_of_stock"];
const SHIPPING_STATUSES: SeriesShippingStatus[] = ["not_shipped", "shipped_from_japan", "arrived_taiwan", "arrived"];

// 後台系列列表「點 pill 快速切換下單/貨運狀態」專用的小端點，跟
// /api/backend/preorder-series 的完整存檔分開，避免每次切換狀態都要
// 帶上系列全部欄位重新送一次。
export async function POST(request: NextRequest) {
  if (getBackendRuntime() === "unknown") {
    return new NextResponse("Not found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  if (shouldRequireBackendAuth()) {
    if (!(await isBackendSessionValid(request))) return backendAuthJsonError();
    if (!isSameOriginMutation(request)) return backendAuthJsonError("請從後台頁面操作。", 403);
  }

  const rate = await backendRateLimit(request, "backend_preorder_series_status", 60);
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, error: "操作太頻繁，請稍後再試。" },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  let body: { id?: string; orderStatus?: string; shippingStatus?: string; isActive?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  const id = String(body?.id || "").trim();
  if (!id) return NextResponse.json({ ok: false, error: "缺少系列 id。" }, { status: 400 });

  const orderStatus = ORDER_STATUSES.includes(body.orderStatus as SeriesOrderStatus) ? (body.orderStatus as SeriesOrderStatus) : undefined;
  const shippingStatus = SHIPPING_STATUSES.includes(body.shippingStatus as SeriesShippingStatus)
    ? (body.shippingStatus as SeriesShippingStatus)
    : undefined;
  const isActive = typeof body.isActive === "boolean" ? body.isActive : undefined;
  if (!orderStatus && !shippingStatus && isActive === undefined) {
    return NextResponse.json({ ok: false, error: "狀態值不正確。" }, { status: 400 });
  }

  try {
    await updateSeriesStatus(id, { orderStatus, shippingStatus, isActive });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("updateSeriesStatus failed:", error);
    return NextResponse.json({ ok: false, error: "狀態更新失敗，請稍後再試。" }, { status: 500 });
  }
}
