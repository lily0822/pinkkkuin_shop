-- 清理階段 1 測試時留下的 TEST 訂單（order_no: PKS2026111100001）。
--
-- 這支檔案只是要手動貼到 Supabase SQL Editor 執行的檔案，不會被任何
-- 程式自動套用、agent 也不會自己執行。套用前請先確認目前連的是
-- Staging 專案，不要貼到 Production。
--
-- 這筆訂單對應的商品（TEST LINE FLEX IMAGE STOCK）stock_quantity 已經
-- 在測試後手動復原為原值 2，這支檔案不會去動任何商品庫存，只刪訂單
-- 本身跟它的明細。
--
-- 安全鎖注意：這筆訂單的 customer_name 欄位目前因為先前測試時的字元
-- 編碼問題變成亂碼（實際存的既不是「TEST使用者」也不是「TEST 使用者」，
-- 查詢時會看到 U+FFFD 替代字元），所以下面的安全檢查改用
-- customer_name LIKE 'TEST%' + customer_phone + customer_email 三個
-- 條件一起鎖定這一筆，比單純比對一段本身已經不準的中文字串更可靠。
--
-- 執行方式：Supabase Dashboard -> SQL Editor，整段貼上執行。中間的
-- 刪除動作包在一個 transaction 裡，安全檢查沒通過會 raise exception、
-- 整個 transaction 中止，不會留下部分刪除的狀態。

-- 1) 環境檢查：先看清楚現在連的是哪個 database，確認是 Staging 再往下。
select current_database() as database_name, now() as checked_at;

-- 2) 刪除前先預覽：確認目前資料庫裡這筆訂單跟明細長什麼樣子。
select id, order_no, customer_name, customer_phone, customer_email,
       order_type, subtotal, shipping_fee, total, status, created_at
  from orders
 where order_no = 'PKS2026111100001';

select oi.id, oi.order_id, oi.product_name, oi.quantity, oi.unit_price
  from order_items oi
  join orders o on o.id = oi.order_id
 where o.order_no = 'PKS2026111100001';

-- 3) 正式刪除：先刪 order_items 再刪 orders，只動這一個 order_no。
begin;

do $$
declare
  match_count integer;
begin
  select count(*) into match_count
    from orders
   where order_no = 'PKS2026111100001'
     and customer_name like 'TEST%'
     and customer_phone = '0912345678'
     and customer_email = 'test@example.com';

  if match_count <> 1 then
    raise exception '安全檢查沒通過（符合條件的訂單筆數是 %，預期剛好 1），中止刪除，請人工確認後再試。', match_count;
  end if;
end $$;

delete from order_items
 where order_id in (select id from orders where order_no = 'PKS2026111100001');

delete from orders
 where order_no = 'PKS2026111100001';

commit;

-- 4) 刪除後再查一次，確認這筆訂單已經不存在（應該回傳 0）。
select count(*) as remaining_rows
  from orders
 where order_no = 'PKS2026111100001';
