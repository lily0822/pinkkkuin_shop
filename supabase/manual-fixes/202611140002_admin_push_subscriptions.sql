-- 交辦單第二批 階段C：後台手機推播（PWA）用的訂閱資料表
--
-- ⚠️ 只貼到 Staging 的 Supabase SQL Editor。Production 不要貼。這支檔案不會被
-- 任何程式自動執行。
--
-- 這張表只存 Web Push 訂閱資訊（瀏覽器 PushManager.subscribe() 回傳的
-- endpoint/p256dh/auth），沒有任何個資欄位。不需要 SQL 函式、不需要
-- security definer——讀寫都是後台 API（src/app/api/backend/push/route.ts）
-- 用 service_role 直接存取，跟 schedule_settings/storefront_blacklist_entries
-- 同一套存取模式。

create table if not exists public.admin_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

alter table public.admin_push_subscriptions enable row level security;
revoke all on table public.admin_push_subscriptions from public, anon, authenticated;
-- 不建立任何 policy：前台/會員都讀不到寫不到，只有 service_role 可以存取。
grant select, insert, update, delete on table public.admin_push_subscriptions to service_role;

-- 驗證（預期：rls_enabled=true；anon 不行 select/insert/update/delete，
-- service_role 四個都行）
select relname, relrowsecurity as rls_enabled
  from pg_class
 where relname = 'admin_push_subscriptions';

select has_table_privilege('anon', 'public.admin_push_subscriptions', 'select') as anon_select,
       has_table_privilege('anon', 'public.admin_push_subscriptions', 'insert') as anon_insert,
       has_table_privilege('authenticated', 'public.admin_push_subscriptions', 'select') as authenticated_select,
       has_table_privilege('service_role', 'public.admin_push_subscriptions', 'select') as service_role_select,
       has_table_privilege('service_role', 'public.admin_push_subscriptions', 'insert') as service_role_insert,
       has_table_privilege('service_role', 'public.admin_push_subscriptions', 'update') as service_role_update,
       has_table_privilege('service_role', 'public.admin_push_subscriptions', 'delete') as service_role_delete;

-- 回復（出問題時才貼）：
-- drop table if exists public.admin_push_subscriptions;
