import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import {
  backendAuthJsonError,
  getBackendRuntime,
  isBackendSessionValid,
  isSameOriginMutation,
  shouldRequireBackendAuth,
} from "@/lib/backend-auth";
import { backendRateLimit } from "@/lib/backend-security";
import { LIVESTREAM_STANDARD_BANK_NAMES } from "@/lib/line/livestream-bank-aliases";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function guardBackendRequest(request: NextRequest) {
  if (getBackendRuntime() === "unknown") {
    return new NextResponse("Not found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  if (!shouldRequireBackendAuth()) return null;
  if (!(await isBackendSessionValid(request))) return backendAuthJsonError();
  if (!isSameOriginMutation(request)) return backendAuthJsonError("請從後台頁面操作。", 403);
  return null;
}

type RemittancePatch = {
  bankName?: unknown;
  accountLast5?: unknown;
  amount?: unknown;
  amountNote?: unknown;
  action?: unknown;
  reason?: unknown;
};

// 核對狀態機（202612280002 migration）起，這支路由不再接受單純的
// `reviewed: boolean` 布林切換——核對完成／退回改成明確的
// action: 'approve' | 'reject'（退回可以附上選填的 reason），各自呼叫
// review_livestream_remittance RPC；改申報金額改成呼叫
// update_livestream_remittance_amount RPC（只有 pending 可以改，第一次
// 改之前的金額會另外存一份）。銀行／末五碼維持原本的直接欄位更新（純粹
// 修正客人打錯/異常資料，跟核對狀態、金額都無關，不受 pending 限制）。
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_community_livestream_remittances_update", 60);
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, error: "操作太頻繁，請稍後再試。" },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  const { id } = await params;
  const remittanceId = id?.trim();
  if (!remittanceId) return NextResponse.json({ ok: false, error: "缺少匯款紀錄識別資料。" }, { status: 400 });

  let body: RemittancePatch;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的更新資料。" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();

    // ── 核對完成／退回 ──────────────────────────────────────────────
    if (typeof body.action === "string") {
      const action = body.action.trim();
      if (action !== "approve" && action !== "reject") {
        return NextResponse.json({ ok: false, error: "不支援的操作。" }, { status: 400 });
      }
      const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : null;
      const { error: rpcError } = await supabase.rpc("review_livestream_remittance", {
        p_remittance_id: remittanceId,
        p_action: action,
        p_reason: action === "reject" ? reason || null : null,
      });
      if (rpcError) {
        if (rpcError.message?.includes("already_reviewed")) {
          return NextResponse.json({ ok: false, error: "這筆匯款已經處理過了，請重新整理後再試。" }, { status: 409 });
        }
        if (rpcError.message?.includes("remittance_not_found")) {
          return NextResponse.json({ ok: false, error: "找不到這筆匯款紀錄。" }, { status: 404 });
        }
        throw rpcError;
      }
      return NextResponse.json({ ok: true });
    }

    // ── 改申報金額（鉛筆改，只有核對中能改）──────────────────────────
    if (body.amount !== undefined) {
      if (typeof body.amount !== "number" || !Number.isFinite(body.amount) || body.amount <= 0) {
        return NextResponse.json({ ok: false, error: "金額請輸入正確的正整數。" }, { status: 400 });
      }
      const note = typeof body.amountNote === "string" ? body.amountNote.trim().slice(0, 300) : null;
      const { error: rpcError } = await supabase.rpc("update_livestream_remittance_amount", {
        p_remittance_id: remittanceId,
        p_amount: body.amount,
        p_note: note || null,
      });
      if (rpcError) {
        if (rpcError.message?.includes("already_reviewed")) {
          return NextResponse.json({ ok: false, error: "這筆匯款已經核對過或已退回，無法再改金額。" }, { status: 409 });
        }
        if (rpcError.message?.includes("remittance_not_found")) {
          return NextResponse.json({ ok: false, error: "找不到這筆匯款紀錄。" }, { status: 404 });
        }
        if (rpcError.message?.includes("invalid_amount")) {
          return NextResponse.json({ ok: false, error: "金額請輸入正確的正整數。" }, { status: 400 });
        }
        throw rpcError;
      }
      return NextResponse.json({ ok: true });
    }

    // ── 銀行／末五碼（跟核對狀態、金額無關，純粹修正資料）────────────
    const patch: Record<string, unknown> = {};
    if (typeof body.bankName === "string") {
      const bankName = body.bankName.trim();
      if (!LIVESTREAM_STANDARD_BANK_NAMES.includes(bankName)) {
        return NextResponse.json({ ok: false, error: "請選擇正確的銀行。" }, { status: 400 });
      }
      patch.bank_name = bankName;
    }
    if (typeof body.accountLast5 === "string") {
      const last5 = body.accountLast5.trim();
      if (!/^\d{5}$/.test(last5)) {
        return NextResponse.json({ ok: false, error: "末五碼需為 5 碼數字。" }, { status: 400 });
      }
      patch.account_last5 = last5;
    }

    if (!Object.keys(patch).length) {
      return NextResponse.json({ ok: false, error: "沒有可更新的欄位。" }, { status: 400 });
    }

    const { data: updated, error: updateError } = await supabase
      .from("community_livestream_remittances")
      .update(patch)
      .eq("id", remittanceId)
      .select("id")
      .maybeSingle();
    if (updateError) throw updateError;
    if (!updated) return NextResponse.json({ ok: false, error: "更新失敗，請重新整理後再試。" }, { status: 409 });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "匯款紀錄更新失敗，請稍後再試。" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_community_livestream_remittances_delete", 30);
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, error: "操作太頻繁，請稍後再試。" },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  const { id } = await params;
  const remittanceId = id?.trim();
  if (!remittanceId) return NextResponse.json({ ok: false, error: "缺少匯款紀錄識別資料。" }, { status: 400 });

  try {
    const supabase = createSupabaseServiceClient();

    const { data: remittanceRow, error: fetchError } = await supabase
      .from("community_livestream_remittances")
      .select("order_ids, status")
      .eq("id", remittanceId)
      .maybeSingle();
    if (fetchError) throw fetchError;
    if (!remittanceRow) return NextResponse.json({ ok: false, error: "找不到這筆匯款紀錄。" }, { status: 404 });

    const orderIds = Array.isArray(remittanceRow.order_ids) ? remittanceRow.order_ids : [];

    // 核對狀態機起，刪除要看這筆目前的狀態：
    //   pending／rejected：這兩種狀態從來沒有套用過 paid_amount（pending
    //     還沒核對；rejected 退回時就已經清空 remittance_id），訂單那邊
    //     頂多需要把還指著這一筆的 remittance_id 清掉，不用動
    //     paid_amount。
    //   approved：這筆已經把 paid_amount 真的算進去了，沿用原本的
    //     hasTopup 保護——只有在這批訂單的 remittance_id 全部還是指著
    //     這一筆（還沒被其他匯款補過差額）時，才能安全地整筆歸零並
    //     刪除；否則請改用「標記已退款」。
    if (remittanceRow.status === "approved") {
      if (orderIds.length) {
        const { data: relatedOrders, error: ordersError } = await supabase
          .from("community_livestream_orders")
          .select("id, remittance_id")
          .in("id", orderIds);
        if (ordersError) throw ordersError;

        const hasTopup = (relatedOrders || []).some((order) => String(order.remittance_id) !== remittanceId);
        if (hasTopup) {
          return NextResponse.json(
            { ok: false, error: "此筆匯款包含補款項目，無法直接刪除，請改用「標記已退款」處理。" },
            { status: 409 },
          );
        }

        const { error: unlinkError } = await supabase
          .from("community_livestream_orders")
          .update({ remittance_id: null, paid_amount: 0 })
          .eq("remittance_id", remittanceId);
        if (unlinkError) throw unlinkError;
      }
    } else if (remittanceRow.status === "pending") {
      const { error: unlinkError } = await supabase
        .from("community_livestream_orders")
        .update({ remittance_id: null })
        .eq("remittance_id", remittanceId);
      if (unlinkError) throw unlinkError;
    }
    // rejected：remittance_id 在退回時已經清空過，這裡不需要再動訂單。

    const { error } = await supabase.from("community_livestream_remittances").delete().eq("id", remittanceId);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "刪除失敗，請稍後再試。" }, { status: 500 });
  }
}
