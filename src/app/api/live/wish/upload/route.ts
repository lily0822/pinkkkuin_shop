import { randomUUID } from "crypto";
import { v2 as cloudinary, type UploadApiResponse } from "cloudinary";
import { NextRequest, NextResponse } from "next/server";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";

export const runtime = "nodejs";

// 許願圖片上傳——客人端（LINE 簽章連結驗證身分，不是後台登入），跟
// src/app/api/upload/route.ts（後台專用，backend session 驗證）是故意
// 分開的兩支獨立路由：兩邊的身分驗證機制完全不同，硬共用同一支反而要
// 塞一堆「是後台還是客人」的條件判斷，不值得。Cloudinary 設定/上傳邏輯
// 本身很短，這裡重新寫一份，不跨檔案耦合。
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const FOLDER = "wishes";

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

function uploadBuffer(buffer: Buffer) {
  return new Promise<UploadApiResponse>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: FOLDER, public_id: randomUUID(), resource_type: "image", overwrite: false },
      (error, result) => {
        if (error) reject(error);
        else if (!result) reject(new Error("Cloudinary did not return an upload result."));
        else resolve(result);
      },
    );
    stream.end(buffer);
  });
}

export async function POST(request: NextRequest) {
  const formData = await request.formData().catch(() => null);
  const token = String(formData?.get("token") || "");
  const payload = verifyLivestreamMagicLink(token, "wish");
  if (!payload) {
    return NextResponse.json({ ok: false, error: "連結已過期，請回到 LINE 重新輸入「許願」。" }, { status: 401 });
  }

  const rate = await checkRateLimit("live_wish_upload_ip", clientIpKey(request), 20, 600);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  const file = formData?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ ok: false, error: "請選擇一張圖片。" }, { status: 400 });
  }
  // 伺服器端是權威驗證，不能只靠前端 <input accept> 擋格式/大小。
  if (!ALLOWED_TYPES.has(file.type)) {
    return NextResponse.json({ ok: false, error: "圖片格式只接受 JPG、PNG、WebP。" }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ ok: false, error: "圖片大小不能超過 5MB。" }, { status: 400 });
  }

  try {
    configureCloudinary();
    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await uploadBuffer(buffer);
    return NextResponse.json({ ok: true, imageUrl: result.secure_url, imagePublicId: result.public_id });
  } catch (error) {
    const message = error instanceof Error ? error.message : "上傳失敗，請稍後再試。";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
