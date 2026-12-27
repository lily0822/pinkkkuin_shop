-- 🗂舊單：清空全部舊單。
--
-- 背景：舊單匯入（202612260001）只用 sheetRow 當去重鍵，使用者整理過
-- 試算表之後列號會變，直接重匯同一份整理後的檔案會產生重複資料，也
-- 不會「更新」原本錯誤的那幾筆。使用者決定：先把全部舊單清空，再用
-- 整理後的 JSON 整份重新匯入一次。
--
-- preorder_legacy_clear_preview()：確認視窗要顯示的「會刪除幾位客人、
-- 幾筆訂單、幾個舊系列」——唯讀，給前端在彈窗打開當下即時算，不能用
-- 畫面上已經快取的 preorderLegacyData（可能跟其他分頁/其他人剛改過的
-- 資料不同步）。
--
-- clear_preorder_legacy_data()：實際清空，一個交易內完成：
--   1. order_items 的筆數要在刪 orders 之前先算好——order_items.order_id
--      是 on delete cascade（202606180001:91），刪掉 orders 之後這些
--      列已經被 cascade 清光，事後沒辦法用 get diagnostics 另外拿到
--      cascade 刪除的筆數（那只會算到頂層 delete 自己動到的 orders
--      筆數），所以用一個 select count(*) 先統計起來再刪。
--   2. preorder_legacy_import_rows.order_item_id 是 not null 且
--      on delete cascade（202612260001:81-82），order_items 被
--      cascade 刪掉時這張表會跟著清光，不需要再手動補一次
--      delete——這張表也沒有其他用途會留下指向別處 order_item 的列，
--      不會有「殘留」的情況。
--   3. products 只刪 source='legacy_import' 且已經沒有任何 order_items
--      參照的——order_items.product_id 是 on delete set null
--      （202606180001:92），不是 cascade，所以刪 orders 不會連帶刪掉
--      products，要在這裡額外處理。理論上這時候已經沒有任何現存的
--      order_items 會指向一個 source='legacy_import' 的商品（這類商品
--      只給舊單匯入用），但還是用 not exists 真的檢查一次，不是假設。
--   4. product_series 只刪 is_legacy=true 且已經沒有任何商品 (series_id)
--      參照的——「私人訂購」共用 bucket 是 is_private_bucket=true、
--      is_legacy=false，這條件天生就不會選到它，不需要另外排除。
--
-- 絕對不會動到：source 不是 legacy_import 的訂單/商品、is_legacy=false
-- 的系列（含私人訂購 bucket）、匯款分頁資料、催款公版設定（含舊單催款
-- 公版，那組設定存在 schedule_settings，這支函式完全不碰那張表）。

begin;

create or replace function preorder_legacy_clear_preview()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_customer_count integer;
  v_order_count integer;
  v_series_count integer;
begin
  select count(distinct customer_name)
    into v_customer_count
    from orders
    where order_type = 'preorder' and source = 'legacy_import';

  select count(*)
    into v_order_count
    from orders
    where order_type = 'preorder' and source = 'legacy_import';

  select count(*)
    into v_series_count
    from product_series
    where is_legacy;

  return jsonb_build_object(
    'customerCount', coalesce(v_customer_count, 0),
    'orderCount', coalesce(v_order_count, 0),
    'seriesCount', coalesce(v_series_count, 0)
  );
end;
$$;

revoke all on function preorder_legacy_clear_preview() from public, anon, authenticated;
grant execute on function preorder_legacy_clear_preview() to service_role;

create or replace function clear_preorder_legacy_data()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_order_items_count integer;
  v_orders_count integer;
  v_products_count integer;
  v_series_count integer;
begin
  select count(*)
    into v_order_items_count
    from order_items oi
    join orders o on o.id = oi.order_id
    where o.order_type = 'preorder' and o.source = 'legacy_import';

  delete from orders
    where order_type = 'preorder' and source = 'legacy_import';
  get diagnostics v_orders_count = row_count;

  delete from products p
    where p.source = 'legacy_import'
      and not exists (select 1 from order_items oi where oi.product_id = p.id);
  get diagnostics v_products_count = row_count;

  delete from product_series s
    where s.is_legacy
      and not exists (select 1 from products p where p.series_id = s.id);
  get diagnostics v_series_count = row_count;

  return jsonb_build_object(
    'ordersDeleted', coalesce(v_orders_count, 0),
    'orderItemsDeleted', coalesce(v_order_items_count, 0),
    'productsDeleted', coalesce(v_products_count, 0),
    'seriesDeleted', coalesce(v_series_count, 0)
  );
end;
$$;

revoke all on function clear_preorder_legacy_data() from public, anon, authenticated;
grant execute on function clear_preorder_legacy_data() to service_role;

commit;
