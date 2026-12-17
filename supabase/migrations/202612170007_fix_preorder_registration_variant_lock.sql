-- 緊急修正：LINE 預購視窗下單，只要商品有規格就一律失敗。
--
-- 原因：202612160001（規格顯示開關）在 create_preorder_registration_for_line_user()
-- 裡寫了
--   select count(*) into v_hidden_variant_count ... for update;
-- PostgreSQL 不允許對聚合函式（count(*)）的結果加 FOR UPDATE，
-- 會丟出 0A000「FOR UPDATE is not allowed with aggregate functions」，
-- 整筆預購送出失敗（客人看到「送出失敗，請稍後再試一次。」）。
-- 已在 Staging 重現（2026-12-17）。
--
-- 修法：跟同一支函式前面鎖 products 的寫法一樣，先用 perform ... for update
-- 鎖住規格列，再用不帶 FOR UPDATE 的 count(*) 數被關掉的規格。
-- 其餘內容與 202612160001 完全相同。
--
-- 需要在 Staging 和 Production 都手動執行。沒有新增函式，權限照舊只給 service_role。

begin;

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
    -- 先鎖規格列，再另外數（count(*) 不能加 FOR UPDATE）。
    perform id from product_variants where id = any(v_variant_ids) order by id for update;
    select count(*) into v_hidden_variant_count
      from product_variants
      where id = any(v_variant_ids) and is_visible = false;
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

-- 驗證（預期 true：函式裡已經沒有「count(*) ... for update」的寫法）
select pg_get_functiondef('public.create_preorder_registration_for_line_user(uuid, jsonb)'::regprocedure)
  like '%perform id from product_variants where id = any(v_variant_ids) order by id for update%' as fixed;
