begin;

alter table public.preorder_item_fulfillments
  add column if not exists internal_note text not null default ''
    check (char_length(internal_note) <= 500),
  add column if not exists catalog_snapshot jsonb;

alter table public.preorder_item_fulfillments
  drop constraint if exists preorder_item_fulfillments_status_check;
alter table public.preorder_item_fulfillments
  add constraint preorder_item_fulfillments_status_check
  check (status in ('pending', 'confirmed', 'arrived', 'cancelled', 'unavailable'));

create or replace function public.capture_preorder_catalog_snapshot()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  select jsonb_build_object('seriesId', p.series_id, 'seriesName', s.name, 'imageUrl', p.image_url)
    into new.catalog_snapshot
    from order_items oi
    join products p on p.id = oi.product_id
    left join product_series s on s.id = p.series_id
   where oi.id = new.order_item_id;
  return new;
end;
$$;
revoke execute on function public.capture_preorder_catalog_snapshot() from public, anon, authenticated;
grant execute on function public.capture_preorder_catalog_snapshot() to service_role;

drop trigger if exists preorder_capture_catalog on public.preorder_item_fulfillments;
create trigger preorder_capture_catalog before insert on public.preorder_item_fulfillments
for each row execute function public.capture_preorder_catalog_snapshot();

-- Older LINE registrations predate the per-item fulfillment table.
insert into public.preorder_item_fulfillments (order_item_id, status)
select oi.id, case when o.status = 'cancelled' then 'cancelled' else 'pending' end
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
 where o.order_type = 'preorder' and o.source = 'line_preorder_registration'
   and not exists (select 1 from public.preorder_item_fulfillments f where f.order_item_id = oi.id)
on conflict (order_item_id) do nothing;

update public.preorder_item_fulfillments f
   set catalog_snapshot = jsonb_build_object('seriesId', p.series_id, 'seriesName', s.name, 'imageUrl', p.image_url)
  from public.order_items oi
  join public.products p on p.id = oi.product_id
  left join public.product_series s on s.id = p.series_id
 where f.order_item_id = oi.id and f.catalog_snapshot is null;

create or replace function public.set_preorder_item_status(p_order_item_ids uuid[], p_status text)
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_count integer;
begin
  if p_status is null or p_status not in ('pending', 'confirmed', 'arrived', 'unavailable') then
    raise exception 'invalid_status';
  end if;

  update preorder_item_fulfillments
     set status = p_status,
         confirmed_at = case
           when p_status in ('confirmed', 'arrived') then coalesce(confirmed_at, now())
           else null
         end,
         arrived_at = case when p_status = 'arrived' then coalesce(arrived_at, now()) else null end
   where order_item_id = any(p_order_item_ids)
     and status <> 'cancelled'
     and (p_status in ('confirmed', 'arrived') or (paid_amount = 0 and remittance_id is null));

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function public.set_preorder_item_status(uuid[], text) from public, anon, authenticated;
grant execute on function public.set_preorder_item_status(uuid[], text) to service_role;

create or replace function public.create_preorder_registration_for_line_user(p_user_id uuid, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_product_ids uuid[];
  v_product_count integer;
  v_series_count integer;
  v_all_have_series boolean;
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then
    return create_preorder_registration_core(p_user_id, p_items);
  end if;

  select array_agg(distinct (value->>'productId')::uuid)
    into v_product_ids
    from jsonb_array_elements(p_items);

  -- Lock the same rows as the registration core so a concurrent series edit
  -- cannot invalidate the check before the order is written.
  perform id from products where id = any(v_product_ids) order by id for update;
  select count(*), count(distinct series_id), bool_and(series_id is not null)
    into v_product_count, v_series_count, v_all_have_series
    from products where id = any(v_product_ids);

  if v_product_count <> cardinality(v_product_ids) then
    raise exception '清單裡有商品目前無法登記，請重新整理清單後再試。' using errcode = 'P0001';
  end if;
  if v_series_count <> 1 or v_all_have_series is not true then
    raise exception '每筆預購訂單只能包含同一個系列的商品。' using errcode = 'P0001';
  end if;

  return create_preorder_registration_core(p_user_id, p_items);
end;
$$;
revoke execute on function public.create_preorder_registration_for_line_user(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.create_preorder_registration_for_line_user(uuid, jsonb) to service_role;

commit;
