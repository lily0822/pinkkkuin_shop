-- 預購補單（新功能）── Schema 準備。
--
-- 這支只加欄位/一張私人訂購 bucket 系列的種子資料，不寫任何新 RPC（RPC
-- 另外拆在 202612240002／202612240003，方便分開檢查）。
--
-- 補單模型：
--   1. 客人／後台補單一律立刻建立真正的 orders/order_items/
--      preorder_item_fulfillments（沿用既有「LINE 預購」那一整套表，
--      不是另外開一張 staging 表）——「我的訂單」「後台預購訂單列表」
--      才會自然看得到，不用額外改既有列表的查詢。
--   2. 客人補單送出時還沒有 product_id（還沒歸類），fulfillments 新增
--      classify_status='pending' 標記這件事；後台歸類完成才補上
--      product_id／variant_id，classify_status 改成 'classified'。
--      既有資料（在這支 migration 之前就存在的列）一律當作已經歸類過
--      （default 'classified'），不會被誤判成補單。
--   3. 補單商品無論是「指定到既有系列的新商品」還是「私人訂購」，都用
--      products.status='draft' 隱藏（這張表本來就有 RLS policy
--      "Public can read active products" using (status='active')，
--      anon/authenticated 連 PostgREST 直查都看不到 draft 列，不是只靠
--      應用層的 query 過濾）；products.scope_order_id 另外記這個隱藏
--      商品是哪一張補單訂單生出來的，純粹給後台「商品管理」頁顯示
--      「補單・{客人名稱}」用，不是安全邊界本身。
--   4. 私人訂購是一個固定、永遠不上架（is_active=false）的系列
--      （product_series.is_private_bucket=true，全站只會有一筆），每個
--      客人各自的私人商品都掛在這個系列底下，用 scope_order_id 區分
--      彼此，不會互相看到。is_active=false 已經讓 LINE 預購視窗的
--      fetchAllPreorderSeriesRows() 自動濾掉這個系列（既有邏輯，不用
--      改），不會出現在任何人的預購分頁目錄。
--   5. 後台「幫客人補單」可以對到一個沒有綁 LINE 的客人（只打名字，沒
--      有 member）：orders.user_id 留 null，另外用
--      orders.unbound_customer_name 記這個名字，之後「綁定LINE」才把
--      user_id 補上去。
--
-- 這支 SQL 不會自動套用到任何環境，需要之後在 Staging／Production 手動
-- 執行，接在 202612230001 之後、202612240002 之前。

begin;

-- ── 1. preorder_item_fulfillments：補單相關欄位 ─────────────────────
-- 既有資料一律不是補單（is_budan 預設 false）、一律當作已經歸類過
-- （classify_status 預設 'classified'），不用另外 backfill UPDATE。
alter table preorder_item_fulfillments
  add column if not exists is_budan boolean not null default false,
  add column if not exists classify_status text not null default 'classified'
    check (classify_status in ('pending', 'classified')),
  add column if not exists photo_storage_path text;

create index if not exists preorder_item_fulfillments_budan_pending_idx
  on preorder_item_fulfillments (classify_status)
  where is_budan and classify_status = 'pending';

-- ── 2. orders：沒綁 LINE 的補單客人要記名字 ──────────────────────────
alter table orders
  add column if not exists unbound_customer_name text;

create index if not exists orders_unbound_customer_name_idx
  on orders (unbound_customer_name)
  where unbound_customer_name is not null;

-- ── 3. products：補單隱藏商品記它是哪張訂單生出來的（純顯示用途，不是
--    安全邊界——安全邊界是 status='draft' 本身的 RLS policy）──────────
alter table products
  add column if not exists scope_order_id uuid references orders(id) on delete cascade;

create index if not exists products_scope_order_id_idx
  on products (scope_order_id)
  where scope_order_id is not null;

-- ── 4. product_series：私人訂購固定 bucket（全站只有一筆）────────────
alter table product_series
  add column if not exists is_private_bucket boolean not null default false;

create unique index if not exists product_series_private_bucket_uidx
  on product_series (is_private_bucket)
  where is_private_bucket;

-- is_active 預設已經是 false（202612150001 第二步之後的新系列都是這個
-- 預設值），這裡仍然明確寫 false，不依賴預設值，避免之後改了全域預設
-- 卻忘記這筆要維持關閉。sort_order 給一個很小的負數，固定排在系列清單
-- 最前面／最後面都無所謂（這個系列本來就不會出現在客人端任何清單——
-- is_active=false 已經濾掉了），只是避免跟其他系列的 sort_order 衝突。
insert into product_series (name, is_active, sort_order, is_private_bucket)
select '私人訂購', false, -1, true
where not exists (select 1 from product_series where is_private_bucket);

-- ── 5. 客人端補單上傳的暫存列（送出之前）──────────────────────────
-- 跟「連線下單」的 community_livestream_orders staged 列同一個精神：
-- 客人一次選多張照片時，每張照片先各自上傳到 storage、各自開一列暫存
-- 這張表（給客人調數量/單價、清空/刪除某一列），真正送出（POST
-- /api/live/preorder/budan/submit）那一刻才轉成真正的 orders/
-- order_items/preorder_item_fulfillments、並清掉這些暫存列。不能直接
-- 沿用 community_livestream_orders，因為那張表的終點是它自己（直接變成
-- 「已送出」的那張表），這裡的終點是另一組表，欄位語意不同，混用會讓
-- 兩邊的既有查詢/狀態機都變得難以推理。
create table if not exists preorder_budan_drafts (
  id uuid primary key default gen_random_uuid(),
  line_user_id text not null,
  photo_storage_path text,
  quantity integer not null default 1,
  unit_price numeric(12, 2),
  created_at timestamptz not null default now()
);

create index if not exists preorder_budan_drafts_line_user_id_idx
  on preorder_budan_drafts (line_user_id, created_at);

alter table preorder_budan_drafts enable row level security;
revoke all on preorder_budan_drafts from public, anon, authenticated;
grant select, insert, update, delete on preorder_budan_drafts to service_role;

commit;
