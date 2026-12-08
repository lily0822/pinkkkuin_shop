begin;

alter table public.products add column if not exists preorder_sort_order integer;

-- A display-only change must not turn into a product edit timestamp.
drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at
  before update on public.products
  for each row when (
    old.preorder_sort_order is not distinct from new.preorder_sort_order
    or (to_jsonb(old) - 'preorder_sort_order') is distinct from (to_jsonb(new) - 'preorder_sort_order')
  )
  execute function public.set_updated_at();

-- Seed each series in the order customers currently see, with space for inserts.
with positions as (
  select id, (row_number() over (partition by series_id order by created_at desc, id) * 10)::integer as position
  from public.products
  where product_type = 'preorder' and series_id is not null
)
update public.products p set preorder_sort_order = positions.position
from positions where p.id = positions.id and p.preorder_sort_order is null;

create index if not exists products_preorder_display_order_idx
  on public.products (series_id, preorder_sort_order, created_at desc)
  where product_type = 'preorder';

grant select (preorder_sort_order) on public.products to anon, authenticated;

create or replace function public.append_preorder_product_sort()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.product_type <> 'preorder' or new.series_id is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.preorder_sort_order is not null then return new; end if;
  elsif new.series_id is not distinct from old.series_id then
    return new;
  end if;
  select least(coalesce(max(p.preorder_sort_order), 0)::bigint + 10, 2147483647)::integer
    into new.preorder_sort_order
  from products p where p.series_id = new.series_id and p.product_type = 'preorder';
  return new;
end;
$$;
revoke execute on function public.append_preorder_product_sort() from public, anon, authenticated;
grant execute on function public.append_preorder_product_sort() to service_role;

drop trigger if exists preorder_product_append_sort on public.products;
create trigger preorder_product_append_sort
  before insert or update of series_id on public.products
  for each row execute function public.append_preorder_product_sort();

create or replace function public.set_preorder_catalog_sort(p_series_id uuid, p_rows jsonb)
returns integer
language plpgsql
set search_path = public
as $$
declare
  expected integer;
  updated integer;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'invalid_sort_rows' using errcode = '22023';
  end if;
  expected := jsonb_array_length(p_rows);
  if expected not between 1 and 2000
     or exists (select 1 from jsonb_to_recordset(p_rows) as x(id uuid, position integer)
                where id is null or position is null or position < 0)
     or (select count(distinct id) from jsonb_to_recordset(p_rows) as x(id uuid)) <> expected then
    raise exception 'invalid_sort_rows' using errcode = '22023';
  end if;

  if p_series_id is null then
    update product_series s set sort_order = x.position
      from jsonb_to_recordset(p_rows) as x(id uuid, position integer)
     where s.id = x.id;
  else
    perform p.id
      from products p
      join jsonb_to_recordset(p_rows) as x(id uuid, position integer) on x.id = p.id
     where p.product_type = 'preorder' and p.series_id = p_series_id
     order by p.id for update of p;
    get diagnostics updated = row_count;
    if updated <> expected then
      raise exception 'sort_targets_changed' using errcode = 'P0001';
    end if;
    update products p set preorder_sort_order = x.position
      from jsonb_to_recordset(p_rows) as x(id uuid, position integer)
     where p.id = x.id and p.product_type = 'preorder' and p.series_id = p_series_id
       and p.preorder_sort_order is distinct from x.position;
    return expected;
  end if;

  get diagnostics updated = row_count;
  if updated <> expected then
    raise exception 'sort_targets_changed' using errcode = 'P0001';
  end if;
  return updated;
end;
$$;
revoke execute on function public.set_preorder_catalog_sort(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.set_preorder_catalog_sort(uuid, jsonb) to service_role;

commit;
