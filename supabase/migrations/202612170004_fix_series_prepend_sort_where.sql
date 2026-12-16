-- ⚠️ 已套用 Staging／Production（2026-12-16 直接用 SQL 執行過），重跑無害。
--    這支檔案只是讓程式庫的紀錄跟資料庫一致。
--
-- 修正 202612170001 的 prepend_preorder_series_sort()：
-- 原本 trigger 裡的 UPDATE 沒寫 WHERE，Supabase（safeupdate）會擋下
-- 「沒有條件的 UPDATE」，導致新增預購系列（後台、AI 辦公室糯糯）整筆失敗。
-- 改成明確加上 where id <> new.id（這是 BEFORE INSERT trigger，新的那一列
-- 這時還不在表裡，結果跟原本一樣：其他系列全部往後一格，新系列排第 1）。
--
-- create or replace 只換函式內容，trigger 不用重建；沒有新增任何 SQL 函式，
-- 權限照舊：只給 service_role。

begin;

create or replace function public.prepend_preorder_series_sort()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  update public.product_series set sort_order = sort_order + 1 where id <> new.id;
  new.sort_order := 1;
  return new;
end;
$$;
revoke execute on function public.prepend_preorder_series_sort() from public, anon, authenticated;
grant execute on function public.prepend_preorder_series_sort() to service_role;

commit;

-- 驗證（預期：函式內容有 where id <> new.id）
select pg_get_functiondef('public.prepend_preorder_series_sort()'::regprocedure) like '%where id <> new.id%' as has_where;
