-- LINE 預購 LIFF 視窗（全新、獨立功能）。
--
-- 身分模型（經確認的架構決定，不要再改）：客人端完全是純 LINE 身分
-- （簽章連結／LIFF ID token，跟連線下單視窗同一套，不會感覺到「登入」
-- 這件事），但背後資料仍然沿用既有「官方 LINE 預購流程」的 orders/
-- order_items 表與 next_storefront_order_no('preorder') 的 PKP 編號——
-- 伺服器端 API 用 line_user_id 透過既有 member_line_accounts／
-- findOrCreateMemberForLineUser()（src/lib/line/member-binding.ts）
-- 代客人找到或建立一個會員帳號，再呼叫這支 migration 新增的
-- create_preorder_registration_for_line_user() RPC（只給 service_role
-- 呼叫，不開放給一般 authenticated 角色，避免被冒用 p_user_id）。
--
-- 核心驗證/扣庫存/建訂單邏輯抽成 create_preorder_registration_core()，
-- 舊的 create_preorder_registration()（existing，auth.uid() 驅動、讀
-- preorder_list_items）跟新的 create_preorder_registration_for_line_user()
-- 都呼叫同一份核心邏輯，確保兩條路徑算法一致，不是另外寫一套——這也是
-- 為什麼「限購」「截止」這兩個新檢查會同時套用到舊預購流程：限購的
-- 定義本來就是「這個客人不管從哪個入口，累計都不能超過上限」，兩條路徑
-- 不共用同一套檢查，限購本身就會失去意義。

-- ── 1. products 新增欄位 ──────────────────────────────────────────────

-- deadline 從 date 升級成 timestamptz：後台「預購商品管理」編輯表單
-- 其實已經是 <input type="datetime-local">（送出格式是
-- "YYYY-MM-DDTHH:mm"），但 Supabase 這欄一直是 date 型別，admin 填的
-- 時間部分會被 Postgres 靜默截斷掉，只留日期——這正是使用者懷疑的
-- 「只存到日期」問題。既有資料在升級時統一補成當天 23:59（台北時間）
-- 當結單時刻，之後台商品編輯表單存檔/讀回請改用新的時間字串處理
-- （見 src/lib/backend/product-sync.ts 的 toTaipeiTimestamptz /
-- toTaipeiDatetimeLocalValue，這兩支負責把 datetime-local 字串跟
-- Supabase timestamptz 之間正確地用台北時區換算，不依賴資料庫連線的
-- session timezone 設定）。
alter table products
  alter column deadline type timestamptz using (
    case when deadline is null then null
    else ((deadline::text || ' 23:59:00')::timestamp at time zone 'Asia/Taipei')
    end
  );

-- 限購數量：null＝不限（舊商品、沒特別設定的商品都是這個預設值）。
-- 定義在 products 這一層（不是 product_variants），因為限購是「同客人
-- 對同商品、所有規格合計」的上限，不是逐規格各自算。
alter table products
  add column if not exists preorder_limit_quantity integer
    check (preorder_limit_quantity is null or preorder_limit_quantity > 0);

-- ── 2. 新表：預購匯款申報（照抄 community_livestream_remittances 的
--    設計精神——一筆申報可以涵蓋多個「商品項」，reviewed_at 是後台核對
--    進度旗標，不直接驅動客人端「已匯款」文字，由 TS 端套一層跟
--    livestream applyRemittanceReviewStatus() 一樣的「核對中」包裝）──

create table if not exists preorder_remittances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_item_ids uuid[] not null,
  bank_name text not null,
  account_last5 text not null,
  reported_amount numeric(12, 2) not null,
  expected_amount_at_submit numeric(12, 2) not null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists preorder_remittances_user_id_idx on preorder_remittances(user_id, created_at desc);

alter table preorder_remittances enable row level security;
revoke all on preorder_remittances from public, anon, authenticated;
grant select, insert, update, delete on preorder_remittances to service_role;

-- ── 3. 新表：預購單品履行狀態（側掛在 order_items，不改動 order_items
--    本身結構——那張表是全站共用的，現貨/一般結帳訂單也在用）──
--
-- 狀態：pending（預購中，預設）→ confirmed（已確認購買）→ arrived
-- （已到貨）；cancelled 是客人自己取消（只能在 pending 狀態＋系列未
-- 截止時取消）。這張表只給這次「LINE 預購 LIFF 視窗」跟對應的後台管理
-- 用，舊的「官方LINE預購流程」送出的訂單項目一樣會有這張表的列（因為
-- 走同一個 create_preorder_registration_core()），缺列時 TS/SQL 端一律
-- 用 coalesce(status,'pending') 當預設，不會把舊資料當成例外狀況處理。
create table if not exists preorder_item_fulfillments (
  order_item_id uuid primary key references order_items(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'arrived', 'cancelled')),
  confirmed_at timestamptz,
  arrived_at timestamptz,
  cancelled_at timestamptz,
  paid_amount numeric(12, 2) not null default 0,
  remittance_id uuid references preorder_remittances(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists preorder_item_fulfillments_status_idx on preorder_item_fulfillments(status);
create index if not exists preorder_item_fulfillments_remittance_idx on preorder_item_fulfillments(remittance_id);

alter table preorder_item_fulfillments enable row level security;
revoke all on preorder_item_fulfillments from public, anon, authenticated;
grant select, insert, update, delete on preorder_item_fulfillments to service_role;

-- ── 4. 核心登記邏輯（兩條入口共用）───────────────────────────────────

create or replace function create_preorder_registration_core(p_user_id uuid, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_customer_name text;
  v_now timestamptz := now();
  item jsonb;
  limit_row record;
  v_existing_qty integer;
  product_record products%rowtype;
  variant_record product_variants%rowtype;
  unit_price numeric(12, 2);
  validated_item jsonb;
  validated_items jsonb := '[]'::jsonb;
  order_subtotal numeric(12, 2);
  generated_order_no text;
  created_order orders%rowtype;
  created_item_id uuid;
  created_item_ids uuid[] := array[]::uuid[];
begin
  if p_user_id is null then
    raise exception '請先登入會員。' using errcode = 'P0001';
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception '預購清單是空的，請先加入商品。' using errcode = 'P0001';
  end if;

  select display_name into v_customer_name from member_profiles where user_id = p_user_id;
  v_customer_name := coalesce(nullif(trim(coalesce(v_customer_name, '')), ''), '預購會員');

  -- 限購預檢：同一個商品這次送出的規格各自數量先加總（「含各規格合計」），
  -- 跟這個客人過去已送出、未取消的總量一起比對上限。這裡先做完全部
  -- 商品的限購檢查才進下面逐項登記，任何一項超限就整單擋下，不會先扣
  -- 了其他商品的庫存才發現某一項超限。
  for limit_row in
    select (value->>'productId')::uuid as product_id, sum((value->>'quantity')::integer)::integer as qty
    from jsonb_array_elements(p_items)
    group by 1
  loop
    select * into product_record from products where id = limit_row.product_id;
    if found and product_record.preorder_limit_quantity is not null then
      select coalesce(sum(oi.quantity), 0) into v_existing_qty
      from order_items oi
      join orders o on o.id = oi.order_id
      left join preorder_item_fulfillments f on f.order_item_id = oi.id
      where o.user_id = p_user_id
        and o.order_type = 'preorder'
        and oi.product_id = limit_row.product_id
        and o.status <> 'cancelled'
        and coalesce(f.status, 'pending') <> 'cancelled';

      if v_existing_qty + limit_row.qty > product_record.preorder_limit_quantity then
        raise exception '「%」已達限購數量（限購 % 件，已登記 % 件）。', product_record.name, product_record.preorder_limit_quantity, v_existing_qty
          using errcode = 'P0001';
      end if;
    end if;
  end loop;

  for item in select value from jsonb_array_elements(p_items)
  loop
    select * into product_record from products where id = (item->>'productId')::uuid for update;
    if not found or product_record.status <> 'active' or product_record.product_type <> 'preorder' then
      raise exception '清單裡有商品目前無法登記，請重新整理清單後再試。' using errcode = 'P0001';
    end if;
    if product_record.deadline is not null and product_record.deadline < v_now then
      raise exception '「%」已經截止預購。', product_record.name using errcode = 'P0001';
    end if;

    if (item->>'variantId') is not null then
      select *
        into variant_record
        from product_variants
        where id = (item->>'variantId')::uuid and product_id = product_record.id
        for update;

      if not found or variant_record.status <> 'active' then
        raise exception '清單裡有規格目前無法登記，請重新整理清單後再試。' using errcode = 'P0001';
      end if;

      if (item->>'quantity')::integer > coalesce(variant_record.stock_quantity, 0) then
        raise exception '商品名額不足，請重新確認登記數量。' using errcode = 'P0001';
      end if;

      unit_price := coalesce(variant_record.price, product_record.base_price, 0);
      validated_item := jsonb_build_object(
        'productId', product_record.id,
        'variantId', variant_record.id,
        'productName', product_record.name,
        'variantSpec', variant_record.spec,
        'unitPrice', unit_price,
        'quantity', (item->>'quantity')::integer,
        'productUrl', variant_record.product_url
      );
    else
      if (item->>'quantity')::integer > coalesce(product_record.preorder_quota, 0) then
        raise exception '商品名額不足，請重新確認登記數量。' using errcode = 'P0001';
      end if;

      unit_price := coalesce(product_record.base_price, 0);
      validated_item := jsonb_build_object(
        'productId', product_record.id,
        'variantId', null,
        'productName', product_record.name,
        'variantSpec', null,
        'unitPrice', unit_price,
        'quantity', (item->>'quantity')::integer,
        'productUrl', null
      );
    end if;

    validated_items := validated_items || jsonb_build_array(validated_item);
  end loop;

  order_subtotal := (
    select coalesce(sum(((value->>'unitPrice')::numeric) * ((value->>'quantity')::integer)), 0)
    from jsonb_array_elements(validated_items)
  );
  generated_order_no := next_storefront_order_no('preorder');

  insert into orders (
    order_no, order_type, customer_name, shipping_status, shipping_fee,
    payment_status, status, subtotal, discount_amount, total, source, legacy_payload, user_id
  ) values (
    generated_order_no, 'preorder', v_customer_name, 'pending', 0,
    'pending', 'pending', order_subtotal, 0, order_subtotal, 'line_preorder_registration',
    jsonb_build_object('items', validated_items), p_user_id
  )
  returning * into created_order;

  for item in select value from jsonb_array_elements(validated_items)
  loop
    if item->>'variantId' is not null then
      update product_variants
         set stock_quantity = stock_quantity - ((item->>'quantity')::integer),
             status = case when stock_quantity - ((item->>'quantity')::integer) <= 0 then 'sold_out'::product_status else status end
       where id = (item->>'variantId')::uuid;
    else
      update products
         set preorder_quota = preorder_quota - ((item->>'quantity')::integer),
             status = case when preorder_quota - ((item->>'quantity')::integer) <= 0 then 'sold_out'::product_status else status end
       where id = (item->>'productId')::uuid;
    end if;

    insert into order_items (
      order_id, product_id, variant_id, product_name, variant_spec,
      unit_price, quantity, product_url, product_type
    ) values (
      created_order.id, (item->>'productId')::uuid, (item->>'variantId')::uuid,
      item->>'productName', nullif(item->>'variantSpec', ''),
      (item->>'unitPrice')::numeric, (item->>'quantity')::integer,
      nullif(item->>'productUrl', ''), 'preorder'
    )
    returning id into created_item_id;

    insert into preorder_item_fulfillments (order_item_id, status) values (created_item_id, 'pending');
    created_item_ids := created_item_ids || created_item_id;
  end loop;

  return jsonb_build_object(
    'id', created_order.id,
    'orderNo', created_order.order_no,
    'total', created_order.total,
    'itemIds', created_item_ids
  );
end;
$$;

revoke all on function create_preorder_registration_core(uuid, jsonb) from public, anon, authenticated;
grant execute on function create_preorder_registration_core(uuid, jsonb) to service_role;

-- 舊「官方LINE預購流程」入口：簽名/行為完全不變（零參數、auth.uid()、
-- 讀 preorder_list_items、送出後清空已送出的那些列），內部改成呼叫
-- 上面的共用核心，不是另外維護一份算法。
create or replace function create_preorder_registration()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid := auth.uid();
  v_items jsonb := '[]'::jsonb;
  v_ids uuid[] := array[]::uuid[];
  list_row record;
  result jsonb;
begin
  if v_user_id is null then
    raise exception '請先登入會員。' using errcode = 'P0001';
  end if;

  for list_row in
    select id, product_id, variant_id, quantity
    from preorder_list_items
    where user_id = v_user_id
    order by created_at asc
    for update
  loop
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'productId', list_row.product_id,
      'variantId', list_row.variant_id,
      'quantity', list_row.quantity
    ));
    v_ids := v_ids || list_row.id;
  end loop;

  result := create_preorder_registration_core(v_user_id, v_items);

  delete from preorder_list_items where id = any(v_ids);

  return result;
end;
$$;

revoke all on function create_preorder_registration() from public;
grant execute on function create_preorder_registration() to authenticated;

-- 新「LINE 預購 LIFF 視窗」入口：p_user_id 由伺服器端 API 自己用
-- line_user_id 透過 member_line_accounts 解出來，不是前端傳的——只開
-- 給 service_role，一般 authenticated/anon 角色完全不能呼叫（否則任何
-- 人都能傳別人的 user_id 冒名登記）。
create or replace function create_preorder_registration_for_line_user(p_user_id uuid, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  return create_preorder_registration_core(p_user_id, p_items);
end;
$$;

revoke all on function create_preorder_registration_for_line_user(uuid, jsonb) from public, anon, authenticated;
grant execute on function create_preorder_registration_for_line_user(uuid, jsonb) to service_role;

-- ── 5. 匯款申報（照抄 submit_livestream_remittance 的鎖定/結算模式）──
--
-- 只接受 preorder_item_fulfillments.status='confirmed' 的項目（「已
-- 確認購買」才能匯款，預購中的不能勾）；paid_amount 直接補到該項「應付
-- 全額」（跟 livestream 那支一樣，不是按客人填的金額比例分配——客人
-- 勾選本身就代表「這些我要付清」，reported_amount 只是記錄客人自己講
-- 的金額給後台核對用）。
create or replace function submit_preorder_remittance(
  p_user_id uuid,
  p_order_item_ids uuid[],
  p_bank_name text,
  p_account_last5 text,
  p_reported_amount numeric
)
returns preorder_remittances
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_requested_count integer;
  v_locked_count integer;
  v_total_owed numeric(12, 2);
  v_remittance preorder_remittances;
begin
  v_requested_count := coalesce(array_length(p_order_item_ids, 1), 0);
  if v_requested_count = 0 then
    raise exception 'empty_order_item_ids';
  end if;

  select count(*) into v_locked_count
  from order_items oi
  join orders o on o.id = oi.order_id
  join preorder_item_fulfillments f on f.order_item_id = oi.id
  where oi.id = any(p_order_item_ids)
    and o.user_id = p_user_id
    and o.order_type = 'preorder'
    and f.status = 'confirmed'
  for update;

  if v_locked_count <> v_requested_count then
    raise exception 'not_eligible';
  end if;

  select coalesce(sum(greatest(0, oi.unit_price * oi.quantity - f.paid_amount)), 0)
  into v_total_owed
  from order_items oi
  join preorder_item_fulfillments f on f.order_item_id = oi.id
  where oi.id = any(p_order_item_ids);

  if v_total_owed <= 0 then
    raise exception 'already_remitted';
  end if;

  insert into preorder_remittances (
    user_id, order_item_ids, bank_name, account_last5, reported_amount, expected_amount_at_submit
  ) values (
    p_user_id, p_order_item_ids, p_bank_name, p_account_last5, p_reported_amount, v_total_owed
  )
  returning * into v_remittance;

  update preorder_item_fulfillments f
  set paid_amount = f.paid_amount + greatest(0, oi.unit_price * oi.quantity - f.paid_amount),
      remittance_id = coalesce(f.remittance_id, v_remittance.id)
  from order_items oi
  where f.order_item_id = oi.id
    and oi.id = any(p_order_item_ids)
    and (oi.unit_price * oi.quantity - f.paid_amount) > 0;

  return v_remittance;
end;
$$;

revoke all on function submit_preorder_remittance(uuid, uuid[], text, text, numeric) from public, anon, authenticated;
grant execute on function submit_preorder_remittance(uuid, uuid[], text, text, numeric) to service_role;

-- ── 6. 客人自助取消（只能取消「預購中」且系列未截止的項目，還原庫存/
--    限購額度——照抄 cancel_storefront_order() 裡還庫存那段邏輯，只是
--    這裡是單品取消，不是整張訂單取消，也不動 orders.status）──
create or replace function cancel_preorder_item(p_user_id uuid, p_order_item_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  item_record order_items%rowtype;
  fulfillment_record preorder_item_fulfillments%rowtype;
  product_record products%rowtype;
begin
  select oi.* into item_record
  from order_items oi
  join orders o on o.id = oi.order_id
  where oi.id = p_order_item_id and o.user_id = p_user_id and o.order_type = 'preorder'
  for update of oi;

  if not found then
    raise exception '找不到這筆預購項目。' using errcode = 'P0001';
  end if;

  select * into fulfillment_record from preorder_item_fulfillments where order_item_id = p_order_item_id for update;
  if not found or fulfillment_record.status <> 'pending' then
    raise exception '這個商品目前無法取消。' using errcode = 'P0001';
  end if;

  select * into product_record from products where id = item_record.product_id for update;
  if product_record.deadline is not null and product_record.deadline < now() then
    raise exception '這個系列已經截止，無法取消。' using errcode = 'P0001';
  end if;

  if item_record.variant_id is not null then
    update product_variants
      set stock_quantity = coalesce(stock_quantity, 0) + item_record.quantity,
          status = case when status = 'sold_out'::product_status then 'active'::product_status else status end,
          updated_at = now()
      where id = item_record.variant_id;
  else
    update products
      set preorder_quota = coalesce(preorder_quota, 0) + item_record.quantity,
          status = case when status = 'sold_out'::product_status then 'active'::product_status else status end,
          updated_at = now()
      where id = item_record.product_id;
  end if;

  update preorder_item_fulfillments
    set status = 'cancelled', cancelled_at = now()
    where order_item_id = p_order_item_id;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function cancel_preorder_item(uuid, uuid) from public, anon, authenticated;
grant execute on function cancel_preorder_item(uuid, uuid) to service_role;

-- ── 7. 後台批次/單筆狀態操作（確認購買／已到貨／退回預購中）────────
create or replace function set_preorder_item_status(p_order_item_ids uuid[], p_status text)
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_count integer;
begin
  if p_status not in ('pending', 'confirmed', 'arrived') then
    raise exception 'invalid_status';
  end if;

  update preorder_item_fulfillments
    set status = p_status,
        confirmed_at = case when p_status = 'confirmed' then now() else confirmed_at end,
        arrived_at = case when p_status = 'arrived' then now() else arrived_at end
    where order_item_id = any(p_order_item_ids)
      and status <> 'cancelled';

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function set_preorder_item_status(uuid[], text) from public, anon, authenticated;
grant execute on function set_preorder_item_status(uuid[], text) to service_role;
