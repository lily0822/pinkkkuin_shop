// 在瀏覽器把圖片檔轉成 Base64 送到伺服器上傳（只是傳輸用，資料庫不存 Base64）。
// 太大的圖先縮小成 2000px 內的 JPEG。
export async function fileToBase64(file: File, shrinkAbove = 2_500_000) {
  let blob: Blob = file;
  if (file.size > shrinkAbove) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (context) { context.fillStyle = "#fff"; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(bitmap, 0, 0, canvas.width, canvas.height); }
    blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((result) => result ? resolve(result) : reject(new Error("圖片縮小失敗")), "image/jpeg", 0.9));
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}
