-- 連線場次「開啟」開關：原本「現在是哪一場連線」是 starts_at／ends_at
-- 跟現在時間自動算出來的；改成後台手動開關，同一時間只能有一場
-- is_active = true，開新的自動關舊的。starts_at／ends_at 保留、仍為
-- 必填、既有的時間重疊 exclusion constraint 不動，但不再決定「能不能
-- 下單／許願」——那件事以 is_active 為準。
--
-- 執行前檢查（人工確認下面的回填邏輯會抓到哪一場）：
--   select id, name, starts_at, ends_at
--     from public.community_livestream_sessions
--     where ends_at > now()
--     order by starts_at asc;

-- 1) 新欄位。
alter table public.community_livestream_sessions
  add column if not exists is_active boolean not null default false;
alter table public.community_livestream_sessions
  add column if not exists last_activated_at timestamptz null;

-- 2) 同一時間最多一場 is_active = true——在常數表達式 (true) 上建唯一
--    索引，篩選條件 where is_active 只讓「開啟中」的那幾列進索引，這些
--    列的索引鍵全部是同一個值 true，所以超過一列就會違反唯一限制。
create unique index if not exists community_livestream_sessions_active_unique_idx
  on public.community_livestream_sessions ((true))
  where is_active;

-- 3) 開啟／關閉的兩支函式。set_active 在同一個交易內先把其他場次關掉
--    再開指定場次，找不到場次要丟出可讀的錯誤；deactivate 只關指定
--    場次。兩支都是 security definer，só revoke 再只 grant service_role
--    （AGENTS.md 規則 12——Supabase 建函式預設會多給 anon/authenticated
--    執行權，只 revoke from public 不夠，要連這兩個角色一起 revoke）。
create or replace function public.set_active_livestream_session(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.community_livestream_sessions where id = p_session_id) then
    raise exception '找不到這個連線場次（id=%）', p_session_id;
  end if;

  update public.community_livestream_sessions
    set is_active = false
    where is_active and id <> p_session_id;

  update public.community_livestream_sessions
    set is_active = true, last_activated_at = now()
    where id = p_session_id;
end;
$$;

revoke all on function public.set_active_livestream_session(uuid) from public;
revoke all on function public.set_active_livestream_session(uuid) from anon;
revoke all on function public.set_active_livestream_session(uuid) from authenticated;
grant execute on function public.set_active_livestream_session(uuid) to service_role;

create or replace function public.deactivate_livestream_session(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.community_livestream_sessions where id = p_session_id) then
    raise exception '找不到這個連線場次（id=%）', p_session_id;
  end if;

  update public.community_livestream_sessions
    set is_active = false
    where id = p_session_id;
end;
$$;

revoke all on function public.deactivate_livestream_session(uuid) from public;
revoke all on function public.deactivate_livestream_session(uuid) from anon;
revoke all on function public.deactivate_livestream_session(uuid) from authenticated;
grant execute on function public.deactivate_livestream_session(uuid) to service_role;

-- 4) 上線不中斷：這支 migration 套用的當下，把「目前進行中」的場次設成
--    開啟；沒有進行中的場次，就開「最快要開始」的未來場次；兩者都沒有
--    就全部維持關閉（等後台手動開）。冪等：只在「目前完全沒有任何場次
--    是開啟狀態」時才動作——正常情況下這支 migration 只會套用一次，這
--    個 guard 是為了在 Staging 上手動重跑這個檔案做測試時，不會覆蓋掉
--    後台已經手動切換過的開關狀態。
do $$
declare
  v_current_id uuid;
  v_next_id uuid;
begin
  if exists (select 1 from public.community_livestream_sessions where is_active) then
    return;
  end if;

  select id into v_current_id
    from public.community_livestream_sessions
    where starts_at <= now() and ends_at > now()
    order by starts_at desc
    limit 1;

  if v_current_id is not null then
    update public.community_livestream_sessions
      set is_active = true, last_activated_at = now()
      where id = v_current_id;
    return;
  end if;

  select id into v_next_id
    from public.community_livestream_sessions
    where starts_at > now()
    order by starts_at asc
    limit 1;

  if v_next_id is not null then
    update public.community_livestream_sessions
      set is_active = true, last_activated_at = now()
      where id = v_next_id;
  end if;
end;
$$;

-- 5) submit_livestream_order（202610290005 那一版）內部自己另外用
--    now() >= starts_at and now() < ends_at 判斷場次是否還能下單——這個
--    時間判斷不能留著，不然場次開啟中但 ends_at 已過時，送單還是會被
--    這支函式擋下來，跟「以開關為準」的需求矛盾。這裡用
--    create or replace 整支複製過來，只改這個判斷式，其他邏輯（含
--    202610280003 修過的「送出後關閉下單模式」行為、202610290005 本身
--    加的 category 處理）原樣保留，不要漏掉任何一段。
create or replace function public.submit_livestream_order(
  p_line_user_id text,
  p_session_id uuid,
  p_items jsonb, -- [{id, quantity, unit_price, category?}]
  p_remove_ids uuid[]
)
returns setof public.community_livestream_orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session_ok boolean;
  v_item jsonb;
  v_id uuid;
  v_quantity integer;
  v_unit_price numeric(12, 2);
  v_category_raw text;
  v_category text;
  v_display_name text;
  v_updated_ids uuid[] := '{}';
begin
  select exists(
    select 1 from public.community_livestream_sessions
    where id = p_session_id and is_active
  ) into v_session_ok;
  if not v_session_ok then
    raise exception 'session_not_active';
  end if;

  if p_remove_ids is not null and array_length(p_remove_ids, 1) > 0 then
    delete from public.community_livestream_orders
      where id = any(p_remove_ids) and line_user_id = p_line_user_id and order_status = 'staged';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_id := nullif(v_item->>'id', '')::uuid;
    v_quantity := (v_item->>'quantity')::integer;
    v_unit_price := (v_item->>'unit_price')::numeric;

    -- 防呆：即使呼叫端（API route）已經驗證過範圍，這裡再擋一次，不信任
    -- 任何進到這支函式裡的輸入。超出範圍的項目直接略過，不中斷整批。
    if v_id is null or v_quantity is null or v_quantity < 1 or v_quantity > 99
       or v_unit_price is null or v_unit_price <= 0 then
      continue;
    end if;

    if v_item ? 'category' then
      v_category_raw := v_item->>'category';
      v_category := case when v_category_raw in ('general', 'gacha') then v_category_raw else 'general' end;
    else
      v_category := null; -- 沒帶這個欄位，底下用 coalesce 維持原值
    end if;

    select line_display_name into v_display_name
      from public.community_livestream_orders
      where id = v_id and line_user_id = p_line_user_id and order_status = 'staged';
    if v_display_name is null then
      continue; -- 不屬於這個客人、已經處理過（重複送出）、或已被移除
    end if;

    update public.community_livestream_orders
      set quantity = v_quantity,
          customer_unit_price = v_unit_price,
          product_category = coalesce(v_category, product_category),
          order_status = 'submitted',
          session_id = p_session_id,
          submitted_at = now(),
          product_name = coalesce(
            product_name,
            v_display_name || '-商品' || public.increment_livestream_product_number(p_line_user_id)
          )
      where id = v_id and line_user_id = p_line_user_id and order_status = 'staged';

    v_updated_ids := array_append(v_updated_ids, v_id);
  end loop;

  -- 關閉下單模式（202610280003 修正過的既有行為，這裡原樣保留）。
  update public.community_line_bot_states
    set order_mode = null, order_burst_replied = false
    where line_user_id = p_line_user_id;

  return query
    select * from public.community_livestream_orders
    where id = any(v_updated_ids)
    order by created_at asc;
end;
$$;

revoke all on function public.submit_livestream_order(text, uuid, jsonb, uuid[]) from public;
revoke all on function public.submit_livestream_order(text, uuid, jsonb, uuid[]) from anon;
revoke all on function public.submit_livestream_order(text, uuid, jsonb, uuid[]) from authenticated;
grant execute on function public.submit_livestream_order(text, uuid, jsonb, uuid[]) to service_role;

-- 執行後檢查（應該剛好 0 或 1 筆 is_active = true；不會是 2 筆以上，
-- index 會擋住）：
--   select id, name, starts_at, ends_at, is_active, last_activated_at
--     from public.community_livestream_sessions
--     where is_active;
