import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { createSignedUrl, deletePrivateFiles, uploadPrivateFile } from "@/lib/supabase/storage";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { getLineUserBindingLabel } from "@/lib/line/live-bindings";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// 跟「連線下單」的照片上傳同一個私有 bucket、同一套
// uploadPrivateFile/createSignedUrl，不是走 Cloudinary——規格明確要求
// 「不要另開新 bucket，路徑另外分一個前綴」，所以只在路徑開頭多加
// preorder-budan/ 這一層，bucket 本身跟連線下單共用。
const PHOTO_BUCKET = "community-livestream-photos";
const SIGNED_URL_TTL_SECONDS = 60 * 60;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_ROWS_PER_CUSTOMER = 20;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// 客人補單上傳照片——一張照片開一列暫存（preorder_budan_drafts），送出
// 補單（submit/route.ts）那一刻才轉成真正的 orders/order_items/
// preorder_item_fulfillments，暫存列本身在那之後會被刪掉。rowId 替換
// 既有暫存列的照片；draftId 是前端自己產生的穩定 id，重試中斷的上傳時
// 沿用同一個 id/路徑，跟連線下單那支 photo route 同一套做法。
export async function POST(request: NextRequest) {
  const formData = await request.formData().catch(() => null);
  const token = String(formData?.get("token") || "");
  const payload = verifyLivestreamMagicLink(token, "preorder-window");
  if (!payload) {
    return NextResponse.json({ ok: false, error: "連結已過期，請回到 LINE 重新打開預購視窗。" }, { status: 401 });
  }
  const { lineUserId } = payload;

  const rate = await checkRateLimit("live_preorder_budan_photo_upload", clientIpKey(request), 60, 600);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  const myBinding = await getLineUserBindingLabel(lineUserId);
  if (!myBinding) {
    return NextResponse.json({ ok: false, error: "請先綁定社群帳號才能補單。" }, { status: 403 });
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

    async function findDraftRow(id: string) {
      const { data, error } = await supabase.from("preorder_budan_drafts").select("id").eq("id", id).eq("line_user_id", lineUserId).maybeSingle();
      if (error) throw error;
      return data;
    }

    let targetId = requestedId && (await findDraftRow(requestedId)) ? requestedId : null;
    if (rowId && !targetId) {
      return NextResponse.json({ ok: false, error: "找不到這一列，請重新選取照片。" }, { status: 404 });
    }
    if (!targetId) {
      const { count, error: countError } = await supabase
        .from("preorder_budan_drafts")
        .select("id", { count: "exact", head: true })
        .eq("line_user_id", lineUserId);
      if (countError) throw countError;
      if ((count || 0) >= MAX_ROWS_PER_CUSTOMER) {
        return NextResponse.json({ ok: false, error: `補單一次最多只能上傳 ${MAX_ROWS_PER_CUSTOMER} 張照片。` }, { status: 400 });
      }

      const { data: inserted, error: insertError } = await supabase
        .from("preorder_budan_drafts")
        .insert({ ...(draftId ? { id: draftId } : {}), line_user_id: lineUserId, quantity: 1 })
        .select("id")
        .single();
      if (draftId && insertError?.code === "23505") {
        const draft = await findDraftRow(draftId);
        if (!draft) return NextResponse.json({ ok: false, error: "找不到這一列，請重新選取照片。" }, { status: 404 });
        targetId = draft.id;
      } else {
        if (insertError || !inserted) throw insertError || new Error("insert failed");
        targetId = inserted.id;
      }
    }

    const storagePath = `preorder-budan/${lineUserId}/${targetId}.jpg`;
    await uploadPrivateFile(PHOTO_BUCKET, storagePath, buffer, file.type);

    if (!rowId) {
      const { error: updateError } = await supabase.from("preorder_budan_drafts").update({ photo_storage_path: storagePath }).eq("id", targetId);
      if (updateError) throw updateError;
    }

    const photoUrl = formData?.get("preview") === "none" ? null : await createSignedUrl(PHOTO_BUCKET, storagePath, SIGNED_URL_TTL_SECONDS);
    return NextResponse.json({ ok: true, id: targetId, photoUrl });
  } catch {
    return NextResponse.json({ ok: false, error: "照片上傳失敗，請稍後再試。" }, { status: 500 });
  }
}

// 清空/刪除一列——有照片的話連同 storage 檔案一起刪掉，不留孤兒檔案。
export async function DELETE(request: NextRequest) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") || "";
  const id = url.searchParams.get("id") || "";
  const payload = verifyLivestreamMagicLink(token, "preorder-window");
  if (!payload) {
    return NextResponse.json({ ok: false, error: "連結已過期，請回到 LINE 重新打開預購視窗。" }, { status: 401 });
  }
  if (!id) {
    return NextResponse.json({ ok: false, error: "缺少要刪除的項目。" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase
      .from("preorder_budan_drafts")
      .delete()
      .eq("id", id)
      .eq("line_user_id", payload.lineUserId)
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
