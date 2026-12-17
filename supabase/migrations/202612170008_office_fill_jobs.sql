-- AI 辦公室：📦 箱箱 填集運單的工作紀錄（辦公室畫面下方「工作框」的已完成／進行中）
--
-- 每按一次「確認送出」記一筆：訂單編號、包裹數、件數、成功／試填／跳過／找不到／失敗數、時間。
-- 只存這些數字和訂單編號；不存截圖、不存商品明細、不存單號、不存任何客人個資。
--
-- 存取方式比照 office_import_batches／office_warehouse_sessions：純資料表、不開 RPC、
-- 不建立任何 SQL 函式，只有 service_role（/api/ai-office/matcha/jobs）讀寫。
--
-- 辦公室接正式後台：Staging 和 Production 都要套用。

create table if not exists public.office_fill_jobs (
  id uuid primary key default gen_random_uuid(),
  -- 訂單編號（例如 CHIIKAWA-5004439、樂天注文番号）；讀不到時是空陣列
  order_nos text[] not null default '{}',
  -- 訂單來源（吉伊卡哇注文頁／樂天注文詳細頁／廠商條碼表／範本表格）
  source text not null default '',
  parcels integer not null default 0 check (parcels between 0 and 999),
  items integer not null default 0 check (items between 0 and 9999),
  -- true＝試填（不按 Ok，好購運不會存）
  try_only boolean not null default true,
  -- running 填寫中／stopped 使用者按停止停下來／waiting 等使用者輸入驗證碼／done 做完
  status text not null default 'running'
    check (status in ('running', 'stopped', 'waiting', 'done')),
  success integer not null default 0 check (success between 0 and 999),
  tried integer not null default 0 check (tried between 0 and 999),
  skipped integer not null default 0 check (skipped between 0 and 999),
  notfound integer not null default 0 check (notfound between 0 and 999),
  failed integer not null default 0 check (failed between 0 and 999),
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists office_fill_jobs_created_at_idx on public.office_fill_jobs (created_at desc);

-- set_updated_at() 是既有的觸發函式（202606180001），這裡只建立觸發器，
-- 沒有新增任何 SQL 函式。
drop trigger if exists office_fill_jobs_set_updated_at on public.office_fill_jobs;
create trigger office_fill_jobs_set_updated_at
before update on public.office_fill_jobs
for each row execute function set_updated_at();

alter table public.office_fill_jobs enable row level security;
revoke all on table public.office_fill_jobs from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.office_fill_jobs to service_role;
-- 不建立任何 policy：anon／authenticated 讀不到也寫不到，只有 service_role
-- （Next.js 伺服器端 API）可以存取。

-- 驗證（預期：rls_enabled=true；權限只有 service_role 的
-- SELECT/INSERT/UPDATE/DELETE）
select relname, relrowsecurity as rls_enabled
  from pg_class
 where relname = 'office_fill_jobs';

select grantee, privilege_type
  from information_schema.role_table_grants
 where table_schema = 'public' and table_name = 'office_fill_jobs'
 order by grantee, privilege_type;
