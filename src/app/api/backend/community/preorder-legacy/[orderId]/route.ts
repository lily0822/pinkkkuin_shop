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

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const ITEM_STATUSES = new Set(["pending", "confirmed", "arrived", "unavailable", "cancelled"]);
const REMIT_STATUSES = new Set(["paid", "unpaid", "cod", "cancelled"]);

async function guardBackendRequest(request: NextRequest) {
  if (getBackendRuntime() === "unknown") {
    return new NextResponse("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  if (!shouldRequireBackendAuth()) return null;
  if (!(await isBackendSessionValid(request))) return backendAuthJsonError();
  if (!isSameOriginMutation(request)) return backendAuthJsonError("請從後台頁面操作。", 403);
  return null;
}

type RawItem = { itemId?: unknown; unitPrice?: unknown; quantity?: unknown; status?: unknown };

// 🗂舊單「編輯舊單」視窗：改這張訂單（一位客人×一個舊系列）底下所有
// 商品的單價/數量/採購狀態，以及整張訂單的匯款狀態/備註。只能作用在
// source='legacy_import' 的訂單上——真正的檢查在 SQL 層
// （update_preorder_legacy_order 一開始就驗 order_type/source），這裡
// 的參數驗證只是先擋掉明顯錯誤的輸入，不是安全邊界本身。
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_legacy_update", 30);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  const { orderId } = await params;
  if (!orderId || !UUID.test(orderId)) {
    return NextResponse.json({ ok: false, error: "訂單編號不正確。" }, { status: 400 });
  }

  let body: { items?: unknown; remitStatus?: unknown; remitNote?: unknown; payable?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  const rawItems = Array.isArray(body.items) ? (body.items as RawItem[]) : null;
  if (!rawItems || !rawItems.length) {
    return NextResponse.json({ ok: false, error: "商品清單為必填。" }, { status: 400 });
  }

  const remitStatus = typeof body.remitStatus === "string" ? body.remitStatus : "";
  if (!REMIT_STATUSES.has(remitStatus)) {
    return NextResponse.json({ ok: false, error: "匯款狀態不正確。" }, { status: 400 });
  }

  const remitNote = typeof body.remitNote === "string" ? body.remitNote.trim().slice(0, 500) : "";
  const payable = Number(body.payable);
  if (!Number.isFinite(payable) || payable < 0) {
    return NextResponse.json({ ok: false, error: "應匯金額不正確。" }, { status: 400 });
  }

  const items: { itemId: string; unitPrice: number; quantity: number; status: string }[] = [];
  for (const raw of rawItems) {
    const itemId = typeof raw.itemId === "string" ? raw.itemId : "";
    const unitPrice = Number(raw.unitPrice);
    const quantity = Number(raw.quantity);
    const status = typeof raw.status === "string" ? raw.status : "";
    if (!itemId || !UUID.test(itemId)) {
      return NextResponse.json({ ok: false, error: "商品編號不正確。" }, { status: 400 });
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      return NextResponse.json({ ok: false, error: "單價必須是 0 以上的數字。" }, { status: 400 });
    }
    if (!Number.isInteger(quantity) || quantity < 0) {
      return NextResponse.json({ ok: false, error: "數量必須是 0 以上的整數。" }, { status: 400 });
    }
    if (!ITEM_STATUSES.has(status)) {
      return NextResponse.json({ ok: false, error: "商品狀態不正確。" }, { status: 400 });
    }
    items.push({ itemId, unitPrice, quantity, status });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase.rpc("update_preorder_legacy_order", {
      p_order_id: orderId,
      p_items: items.map((item) => ({ itemId: item.itemId, unitPrice: item.unitPrice, quantity: item.quantity, status: item.status })),
      p_remit_status: remitStatus,
      p_remit_note: remitNote || null,
      p_payable: payable,
    });
    if (error) {
      const message = error.message || "";
      if (message.includes("order_not_found")) return NextResponse.json({ ok: false, error: "找不到這筆舊單，請重新整理頁面確認。" }, { status: 404 });
      if (message.includes("not_legacy_order")) return NextResponse.json({ ok: false, error: "這不是舊單，不能用這支功能修改。" }, { status: 403 });
      if (message.includes("item_not_found")) return NextResponse.json({ ok: false, error: "有商品對不上這筆舊單，請重新整理頁面確認。" }, { status: 409 });
      if (message.includes("invalid_")) return NextResponse.json({ ok: false, error: "輸入的資料格式不正確。" }, { status: 400 });
      throw error;
    }
    return NextResponse.json({ ok: true, ...(data as Record<string, unknown>) });
  } catch (error) {
    console.error("backend preorder-legacy update failed", error);
    return NextResponse.json({ ok: false, error: "儲存失敗，請稍後再試。" }, { status: 500 });
  }
}

// 🗂舊單刪除：整筆刪掉一位客人×一個舊系列的訂單（連同商品/採購狀態/
// 匯入去重紀錄，靠資料庫外鍵 on delete cascade 一次清乾淨）。一樣只能
// 作用在 source='legacy_import' 的訂單上。
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_preorder_legacy_delete", 20);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  const { orderId } = await params;
  if (!orderId || !UUID.test(orderId)) {
    return NextResponse.json({ ok: false, error: "訂單編號不正確。" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { error } = await supabase.rpc("delete_preorder_legacy_order", { p_order_id: orderId });
    if (error) {
      const message = error.message || "";
      if (message.includes("order_not_found")) return NextResponse.json({ ok: false, error: "找不到這筆舊單，請重新整理頁面確認。" }, { status: 404 });
      if (message.includes("not_legacy_order")) return NextResponse.json({ ok: false, error: "這不是舊單，不能用這支功能刪除。" }, { status: 403 });
      throw error;
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("backend preorder-legacy delete failed", error);
    return NextResponse.json({ ok: false, error: "刪除失敗，請稍後再試。" }, { status: 500 });
  }
}
