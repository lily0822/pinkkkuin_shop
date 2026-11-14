-- 清理 Staging 退款流程驗收用的測試訂單（3 筆）
--
-- ⚠️ 只貼到 Staging 的 Supabase SQL Editor。Production 不要貼。
--
--   PKS26111400001    2026-11-14 驗收「待退款／已退款」畫面的測試單（已取消、已退款）
--   PKS2026082600009  8 月測試單（備註 TEST B paid cancel，已取消、已付款）
--   PKS2026083100003  8 月測試單（備註 D2 email e2e，已取消、已付款）
--
-- 三筆都已經是「已取消」，取消時庫存已經還原過（PKS26111400001 的維尼楓葉／預設款
-- 庫存已確認回到 2），所以這支只刪 order_items、orders，不會再加回庫存，
-- 否則會多加一次。ecpay_payment_attempts 會跟著 on delete cascade 一起刪。
--
-- 安全檢查：這 3 個訂單編號必須剛好對到 3 筆，都是 shop_frontend、都是 cancelled，
-- 不符合就整個中止，什麼都不會刪。

-- 1) 刪除前預覽
select order_no, status, payment_status, source, total, notes
  from orders
 where order_no = any(array['PKS26111400001', 'PKS2026082600009', 'PKS2026083100003'])
 order by order_no;

-- 2) 刪除（同一個交易）
begin;

do $$
declare
  match_count integer;
begin
  select count(*) into match_count
    from orders
   where order_no = any(array['PKS26111400001', 'PKS2026082600009', 'PKS2026083100003'])
     and source = 'shop_frontend'
     and status = 'cancelled';

  if match_count <> 3 then
    raise exception '安全檢查沒通過（符合條件的訂單數=%，預期剛好 3），整段中止，不會刪除任何資料。', match_count;
  end if;

  delete from order_items
   where order_id in (
     select id from orders
      where order_no = any(array['PKS26111400001', 'PKS2026082600009', 'PKS2026083100003'])
   );

  delete from orders
   where order_no = any(array['PKS26111400001', 'PKS2026082600009', 'PKS2026083100003']);
end $$;

commit;

-- 3) 刪除後確認（預期 0 筆）
select count(*) as remaining_rows
  from orders
 where order_no = any(array['PKS26111400001', 'PKS2026082600009', 'PKS2026083100003']);
