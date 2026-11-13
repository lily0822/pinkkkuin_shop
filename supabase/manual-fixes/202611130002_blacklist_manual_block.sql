-- 黑名單：支援後台「手動加入黑名單」（用手機號碼封鎖，名字只供辨認）
--
-- ⚠️ 只貼到 Staging 的 Supabase SQL Editor。Production 要等你說可以才貼。
-- 前提：202611130001_storefront_blacklist.sql 已經套用。
--
-- 做了什麼：storefront_blacklist_entries 多兩個欄位
--   manual_blocked  後台手動封鎖，true 就直接擋，不看計次門檻
--   display_name    後台記的名字，只給人看，不參與結帳比對
-- 可以重複執行，不會報錯；不會動到既有資料，也不影響 RLS／權限。

alter table public.storefront_blacklist_entries
  add column if not exists manual_blocked boolean not null default false,
  add column if not exists display_name text not null default '';

-- 驗證：應該看到兩個新欄位
select column_name, data_type, column_default
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'storefront_blacklist_entries'
   and column_name in ('manual_blocked', 'display_name')
 order by column_name;

-- 回復（出問題時才貼）：
-- alter table public.storefront_blacklist_entries drop column if exists manual_blocked, drop column if exists display_name;
