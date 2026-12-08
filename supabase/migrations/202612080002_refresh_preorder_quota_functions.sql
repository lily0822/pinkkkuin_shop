-- Refresh the preorder functions without replaying the series column rename.
-- This is safe when the quota-aware function definitions are already installed.
begin;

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
       where id = (item->>'variantId')::uuid;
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

revoke all on function create_preorder_registration_core(uuid, jsonb) from public, anon, authenticated;
grant execute on function create_preorder_registration_core(uuid, jsonb) to service_role;

-- ── 6. cancel_preorder_item：preorder_quota 是 null 的不限名額商品，
--    取消時不要把 null 還原成一個數字（之前 coalesce(preorder_quota, 0)
--    + quantity 會把「不限名額」誤變成「只剩幾件」）──────────────────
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

revoke all on function cancel_preorder_item(uuid, uuid) from public, anon, authenticated;
grant execute on function cancel_preorder_item(uuid, uuid) to service_role;

commit;
