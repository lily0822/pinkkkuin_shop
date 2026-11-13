-- 清理 Staging 測試訂單批次（PKS2026111200002/003/004/005、PKS26111200006/007）
--
-- ⚠️ 只貼到 Staging 的 Supabase SQL Editor。這支檔案不會被任何程式自動執行。
-- 不要貼到 Production。
--
-- 這 6 筆跟 202611120002 清掉的 PKS2026111100001 情況不一樣：使用者回報
-- 「所有相關訂單都已取消」。依現有的取消流程（客人自行取消
-- cancel_unpaid_order_by_customer、逾期自動取消 expire_unpaid_orders），
-- 訂單變成 cancelled 的同一個交易裡就已經把庫存加回去了——所以這支檔案
-- 刻意「不」重複加回庫存，只刪資料列。如果重複加回庫存，會讓庫存數字
-- 比正確值多出一份。
--
-- 安全檢查（兩層）：
--   1) 這 6 個 order_no 必須剛好對到 6 筆、且每一筆都是
--      source='shop_frontend' 且 status='cancelled'——不是的話整個中止，
--      不會刪到還沒取消、庫存還沒還原的訂單。
--   2) 刪除前另外印出「維尼楓葉／預設款」目前的庫存數字給你核對是否是 2
--      （使用者提供的現況）。這一步只印出來給你看，不會因為數字不是 2
--      就自動中止——因為這支檔案的安全邊界只保證「這 6 筆訂單是已取消
--      才刪」，不是幫你判斷「全站庫存對不對」這個更大的問題（同一款商品
--      可能還有其他不相關的真實訂單在動它）。如果下面印出來的數字不是
--      2，先停下來人工確認原因，不要急著往下貼交易區塊。
--
-- 這份清單只收了使用者這次點名的 6 筆。本機檔案（AI_HANDOFF.md、
-- supabase/manual-fixes/ 其他檔案）搜過一輪，没有找到其他遺漏的測試
-- order_no 記錄；但這次沒有資料庫讀取權限，無法直接查 Staging 現況
-- 確認真的沒有別的測試單，如果之後還有新的測試單，需要另外處理。

-- 1) 環境檢查（確認是 Staging）
select current_database() as database_name, now() as checked_at;

-- 2) 刪除前預覽：這 6 筆訂單目前的狀態
select id, order_no, customer_name, order_type, subtotal, shipping_fee, total,
       payment_status, shipping_status, status, cancel_reason, source, created_at
  from orders
 where order_no = any(array[
   'PKS2026111200002', 'PKS2026111200003', 'PKS2026111200004',
   'PKS2026111200005', 'PKS26111200006', 'PKS26111200007'
 ])
 order by order_no;

select o.order_no, oi.product_name, oi.variant_id, oi.product_id, oi.quantity, oi.unit_price
  from order_items oi
  join orders o on o.id = oi.order_id
 where o.order_no = any(array[
   'PKS2026111200002', 'PKS2026111200003', 'PKS2026111200004',
   'PKS2026111200005', 'PKS26111200006', 'PKS26111200007'
 ])
 order by o.order_no;

-- 2b) 唯讀核對：目前「維尼楓葉／預設款」的庫存（只是印出來給你核對，
-- 不會因為不是 2 就中止下面的刪除）
select p.name as product_name, v.spec as variant_spec, v.stock_quantity
  from product_variants v
  join products p on p.id = v.product_id
 where p.name = '維尼楓葉'
   and v.spec = '預設款';

-- 3) 刪除（不動庫存——這 6 筆已經是 cancelled，庫存已經在取消時還原過）
begin;

do $$
declare
  match_count integer;
begin
  select count(*) into match_count
    from orders
   where order_no = any(array[
     'PKS2026111200002', 'PKS2026111200003', 'PKS2026111200004',
     'PKS2026111200005', 'PKS26111200006', 'PKS26111200007'
   ])
     and source = 'shop_frontend'
     and status = 'cancelled';

  if match_count <> 6 then
    raise exception '安全檢查沒通過（符合「source=shop_frontend 且 status=cancelled」條件的訂單筆數是 %，預期剛好 6），中止，請人工確認後再試。', match_count;
  end if;
end $$;

delete from order_items
 where order_id in (
   select id from orders where order_no = any(array[
     'PKS2026111200002', 'PKS2026111200003', 'PKS2026111200004',
     'PKS2026111200005', 'PKS26111200006', 'PKS26111200007'
   ])
 );

delete from orders
 where order_no = any(array[
   'PKS2026111200002', 'PKS2026111200003', 'PKS2026111200004',
   'PKS2026111200005', 'PKS26111200006', 'PKS26111200007'
 ]);

commit;

-- 4) 確認已刪除（應該回傳 0）
select count(*) as remaining_rows
  from orders
 where order_no = any(array[
   'PKS2026111200002', 'PKS2026111200003', 'PKS2026111200004',
   'PKS2026111200005', 'PKS26111200006', 'PKS26111200007'
 ]);

-- 5) 再印一次「維尼楓葉／預設款」庫存，確認這支檔案沒有動到它
select p.name as product_name, v.spec as variant_spec, v.stock_quantity
  from product_variants v
  join products p on p.id = v.product_id
 where p.name = '維尼楓葉'
   and v.spec = '預設款';
