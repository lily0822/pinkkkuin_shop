-- 清理 Staging 測試訂單批次（PKS2026111200002/003/004/005、PKS26111200006/007）
--
-- ⚠️ 只貼到 Staging 的 Supabase SQL Editor。這支檔案不會被任何程式自動執行。
-- 不要貼到 Production。
--
-- 這 6 筆的實際狀態（2026-11-13 從 Staging 讀到）：
--   PKS2026111200002  已付款      花小兔／豹紋款 x1   庫存還佔著
--   PKS2026111200003  已付款      維尼楓葉／特殊款 x1 庫存還佔著
--   PKS2026111200004  已付款      花小兔／豹紋款 x1   庫存還佔著
--   PKS2026111200005  待付款(ATM) 花小兔／豹紋款 x1   庫存還佔著
--   PKS26111200006    已取消      維尼楓葉／預設款 x1 取消時庫存已還原
--   PKS26111200007    已取消      維尼楓葉／預設款 x1 取消時庫存已還原
--
-- 所以做法是：
--   1) 只對「不是已取消」的 4 筆（002～005）把庫存加回去；
--      已取消的 006、007 不重複加回（取消流程已經還原過）。
--   2) 再刪除全部 6 筆（ecpay_payment_attempts 會跟著 on delete cascade 一起刪）。
--
-- 安全檢查（在交易裡，不符合就整個中止、什麼都不動）：
--   * 這 6 個 order_no 必須剛好對到 6 筆，且都是 source='shop_frontend'。
--   * 其中 status<>'cancelled' 的必須剛好是 4 筆（002～005）。

-- 1) 環境檢查（確認是 Staging）
select current_database() as database_name, now() as checked_at;

-- 2) 刪除前預覽：訂單狀態
select order_no, status, payment_status, shipping_status, source, total, cancel_reason
  from orders
 where order_no = any(array[
   'PKS2026111200002', 'PKS2026111200003', 'PKS2026111200004',
   'PKS2026111200005', 'PKS26111200006', 'PKS26111200007'
 ])
 order by order_no;

-- 2b) 刪除前預覽：受影響款式目前的庫存
--     預期之後：花小兔／豹紋款 +3、維尼楓葉／特殊款 +1、維尼楓葉／預設款不變
select p.name as product_name, v.spec as variant_spec, v.stock_quantity
  from product_variants v
  join products p on p.id = v.product_id
 where (p.name = '花小兔' and v.spec = '豹紋款')
    or (p.name = '維尼楓葉' and v.spec in ('特殊款', '預設款'))
 order by p.name, v.spec;

-- 3) 還原庫存 + 刪除（同一個交易）
begin;

do $$
declare
  total_count integer;
  uncancelled_count integer;
begin
  select count(*),
         count(*) filter (where status <> 'cancelled')
    into total_count, uncancelled_count
    from orders
   where order_no = any(array[
     'PKS2026111200002', 'PKS2026111200003', 'PKS2026111200004',
     'PKS2026111200005', 'PKS26111200006', 'PKS26111200007'
   ])
     and source = 'shop_frontend';

  if total_count <> 6 or uncancelled_count <> 4 then
    raise exception '安全檢查沒通過（shop_frontend 訂單共 % 筆、其中未取消 % 筆，預期 6 筆與 4 筆），中止，請人工確認後再試。', total_count, uncancelled_count;
  end if;
end $$;

-- 只還原「未取消」訂單的庫存
update product_variants v
   set stock_quantity = v.stock_quantity + s.qty
  from (
    select oi.variant_id, sum(oi.quantity) as qty
      from order_items oi
      join orders o on o.id = oi.order_id
     where o.order_no = any(array[
             'PKS2026111200002', 'PKS2026111200003', 'PKS2026111200004',
             'PKS2026111200005', 'PKS26111200006', 'PKS26111200007'
           ])
       and o.status <> 'cancelled'
       and oi.variant_id is not null
     group by oi.variant_id
  ) s
 where v.id = s.variant_id;

update products p
   set stock_quantity = p.stock_quantity + s.qty
  from (
    select oi.product_id, sum(oi.quantity) as qty
      from order_items oi
      join orders o on o.id = oi.order_id
     where o.order_no = any(array[
             'PKS2026111200002', 'PKS2026111200003', 'PKS2026111200004',
             'PKS2026111200005', 'PKS26111200006', 'PKS26111200007'
           ])
       and o.status <> 'cancelled'
       and oi.variant_id is null
     group by oi.product_id
  ) s
 where p.id = s.product_id;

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

-- 5) 確認庫存（花小兔／豹紋款比刪除前多 3、維尼楓葉／特殊款多 1、預設款不變）
select p.name as product_name, v.spec as variant_spec, v.stock_quantity
  from product_variants v
  join products p on p.id = v.product_id
 where (p.name = '花小兔' and v.spec = '豹紋款')
    or (p.name = '維尼楓葉' and v.spec in ('特殊款', '預設款'))
 order by p.name, v.spec;
