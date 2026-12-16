-- AI 辦公室：📦 箱箱 登入集運倉（好購運）的登入狀態
--
-- 第 1 步只做登入測試：雲端無頭瀏覽器打開好購運登入頁 → 截驗證碼給使用者看
-- → 使用者輸入驗證碼 → 登入 → 保存登入狀態，下次直接沿用。
--
-- 登入狀態（瀏覽器的 cookie＋localStorage，含好購運發的登入權杖）跟密碼一樣
-- 敏感：一律在 Next.js 伺服器端用 AES-256-GCM 加密後才寫進來，金鑰放在
-- 環境變數 OFFICE_SESSION_ENCRYPTION_KEY，資料庫裡只看得到密文。帳號密碼
-- 本身不存在這裡（只放伺服器環境變數）。
--
-- 存取方式比照 office_import_batches：純資料表、不開 RPC、不建立任何 SQL
-- 函式，只有 service_role（/api/ai-office/matcha）讀寫。
--
-- 只套用到 Staging（AI 辦公室只接測試站）。

create table if not exists public.office_warehouse_sessions (
  -- 一個集運倉一列；目前只有好購運
  id text primary key check (id in ('howgowin')),
  -- none 沒登入／captcha 等使用者輸入驗證碼／active 已登入／expired 登入失效
  status text not null default 'none'
    check (status in ('none', 'captcha', 'active', 'expired')),
  -- 等驗證碼時的瀏覽器狀態（加密），驗證碼要跟這個連線配對
  pending_state text,
  pending_expires_at timestamptz,
  -- 登入成功後的瀏覽器狀態（加密）
  session_state text,
  -- 好購運登入權杖上寫的到期時間（只存時間，不存權杖）
  token_expires_at timestamptz,
  logged_in_at timestamptz,
  last_checked_at timestamptz,
  last_valid_at timestamptz,
  expired_at timestamptz,
  -- 失效推播只發一次
  expiry_notified_at timestamptz,
  last_error text,
  -- 最近一次開瀏覽器、登入花的時間（毫秒），評估免費方案用
  last_timings jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- set_updated_at() 是既有的觸發函式（202606180001），這裡只建立觸發器，
-- 沒有新增任何 SQL 函式。
drop trigger if exists office_warehouse_sessions_set_updated_at on public.office_warehouse_sessions;
create trigger office_warehouse_sessions_set_updated_at
before update on public.office_warehouse_sessions
for each row execute function set_updated_at();

alter table public.office_warehouse_sessions enable row level security;
revoke all on table public.office_warehouse_sessions from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.office_warehouse_sessions to service_role;
-- 不建立任何 policy：anon／authenticated 讀不到也寫不到，只有 service_role
-- （Next.js 伺服器端 API）可以存取。

-- 驗證（預期：rls_enabled=true；權限只有 service_role 的
-- SELECT/INSERT/UPDATE/DELETE）
select relname, relrowsecurity as rls_enabled
  from pg_class
 where relname = 'office_warehouse_sessions';

select grantee, privilege_type
  from information_schema.role_table_grants
 where table_schema = 'public' and table_name = 'office_warehouse_sessions'
 order by grantee, privilege_type;
