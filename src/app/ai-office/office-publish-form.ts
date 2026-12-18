// 糯糯商品表的表單型別和小工具（商品表和「多規格設定」視窗共用）。

export type VariantForm = {
  key: string; name: string; jpy: string; cost: string; costTouched: boolean; twd: string; quantity: string;
  // 規格圖：莓莓抓到的圖，或使用者自己上傳到 Cloudinary 暫存區的圖（imageId＝Cloudinary public_id，清圖時用）
  image: string; imageId?: string;
  // 使用者在「多規格設定」自己新增的規格（不是採集抓到的）
  custom?: boolean;
};

export type ItemForm = {
  include: boolean; allowDuplicate: boolean; name: string; jpy: string; cost: string; costTouched: boolean;
  twd: string; limit: string; quantity: string; ipTagIds: string[]; categoryTagIds: string[]; description: string;
  // 勾選的圖片，第一張是主圖
  images: string[];
  // 有規格的商品：每個規格一列（價格、庫存都填在規格上）
  variants?: VariantForm[];
  // 「多規格設定」第 ① 步有沒有選起來（沒存過就看採集時有沒有抓到規格）；第 ④ 步存好後 variantsDone＝true
  multi?: boolean; variantsDone?: boolean;
};

export type FormState = { rate: string; items: Record<string, ItemForm> };

export const digits = (value: string) => value.replace(/[^\d]/g, "");
export const isInt = (value: string, min = 0) => /^\d+$/.test(value.trim()) && Number(value) >= min;

/** 使用者新增的規格用的 key：u 開頭＋英數字（伺服器用同一個規則檢查）。 */
export function newVariantKey() {
  return `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}
export const CUSTOM_VARIANT_KEY = /^u[a-z0-9]{6,40}$/;
