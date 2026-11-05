import "server-only";

// 扭蛋照片：賣家幫客人扭完蛋後上傳的「扭到的款式照片」。縮圖永遠維持
// 原本的商品圖不變（不覆蓋），符合條件的那筆客人查詢訂單時多一顆「看
// 扭到什麼」按鈕，點了才看到這張照片——LINE 查詢訂單 Flex 卡片／
// /live/orders 網頁共用這支判斷，不要各寫一份。
export function shouldShowGachaResultButton(params: {
  productCategory: string | null | undefined;
  gachaResultImageUrl: string | null | undefined;
}): boolean {
  return params.productCategory === "gacha" && Boolean(params.gachaResultImageUrl);
}
