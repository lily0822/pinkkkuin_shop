-- 金流＋物流 交辦單第二批 階段 A：黑名單計次表 + ATM 逾期自動 +1
--
-- ⚠️ 只貼到 Staging 的 Supabase SQL Editor。這支檔案不會被任何程式自動執行。
-- Production 要等你說可以才貼。
--
-- 這支做了什麼：
--   1) 新表 storefront_blacklist_entries：黑名單計次（帳號／手機分開各一列），
--      已開 RLS、不開放 anon/authenticated 任何權限（前台判斷黑名單一律走
--      Next.js 伺服器端用 service_role 讀，後台管理也一律用 service_role）。
--   2) create or replace function expire_unpaid_orders()：
--      內容跟 202611120003_ecpay_payment.sql 裡的版本完全一樣，只多了一段：
--      訂單因 cancel_reason='atm_expired' 被自動取消時，把這張單的「帳號」
--      （訂單綁定的會員 email，從 auth.users 查；查不到就退回 orders.customer_email）
--      跟「手機」（orders.customer_phone，正規化：去空白/連字號，+886 轉 0 開頭）
--      各自 upsert 一列、atm_expired_count 各自 +1。「包裹未取」那欄
--      （pickup_failed_count）這次只建欄位，不會有任何程式寫入，要等階段 D
--      接上綠界物流退貨通知才會真正 +1。
--
-- 門檻設定（後台可調整）沿用 schedule_settings type-as-key 模式
-- （type='storefront-blacklist-thresholds'，預設 ATM逾期3次／包裹未取3次），
-- 前台判斷黑名單時用 Next.js 伺服器端讀這筆設定跟這張表做比對
-- （src/lib/blacklist.ts 的 isStorefrontCustomerBlacklisted()），不是用
-- SQL 函式比對，所以這支檔案不需要額外的「查詢」函式。
--
-- 執行方式：Supabase Dashboard -> SQL Editor，整段貼上執行即可
-- （create table if not exists / create or replace function 都可以重複執行，不會報錯）。

-- 1) 黑名單計次表 -------------------------------------------------------------
create table if not exists public.storefront_blacklist_entries (
  id uuid primary key default gen_random_uuid(),
  identity_type text not null check (identity_type in ('account', 'phone')),
  identity_value text not null,
  atm_expired_count integer not null default 0,
  pickup_failed_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (identity_type, identity_value)
);

create index if not exists storefront_blacklist_entries_identity_value_idx
  on public.storefront_blacklist_entries (identity_value);

alter table public.storefront_blacklist_entries enable row level security;
revoke all on table public.storefront_blacklist_entries from public, anon, authenticated;
-- 不建立任何 policy：前台/會員都讀不到、寫不到，只有 service_role（Next.js
-- 伺服器端 API 跟 pg_cron 排程函式）可以存取。
grant select, insert, update on table public.storefront_blacklist_entries to service_role;

-- 2) 逾期未付款自動取消並放回庫存（加上 ATM 逾期黑名單計次）--------------------
create or replace function public.expire_unpaid_orders()
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  o record;
  cancelled_count integer := 0;
  v_account text;
  v_phone text;
begin
  for o in
    select id, atm_virtual_account, payment_method, user_id, customer_email, customer_phone
      from orders
     where source = 'shop_frontend'
       and order_type = 'stock'
       and status = 'pending'
       and payment_status = 'pending'
       and payment_method in ('credit_card', 'atm')
       and coalesce(payment_expires_at + interval '60 minutes', created_at + interval '30 minutes') < now()
       and not exists (
         select 1 from ecpay_payment_attempts a
          where a.order_id = orders.id
            and a.status = 'created'
            and a.created_at > now() - interval '25 minutes'
       )
     for update skip locked
  loop
    -- 放回庫存：有規格的加回規格庫存，沒規格的加回商品庫存
    update product_variants v
       set stock_quantity = v.stock_quantity + oi.quantity,
           status = case when v.status = 'sold_out'::product_status and v.stock_quantity + oi.quantity > 0
                         then 'active'::product_status else v.status end
      from order_items oi
     where oi.order_id = o.id and oi.variant_id is not null and v.id = oi.variant_id;

    update products p
       set stock_quantity = p.stock_quantity + oi.quantity,
           status = case when p.status = 'sold_out'::product_status and p.stock_quantity + oi.quantity > 0
                         then 'active'::product_status else p.status end
      from order_items oi
     where oi.order_id = o.id and oi.variant_id is null and p.id = oi.product_id;

    update orders
       set status = 'cancelled',
           shipping_status = 'cancelled',
           payment_status = 'failed',
           cancelled_at = now(),
           cancel_reason = case when o.payment_method = 'atm' and o.atm_virtual_account is not null
                                then 'atm_expired' else 'payment_abandoned' end
     where id = o.id;

    -- ATM 逾期（真的拿到虛擬帳號、繳費期限到了才取消的那種，不含「中途放棄沒進
    -- 綠界頁面」那種 payment_abandoned）才計入黑名單，帳號跟手機各自累計一次。
    if o.payment_method = 'atm' and o.atm_virtual_account is not null then
      v_account := null;
      if o.user_id is not null then
        select lower(trim(email)) into v_account from auth.users where id = o.user_id;
      end if;
      if v_account is null or v_account = '' then
        v_account := lower(trim(coalesce(o.customer_email, '')));
      end if;
      if v_account is not null and v_account <> '' then
        insert into storefront_blacklist_entries (identity_type, identity_value, atm_expired_count)
        values ('account', v_account, 1)
        on conflict (identity_type, identity_value)
        do update set atm_expired_count = storefront_blacklist_entries.atm_expired_count + 1,
                      updated_at = now();
      end if;

      -- 手機正規化：去空白/連字號，+886 開頭轉 0 開頭，只留數字。
      v_phone := regexp_replace(coalesce(o.customer_phone, ''), '[\s-]', '', 'g');
      if v_phone like '+886%' then
        v_phone := '0' || substring(v_phone from 5);
      elsif v_phone like '886%' then
        v_phone := '0' || substring(v_phone from 4);
      end if;
      v_phone := regexp_replace(v_phone, '[^0-9]', '', 'g');
      if v_phone <> '' then
        insert into storefront_blacklist_entries (identity_type, identity_value, atm_expired_count)
        values ('phone', v_phone, 1)
        on conflict (identity_type, identity_value)
        do update set atm_expired_count = storefront_blacklist_entries.atm_expired_count + 1,
                      updated_at = now();
      end if;
    end if;

    cancelled_count := cancelled_count + 1;
  end loop;

  return cancelled_count;
end;
$$;

revoke execute on function public.expire_unpaid_orders() from public, anon, authenticated;
grant execute on function public.expire_unpaid_orders() to service_role;

-- 3) 驗證（預期：表 rls_enabled=true；函式 anon=false, authenticated=false, service_role=true）
select relname, relrowsecurity as rls_enabled
  from pg_class
 where relname = 'storefront_blacklist_entries';

select p.proname,
       has_function_privilege('anon', p.oid, 'execute') as anon,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
       has_function_privilege('service_role', p.oid, 'execute') as service_role
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname = 'expire_unpaid_orders';

-- 回復（出問題時才貼；會連同 202611120003 那版的 expire_unpaid_orders 一起退掉，
-- 等於整個逾期自動取消都不會動，請自行評估是否要這麼做）：
-- drop table if exists public.storefront_blacklist_entries;
