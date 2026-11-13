-- 訂單編號日期改用台北時間（修正 UTC 跨日問題）
--
-- ⚠️ 先貼到 Staging 的 Supabase SQL Editor 測試。Production 要等你說可以才貼。
-- 這支檔案不會被任何程式自動執行。
--
-- 問題：next_storefront_order_no 目前用 current_date，Postgres 的
-- current_date 是 session 時區（Supabase 預設是 UTC）的今天日期。
-- 台北時間（UTC+8）00:00~08:00 這段，UTC 還停在前一天，所以這段時間
-- 下的單，編號日期會變成「昨天」。
--
-- 修法：把 current_date 換成「用 Asia/Taipei 時區算出來的今天日期」
-- （now() at time zone 'Asia/Taipei'，取出的是 timestamp，再轉成
-- date），編號格式維持兩位數年份（202611120004_order_no_short_year.sql
-- 那輪定下的 PKS26111200006 格式），這支只改日期的時區來源，不改格式
-- 本身。
--
-- 只影響「之後新產生」的編號：
--   * daily_order_counters 這張流水號計數表是用 (order_date, order_type)
--     當 key，改成台北日期之後，新產生的編號會用台北日期去對應/建立
--     計數列；今天這一個 Postgres 日界線附近如果剛好已經有用舊
--     （UTC）日期開出來的計數列，不會去動它、也不會合併，兩者是獨立
--     的計數起點，純粹是接下來的流水號改成用台北日期分組
--   * 已經存在的舊訂單編號完全不動
--
-- create or replace 會保留原本的權限設定，下面仍重新宣告一次權限，
-- 確保不會因為重建函式而放寬（AGENTS.md 規則 12：新/改函式要明確
-- revoke from public, anon, authenticated，只 grant 給真正需要的角色）。

create or replace function public.next_storefront_order_no(p_order_type text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  normalized_type text := lower(trim(coalesce(p_order_type, '')));
  prefix text;
  next_value integer;
  taipei_date date := (now() at time zone 'Asia/Taipei')::date;
begin
  if normalized_type not in ('stock', 'preorder') then
    raise exception 'Unsupported order type.' using errcode = 'P0001';
  end if;

  prefix := case normalized_type
    when 'stock' then 'PKS'
    when 'preorder' then 'PKP'
  end;

  insert into daily_order_counters (order_date, order_type, current_value)
  values (taipei_date, normalized_type, 1)
  on conflict (order_date, order_type)
  do update
    set current_value = daily_order_counters.current_value + 1,
        updated_at = now()
  returning current_value into next_value;

  return prefix || to_char(taipei_date, 'YYMMDD') || lpad(next_value::text, 5, '0');
end;
$$;

revoke execute on function public.next_storefront_order_no(text) from public, anon, authenticated;
grant execute on function public.next_storefront_order_no(text) to service_role;

-- 驗證權限（預期：anon=false, authenticated=false, service_role=true）
select
  has_function_privilege('anon', 'public.next_storefront_order_no(text)', 'execute') as anon,
  has_function_privilege('authenticated', 'public.next_storefront_order_no(text)', 'execute') as authenticated,
  has_function_privilege('service_role', 'public.next_storefront_order_no(text)', 'execute') as service_role;

-- 驗證時區換算是否正確（比對台北當地日期跟資料庫算出來的日期一致）
select
  now() as db_now_utc,
  now() at time zone 'Asia/Taipei' as taipei_local_timestamp,
  (now() at time zone 'Asia/Taipei')::date as taipei_date,
  current_date as session_current_date;

-- 回復（出問題時才貼）：把 taipei_date 的算法改回 current_date 後重新
-- 執行本函式即可（等同回到 202611120004_order_no_short_year.sql 的版本）。
