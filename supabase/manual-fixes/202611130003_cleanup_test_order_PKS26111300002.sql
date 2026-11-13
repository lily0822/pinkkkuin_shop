-- 清理「交辦單第二批 階段B」驗收時在 Staging 建的測試訂單（order_no: PKS26111300002）。
--
-- 只貼到 Staging 的 Supabase SQL Editor，不要貼到 Production。這支檔案不會被
-- 任何程式自動執行。
--
-- 這張單是用真實流程驗證「待退款／已退款」做的：用 create_storefront_order
-- 建單（真的扣了 1 件 TEST LINE FLEX IMAGE STOCK 的庫存）→ 用
-- update_storefront_order_status 模擬付款成功 → 用後台真正的「取消」API
-- 取消（cancel_storefront_order 已經把庫存加回去了，目前庫存已經是 2，
-- 跟驗證前一樣）→ 用後台真正的「標記已退款」API 標記已退款。
-- 所以這支清理檔只刪 order_items、orders，**不會再加回庫存**（跟
-- 202611120006 那支同樣的理由：加回去會變成多加一次）。
-- 安全檢查：訂單必須是 order_no='PKS26111300002'、source=shop_frontend、
-- status=cancelled、payment_status=refunded，而且剛好只有 1 筆。

-- 1) 刪除前預覽
select id, order_no, customer_name, order_type, subtotal, shipping_fee, total,
       payment_status, shipping_status, status, source, notes, created_at
  from orders
 where order_no = 'PKS26111300002';

select oi.product_name, oi.variant_id, oi.product_id, oi.quantity, oi.unit_price
  from order_items oi
  join orders o on o.id = oi.order_id
 where o.order_no = 'PKS26111300002';

-- 2) 刪除（不還原庫存，理由見上方說明）
begin;

do $$
declare
  match_count integer;
begin
  select count(*) into match_count
    from orders
   where order_no = 'PKS26111300002'
     and source = 'shop_frontend'
     and status = 'cancelled'
     and payment_status = 'refunded';

  if match_count <> 1 then
    raise exception '安全檢查沒通過（符合條件的訂單數=%，預期剛好 1），整段中止，不會刪除任何資料。', match_count;
  end if;

  delete from order_items
   where order_id = (select id from orders where order_no = 'PKS26111300002');

  delete from orders
   where order_no = 'PKS26111300002';
end $$;

commit;

-- 3) 刪除後確認（預期 0 筆）
select count(*) as remaining_rows from orders where order_no = 'PKS26111300002';
