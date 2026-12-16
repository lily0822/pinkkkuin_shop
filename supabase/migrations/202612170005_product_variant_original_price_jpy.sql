begin;

-- 規格自己的「初始價格（日圓）」：product_variants 新增 original_price_jpy。
-- 例如盲盒「單抽 ¥440／整盒 ¥4,400」，以前只有商品層級
-- products.original_price_jpy（最便宜的規格）可以存，整盒的 ¥4,400 沒有地方放。
-- 可以留空（舊規格、沒填日圓的規格都是 null），型別比照
-- products.original_price_jpy（202612050001，numeric(12, 2)）。
-- 商品層級 products.original_price_jpy 不動，維持「最便宜那個規格的日圓」。
alter table public.product_variants
  add column if not exists original_price_jpy numeric(12, 2);

comment on column public.product_variants.original_price_jpy is
  '規格的初始價格（日圓，後台／AI 辦公室填寫，用來算成本價：初始價格×折數÷100×匯率）。可留空。';

-- 沒有新增函式。欄位層級不另外 grant/revoke：比照
-- products.original_price_jpy 與 product_variants.is_visible（202612160001），
-- 寫入只有 service_role（table-level 保護），讀取只透過應用層指定欄位。

commit;

-- 驗證（套用後手動執行）：
-- 1) 欄位存在、型別 numeric(12,2)、可留空
-- select column_name, data_type, numeric_precision, numeric_scale, is_nullable
--   from information_schema.columns
--   where table_schema = 'public' and table_name = 'product_variants' and column_name = 'original_price_jpy';
-- 2) 既有規格都是 null（沒有回填）
-- select count(*) as total, count(original_price_jpy) as filled from public.product_variants;
