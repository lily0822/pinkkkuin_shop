-- 黑名單強化：手動加入的時間與備註原因
--
-- ⚠️ 只貼到 Staging 的 Supabase SQL Editor。Production 要等你說可以才貼。
-- 前提：202611130001_storefront_blacklist.sql、202611130002_blacklist_manual_block.sql、
-- 202611180002_blacklist_pair_key.sql 已經套用。
--
-- 做了什麼：storefront_blacklist_entries 多兩個欄位
--   blocked_at  timestamptz，可留空。手動加入黑名單那一刻的時間（後台手動
--               加入時寫入 now()；系統自動計次累計到門檻的列不會寫這欄，
--               後台顯示時改用 updated_at 當「達門檻那次更新的時間」）。
--   reason      text，可留空，限 100 字。後台手動加入時填的備註原因。
-- 只加欄位，沒有新建任何 SQL function，所以不適用 AGENTS.md 第12條
-- 「新函式要 revoke execute」的規則（這份完全沒有新函式）。
-- 既有資料這兩欄全部是 null，不影響既有的計次/比對邏輯
-- （isStorefrontCustomerBlacklisted 完全沒有讀這兩欄）。
-- 套用前：程式讀取會自動退回舊版查詢（不含這兩欄），不會壞掉；
-- 手動加入黑名單會明確提示「請先套用最新的資料庫更新」再請使用者重試，
-- 不會寫入失敗卻沒有任何說明。
-- 可以重複執行，不會報錯；不會動到既有資料，也不影響 RLS／權限。

alter table public.storefront_blacklist_entries
  add column if not exists blocked_at timestamptz,
  add column if not exists reason text;

alter table public.storefront_blacklist_entries
  drop constraint if exists storefront_blacklist_entries_reason_length;
alter table public.storefront_blacklist_entries
  add constraint storefront_blacklist_entries_reason_length check (reason is null or char_length(reason) <= 100);

-- 驗證：應該看到兩個新欄位
select column_name, data_type
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'storefront_blacklist_entries'
   and column_name in ('blocked_at', 'reason')
 order by column_name;

-- 回復（出問題時才貼）：
-- alter table public.storefront_blacklist_entries drop constraint if exists storefront_blacklist_entries_reason_length;
-- alter table public.storefront_blacklist_entries drop column if exists blocked_at, drop column if exists reason;
