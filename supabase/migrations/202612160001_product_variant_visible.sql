begin;

-- 規格顯示開關：product_variants 新增 is_visible。單一步驟 default true
-- 就夠（跟 202612150001 系列上架開關的兩步驟不一樣）——這個開關預設
-- 新舊規格都應該是「顯示」，不像系列上架開關那樣新建的要預設關閉，
-- 不需要刻意區分「這個 ALTER 之前就存在」跟「之後新建」的規格。
alter table public.product_variants
  add column if not exists is_visible boolean not null default true;

-- 欄位層級不需要額外 grant/revoke：product_variants 整張表本來就是
-- anon/authenticated 可以 select（前台讀取規格列表本來就要用到），
-- insert/update/delete 只給 service_role，is_visible 天生繼承這個
-- table-level 保護，跟既有的 price、stock_quantity 等欄位待遇一樣。

-- create_preorder_registration_for_line_user（202612150001 那一版，在
-- 系列上架檢查之後）再補一個規格顯示開關檢查：同一個交易內鎖住這批
-- 預購清單裡實際用到的規格列，只要有任何一個 variantId 對應的規格
-- 目前被關掉顯示，就整單擋下——跟系列未上架一樣視為「現在無法登記」，
-- 不新造錯誤訊息種類。create_preorder_registration_core 本身沒有
-- 呼叫端直接呼叫（全專案只有這支 LINE 包裝函式在用），所以只改這裡，
-- 不動 core。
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
  v_series_id uuid;
  v_series_name text;
  v_series_active boolean;
  v_variant_ids uuid[];
  v_hidden_variant_count integer;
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
  select count(*), count(distinct series_id), bool_and(series_id is not null), (array_agg(distinct series_id))[1]
    into v_product_count, v_series_count, v_all_have_series, v_series_id
    from products where id = any(v_product_ids);

  if v_product_count <> cardinality(v_product_ids) then
    raise exception '清單裡有商品目前無法登記，請重新整理清單後再試。' using errcode = 'P0001';
  end if;
  if v_series_count <> 1 or v_all_have_series is not true then
    raise exception '每筆預購訂單只能包含同一個系列的商品。' using errcode = 'P0001';
  end if;

  -- 同一個交易內鎖住這個系列列再讀 is_active，避免檢查通過後、送出前
  -- 系列被後台剛好下架。
  select name, is_active into v_series_name, v_series_active
    from product_series where id = v_series_id for update;
  if v_series_active is not true then
    raise exception '「%」已經截止預購。', coalesce(v_series_name, '這個系列') using errcode = 'P0001';
  end if;

  select array_agg(distinct (value->>'variantId')::uuid)
    into v_variant_ids
    from jsonb_array_elements(p_items)
    where (value->>'variantId') is not null;

  if v_variant_ids is not null and cardinality(v_variant_ids) > 0 then
    select count(*) into v_hidden_variant_count
      from product_variants
      where id = any(v_variant_ids) and is_visible = false
      for update;
    if v_hidden_variant_count > 0 then
      raise exception '清單裡有規格目前無法登記，請重新整理清單後再試。' using errcode = 'P0001';
    end if;
  end if;

  return create_preorder_registration_core(p_user_id, p_items);
end;
$$;
revoke execute on function public.create_preorder_registration_for_line_user(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.create_preorder_registration_for_line_user(uuid, jsonb) to service_role;

commit;
