import { v2 as cloudinary } from "cloudinary";
import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function requiredEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not configured.`);
  return value;
}

function configureCloudinary() {
  cloudinary.config({
    cloud_name: requiredEnv("CLOUDINARY_CLOUD_NAME"),
    api_key: requiredEnv("CLOUDINARY_API_KEY"),
    api_secret: requiredEnv("CLOUDINARY_API_SECRET"),
    secure: true,
  });
}

// 客人刪除自己的願望——身分一律用簽章連結 token 解出來的 line_user_id，
// 不信任任何前端傳來的參數；刪除前先用 line_user_id 當 WHERE 條件的一
// 部分查這筆願望，查不到（代表不是本人的）就回 404，不會告訴對方「這筆
// 存在但不是你的」，避免被拿來探測別人有沒有發過願望。
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let body: { token?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    // DELETE 可能沒有 body，允許空的，token 改從 query string 讀。
  }
  const url = new URL(request.url);
  const token = typeof body.token === "string" ? body.token : url.searchParams.get("token") || "";
  const payload = verifyLivestreamMagicLink(token, "wish");
  if (!payload) {
    return NextResponse.json({ ok: false, error: "連結已過期，請回到 LINE 重新輸入「許願」。" }, { status: 401 });
  }

  const rate = await checkRateLimit("live_wish_delete", clientIpKey(request), 20, 600);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { data: wish, error: fetchError } = await supabase
      .from("community_wishes")
      .select("id, line_user_id, image_public_id")
      .eq("id", id)
      .eq("line_user_id", payload.lineUserId)
      .maybeSingle();
    if (fetchError) throw fetchError;
    if (!wish) {
      return NextResponse.json({ ok: false, error: "找不到這個願望，或不是你發的。" }, { status: 404 });
    }

    const { error: deleteError } = await supabase.from("community_wishes").delete().eq("id", id);
    if (deleteError) throw deleteError;

    const imagePublicId = (wish as { image_public_id: string | null }).image_public_id;
    if (imagePublicId) {
      try {
        configureCloudinary();
        await cloudinary.uploader.destroy(imagePublicId, { resource_type: "image" });
      } catch {
        // 圖片刪除失敗不影響願望本身已經刪除的結果，留在 Cloudinary 的孤兒
        // 圖片之後可以人工清，不要因為這步失敗就讓整個刪除動作報錯。
      }
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "刪除失敗，請稍後再試。" }, { status: 500 });
  }
}
