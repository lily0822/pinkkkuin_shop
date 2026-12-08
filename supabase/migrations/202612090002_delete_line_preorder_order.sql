begin;

alter table public.orders add column if not exists preorder_deleted_at timestamptz;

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
    set stock_quantity = coalesce(v.stock_quantity, 0) + restore.quantity,
        status = case when v.status = 'sold_out' and coalesce(v.stock_quantity, 0) + restore.quantity > 0 then 'active' else v.status end,
        updated_at = now()
    from restore where v.id = restore.variant_id;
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

commit;
