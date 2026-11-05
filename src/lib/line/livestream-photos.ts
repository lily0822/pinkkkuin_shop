import "server-only";

// 扭蛋照片：賣家幫客人扭完蛋後上傳的「扭到的款式照片」，客人查詢訂單時
// 縮圖要換成這張（LINE 查詢訂單 Flex 卡片／/live/orders 網頁共用這支，
// 不要各寫一份判斷邏輯）。只有 product_category==='gacha' 且真的有上傳
// 過才覆蓋；其餘情況維持原本 photo_storage_path 的 signed URL（沒有
// photo_storage_path 就是 null，沿用各呼叫端原本「沒有照片就不顯示」的
// 行為）。resolvePhotoUrl 故意是個 thunk 而不是直接傳值——贊成走原圖
// signed URL 時才真的去查，扭蛋照片命中時完全不用多打一次
// createSignedUrl。
export function resolveLivestreamThumbnailUrl(params: {
  productCategory: string | null | undefined;
  gachaResultImageUrl: string | null | undefined;
  photoStoragePath: string | null | undefined;
  resolvePhotoUrl: () => Promise<string | null>;
}): Promise<string | null> {
  if (params.productCategory === "gacha" && params.gachaResultImageUrl) {
    return Promise.resolve(params.gachaResultImageUrl);
  }
  if (!params.photoStoragePath) return Promise.resolve(null);
  return params.resolvePhotoUrl();
}
