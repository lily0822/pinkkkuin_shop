// 純運算 + 型別，刻意不加 "server-only"：結帳頁（client component）跟
// 伺服器端 shipping-settings.ts 都要用同一份算法，確保前台預覽顯示的
// 運費跟伺服器實際算出來的一致（實際授權結果仍由 Supabase RPC
// create_storefront_order 在伺服器端重新計算，這裡只是顯示用的預覽）。

export type ShippingSettings = {
  feeAmount: number;
  freeShippingThreshold: number;
  freeShippingEnabled: boolean;
};

export const DEFAULT_SHIPPING_SETTINGS: ShippingSettings = {
  feeAmount: 60,
  freeShippingThreshold: 0,
  freeShippingEnabled: false,
};

export function computeShippingFee(subtotal: number, settings: ShippingSettings): number {
  if (settings.freeShippingEnabled && subtotal >= settings.freeShippingThreshold) return 0;
  return Math.max(0, Math.round(settings.feeAmount) || 0);
}
