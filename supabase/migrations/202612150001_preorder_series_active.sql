begin;

-- 預購系列上架開關：product_series 新增 is_active。兩步驟是刻意的
-- （使用者明確要求，不要省略成一步到位的 default false）——
-- 第一步 default true 讓加欄位那一刻，既有系列全部維持「上架」，不會
-- 因為補這個欄位就突然全部憑空消失；第二步才把 column default 改成
-- false，只影響「這個 ALTER 之後才新 INSERT、而且 INSERT 時沒有明確帶
-- is_active 值」的新系列，讓新建立的系列預設是關閉的（上架要後台手動
-- 開）。
alter table public.product_series
  add column if not exists is_active boolean not null default true;
alter table public.product_series
  alter column is_active set default false;

-- 欄位層級保護現況（這裡刻意不另外加 grant/revoke，原因如下）：
-- product_series 的 table-level grant 是 202610180001 定的——
-- anon/authenticated 只有 select，insert/update/delete 只給
-- service_role；這張表唯一用過「欄位層級」revoke select 的例子是
-- discount_rate（202612040002/202612050001），那是因為那欄是後台專用
-- 財務資訊，特意不讓前台讀到。is_active 剛好相反：前台（LINE 預購
-- 視窗、/category/preorder）本來就需要讀這個欄位來判斷系列要不要顯示，
-- 不需要也不應該 revoke 它的 select；write 的部分，anon/authenticated
-- 從頭到尾對這張表就沒有 insert/update 權限，is_active 天生繼承這個
-- table-level 的保護，不需要額外的 column-level revoke。

-- create_preorder_registration_for_line_user（202612080003 那一版）在
-- 「同一張訂單只能包含同一個系列」的檢查之後，一併檢查這個系列是否
-- 上架：系列已經解析出 v_series_id 時，順便把它跟其他商品列一起鎖住
-- （沿用既有註解講的「鎖同一批列，避免檢查完之後系列被改掉」的理由），
-- 沒有上架就視同系列未開放，用既有「已經截止預購」那組文案報錯（不是
-- 新造一種錯誤訊息）。create_preorder_registration_core 本身沒有
-- 呼叫端直接呼叫（全專案只有這支 LINE 包裝函式在用），所以只改這裡。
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

  return create_preorder_registration_core(p_user_id, p_items);
end;
$$;
revoke execute on function public.create_preorder_registration_for_line_user(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.create_preorder_registration_for_line_user(uuid, jsonb) to service_role;

commit;
