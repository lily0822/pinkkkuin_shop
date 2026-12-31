-- 正式站用：由老闆娘自己在正式站 Supabase 的 SQL Editor 貼上執行。
-- 內容跟 supabase/migrations/202612310001_dashboard_status_entered_at.sql 相同，可以重複執行。
-- 還沒套用前數據總覽照樣能用，等待時間會先用最後更新時間代替。

-- 後台「數據總覽 → 待處理事項」要顯示「等了幾天」：等待時間從「進入這個
-- 待辦狀態」開始算，但原本只有 updated_at（改備註、改名字也會動），沒有
-- 「什麼時候變成這個狀態」。這支 migration 幫各個待辦狀態加「進入狀態
-- 時間」，之後狀態一改就由觸發程式自動記下來。
--
-- 只新增欄位／觸發程式／函式，不改任何既有欄位、金額、狀態或既有函式，也不
-- 回填既有資料（回填會連帶動到 updated_at）。
--
-- 舊資料：新欄位是 null 時，數據總覽先用最後更新時間代替。之後那筆資料
-- 第一次被改到、但狀態沒有變的時候，觸發程式會先把「改之前的最後更新
-- 時間」記下來，等待天數才不會因為改了備註就重新起算。
--
-- 已經有準確時間、這次不加欄位的狀態：
--   匯款待核對＝申報時間（submitted_at／created_at，重新申報是新的一筆）
--   記事本待退款＝核對時間（reviewed_at）
--   官網待退款＝取消時間（cancelled_at）
--   官網待寄出＝付款時間（paid_at）
--
-- 觸發程式 → 記錄的欄位：
--   community_livestream_orders  purchase_state_at（待採購／部分買到／已買到／缺貨）
--                                refund_due_at（開始「應退款」的時間，結清後清空）
--   community_order_items        arrival_status_at（記事本商品到貨）
--   community_orders             payment_status_at（記事本手動改成已付款）
--   community_shipment_requests  status_at（待開賣貨便／待寄出）
--   community_meetup_requests    status_at（待面交確認／待面交）
--   preorder_item_fulfillments   status_at（待採購／已買到／已到貨…）
--   orders                       payment_status_at（官網手動改成已付款，沒有 paid_at 時用）
--                                legacy_paid_at（舊單登記匯款的時間；匯入時就已付款的不記）
--
-- 這支 SQL 不會自動套用到任何環境。可以重複執行。

begin;

alter table public.community_livestream_orders
  add column if not exists purchase_state_at timestamptz,
  add column if not exists refund_due_at timestamptz;
alter table public.community_order_items
  add column if not exists arrival_status_at timestamptz;
alter table public.community_orders
  add column if not exists payment_status_at timestamptz;
alter table public.community_shipment_requests
  add column if not exists status_at timestamptz;
alter table public.community_meetup_requests
  add column if not exists status_at timestamptz;
alter table public.preorder_item_fulfillments
  add column if not exists status_at timestamptz;
alter table public.orders
  add column if not exists payment_status_at timestamptz,
  add column if not exists legacy_paid_at timestamptz;

-- ── 共用：某個狀態欄位改變時，把時間記到指定欄位 ─────────────────────
-- TG_ARGV[0]＝狀態欄位，TG_ARGV[1]＝時間欄位；TG_ARGV[2]='exact' 代表這個
-- 時間會被當成入帳時間用，只能記真的有看到的改變：新增時就已經是那個狀態、
-- 或舊資料沒有時間，都維持 null，不用最後更新時間代替。
create or replace function public.dashboard_track_status_time()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_new jsonb := to_jsonb(new);
  v_old jsonb;
  v_at timestamptz;
  v_exact boolean := coalesce(tg_argv[2], '') = 'exact';
begin
  if tg_op = 'INSERT' then
    v_at := case when not v_exact then now() end;
  else
    v_old := to_jsonb(old);
    if (v_new ->> tg_argv[0]) is distinct from (v_old ->> tg_argv[0]) then
      v_at := now();
    elsif v_exact then
      v_at := (v_old ->> tg_argv[1])::timestamptz;
    else
      -- 狀態沒變：沿用原本的時間；舊資料第一次被改到時，先記下改之前的
      -- 最後更新時間（沒有 updated_at 的表用狀態自己的時間／建立時間）。
      v_at := coalesce(
        (v_old ->> tg_argv[1])::timestamptz,
        (v_old ->> 'updated_at')::timestamptz,
        case v_old ->> tg_argv[0]
          when 'arrived' then (v_old ->> 'arrived_at')::timestamptz
          when 'confirmed' then (v_old ->> 'confirmed_at')::timestamptz
          when 'cancelled' then (v_old ->> 'cancelled_at')::timestamptz
        end,
        (v_old ->> 'created_at')::timestamptz
      );
    end if;
  end if;
  new := jsonb_populate_record(new, jsonb_build_object(tg_argv[1], v_at));
  return new;
end;
$$;

-- ── 連線訂單：採購狀態與應退款是算出來的，另外一支 ───────────────────
create or replace function public.dashboard_track_livestream_order_time()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_new_state text := case
    when new.purchased_quantity is null then 'waiting'
    when new.purchased_quantity = 0 then 'out'
    when new.purchased_quantity < new.quantity then 'partial'
    else 'done' end;
  v_old_state text;
  -- 跟 mark_livestream_customer_refunded 同一套應退款公式。
  v_new_due boolean := new.order_status = 'submitted'
    and coalesce(new.seller_unit_price, new.customer_unit_price, new.unit_price) is not null
    and new.paid_amount > coalesce(new.purchased_quantity, new.quantity)
      * coalesce(new.seller_unit_price, new.customer_unit_price, new.unit_price);
  v_old_due boolean;
begin
  if tg_op = 'INSERT' then
    new.purchase_state_at := now();
    new.refund_due_at := case when v_new_due then now() end;
    return new;
  end if;

  v_old_state := case
    when old.purchased_quantity is null then 'waiting'
    when old.purchased_quantity = 0 then 'out'
    when old.purchased_quantity < old.quantity then 'partial'
    else 'done' end;
  v_old_due := old.order_status = 'submitted'
    and coalesce(old.seller_unit_price, old.customer_unit_price, old.unit_price) is not null
    and old.paid_amount > coalesce(old.purchased_quantity, old.quantity)
      * coalesce(old.seller_unit_price, old.customer_unit_price, old.unit_price);

  new.purchase_state_at := case
    when v_new_state <> v_old_state then now()
    -- 客人把暫存照片正式送出，才開始算「待採購」。
    when new.order_status = 'submitted' and old.order_status <> 'submitted' then now()
    else coalesce(old.purchase_state_at, old.updated_at) end;
  new.refund_due_at := case
    when not coalesce(v_new_due, false) then null
    when coalesce(v_old_due, false) then coalesce(old.refund_due_at, old.updated_at)
    else now() end;
  return new;
end;
$$;

-- ── 舊單登記匯款的時間 ───────────────────────────────────────────────
create or replace function public.dashboard_track_legacy_paid_time()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.legacy_remit_status is distinct from 'paid' then
    new.legacy_paid_at := null;
  elsif old.legacy_remit_status is distinct from 'paid' and new.created_at <> now() then
    -- 匯入檔裡本來就已付款的，會在建立訂單的同一個交易內改成 paid
    -- （created_at = now()）；那不是真正的入帳時間，不記。
    new.legacy_paid_at := now();
  end if;
  return new;
end;
$$;

-- 新函式一律先收回預設權限（AGENTS.md 第 12 條）。這三支都是觸發程式用，
-- 由資料表觸發時不需要呼叫者有執行權限，只留給 service_role。
revoke execute on function public.dashboard_track_status_time() from public, anon, authenticated;
revoke execute on function public.dashboard_track_livestream_order_time() from public, anon, authenticated;
revoke execute on function public.dashboard_track_legacy_paid_time() from public, anon, authenticated;
grant execute on function public.dashboard_track_status_time() to service_role;
grant execute on function public.dashboard_track_livestream_order_time() to service_role;
grant execute on function public.dashboard_track_legacy_paid_time() to service_role;

-- ── 掛上觸發程式 ─────────────────────────────────────────────────────
drop trigger if exists dashboard_status_time on public.community_livestream_orders;
create trigger dashboard_status_time before insert or update on public.community_livestream_orders
for each row execute function public.dashboard_track_livestream_order_time();

drop trigger if exists dashboard_status_time on public.community_order_items;
create trigger dashboard_status_time before insert or update on public.community_order_items
for each row execute function public.dashboard_track_status_time('arrival_status', 'arrival_status_at');

drop trigger if exists dashboard_status_time on public.community_orders;
create trigger dashboard_status_time before insert or update on public.community_orders
for each row execute function public.dashboard_track_status_time('payment_status', 'payment_status_at', 'exact');

drop trigger if exists dashboard_status_time on public.community_shipment_requests;
create trigger dashboard_status_time before insert or update on public.community_shipment_requests
for each row execute function public.dashboard_track_status_time('status', 'status_at');

drop trigger if exists dashboard_status_time on public.community_meetup_requests;
create trigger dashboard_status_time before insert or update on public.community_meetup_requests
for each row execute function public.dashboard_track_status_time('status', 'status_at');

drop trigger if exists dashboard_status_time on public.preorder_item_fulfillments;
create trigger dashboard_status_time before insert or update on public.preorder_item_fulfillments
for each row execute function public.dashboard_track_status_time('status', 'status_at');

drop trigger if exists dashboard_status_time on public.orders;
create trigger dashboard_status_time before insert or update on public.orders
for each row execute function public.dashboard_track_status_time('payment_status', 'payment_status_at', 'exact');

drop trigger if exists dashboard_legacy_paid_time on public.orders;
create trigger dashboard_legacy_paid_time before update on public.orders
for each row execute function public.dashboard_track_legacy_paid_time();

commit;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 驗證 SQL（套用後執行；只查詢，不改資料）：
--
-- 1. 三支函式只剩 service_role 能執行（anon／authenticated 都要是 false）：
--    select p.proname,
--           has_function_privilege('anon', p.oid, 'execute') as anon,
--           has_function_privilege('authenticated', p.oid, 'execute') as authenticated
--    from pg_proc p
--    where p.pronamespace = 'public'::regnamespace and p.proname like 'dashboard_track_%';
--
-- 2. 觸發程式都掛上了（要有 8 列）：
--    select tgrelid::regclass, tgname from pg_trigger
--    where tgname in ('dashboard_status_time', 'dashboard_legacy_paid_time') and not tgisinternal;
-- ---------------------------------------------------------------------------
