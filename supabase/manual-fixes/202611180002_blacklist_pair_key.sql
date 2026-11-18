-- 黑名單：支援後台「手動加入黑名單」同時填手機＋Email（視為同一人）
--
-- ⚠️ 只貼到 Staging 的 Supabase SQL Editor。Production 要等你說可以才貼。
-- 前提：202611130001_storefront_blacklist.sql、202611130002_blacklist_manual_block.sql
-- 已經套用。
--
-- 做了什麼：storefront_blacklist_entries 多一個欄位
--   pair_key  uuid，可留空。手動加入時如果同時填了手機跟 Email，兩筆
--             （identity_type='phone' 那筆跟 identity_type='account' 那筆）
--             會共用同一個 pair_key，後台列表據此合併顯示成一筆、手動解除
--             也會一起解除兩筆。只靠手機或只靠 Email 加入的，pair_key 留空，
--             跟現有資料完全不受影響（既有資料的 pair_key 預設 null）。
-- 只加欄位，沒有新建任何 SQL function，所以不適用 AGENTS.md 第12條
-- 「新函式要 revoke execute」的規則（這份完全沒有新函式）。
-- 可以重複執行，不會報錯；不會動到既有資料，也不影響 RLS／權限。

alter table public.storefront_blacklist_entries
  add column if not exists pair_key uuid;

create index if not exists storefront_blacklist_entries_pair_key_idx
  on public.storefront_blacklist_entries (pair_key)
  where pair_key is not null;

-- 驗證：應該看到新欄位
select column_name, data_type
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'storefront_blacklist_entries'
   and column_name = 'pair_key';

-- 回復（出問題時才貼）：
-- drop index if exists public.storefront_blacklist_entries_pair_key_idx;
-- alter table public.storefront_blacklist_entries drop column if exists pair_key;
