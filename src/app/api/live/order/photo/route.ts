import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { createSignedUrl, deletePrivateFiles, uploadPrivateFile } from "@/lib/supabase/storage";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { getLineUserBindingLabel } from "@/lib/line/live-bindings";
import { getLineUserProfile } from "@/lib/line/client";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// 跟舊的傳照片下單流程（livestream-orders.ts::handleImageMessage）共用
// 同一個私有 bucket，不是改走 Cloudinary——這是使用者明確決定的（照片
// 可能含個資，私有簽章 URL 比公開網址合理，而且不用額外搬一套新機制）。
const PHOTO_BUCKET = "community-livestream-photos";
const SIGNED_URL_TTL_SECONDS = 60 * 60;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_ROWS_PER_CUSTOMER = 20;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// 一列一張照片，一個客人在「下單」分頁最多 20 列——跟
// handleImageMessage 的 insert 欄位對應，只是來源從 LINE webhook 換成
// 這支網頁 API：quantity 先給預設 1（客人在列上調整數量不會動這張
// staged 列本身，要等送出訂單那一刻才真的寫回，見 submit/route.ts）、
// product_name/unit_price 維持 null（送出時才由 submit_livestream_order
// 填上，商品編號也是那時候才配，跟舊流程完全一致，不要提前配號）。
//
// rowId replaces an existing staged photo. The current composer sends a stable
// draftId so retrying an interrupted upload reuses its staged row and file path.
export async function POST(request: NextRequest) {
  const formData = await request.formData().catch(() => null);
  const token = String(formData?.get("token") || "");
  const payload = verifyLivestreamMagicLink(token, "order-window");
  if (!payload) {
    return NextResponse.json({ ok: false, error: "連結已過期，請回到 LINE 重新輸入「我要下單」。" }, { status: 401 });
  }
  const { lineUserId } = payload;

  const rate = await checkRateLimit("live_order_photo_upload", clientIpKey(request), 60, 600);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  // 伺服器端是權威判斷，不能只靠前端已經顯示過綁定提示——未綁定一律
  // 拒絕，跟許願功能同一條規則。
  const myBinding = await getLineUserBindingLabel(lineUserId);
  if (!myBinding) {
    return NextResponse.json({ ok: false, error: "請先綁定社群帳號才能下單。" }, { status: 403 });
  }

  const file = formData?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ ok: false, error: "請選擇一張照片。" }, { status: 400 });
  }
  if (!ALLOWED_TYPES.has(file.type)) {
    return NextResponse.json({ ok: false, error: "圖片格式只接受 JPG、PNG、WebP。" }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ ok: false, error: "圖片大小不能超過 5MB。" }, { status: 400 });
  }

  const rowId = String(formData?.get("rowId") || "").trim() || null;
  const draftId = String(formData?.get("draftId") || "").trim() || null;
  const requestedId = rowId || draftId;
  if (requestedId && !UUID.test(requestedId)) {
    return NextResponse.json({ ok: false, error: "照片項目編號無效。" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const buffer = Buffer.from(await file.arrayBuffer());

    async function findStagedRow(id: string) {
      const { data, error } = await supabase
        .from("community_livestream_orders")
        .select("id")
        .eq("id", id)
        .eq("line_user_id", lineUserId)
        .eq("order_status", "staged")
        .maybeSingle();
      if (error) throw error;
      return data;
    }

    let targetId = requestedId && await findStagedRow(requestedId) ? requestedId : null;
    if (rowId && !targetId) {
      return NextResponse.json({ ok: false, error: "找不到這一列，請重新選取照片。" }, { status: 404 });
    }
    if (!targetId) {
      const { count, error: countError } = await supabase
        .from("community_livestream_orders")
        .select("id", { count: "exact", head: true })
        .eq("line_user_id", lineUserId)
        .eq("order_status", "staged");
      if (countError) throw countError;
      if ((count || 0) >= MAX_ROWS_PER_CUSTOMER) {
        return NextResponse.json({ ok: false, error: `一次最多只能下單 ${MAX_ROWS_PER_CUSTOMER} 樣商品。` }, { status: 400 });
      }

      const profile = await getLineUserProfile(lineUserId);
      const displayName = profile?.displayName || "客人";
      const { data: inserted, error: insertError } = await supabase
        .from("community_livestream_orders")
        .insert({
          ...(draftId ? { id: draftId } : {}),
          line_user_id: lineUserId,
          line_display_name: displayName,
          nickname: displayName,
          quantity: 1,
          source: "line",
          order_status: "staged",
        })
        .select("id")
        .single();
      if (draftId && insertError?.code === "23505") {
        const staged = await findStagedRow(draftId);
        if (!staged) return NextResponse.json({ ok: false, error: "找不到這一列，請重新選取照片。" }, { status: 404 });
        targetId = staged.id;
      } else {
        if (insertError || !inserted) throw insertError || new Error("insert failed");
        targetId = inserted.id;
      }
    }

    const storagePath = `${lineUserId}/${targetId}.jpg`;
    await uploadPrivateFile(PHOTO_BUCKET, storagePath, buffer, file.type);

    if (!rowId) {
      const { error: updateError } = await supabase
        .from("community_livestream_orders")
        .update({ photo_storage_path: storagePath })
        .eq("id", targetId);
      if (updateError) throw updateError;
    }

    const photoUrl = formData?.get("preview") === "none" ? null : await createSignedUrl(PHOTO_BUCKET, storagePath, SIGNED_URL_TTL_SECONDS);
    return NextResponse.json({ ok: true, id: targetId, photoUrl });
  } catch {
    return NextResponse.json({ ok: false, error: "照片上傳失敗，請稍後再試。" }, { status: 500 });
  }
}

// 客人清空/刪除一列（橡皮擦／垃圾桶）：如果這一列已經有 staged 列
// （已經選過照片），要連同 storage 裡的照片一起清掉，不留孤兒檔案——
// 跟單筆願望刪除的「圖片盡力刪、失敗不影響主要操作」原則一致。沒有
// 照片的空白列前端自己移除陣列項目就好，不需要呼叫這支。
export async function DELETE(request: NextRequest) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") || "";
  const id = url.searchParams.get("id") || "";
  const payload = verifyLivestreamMagicLink(token, "order-window");
  if (!payload) {
    return NextResponse.json({ ok: false, error: "連結已過期，請回到 LINE 重新輸入「我要下單」。" }, { status: 401 });
  }
  if (!id) {
    return NextResponse.json({ ok: false, error: "缺少要刪除的項目。" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase
      .from("community_livestream_orders")
      .delete()
      .eq("id", id)
      .eq("line_user_id", payload.lineUserId)
      .eq("order_status", "staged")
      .select("photo_storage_path")
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      return NextResponse.json({ ok: false, error: "找不到這一列，可能已經刪除過了。" }, { status: 404 });
    }

    const photoPath = (data as { photo_storage_path: string | null }).photo_storage_path;
    if (photoPath) await deletePrivateFiles(PHOTO_BUCKET, [photoPath]);

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "刪除失敗，請稍後再試。" }, { status: 500 });
  }
}
