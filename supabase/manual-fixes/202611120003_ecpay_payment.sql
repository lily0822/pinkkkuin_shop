-- 階段 3：綠界付款（信用卡 / ATM 虛擬帳號）資料庫部分
--
-- ⚠️ 只貼到 Staging 的 Supabase SQL Editor。這支檔案不會被任何程式自動執行。
-- Production 要等你說可以才貼，而且要跟 202611110001（階段 1、2 的建單 SQL）、
-- 202611120001（下單只能走伺服器）一起、照順序處理。
--
-- 這支做了什麼：
--   1) orders 新增付款欄位：付款期限、付款時間、綠界交易編號、付款方式明細、
--      ATM 銀行代碼/虛擬帳號、取消原因、付款異常標記
--   2) 新表 ecpay_payment_attempts：每次送去綠界付款都記一筆（綠界要求
--      MerchantTradeNo 不能重複，重新付款要換新編號），已啟用 RLS、不開放任何前台權限
--   3) 5 個函式（全部只給 service_role 執行，前台/會員都不能呼叫）：
--      - link_storefront_orders_to_user  下單後把訂單綁到登入會員（修正：下單改走伺服器後
--                                         service_role 無法直接更新 orders）
--      - ecpay_register_attempt     建立一次付款嘗試，回傳要送綠界的資料
--      - ecpay_apply_payment        處理綠界付款結果通知（可重複送、不會重複處理）
--      - ecpay_store_payment_info   記下 ATM 虛擬帳號
--      - expire_unpaid_orders       逾期未付款自動取消並放回庫存
--   4) （選用）用 pg_cron 每 5 分鐘自動執行 expire_unpaid_orders
--
-- 逾期規則（庫存保留時間）：
--   * 信用卡：下單後 30 分鐘沒付款 → 取消
--   * ATM：還沒拿到虛擬帳號（沒跳到綠界或中途關掉）→ 30 分鐘後取消
--   * ATM：已拿到虛擬帳號 → 下單日起第 2 天 23:59 + 60 分鐘緩衝 → 取消
--   * 客人正在綠界付款頁（25 分鐘內剛送出付款）的單，不會被取消
--
-- 已經付款後才被取消的單（極少見的時間差）：訂單保持「已取消」，payment_anomaly 標成
-- 'paid_after_cancel'，需要你手動退款處理，不會被默默吞掉。

-- 1) orders 新欄位 ----------------------------------------------------------
alter table public.orders
  add column if not exists payment_expires_at timestamptz,
  add column if not exists paid_at timestamptz,
  add column if not exists ecpay_trade_no text,
  add column if not exists ecpay_payment_type text,
  add column if not exists atm_bank_code text,
  add column if not exists atm_virtual_account text,
  add column if not exists cancel_reason text,
  add column if not exists payment_anomaly text;

-- 2) 付款嘗試紀錄 -----------------------------------------------------------
create table if not exists public.ecpay_payment_attempts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  attempt_no integer not null,
  merchant_trade_no text not null unique,
  payment_method text not null,
  amount integer not null,
  status text not null default 'created' check (status in ('created', 'paid', 'failed')),
  ecpay_trade_no text,
  rtn_code integer,
  rtn_msg text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, attempt_no)
);

create index if not exists ecpay_payment_attempts_order_idx
  on public.ecpay_payment_attempts(order_id, created_at desc);

alter table public.ecpay_payment_attempts enable row level security;
revoke all on table public.ecpay_payment_attempts from anon, authenticated;
-- 不建立任何 policy：前台與會員都讀不到、寫不到。
-- service_role 只給 select（伺服器用來查「付款通知對應哪張訂單」）；寫入一律走下面的 security definer 函式。
grant select on table public.ecpay_payment_attempts to service_role;

-- 3) 建立一次付款嘗試 -------------------------------------------------------
create or replace function public.ecpay_register_attempt(p_order_no text, p_group_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  o orders%rowtype;
  next_attempt integer;
  trade_no text;
  item_name text;
  deadline timestamptz;
begin
  select * into o
    from orders
   where order_no = p_order_no and checkout_group_id = p_group_id
   for update;

  if not found then
    raise exception '找不到這筆訂單。' using errcode = 'P0001';
  end if;
  if o.source <> 'shop_frontend' or o.order_type <> 'stock' then
    raise exception '這筆訂單不能使用線上付款。' using errcode = 'P0001';
  end if;
  if o.payment_method not in ('credit_card', 'atm') then
    raise exception '這筆訂單的付款方式不是信用卡或 ATM。' using errcode = 'P0001';
  end if;
  if o.status <> 'pending' or o.payment_status <> 'pending' then
    raise exception '這筆訂單目前無法付款（可能已付款或已取消）。' using errcode = 'P0001';
  end if;
  if o.payment_method = 'atm' and o.atm_virtual_account is not null then
    raise exception '這筆訂單已經取得 ATM 虛擬帳號，請依訂單頁的帳號轉帳。' using errcode = 'P0001';
  end if;

  deadline := coalesce(o.payment_expires_at + interval '60 minutes', o.created_at + interval '30 minutes');
  if deadline < now() then
    raise exception '這筆訂單已逾時，請重新下單。' using errcode = 'P0001';
  end if;

  select coalesce(max(attempt_no), 0) + 1 into next_attempt
    from ecpay_payment_attempts where order_id = o.id;
  trade_no := o.order_no || next_attempt::text;
  if length(trade_no) > 20 then
    raise exception '付款編號產生失敗，請聯繫客服。' using errcode = 'P0001';
  end if;

  insert into ecpay_payment_attempts (order_id, attempt_no, merchant_trade_no, payment_method, amount)
  values (o.id, next_attempt, trade_no, o.payment_method, round(o.total)::integer);

  select left(string_agg(oi.product_name || ' x' || oi.quantity::text, '#' order by oi.created_at), 200)
    into item_name
    from order_items oi where oi.order_id = o.id;

  return jsonb_build_object(
    'merchantTradeNo', trade_no,
    'orderNo', o.order_no,
    'amount', round(o.total)::integer,
    'paymentMethod', o.payment_method,
    'itemName', coalesce(item_name, '小企鵝選物商品'),
    'createdAt', o.created_at
  );
end;
$$;

-- 4) 處理付款結果通知（冪等：同一筆通知重送不會重複處理）---------------------
create or replace function public.ecpay_apply_payment(
  p_merchant_trade_no text,
  p_rtn_code integer,
  p_rtn_msg text,
  p_trade_no text,
  p_amount integer,
  p_payment_type text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  a ecpay_payment_attempts%rowtype;
  o orders%rowtype;
begin
  select * into a from ecpay_payment_attempts where merchant_trade_no = p_merchant_trade_no for update;
  if not found then
    return jsonb_build_object('result', 'unknown_trade_no');
  end if;

  select * into o from orders where id = a.order_id for update;

  if p_amount is distinct from round(o.total)::integer then
    update orders set payment_anomaly = 'amount_mismatch' where id = o.id and payment_anomaly is null;
    return jsonb_build_object('result', 'amount_mismatch', 'orderNo', o.order_no);
  end if;

  if p_rtn_code = 1 then
    if o.payment_status = 'paid' then
      return jsonb_build_object('result', 'already_paid', 'orderNo', o.order_no);
    end if;

    update ecpay_payment_attempts
       set status = 'paid', ecpay_trade_no = p_trade_no, rtn_code = p_rtn_code,
           rtn_msg = left(p_rtn_msg, 200), updated_at = now()
     where id = a.id;

    if o.status = 'cancelled' then
      -- 款項已入帳但訂單先被逾期取消：保留「已取消」，標記異常讓人工處理（退款）
      update orders
         set payment_status = 'paid', paid_at = now(), ecpay_trade_no = p_trade_no,
             ecpay_payment_type = p_payment_type, payment_anomaly = 'paid_after_cancel'
       where id = o.id;
      return jsonb_build_object('result', 'paid_after_cancel', 'orderNo', o.order_no);
    end if;

    update orders
       set payment_status = 'paid', paid_at = now(), ecpay_trade_no = p_trade_no,
           ecpay_payment_type = p_payment_type, payment_transaction_id = p_trade_no
     where id = o.id;
    return jsonb_build_object('result', 'paid', 'orderNo', o.order_no);
  end if;

  update ecpay_payment_attempts
     set status = 'failed', ecpay_trade_no = p_trade_no, rtn_code = p_rtn_code,
         rtn_msg = left(p_rtn_msg, 200), updated_at = now()
   where id = a.id and status <> 'paid';
  return jsonb_build_object('result', 'failed', 'orderNo', o.order_no);
end;
$$;

-- 5) 記下 ATM 虛擬帳號 ------------------------------------------------------
create or replace function public.ecpay_store_payment_info(
  p_merchant_trade_no text,
  p_bank_code text,
  p_account text,
  p_expire_date text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  a ecpay_payment_attempts%rowtype;
  o orders%rowtype;
  first_time boolean;
  expires timestamptz;
begin
  select * into a from ecpay_payment_attempts where merchant_trade_no = p_merchant_trade_no for update;
  if not found then
    return jsonb_build_object('result', 'unknown_trade_no');
  end if;
  select * into o from orders where id = a.order_id for update;

  first_time := o.atm_virtual_account is null;

  begin
    -- 綠界回的 ExpireDate 是 yyyy/MM/dd（那天 23:59 截止），換成隔天 00:00（台北時間）
    expires := ((to_date(left(p_expire_date, 10), 'YYYY/MM/DD') + 1)::timestamp) at time zone 'Asia/Taipei';
  exception when others then
    expires := ((((o.created_at at time zone 'Asia/Taipei')::date) + 3)::timestamp) at time zone 'Asia/Taipei';
  end;

  update orders
     set atm_bank_code = nullif(trim(p_bank_code), ''),
         atm_virtual_account = nullif(trim(p_account), ''),
         payment_expires_at = expires
   where id = o.id;

  return jsonb_build_object('result', 'stored', 'firstTime', first_time, 'orderNo', o.order_no);
end;
$$;

-- 6) 逾期未付款自動取消並放回庫存 --------------------------------------------
create or replace function public.expire_unpaid_orders()
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  o record;
  cancelled_count integer := 0;
begin
  for o in
    select id, atm_virtual_account, payment_method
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

    cancelled_count := cancelled_count + 1;
  end loop;

  return cancelled_count;
end;
$$;

-- 6b) 下單後把訂單綁到登入會員 -------------------------------------------------
-- 下單改走伺服器（service_role）後，orders 的 trigger 抓不到 auth.uid()，會員訂單
-- 會變成沒有 user_id、在「我的訂單」看不到。service_role 對 orders 只有 select 權限，
-- 所以用這支 security definer 函式（只給 service_role）補寫 user_id，只動 user_id 還是空的訂單。
create or replace function public.link_storefront_orders_to_user(p_order_nos text[], p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  linked integer;
begin
  update orders
     set user_id = p_user_id
   where order_no = any(p_order_nos)
     and user_id is null
     and source = 'shop_frontend';
  get diagnostics linked = row_count;
  return linked;
end;
$$;

-- 7) 權限：全部只給 service_role（規則：revoke 要連 anon / authenticated 一起收回）
revoke execute on function public.ecpay_register_attempt(text, uuid) from public, anon, authenticated;
revoke execute on function public.ecpay_apply_payment(text, integer, text, text, integer, text) from public, anon, authenticated;
revoke execute on function public.ecpay_store_payment_info(text, text, text, text) from public, anon, authenticated;
revoke execute on function public.expire_unpaid_orders() from public, anon, authenticated;
revoke execute on function public.link_storefront_orders_to_user(text[], uuid) from public, anon, authenticated;
grant execute on function public.link_storefront_orders_to_user(text[], uuid) to service_role;

grant execute on function public.ecpay_register_attempt(text, uuid) to service_role;
grant execute on function public.ecpay_apply_payment(text, integer, text, text, integer, text) to service_role;
grant execute on function public.ecpay_store_payment_info(text, text, text, text) to service_role;
grant execute on function public.expire_unpaid_orders() to service_role;

-- 8) 驗證（預期：4 個函式 anon=false, authenticated=false, service_role=true；表 rls=true）
select p.proname,
       has_function_privilege('anon', p.oid, 'execute') as anon,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
       has_function_privilege('service_role', p.oid, 'execute') as service_role
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('ecpay_register_attempt', 'ecpay_apply_payment', 'ecpay_store_payment_info', 'expire_unpaid_orders', 'link_storefront_orders_to_user')
 order by p.proname;

select relname, relrowsecurity as rls_enabled
  from pg_class
 where relname = 'ecpay_payment_attempts';

-- 9) （選用）每 5 分鐘自動執行逾期取消 -----------------------------------------
-- 需要 Supabase 的 pg_cron 擴充。如果下面這段報錯，到 Dashboard -> Database ->
-- Extensions 把 pg_cron 開起來再重貼這一段即可；沒開之前，逾期單不會自動取消。
create extension if not exists pg_cron;

select cron.schedule(
  'expire-unpaid-orders',
  '*/5 * * * *',
  $cron$select public.expire_unpaid_orders();$cron$
);

-- 回復（出問題時才貼）：
-- select cron.unschedule('expire-unpaid-orders');
-- drop function if exists public.link_storefront_orders_to_user(text[], uuid);
-- drop function if exists public.expire_unpaid_orders();
-- drop function if exists public.ecpay_store_payment_info(text, text, text, text);
-- drop function if exists public.ecpay_apply_payment(text, integer, text, text, integer, text);
-- drop function if exists public.ecpay_register_attempt(text, uuid);
-- drop table if exists public.ecpay_payment_attempts;
