begin;

-- NULL means unlimited for preorder variants. Existing stock and sold-out quantities are unchanged.
alter table public.product_variants alter column stock_quantity drop not null;

create or replace function public.create_preorder_registration_core(p_user_id uuid, p_items jsonb)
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
  v_variant_quantity bigint;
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

      if variant_record.stock_quantity is not null then
        select sum((value->>'quantity')::integer) into v_variant_quantity
        from jsonb_array_elements(p_items)
        where (value->>'variantId')::uuid = variant_record.id;
        if v_variant_quantity > variant_record.stock_quantity then
          raise exception '商品名額不足，請重新確認登記數量。' using errcode = 'P0001';
        end if;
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
      if product_record.preorder_quota is null and exists (
        select 1 from product_variants v
        where v.product_id = product_record.id and v.status <> 'draft'
          and (v.stock_quantity is null or v.spec <> '預設款')
      ) then
        raise exception '請先選擇商品規格。' using errcode = 'P0001';
      end if;

      -- null＝不限名額：完全不檢查，不像之前 coalesce(..., 0) 會把「沒填
      -- 名額」誤判成「0件可登記」而整個擋下。
      if product_record.preorder_quota is not null and (item->>'quantity')::integer > product_record.preorder_quota then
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
       where id = (item->>'variantId')::uuid and stock_quantity is not null;
    else
      -- preorder_quota 是 null 的商品（不限名額）這裡完全不扣、不碰
      -- status，跟上面「不檢查」是同一套語意的兩端。
      update products
         set preorder_quota = preorder_quota - ((item->>'quantity')::integer),
             status = case when preorder_quota - ((item->>'quantity')::integer) <= 0 then 'sold_out'::product_status else status end
       where id = (item->>'productId')::uuid
         and preorder_quota is not null;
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

revoke execute on function public.create_preorder_registration_core(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.create_preorder_registration_core(uuid, jsonb) to service_role;

create or replace function public.cancel_preorder_item(p_user_id uuid, p_order_item_id uuid)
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
      set stock_quantity = stock_quantity + item_record.quantity,
          status = case when status = 'sold_out'::product_status then 'active'::product_status else status end,
          updated_at = now()
      where id = item_record.variant_id and stock_quantity is not null;
  else
    update products
      set preorder_quota = preorder_quota + item_record.quantity,
          status = case when status = 'sold_out'::product_status then 'active'::product_status else status end,
          updated_at = now()
      where id = item_record.product_id
        and preorder_quota is not null;
  end if;

  update preorder_item_fulfillments
    set status = 'cancelled', cancelled_at = now()
    where order_item_id = p_order_item_id;

  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.cancel_preorder_item(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cancel_preorder_item(uuid, uuid) to service_role;

create or replace function public.delete_line_preorder_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  target_order public.orders%rowtype;
  item_ids uuid[];
begin
  select * into target_order
  from public.orders
  where id = p_order_id and order_type = 'preorder' and source = 'line_preorder_registration'
  for update;

  if not found then
    raise exception '找不到這筆 LINE 預購訂單。' using errcode = 'P0002';
  end if;
  if target_order.preorder_deleted_at is not null then
    return;
  end if;
  if target_order.status in ('paid', 'shipped', 'completed')
      or target_order.payment_status in ('paid', 'refunded')
      or target_order.shipping_status in ('shipped', 'completed') then
    raise exception '已付款、已退款、已出貨或已完成的訂單無法刪除。' using errcode = 'P0001';
  end if;

  -- Lock items before fulfillments, matching customer-side item cancellation.
  select array(select id from public.order_items where order_id = p_order_id order by id for update)
    into item_ids;
  perform order_item_id from public.preorder_item_fulfillments
  where order_item_id = any(item_ids) order by order_item_id for update;

  if cardinality(item_ids) = 0 or exists (
    select 1 from public.order_items oi
    left join public.preorder_item_fulfillments f on f.order_item_id = oi.id
    where oi.id = any(item_ids)
      and (oi.product_type is distinct from 'preorder' or f.order_item_id is null)
  ) then
    raise exception '訂單的預購品項資料不完整，無法刪除。' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.preorder_item_fulfillments
    where order_item_id = any(item_ids) and (paid_amount > 0 or remittance_id is not null)
  ) or exists (
    select 1 from public.preorder_remittances where order_item_ids && item_ids
  ) then
    raise exception '已有匯款紀錄的訂單無法刪除。' using errcode = 'P0001';
  end if;

  if target_order.status <> 'cancelled' then
    -- Registration locks products before variants. Keep that order and leave unlimited quotas null.
    perform p.id from public.products p
    where p.id in (select oi.product_id from public.order_items oi where oi.id = any(item_ids))
    order by p.id for update;

    with restore as (
      select oi.product_id, sum(oi.quantity)::integer as quantity
      from public.order_items oi
      join public.preorder_item_fulfillments f on f.order_item_id = oi.id
      -- A removed variant clears the FK but keeps its saved specification.
      where oi.id = any(item_ids) and oi.variant_id is null and oi.variant_spec is null and f.status <> 'cancelled'
      group by oi.product_id
    )
    update public.products p
    set preorder_quota = p.preorder_quota + restore.quantity,
        status = case when p.status = 'sold_out' and p.preorder_quota + restore.quantity > 0 then 'active' else p.status end,
        updated_at = now()
    from restore where p.id = restore.product_id and p.preorder_quota is not null;

    with restore as (
      select oi.variant_id, sum(oi.quantity)::integer as quantity
      from public.order_items oi
      join public.preorder_item_fulfillments f on f.order_item_id = oi.id
      where oi.id = any(item_ids) and oi.variant_id is not null and f.status <> 'cancelled'
      group by oi.variant_id
    )
    update public.product_variants v
    set stock_quantity = v.stock_quantity + restore.quantity,
        status = case when v.status = 'sold_out' and v.stock_quantity + restore.quantity > 0 then 'active' else v.status end,
        updated_at = now()
    from restore where v.id = restore.variant_id and v.stock_quantity is not null;
  end if;

  update public.preorder_item_fulfillments
  set status = 'cancelled', cancelled_at = now()
  where order_item_id = any(item_ids) and status <> 'cancelled';

  update public.orders
  set status = 'cancelled', shipping_status = 'cancelled', preorder_deleted_at = now(),
      cancelled_at = coalesce(cancelled_at, now()),
      cancel_reason = coalesce(cancel_reason, '後台刪除預購訂單'), updated_at = now()
  where id = p_order_id;
end;
$$;

revoke execute on function public.delete_line_preorder_order(uuid) from public, anon, authenticated;
grant execute on function public.delete_line_preorder_order(uuid) to service_role;

-- Installations can have different shipping rules in create_storefront_order.
-- Patch only the variant quota checks so the deployed checkout rules stay in place.
do $patch$
declare
  definition text := pg_get_functiondef('public.create_storefront_order(jsonb)'::regprocedure);
  validation text := 'if requested_quantity > coalesce(variant_record.stock_quantity, 0) then';
  decrement text := $fragment$where id = (item->>'variantId')::uuid;$fragment$;
  validation_with_unlimited text := $fragment$if (product_record.product_type <> 'preorder' or variant_record.stock_quantity is not null)
        and requested_quantity > coalesce(variant_record.stock_quantity, 0) then$fragment$;
  decrement_with_unlimited text := $fragment$where id = (item->>'variantId')::uuid and stock_quantity is not null;$fragment$;
begin
  if strpos(definition, validation_with_unlimited) > 0 and strpos(definition, decrement_with_unlimited) > 0 then
    return;
  end if;
  if (length(definition) - length(replace(definition, validation, ''))) <> length(validation)
      or (length(definition) - length(replace(definition, decrement, ''))) <> length(decrement) then
    raise exception 'Unexpected checkout variant quota definitions';
  end if;
  definition := replace(definition, validation, validation_with_unlimited);
  definition := replace(definition, decrement, decrement_with_unlimited);
  execute definition;
end;
$patch$;

revoke execute on function public.create_storefront_order(jsonb) from public, anon, authenticated;
grant execute on function public.create_storefront_order(jsonb) to service_role;

create or replace function public.cancel_storefront_order(
  p_order_id uuid,
  p_cancel_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  target_order orders%rowtype;
  item_record order_items%rowtype;
  reason text := nullif(trim(coalesce(p_cancel_reason, '')), '');
begin
  if reason is null then
    raise exception 'Cancel reason is required.' using errcode = 'P0001';
  end if;

  select * into target_order
  from orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found.' using errcode = 'P0001';
  end if;

  if target_order.status = 'cancelled' then
    raise exception 'Order is already cancelled.' using errcode = 'P0001';
  end if;

  if target_order.status = 'completed' then
    raise exception 'Completed orders cannot be cancelled.' using errcode = 'P0001';
  end if;

  for item_record in
    select * from order_items where order_id = p_order_id order by created_at for update
  loop
    if item_record.variant_id is not null then
      update product_variants
      set stock_quantity = coalesce(stock_quantity, 0) + item_record.quantity,
          status = case
            when status = 'sold_out'::product_status then 'active'::product_status
            else status
          end,
          updated_at = now()
      where id = item_record.variant_id and stock_quantity is not null;
    elsif target_order.order_type = 'preorder' then
      update products
      set preorder_quota = coalesce(preorder_quota, 0) + item_record.quantity,
          status = case
            when status = 'sold_out'::product_status then 'active'::product_status
            else status
          end,
          updated_at = now()
      where id = item_record.product_id;
    else
      update products
      set stock_quantity = coalesce(stock_quantity, 0) + item_record.quantity,
          status = case
            when status = 'sold_out'::product_status then 'active'::product_status
            else status
          end,
          updated_at = now()
      where id = item_record.product_id;
    end if;
  end loop;

  update orders
  set status = 'cancelled'::order_status,
      shipping_status = 'cancelled',
      cancel_reason = reason,
      cancelled_at = now(),
      updated_at = now()
  where id = p_order_id
  returning * into target_order;

  return jsonb_build_object(
    'id', target_order.id,
    'orderNo', target_order.order_no,
    'orderType', target_order.order_type,
    'checkoutGroupId', target_order.checkout_group_id,
    'status', target_order.status,
    'paymentStatus', target_order.payment_status,
    'shippingStatus', target_order.shipping_status,
    'cancelReason', target_order.cancel_reason,
    'cancelledAt', target_order.cancelled_at,
    'updatedAt', target_order.updated_at
  );
end;
$$;

revoke execute on function public.cancel_storefront_order(uuid, text) from public, anon, authenticated;
grant execute on function public.cancel_storefront_order(uuid, text) to service_role;

commit;
