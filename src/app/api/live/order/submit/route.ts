import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { createSignedUrl } from "@/lib/supabase/storage";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { getCurrentSession } from "@/lib/line/livestream-sessions";
import { getLineUserBindingLabel } from "@/lib/line/live-bindings";
import { getLineUserProfile } from "@/lib/line/client";
import { notifyAdminCommunityOrderSubmitted } from "@/lib/line/livestream-admin-push";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PHOTO_BUCKET = "community-livestream-photos";
const SIGNED_URL_TTL_SECONDS = 60 * 60 * 24;
const MAX_ITEMS = 20;

type SubmitItemInput = { id?: unknown; quantity?: unknown; unitPrice?: unknown; category?: unknown };

function sanitizeCategory(value: unknown): "general" | "gacha" {
  return value === "gacha" ? "gacha" : "general";
}

type SanitizedItem = { id: string | null; quantity: number; unit_price: number; category: "general" | "gacha" };

function sanitizeItems(input: unknown): SanitizedItem[] {
  if (!Array.isArray(input)) return [];
  const result: SanitizedItem[] = [];
  for (const raw of input as SubmitItemInput[]) {
    const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : null;
    const quantity = Math.floor(Number(raw.quantity));
    const unitPrice = Math.floor(Number(raw.unitPrice));
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 99) continue;
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) continue;
    result.push({ id, quantity, unit_price: unitPrice, category: sanitizeCategory(raw.category) });
  }
  return result;
}

function sanitizeRemoveIds(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return input.filter((value): value is string => typeof value === "string" && value.trim().length > 0);
}

// 連線下單視窗「送出訂單」——跟舊的 /live/confirm/submit 共用同一支
// submit_livestream_order RPC（不修改這支 RPC本身），但這裡客人是在
// 新版網頁一次填完整張表單，不是先在 LINE 對話裡傳照片累積 staged 列。
// 這支路由自己負責把「沒有照片、純靠數量/單價/扭蛋勾選填出來的列」
// 先 insert 成 staged 列（參考 handleImageMessage 建立 staged 列的欄位
// 寫法），跟「已經透過 /api/live/order/photo 建立好 staged 列」的項目
// 合併，再一次呼叫 RPC 做最後送出——RPC 本身完全不用改，它一律只認
// 「已經是 staged 列的 id」。
export async function POST(request: NextRequest) {
  let body: { token?: unknown; items?: unknown; removeIds?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  const token = typeof body.token === "string" ? body.token : "";
  const payload = verifyLivestreamMagicLink(token, "order-window");
  if (!payload) {
    return NextResponse.json({ ok: false, error: "連結已過期，請回到 LINE 重新輸入「我要下單」。" }, { status: 401 });
  }

  const rate = await checkRateLimit("live_order_submit", clientIpKey(request), 10, 600);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  const myBinding = await getLineUserBindingLabel(payload.lineUserId);
  if (!myBinding) {
    return NextResponse.json({ ok: false, error: "請先綁定社群帳號才能下單。" }, { status: 403 });
  }

  const items = sanitizeItems(body.items);
  const removeIds = sanitizeRemoveIds(body.removeIds);
  if (!items.length && !removeIds.length) {
    return NextResponse.json({ ok: false, error: "請至少填寫一樣商品。" }, { status: 400 });
  }
  if (items.length > MAX_ITEMS) {
    return NextResponse.json({ ok: false, error: `一次最多只能下單 ${MAX_ITEMS} 樣商品。` }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();

    // 送出這一刻場次必須「真的連線中」（跟舊流程/RPC 內部的檢查一致，
    // 比視窗開啟時用的「連線中或下一場」嚴格）——使用者已經決定維持
    // 這條既有規則，不放寬、也不修改 RPC。空檔期時這裡會擋下來，前端
        // 要用這個特定錯誤碼顯示「連線還沒開始，開始後才能送出訂單」。
    const session = await getCurrentSession(supabase);
    if (!session) {
      return NextResponse.json({ ok: false, error: "session_not_active" }, { status: 409 });
    }

    // 沒有 id 的項目：客人填了數量/單價/扭蛋，但這一列從來沒選過照片
    // ——先幫它們各自 insert 一筆新的 staged 列（沒有 photo_storage_
    // path），欄位寫法跟 handleImageMessage 建立 staged 列時一致，只是
    // 來源是這支網頁 API，不是 LINE webhook。
    const itemsWithoutId = items.filter((item) => !item.id);
    let displayName: string | null = null;
    if (itemsWithoutId.length) {
      const profile = await getLineUserProfile(payload.lineUserId);
      displayName = profile?.displayName || "客人";
      const { data: insertedRows, error: insertError } = await supabase
        .from("community_livestream_orders")
        .insert(
          itemsWithoutId.map(() => ({
            line_user_id: payload.lineUserId,
            line_display_name: displayName,
            nickname: displayName,
            quantity: 1,
            source: "line",
            order_status: "staged",
          })),
        )
        .select("id");
      if (insertError || !insertedRows) throw insertError || new Error("insert failed");
      const newIds = (insertedRows as { id: string }[]).map((row) => row.id);
      itemsWithoutId.forEach((item, index) => {
        item.id = newIds[index];
      });
    }

    const rpcItems = items
      .filter((item): item is SanitizedItem & { id: string } => Boolean(item.id))
      .map((item) => ({ id: item.id, quantity: item.quantity, unit_price: item.unit_price, category: item.category }));

    const { data, error } = await supabase.rpc("submit_livestream_order", {
      p_line_user_id: payload.lineUserId,
      p_session_id: session.id,
      p_items: rpcItems,
      p_remove_ids: removeIds,
    });

    if (error) {
      if (error.message?.includes("session_not_active")) {
        return NextResponse.json({ ok: false, error: "session_not_active" }, { status: 409 });
      }
      return NextResponse.json({ ok: false, error: "送出失敗，請稍後再試一次。" }, { status: 500 });
    }

    type SubmittedRow = { id: string; product_name: string | null; quantity: number; customer_unit_price: number | null; photo_storage_path: string | null };
    const rows = (data as SubmittedRow[] | null) || [];
    const submittedItems = await Promise.all(
      rows.map(async (row) => ({
        id: row.id,
        productName: row.product_name,
        quantity: row.quantity,
        unitPrice: Number(row.customer_unit_price || 0),
        photoUrl: row.photo_storage_path ? await createSignedUrl(PHOTO_BUCKET, row.photo_storage_path, SIGNED_URL_TTL_SECONDS) : null,
      })),
    );

    // 推播失敗絕對不能影響客人送出——這支函式自己吞所有錯誤，這裡故意
    // 不用 await 擋在 response 前面也可以，但跟專案既有 Email/LINE 通知
    // 同一個「序列化在同一次請求內完成」慣例一致，用 await；不管成功
    // 失敗都不影響上面已經算好的 submittedItems。
    await notifyAdminCommunityOrderSubmitted(supabase, payload.lineUserId, session.name);

    return NextResponse.json({ ok: true, items: submittedItems, sessionName: session.name });
  } catch {
    return NextResponse.json({ ok: false, error: "送出失敗，請稍後再試一次。" }, { status: 500 });
  }
}
