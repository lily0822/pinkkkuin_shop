-- 清理「箱箱預購訂單統整」測試時在 Staging 留下的 6 筆 TEST LINE 預購訂單
-- （order_no: PKP26121700003～PKP26121700008，2026-12-17 建立）。
--
-- ⚠️ 只在 Staging 執行，不要貼到 Production。
-- 這支檔案只給人手動貼到 Supabase SQL Editor 執行，不會被程式自動套用，
-- agent 也不會自己執行。
--
-- 為什麼要手動清：測試訂單是用正式下單流程（create_preorder_registration_for_line_user）
-- 建的；service_role 沒有刪 orders／order_items 的權限，測完只能用後台同一支
-- delete_line_preorder_order 做「軟刪除」（已取消＋已刪除，後台和統整都看不到）。
-- 測試用的系列、商品、規格、匯款回報都已經刪掉了，剩下這 6 筆訂單本身。
--
-- 安全鎖：order_no 在清單內、order_type='preorder'、已軟刪除，而且每一個品項
-- 名稱都是「TEST統整商品」開頭；筆數不是剛好 6 就整段中止。

-- 1) 確認現在連的是 Staging
select current_database() as database_name, now() as checked_at;

-- 2) 預覽
select o.order_no, o.status, o.preorder_deleted_at, oi.product_name, oi.variant_spec, oi.quantity
  from orders o
  join order_items oi on oi.order_id = o.id
 where o.order_no between 'PKP26121700003' and 'PKP26121700008'
 order by o.order_no;

-- 3) 刪除
begin;

do $$
declare
  match_count integer;
begin
  select count(*) into match_count
    from orders o
   where o.order_no between 'PKP26121700003' and 'PKP26121700008'
     and o.order_type = 'preorder'
     and o.preorder_deleted_at is not null
     and not exists (
       select 1 from order_items oi
        where oi.order_id = o.id and oi.product_name not like 'TEST統整商品%'
     );

  if match_count <> 6 then
    raise exception '安全檢查沒通過（符合條件的訂單是 % 筆，預期剛好 6 筆），中止刪除。', match_count;
  end if;
end $$;

delete from preorder_item_fulfillments
 where order_item_id in (
   select oi.id from order_items oi join orders o on o.id = oi.order_id
    where o.order_no between 'PKP26121700003' and 'PKP26121700008'
 );

delete from order_items
 where order_id in (select id from orders where order_no between 'PKP26121700003' and 'PKP26121700008');

delete from orders
 where order_no between 'PKP26121700003' and 'PKP26121700008';

commit;
