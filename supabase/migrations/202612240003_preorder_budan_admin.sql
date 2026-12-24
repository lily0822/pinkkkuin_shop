-- 預購補單——後台三支操作：歸類客人補單、幫客人補單、綁定LINE。
--
-- 這支 SQL 不會自動套用到任何環境，需要之後在 Staging／Production 手動
-- 執行，接在 202612240002 之後。

begin;

-- ── 0. 共用小工具：把「action + 相關欄位」解析成實際的
--    product_id／variant_id／product_name／variant_spec，順便在
--    new_product／private 兩種情況下建立隱藏商品——classify 跟「幫客人
--    補單」兩支 RPC 都要用同一套規則，不要分別各寫一次容易兜不起來。
--
--    新建的隱藏商品一律 status='draft'（products 表本來就有 RLS policy
--    "Public can read active products" using (status='active')，anon/
--    authenticated 連直查都看不到，不是只靠這支函式的呼叫端把關）、
--    scope_order_id 記是哪張補單訂單生出來的（純粹給後台「商品管理」頁
--    顯示「補單・客人名稱」用）。
create or replace function resolve_preorder_budan_target(
  p_action text,
  p_scope_order_id uuid,
  p_existing_product_id uuid,
  p_existing_variant_id uuid,
  p_series_id uuid,
  p_new_product_name text,
  p_new_product_image_url text,
  p_unit_price numeric
)
returns table(out_product_id uuid, out_variant_id uuid, out_product_name text, out_variant_spec text)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  product_record products%rowtype;
  variant_record product_variants%rowtype;
  v_private_series_id uuid;
  v_new_id uuid;
  v_name text;
begin
  if p_action = 'existing_product' then
    if p_existing_product_id is null then
      raise exception 'product_required';
    end if;
    select * into product_record from products where id = p_existing_product_id for update;
    if not found then
      raise exception 'product_not_found';
    end if;

    if p_existing_variant_id is not null then
      select * into variant_record from product_variants
        where id = p_existing_variant_id and product_id = product_record.id;
      if not found then
        raise exception 'variant_not_found';
      end if;
      return query select product_record.id, variant_record.id, product_record.name, variant_record.spec;
      return;
    end if;

    return query select product_record.id, null::uuid, product_record.name, null::text;
    return;
  end if;

  if p_action not in ('new_product', 'private') then
    raise exception 'invalid_action';
  end if;

  v_name := nullif(trim(coalesce(p_new_product_name, '')), '');
  if v_name is null then
    raise exception 'product_name_required';
  end if;
  if coalesce(p_unit_price, 0) <= 0 then
    raise exception 'unit_price_required';
  end if;

  if p_action = 'new_product' then
    if p_series_id is null then
      raise exception 'series_required';
    end if;
    perform 1 from product_series where id = p_series_id;
    if not found then
      raise exception 'series_not_found';
    end if;

    insert into products (name, product_type, status, series_id, scope_order_id, image_url, base_price, stock_quantity, preorder_quota, source)
    values (v_name, 'preorder', 'draft', p_series_id, p_scope_order_id, nullif(trim(coalesce(p_new_product_image_url, '')), ''), p_unit_price, 0, null, 'preorder_budan')
    returning id into v_new_id;
  else
    select id into v_private_series_id from product_series where is_private_bucket limit 1;
    if v_private_series_id is null then
      raise exception 'private_bucket_missing';
    end if;

    insert into products (name, product_type, status, series_id, scope_order_id, image_url, base_price, stock_quantity, preorder_quota, source)
    values (v_name, 'preorder', 'draft', v_private_series_id, p_scope_order_id, nullif(trim(coalesce(p_new_product_image_url, '')), ''), p_unit_price, 0, null, 'preorder_budan')
    returning id into v_new_id;
  end if;

  return query select v_new_id, null::uuid, v_name, null::text;
end;
$$;

revoke all on function resolve_preorder_budan_target(text, uuid, uuid, uuid, uuid, text, text, numeric) from public, anon, authenticated;
grant execute on function resolve_preorder_budan_target(text, uuid, uuid, uuid, uuid, text, text, numeric) to service_role;

-- ── 1. 歸類客人補單（後台「客人補單」分頁）──────────────────────────
-- p_items 每項：{orderItemId, action, productId, variantId, seriesId,
-- productName, unitPrice, purchaseStatus}，action='reject' 以外都要有
-- unitPrice；整批在同一個函式呼叫裡處理，中途任何一項丟例外，整批（包含
-- 前面已經處理成功的項目）一起回滾——單一函式呼叫本來就是一個交易，不用
-- 額外開 savepoint。只處理 is_budan=true 且 classify_status='pending' 的
-- 項目，已經歸類過或不是補單項目一律丟 not_eligible，避免重複歸類或誤
-- 動到一般預購項目。
create or replace function classify_preorder_budan_items(p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  item jsonb;
  v_action text;
  v_order_item_id uuid;
  v_unit_price numeric(12, 2);
  v_purchase_status text;
  v_order_id uuid;
  v_classified_count integer := 0;
  resolved record;
  fulfillment_record preorder_item_fulfillments%rowtype;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'empty_items';
  end if;

  for item in select value from jsonb_array_elements(p_items)
  loop
    v_order_item_id := nullif(item->>'orderItemId', '')::uuid;
    v_action := item->>'action';
    if v_order_item_id is null or v_action is null then
      raise exception 'invalid_item';
    end if;

    select f.* into fulfillment_record
      from preorder_item_fulfillments f
      where f.order_item_id = v_order_item_id
      for update;
    if not found or fulfillment_record.is_budan is not true or fulfillment_record.classify_status <> 'pending' then
      raise exception 'not_eligible';
    end if;

    if v_action = 'reject' then
      update preorder_item_fulfillments
        set status = 'cancelled', cancelled_at = now(), classify_status = 'classified'
        where order_item_id = v_order_item_id;
      v_classified_count := v_classified_count + 1;
      continue;
    end if;

    if v_action not in ('existing_product', 'new_product', 'private') then
      raise exception 'invalid_action';
    end if;

    v_unit_price := (item->>'unitPrice')::numeric;
    if coalesce(v_unit_price, 0) <= 0 then
      raise exception 'unit_price_required';
    end if;

    v_purchase_status := coalesce(item->>'purchaseStatus', fulfillment_record.status);
    if v_purchase_status not in ('pending', 'confirmed', 'arrived') then
      raise exception 'invalid_status';
    end if;

    select oi.order_id into v_order_id from order_items oi where oi.id = v_order_item_id;

    select * into resolved from resolve_preorder_budan_target(
      v_action,
      v_order_id,
      nullif(item->>'productId', '')::uuid,
      nullif(item->>'variantId', '')::uuid,
      nullif(item->>'seriesId', '')::uuid,
      item->>'productName',
      item->>'photoUrl',
      v_unit_price
    );

    update order_items
      set product_id = resolved.out_product_id,
          variant_id = resolved.out_variant_id,
          product_name = resolved.out_product_name,
          variant_spec = resolved.out_variant_spec,
          unit_price = v_unit_price
      where id = v_order_item_id;

    update preorder_item_fulfillments
      set classify_status = 'classified',
          status = v_purchase_status,
          confirmed_at = case when v_purchase_status in ('confirmed', 'arrived') then coalesce(confirmed_at, now()) else confirmed_at end,
          arrived_at = case when v_purchase_status = 'arrived' then coalesce(arrived_at, now()) else arrived_at end
      where order_item_id = v_order_item_id;

    v_classified_count := v_classified_count + 1;
  end loop;

  return jsonb_build_object('count', v_classified_count);
end;
$$;

revoke all on function classify_preorder_budan_items(jsonb) from public, anon, authenticated;
grant execute on function classify_preorder_budan_items(jsonb) to service_role;

-- ── 2. 幫客人補單（後台「＋幫客人補單」）────────────────────────────
-- p_customer_user_id 有值＝選到的是已連 LINE 的會員；null 的話
-- p_customer_name 一定要有值（＝「用『xxx』建立（沒連LINE）」），訂單
-- user_id 留 null、改記 unbound_customer_name，等之後「綁定LINE」才補
-- 上 user_id。這條路徑建立的項目直接是「已歸類」（classify_status=
-- 'classified'），不會出現在「客人補單」待歸類分頁；is_budan 仍然記
-- true，純粹留個紀錄「這是補單方式建立的」，不影響任何既有查詢。這裡
-- 不會觸發任何推播——幫客人補單本來就不應該通知客人。
create or replace function create_admin_preorder_budan(
  p_customer_user_id uuid,
  p_customer_name text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_customer_name text;
  v_unbound_name text;
  item jsonb;
  v_action text;
  v_quantity integer;
  v_unit_price numeric(12, 2);
  v_purchase_status text;
  order_subtotal numeric(12, 2) := 0;
  generated_order_no text;
  created_order orders%rowtype;
  created_item_id uuid;
  created_item_ids uuid[] := array[]::uuid[];
  resolved record;
begin
  if p_customer_user_id is null then
    v_unbound_name := nullif(trim(coalesce(p_customer_name, '')), '');
    if v_unbound_name is null then
      raise exception 'customer_required';
    end if;
    v_customer_name := v_unbound_name;
  else
    select display_name into v_customer_name from member_profiles where user_id = p_customer_user_id;
    v_customer_name := coalesce(nullif(trim(coalesce(v_customer_name, '')), ''), '預購會員');
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'empty_items';
  end if;

  -- 預檢一輪（跟 create_preorder_registration_core 同樣的態度：整批先
  -- 檢查完，任何一項不合法就整單擋下，不會先建了訂單才發現某一項有誤）。
  for item in select value from jsonb_array_elements(p_items)
  loop
    v_action := item->>'action';
    if v_action not in ('existing_product', 'new_product', 'private') then
      raise exception 'invalid_action';
    end if;
    if floor(coalesce((item->>'quantity')::numeric, 0))::integer < 1 then
      raise exception 'quantity_required';
    end if;
    if coalesce((item->>'unitPrice')::numeric, 0) <= 0 then
      raise exception 'unit_price_required';
    end if;
    if coalesce(item->>'purchaseStatus', 'pending') not in ('pending', 'confirmed', 'arrived') then
      raise exception 'invalid_status';
    end if;
    -- 每種 action 各自必填的欄位先在這裡擋掉，確定整批都合法才往下生
    -- 訂單編號／建立訂單——跟 create_preorder_registration_core 同樣的
    -- 態度，不要先用掉一個訂單編號、建了訂單列才發現某一項缺欄位。
    if v_action = 'existing_product' and nullif(item->>'productId', '') is null then
      raise exception 'product_required';
    end if;
    if v_action = 'new_product' and (nullif(item->>'seriesId', '') is null or nullif(trim(coalesce(item->>'productName', '')), '') is null) then
      raise exception 'product_name_or_series_required';
    end if;
    if v_action = 'private' and nullif(trim(coalesce(item->>'productName', '')), '') is null then
      raise exception 'product_name_required';
    end if;
  end loop;

  select coalesce(sum(coalesce((value->>'unitPrice')::numeric, 0) * floor(coalesce((value->>'quantity')::numeric, 0))), 0)
    into order_subtotal
    from jsonb_array_elements(p_items);

  generated_order_no := next_storefront_order_no('preorder');

  insert into orders (
    order_no, order_type, customer_name, unbound_customer_name, shipping_status, shipping_fee,
    payment_status, status, subtotal, discount_amount, total, source, legacy_payload, user_id
  ) values (
    generated_order_no, 'preorder', v_customer_name, v_unbound_name, 'pending', 0,
    'pending', 'pending', order_subtotal, 0, order_subtotal, 'admin_preorder_budan',
    jsonb_build_object('items', p_items), p_customer_user_id
  )
  returning * into created_order;

  for item in select value from jsonb_array_elements(p_items)
  loop
    v_action := item->>'action';
    v_quantity := floor(coalesce((item->>'quantity')::numeric, 0))::integer;
    v_unit_price := (item->>'unitPrice')::numeric;
    v_purchase_status := coalesce(item->>'purchaseStatus', 'pending');

    select * into resolved from resolve_preorder_budan_target(
      v_action,
      created_order.id,
      nullif(item->>'productId', '')::uuid,
      nullif(item->>'variantId', '')::uuid,
      nullif(item->>'seriesId', '')::uuid,
      item->>'productName',
      item->>'photoUrl',
      v_unit_price
    );

    insert into order_items (
      order_id, product_id, variant_id, product_name, variant_spec,
      unit_price, quantity, product_url, product_type
    ) values (
      created_order.id, resolved.out_product_id, resolved.out_variant_id, resolved.out_product_name, resolved.out_variant_spec,
      v_unit_price, v_quantity, null, 'preorder'
    )
    returning id into created_item_id;

    insert into preorder_item_fulfillments (order_item_id, status, is_budan, classify_status, confirmed_at, arrived_at)
    values (
      created_item_id, v_purchase_status, true, 'classified',
      case when v_purchase_status in ('confirmed', 'arrived') then now() else null end,
      case when v_purchase_status = 'arrived' then now() else null end
    );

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

revoke all on function create_admin_preorder_budan(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function create_admin_preorder_budan(uuid, text, jsonb) to service_role;

-- ── 3. 綁定LINE（後台「匯款」頁，把沒連LINE的補單客人接到一個會員）──
-- 只動 unbound_customer_name 完全吻合、而且目前還沒有 user_id 的預購
-- 訂單——避免誤動到名字剛好相同、但其實是別人、已經自己走過其他入口
-- 補單的訂單。找不到任何符合的訂單直接丟例外，讓後台知道這次綁定沒有
-- 真的生效（很可能是名字打錯字），不要默默回傳成功。
create or replace function bind_preorder_budan_customer(p_customer_name text, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_name text := nullif(trim(coalesce(p_customer_name, '')), '');
  v_count integer;
begin
  if v_name is null then
    raise exception 'customer_name_required';
  end if;
  if p_user_id is null then
    raise exception 'user_id_required';
  end if;

  update orders
    set user_id = p_user_id, unbound_customer_name = null
    where unbound_customer_name = v_name
      and user_id is null
      and order_type = 'preorder';

  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'no_matching_orders';
  end if;

  return jsonb_build_object('count', v_count);
end;
$$;

revoke all on function bind_preorder_budan_customer(text, uuid) from public, anon, authenticated;
grant execute on function bind_preorder_budan_customer(text, uuid) to service_role;

commit;
