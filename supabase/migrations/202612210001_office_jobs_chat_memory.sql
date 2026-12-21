-- AI 辦公室 第二輪：工作改在伺服器跑（office_jobs）、聊天紀錄存資料庫（office_chat_messages）、
-- 企鵝記憶（office_memories）。
--
-- 都是純資料表：RLS 開、不建任何 policy、只有 service_role（辦公室的 Next.js 伺服器端）可以讀寫。
-- 沒有新增任何 SQL 函式（updated_at 觸發器用既有的 set_updated_at()），所以不需要 revoke execute。
-- 辦公室接正式後台：Staging 和 Production 都要套用。
-- 隱私：聊天紀錄不存客人電話／地址／Email；長訂單原文只存一行摘要（由程式在寫入前處理）；
--       填集運單的結果只存包裹單號、狀態、原因，不存截圖。

-- 1. 工作（莓莓採集、糯糯上架、箱箱填集運單）
create table if not exists public.office_jobs (
  id uuid primary key default gen_random_uuid(),
  station text not null check (station in ('strawberry', 'glasses', 'matcha')),
  kind text not null check (kind in ('collect', 'publish', 'fill')),
  -- 給人看的事項名稱，例如「採集 もぐもぐ new2026-12-21（70 件）」「上架 批次 #23（12 件）」
  title text not null default '',
  -- queued 排隊／running 進行中／waiting 等驗證碼／done 完成／stopped 使用者停止／failed 失敗
  status text not null default 'queued'
    check (status in ('queued', 'running', 'waiting', 'done', 'stopped', 'failed')),
  -- 採集、上架用：對應的批次單
  batch_id uuid,
  -- 工作內容（fill：包裹清單與是否試填；collect／publish 不需要）
  payload jsonb not null default '{}'::jsonb,
  -- {"done":3,"total":12,"label":"上架中 3／12：…"}
  progress jsonb not null default '{}'::jsonb,
  -- 完成後的摘要與明細（fill：每個包裹的 成功／試填／跳過／找不到／失敗＋原因，不含截圖）
  result jsonb not null default '{}'::jsonb,
  error text not null default '',
  -- 使用者按了停止：伺服器做完手上那一件就停
  stop_requested boolean not null default false,
  -- 鎖：同一件工作同一時間只有一段在做；超過這個時間沒更新就當作中斷，可以接手
  lock_until timestamptz,
  -- 排隊順序（「停掉舊的先做新的」會把新的排到最前面）
  queued_at timestamptz not null default now(),
  -- 歷史紀錄搜尋用：訂單號、批次號碼、網址
  search_text text not null default '',
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists office_jobs_station_created_idx on public.office_jobs (station, created_at desc);
create index if not exists office_jobs_status_idx on public.office_jobs (status) where status in ('queued', 'running', 'waiting');

drop trigger if exists office_jobs_set_updated_at on public.office_jobs;
create trigger office_jobs_set_updated_at before update on public.office_jobs
for each row execute function set_updated_at();

-- 2. 聊天紀錄（三隻企鵝各自一條）
create table if not exists public.office_chat_messages (
  id bigint generated always as identity primary key,
  -- 畫面自己產生的訊息編號：重送、更新同一則（按過確認、點過選項）都靠它，不會重複
  cid text not null,
  station text not null check (station in ('strawberry', 'glasses', 'matcha')),
  role text not null check (role in ('user', 'assistant')),
  text text not null default '' check (char_length(text) <= 12000),
  -- 卡片類訊息（確認卡、選項按鈕、批次單通知…）的資料與狀態
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create unique index if not exists office_chat_messages_cid_idx on public.office_chat_messages (cid);
create index if not exists office_chat_messages_station_idx on public.office_chat_messages (station, id desc);

-- 3. 記憶：scope 是哪隻企鵝自己的，shared 是三隻共用
create table if not exists public.office_memories (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('strawberry', 'glasses', 'matcha', 'shared')),
  text text not null check (char_length(text) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists office_memories_scope_idx on public.office_memories (scope, created_at);

do $$
declare t text;
begin
  foreach t in array array['office_jobs', 'office_chat_messages', 'office_memories'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated, service_role', t);
    execute format('grant select, insert, update, delete on table public.%I to service_role', t);
  end loop;
end $$;

-- 驗證（預期：三張表 rls_enabled=true；權限只有 service_role 的 SELECT/INSERT/UPDATE/DELETE）
select relname, relrowsecurity as rls_enabled
  from pg_class
 where relname in ('office_jobs', 'office_chat_messages', 'office_memories')
 order by relname;

select table_name, grantee, privilege_type
  from information_schema.role_table_grants
 where table_schema = 'public' and table_name in ('office_jobs', 'office_chat_messages', 'office_memories')
 order by table_name, grantee, privilege_type;
