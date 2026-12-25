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
import { PreorderBudanLegacyIdError, resolvePreorderBudanLegacyIds } from "@/lib/backend/preorder-budan-legacy-ids";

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

type AdminCreateItemBody = {
  action?: unknown;
  productId?: unknown;
  variantId?: unknown;
  seriesId?: unknown;
  productName?: unknown;
  photoUrl?: unknown;
  quantity?: unknown;
  unitPrice?: unknown;
  purchaseStatus?: unknown;
};

// 後台「＋幫客人補單」：admin 自己挑客人（或打名字建立沒連LINE的客人）、
// 逐列填商品，直接送出就是「已歸類」——不會出現在「客人補單」待歸類
// 分頁，也不會推播通知客人（這是老闆娘自己動手登記，不是客人自己送出
// 的補單）。customerUserId 是 null 代表沒連LINE，一定要帶 customerName；
// 有 customerUserId 的話 customerName 會被 RPC 自己用 member_profiles
// 重新解析，這裡傳的值不會被採信（避免前端自己亂傳一個跟會員實際暱稱
// 不一致的名字進資料庫）。
export async function POST(request: NextRequest) {
  const guard = await guardBackendRequest(request, true);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_window_budan_admin_create", 30);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  let body: { customerUserId?: unknown; customerName?: unknown; items?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  const customerUserId = typeof body.customerUserId === "string" && body.customerUserId ? body.customerUserId : null;
  const customerName = typeof body.customerName === "string" ? body.customerName.trim() : "";
  if (!customerUserId && !customerName) {
    return NextResponse.json({ ok: false, error: "請從下拉選單點一個客人。" }, { status: 400 });
  }

  const rawItems = Array.isArray(body.items) ? (body.items as AdminCreateItemBody[]) : [];
  if (!rawItems.length) {
    return NextResponse.json({ ok: false, error: "請至少新增一個商品。" }, { status: 400 });
  }

  const items = rawItems.map((raw) => ({
    action: typeof raw.action === "string" ? raw.action : "",
    productId: typeof raw.productId === "string" && raw.productId ? raw.productId : null,
    variantId: typeof raw.variantId === "string" && raw.variantId ? raw.variantId : null,
    seriesId: typeof raw.seriesId === "string" && raw.seriesId ? raw.seriesId : null,
    productName: typeof raw.productName === "string" ? raw.productName.trim() : "",
    photoUrl: typeof raw.photoUrl === "string" && raw.photoUrl ? raw.photoUrl : null,
    quantity: Number(raw.quantity),
    unitPrice: Number(raw.unitPrice),
    purchaseStatus: typeof raw.purchaseStatus === "string" ? raw.purchaseStatus : "pending",
  }));

  if (items.some((item) => !item.action)) {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();

    let resolvedItems: typeof items;
    try {
      resolvedItems = await resolvePreorderBudanLegacyIds(supabase, items);
    } catch (error) {
      if (error instanceof PreorderBudanLegacyIdError) {
        return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
      }
      throw error;
    }

    const { data, error } = await supabase.rpc("create_admin_preorder_budan", {
      p_customer_user_id: customerUserId,
      p_customer_name: customerName || null,
      p_items: resolvedItems,
    });
    if (error) {
      console.error("create_admin_preorder_budan RPC failed:", error.code, error.message);
      return NextResponse.json({ ok: false, error: "建立補單失敗，請重新整理頁面後再試。" }, { status: 400 });
    }
    const result = data as { id: string; orderNo: string; total: number } | null;
    return NextResponse.json({ ok: true, orderNo: result?.orderNo || "", total: result?.total || 0 });
  } catch (error) {
    console.error("backend preorder-window-budan admin-create failed", error);
    return NextResponse.json({ ok: false, error: "建立補單失敗，請稍後再試。" }, { status: 500 });
  }
}
