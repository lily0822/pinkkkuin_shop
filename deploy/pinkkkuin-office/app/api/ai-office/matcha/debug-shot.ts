import "server-only";

import { v2 as cloudinary } from "cloudinary";
import { configureCloudinary, uploadBuffer } from "@/lib/backend/cloudinary-upload";

// 箱箱填單失敗時，把當下好購運頁面的截圖存到 Cloudinary office-debug/，方便直接看到卡在哪。
// 只留最近 20 張（每次上傳前先刪掉比較舊的）；存不了就算了，不影響填單結果。

const FOLDER = "office-debug";
const KEEP = 20;

async function prune() {
  const listed = await cloudinary.api.resources({ type: "upload", resource_type: "image", prefix: `${FOLDER}/`, max_results: 100 });
  const rows = (listed.resources as { public_id: string; created_at: string }[])
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const old = rows.slice(KEEP - 1).map((row) => row.public_id);
  if (old.length) await cloudinary.api.delete_resources(old, { resource_type: "image", invalidate: true });
}

export async function saveDebugShot(image: Buffer | null | undefined) {
  if (!image) return "";
  try {
    configureCloudinary();
    await prune().catch((error) => console.error("office-debug prune failed", error instanceof Error ? error.message : "unknown"));
    const uploaded = await uploadBuffer(image, FOLDER);
    return uploaded.secure_url;
  } catch (error) {
    console.error("office-debug upload failed", error instanceof Error ? error.message : "unknown");
    return "";
  }
}
