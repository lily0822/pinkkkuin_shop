-- 清理測試 delete_community_order（有保護版）時留下的 TEST 社群訂單。
--
-- 這支檔案只是要手動貼到 Supabase SQL Editor 執行的檔案，不會被任何
-- 程式自動套用、agent 也不會自己執行。套用前請先確認目前連的是
-- Staging 專案，不要貼到 Production。
--
-- 使用情境：你照報告裡的步驟，用後台「社群訂單匯入」功能匯入了一筆
-- notebook_name='TEST記事本'、nickname='TEST客人' 的測試訂單，用來測
-- 202611110004的「沒有歷史紀錄，可以刪除」情境。如果那筆訂單在測試
-- 當下就已經被 delete_community_order 成功刪掉了，這支檔案跑起來
-- 應該找不到任何東西可刪（下面的安全檢查筆數會是0，直接中止，不會
-- 誤刪別的資料）；只有在訂單還留著（例如測試中途中斷、或你想保留
-- 到驗收完才一次清）時才需要真的跑這支。
--
-- 執行方式：Supabase Dashboard -> SQL Editor，整段貼上執行。中間的
-- 刪除動作包在一個 transaction 裡，安全檢查沒通過會 raise exception、
-- 整個 transaction 中止，不會留下部分刪除的狀態。

-- 1) 環境檢查：先看清楚現在連的是哪個 database，確認是 Staging 再往下。
select current_database() as database_name, now() as checked_at;

-- 2) 刪除前先預覽：確認目前資料庫裡這筆訂單跟明細長什麼樣子。
select id, notebook_name, nickname, payment_status, arrival_status, created_at
  from community_orders
 where notebook_name = 'TEST記事本'
   and nickname = 'TEST客人';

select i.id, i.order_id, i.product_name, i.quantity, i.unit_price
  from community_order_items i
  join community_orders o on o.id = i.order_id
 where o.notebook_name = 'TEST記事本'
   and o.nickname = 'TEST客人';

-- 3) 正式刪除：先刪 community_order_items 再刪 community_orders，只動
-- notebook_name='TEST記事本' 且 nickname='TEST客人' 這一筆。
begin;

do $$
declare
  match_count integer;
begin
  select count(*) into match_count
    from community_orders
   where notebook_name = 'TEST記事本'
     and nickname = 'TEST客人'
     and nickname like 'TEST%';

  if match_count = 0 then
    raise exception '找不到符合條件的測試訂單（可能已經在測試時被刪掉了），中止，不執行任何刪除。';
  end if;

  if match_count <> 1 then
    raise exception '安全檢查沒通過（符合條件的訂單筆數是 %，預期剛好 1），中止刪除，請人工確認後再試。', match_count;
  end if;
end $$;

delete from community_order_items
 where order_id in (
   select id from community_orders
    where notebook_name = 'TEST記事本' and nickname = 'TEST客人'
 );

delete from community_orders
 where notebook_name = 'TEST記事本' and nickname = 'TEST客人';

commit;

-- 4) 刪除後再查一次，確認這筆訂單已經不存在（應該回傳 0）。
select count(*) as remaining_rows
  from community_orders
 where notebook_name = 'TEST記事本' and nickname = 'TEST客人';
