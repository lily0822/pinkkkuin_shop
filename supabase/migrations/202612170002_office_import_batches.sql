-- AI 辦公室：莓莓（採集）→ 糯糯（上架）之間的「批次單」
--
-- 一張批次單＝莓莓一次採集的一批網址＋抓到的商品資料（JSON）。存在資料庫，
-- 重新整理頁面、換電腦都看得到批次單和進度。
--
-- 存取方式比照 community_wishes／admin_push_subscriptions：純資料表、不開
-- RPC、不建立任何 SQL 函式——所有讀寫都經過 Next.js 伺服器端
-- （/api/ai-office/batches）用 service_role 執行，前端從頭到尾不會直接連線
-- 資料庫。圖片只存來源網址（https），不存 Base64；真正上傳到 Cloudinary
-- 是糯糯「確認上架」之後才做，存回 products/product_images。
--
-- 只套用到 Staging（AI 辦公室只接測試站）。

create table if not exists public.office_import_batches (
  id uuid primary key default gen_random_uuid(),
  -- 畫面上顯示的批次編號（#12），只增不減。
  batch_no bigint generated always as identity,
  -- collecting 採集中／ready 待上架／publishing 上架中／done 已完成／failed 失敗
  status text not null default 'collecting'
    check (status in ('collecting', 'ready', 'publishing', 'done', 'failed')),
  -- 使用者貼的原始網址（陣列）
  source_urls jsonb not null default '[]'::jsonb,
  -- 每個網址的採集進度：[{url, status, reason, count}]
  sources jsonb not null default '[]'::jsonb,
  -- 抓到的商品資料：[{id, sourceKey, sourceUrl, originalName, name, jpy, twd, images[], description, ...}]
  products jsonb not null default '[]'::jsonb,
  -- 糯糯上架時確認過的表單內容＋每筆寫入結果
  publish jsonb,
  -- stock／preorder，糯糯打開批次單時選
  product_type text check (product_type is null or product_type in ('stock', 'preorder')),
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint office_import_batches_batch_no_key unique (batch_no),
  constraint office_import_batches_source_urls_array check (jsonb_typeof(source_urls) = 'array'),
  constraint office_import_batches_sources_array check (jsonb_typeof(sources) = 'array'),
  constraint office_import_batches_products_array check (jsonb_typeof(products) = 'array')
);

create index if not exists office_import_batches_created_at_idx
  on public.office_import_batches (created_at desc);
create index if not exists office_import_batches_status_idx
  on public.office_import_batches (status);

-- set_updated_at() 是既有的觸發函式（202606180001），這裡只建立觸發器，
-- 沒有新增任何 SQL 函式。
drop trigger if exists office_import_batches_set_updated_at on public.office_import_batches;
create trigger office_import_batches_set_updated_at
before update on public.office_import_batches
for each row execute function set_updated_at();

alter table public.office_import_batches enable row level security;
revoke all on table public.office_import_batches from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.office_import_batches to service_role;
-- identity 欄位背後的 sequence 也只給 service_role。
do $$
declare
  seq text := pg_get_serial_sequence('public.office_import_batches', 'batch_no');
begin
  if seq is not null then
    execute format('revoke all on sequence %s from public, anon, authenticated', seq);
    execute format('grant usage, select on sequence %s to service_role', seq);
  end if;
end $$;
-- 不建立任何 policy：anon／authenticated 讀不到也寫不到，只有 service_role
-- （Next.js 伺服器端 API）可以存取。

-- 驗證（預期：rls_enabled=true；權限只有 service_role 的
-- SELECT/INSERT/UPDATE/DELETE，anon/authenticated/PUBLIC 查不到任何列）
select relname, relrowsecurity as rls_enabled
  from pg_class
 where relname = 'office_import_batches';

select grantee, privilege_type
  from information_schema.role_table_grants
 where table_schema = 'public' and table_name = 'office_import_batches'
 order by grantee, privilege_type;
