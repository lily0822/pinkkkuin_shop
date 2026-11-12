-- 清理階段 3 驗收時在 Staging 下的測試訂單（order_no: PKS2026111200001）。
--
-- 只貼到 Staging 的 Supabase SQL Editor，不要貼到 Production。這支檔案不會被
-- 任何程式自動執行。
--
-- 這張單下單時已經扣了商品庫存，所以這支檔案會：
--   1) 先把訂單明細的數量加回對應的商品／規格庫存
--   2) 再刪 order_items、再刪 orders
-- 全部包在同一個 transaction，安全檢查沒通過就整個中止、不會留下半套。
-- 安全檢查：訂單必須是 source=shop_frontend、待付款、待處理、總額 298，
-- 而且剛好只有 1 筆。

-- 1) 環境檢查（確認是 Staging）
select current_database() as database_name, now() as checked_at;

-- 2) 刪除前預覽
select id, order_no, customer_name, order_type, subtotal, shipping_fee, total,
       payment_status, shipping_status, status, source, created_at
  from orders
 where order_no = 'PKS2026111200001';

select oi.product_name, oi.variant_id, oi.product_id, oi.quantity, oi.unit_price
  from order_items oi
  join orders o on o.id = oi.order_id
 where o.order_no = 'PKS2026111200001';

-- 3) 還原庫存並刪除
begin;

do $$
declare
  match_count integer;
begin
  select count(*) into match_count
    from orders
   where order_no = 'PKS2026111200001'
     and source = 'shop_frontend'
     and payment_status = 'pending'
     and status = 'pending'
     and total = 298;

  if match_count <> 1 then
    raise exception '安全檢查沒通過（符合條件的訂單筆數是 %，預期剛好 1），中止，請人工確認後再試。', match_count;
  end if;
end $$;

-- 有規格的明細：加回規格庫存
update product_variants v
   set stock_quantity = v.stock_quantity + oi.quantity
  from order_items oi
  join orders o on o.id = oi.order_id
 where o.order_no = 'PKS2026111200001'
   and oi.variant_id is not null
   and v.id = oi.variant_id;

-- 沒有規格的明細：加回商品庫存
update products p
   set stock_quantity = p.stock_quantity + oi.quantity
  from order_items oi
  join orders o on o.id = oi.order_id
 where o.order_no = 'PKS2026111200001'
   and oi.variant_id is null
   and p.id = oi.product_id;

delete from order_items
 where order_id in (select id from orders where order_no = 'PKS2026111200001');

delete from orders
 where order_no = 'PKS2026111200001';

commit;

-- 4) 確認已刪除（應該回傳 0）
select count(*) as remaining_rows
  from orders
 where order_no = 'PKS2026111200001';
