-- LINE 許願功能：客人端「許願池」+ 後台「許願清單」管理
--
-- 兩張全新、完全獨立的表（不跟社群訂單/匯款任何既有表共用任何欄位或
-- 外鍵），存取方式比照 storefront_blacklist_entries／
-- admin_push_subscriptions 的模式：純資料表，不開 RPC——所有寫入
-- （送願望/按我也要/取消我也要/刪除自己的願望）都一律經過 Next.js
-- 伺服器端用 service_role 執行，客人身分一律是伺服器端驗證簽章連結
-- token 解出來的 line_user_id，不是前端傳來的參數，不需要用
-- SECURITY DEFINER 函式去做權限收斂（client 從頭到尾都沒有直接連線
-- 資料庫的能力），所以這裡沒有任何 create function。

-- session_id：許願綁定的場次，沿用匯款紀錄同一張 community_livestream_
-- sessions（不是 stall_schedules/connection_schedules，上一輪已確認過
-- 那兩張表跟這套「場次」無關）。寫入時的判斷規則（見
-- src/lib/line/livestream-sessions.ts 的 resolveWishSession）：
--   有連線中的場次 → 歸到那一場。
--   連線已結束、下一場還沒開始的空檔期 → 歸到「下一場」（starts_at
--     還沒到、所有未開始場次裡 starts_at 最早的那一個——這張表沒有
--     獨立的狀態/排序欄位，狀態本來就是用 starts_at/ends_at 跟 now()
--     比較算出來的，不是存在資料庫裡，所以「下一場」用 starts_at 由
--     小到大排序取第一筆最自然，不需要額外欄位）。
--   兩者都沒有（連下一場都沒排）→ 使用者明確決定這時整個擋住許願
--     （顯示「目前沒有開放許願的連線」），不寫入任何願望，所以
--     session_id 實際上不會真的存成 null——欄位允許 null 純粹是
--     「刪場次時 on delete set null」這個情境需要，不是正常寫入路徑
--     會用到的狀態。
-- on delete set null（不是 cascade）：刪掉一個場次不應該連帶砍掉客人
-- 發過的願望內容，只是讓它變成沒有場次歸屬。
create table if not exists public.community_wishes (
  id uuid primary key default gen_random_uuid(),
  line_user_id text not null,
  session_id uuid references public.community_livestream_sessions (id) on delete set null,
  content text not null,
  image_url text,
  image_public_id text,
  status text not null default 'new' check (status in ('new', 'done')),
  hidden boolean not null default false,
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint community_wishes_content_length check (char_length(content) <= 200)
);

create index if not exists community_wishes_created_at_idx
  on public.community_wishes (created_at desc);
create index if not exists community_wishes_line_user_id_idx
  on public.community_wishes (line_user_id);
create index if not exists community_wishes_session_id_idx
  on public.community_wishes (session_id);

drop trigger if exists community_wishes_set_updated_at on public.community_wishes;
create trigger community_wishes_set_updated_at
before update on public.community_wishes
for each row execute function set_updated_at();

alter table public.community_wishes enable row level security;
revoke all on table public.community_wishes from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.community_wishes to service_role;
-- 不建立任何 policy：前台/會員都讀不到寫不到，只有 service_role
-- （Next.js 伺服器端 API）可以存取，跟 storefront_blacklist_entries 同
-- 一套作法。

create table if not exists public.community_wish_likes (
  wish_id uuid not null references public.community_wishes (id) on delete cascade,
  line_user_id text not null,
  created_at timestamptz not null default now(),
  primary key (wish_id, line_user_id)
);

create index if not exists community_wish_likes_wish_id_idx
  on public.community_wish_likes (wish_id);

alter table public.community_wish_likes enable row level security;
revoke all on table public.community_wish_likes from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.community_wish_likes to service_role;

-- 驗證（預期：兩張表 rls_enabled=true，anon/authenticated/public 全部
-- 查不到任何權限列，只有 service_role 有 SELECT/INSERT/UPDATE/DELETE）
select relname, relrowsecurity as rls_enabled
  from pg_class
 where relname in ('community_wishes', 'community_wish_likes');

select table_name, grantee, privilege_type
  from information_schema.role_table_grants
 where table_schema = 'public'
   and table_name in ('community_wishes', 'community_wish_likes')
 order by table_name, grantee, privilege_type;

-- 回復（出問題時才貼）：
-- drop table if exists public.community_wish_likes;
-- drop table if exists public.community_wishes;
