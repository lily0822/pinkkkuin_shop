import "server-only";

import { randomUUID } from "node:crypto";
import { v2 as cloudinary, type UploadApiResponse } from "cloudinary";

export function configureCloudinary() {
  function requiredEnv(name: string) {
    const value = process.env[name]?.trim();
    if (!value) throw new Error(`${name} is not configured.`);
    return value;
  }
  cloudinary.config({
    cloud_name: requiredEnv("CLOUDINARY_CLOUD_NAME"),
    api_key: requiredEnv("CLOUDINARY_API_KEY"),
    api_secret: requiredEnv("CLOUDINARY_API_SECRET"),
    secure: true,
  });
}

// 存檔失敗時清掉這次剛上傳的圖片，不留孤兒檔。失敗只記錄、不 throw。
export async function destroyImages(publicIds: string[]) {
  await Promise.all(publicIds.filter((id) => id.startsWith("products/")).map(async (publicId) => {
    try {
      await cloudinary.uploader.destroy(publicId, { resource_type: "image", invalidate: true });
    } catch (error) {
      console.error("Cloudinary cleanup failed", error instanceof Error ? error.message : "unknown");
    }
  }));
}

// 糯糯「多規格設定」使用者丟進來的規格圖，先放在 products/office-variants/<批次 id>/ 暫存；
// 整批刪掉或上架完成後，整個資料夾一起清掉。只接受這個前綴，避免誤刪別的圖。失敗只記錄、不 throw。
export async function destroyImagePrefix(prefix: string) {
  if (!/^products\/office-variants\/[0-9a-f-]{36}\/$/i.test(prefix)) return;
  try {
    await cloudinary.api.delete_resources_by_prefix(prefix, { resource_type: "image", invalidate: true });
  } catch (error) {
    console.error("Cloudinary prefix cleanup failed", error instanceof Error ? error.message : "unknown");
  }
}

export function uploadBuffer(buffer: Buffer, folder: string, publicId: string = randomUUID()) {
  return new Promise<UploadApiResponse>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder, public_id: publicId, resource_type: "image", overwrite: false },
      (error, result) => {
        if (error) reject(error);
        else if (!result) reject(new Error("Cloudinary did not return an upload result."));
        else resolve(result);
      },
    );
    stream.end(buffer);
  });
}
