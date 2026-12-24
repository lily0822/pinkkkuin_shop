-- 預購訂單「買到部分」拆單。
--
-- 情境：客人下單 3 個，只買到 2 個。後台在「預購訂單」列表把採購狀態改
-- 選「買到部分」、填「買到幾個」，這支函式把原本那一列 order_items 拆成
-- 兩列：
--   1. 原本那列：數量改成「買到的數量」，狀態一律變成已買到（如果原本
--      已經是「已到貨」才維持已到貨，跟 set_preorder_item_status 同一套
--      狀態機規則）。
--   2. 新增一列：數量＝沒買到的數量，狀態固定「未買到」，同一張訂單、
--      同商品、同規格、同單價、同系列（靠 capture_preorder_catalog_
--      snapshot 既有的 trigger 自動補 catalog_snapshot，不用手動複製），
--      補單標記（is_budan）、備註（internal_note）一起複製。
--
-- 限制（跟現有「改成未買到」同一套，故意保持一致）：
--   - 數量至少 2（否則沒東西可以拆）。
--   - 買到數量要落在 1 ~ (數量-1) 之間。
--   - 只有還沒進入匯款流程的列可以拆（paid_amount = 0 且 remittance_id
--     為空）。
--   - 只有待採購／已買到／已到貨可以拆；已取消、未買到不能再拆。
--
-- 名額（preorder_quota）：跟現有「改成未買到」一樣完全不碰——quota 只在
-- 下單當下扣一次、取消訂單/項目才會還原，「未買到」本來就不會把 quota
-- 還回去，這支函式的拆單前後總數量不變（2+1=3），不需要也不應該另外
-- 調整 quota。
--
-- 小計／總額：訂單的 subtotal／total 用「這張訂單所有 order_items 的
-- subtotal 總和」重算，並保留原本 total 跟 subtotal 之間的差額（運費/
-- 折扣），跟 create_admin_preorder_budan 當初建立訂單時的算法（sum(單價
-- ×數量)）維持同一個精神。
--
-- 這支 SQL 不會自動套用到任何環境，需要之後在 Staging／Production 手動
-- 執行，接在 202612240003 之後。

begin;

create or replace function public.split_preorder_item_partial(p_order_item_id uuid, p_bought_qty integer)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  item_record order_items%rowtype;
  fulfillment_record preorder_item_fulfillments%rowtype;
  v_remaining_qty integer;
  v_new_status text;
  v_new_item_id uuid;
begin
  if p_order_item_id is null then
    raise exception 'order_item_id_required';
  end if;
  if p_bought_qty is null or p_bought_qty < 1 then
    raise exception 'bought_qty_required';
  end if;

  select oi.* into item_record from order_items oi where oi.id = p_order_item_id for update;
  if not found then
    raise exception 'item_not_found';
  end if;

  if item_record.quantity < 2 then
    raise exception 'quantity_too_small';
  end if;
  if p_bought_qty >= item_record.quantity then
    raise exception 'bought_qty_out_of_range';
  end if;

  select * into fulfillment_record from preorder_item_fulfillments where order_item_id = p_order_item_id for update;
  if not found then
    raise exception 'fulfillment_not_found';
  end if;
  if fulfillment_record.status not in ('pending', 'confirmed', 'arrived') then
    raise exception 'invalid_status';
  end if;
  if fulfillment_record.paid_amount <> 0 or fulfillment_record.remittance_id is not null then
    raise exception 'already_paid';
  end if;

  v_remaining_qty := item_record.quantity - p_bought_qty;
  v_new_status := case when fulfillment_record.status = 'arrived' then 'arrived' else 'confirmed' end;

  -- 原本那列：數量改成買到的數量，狀態照上面算出的規則更新（跟
  -- set_preorder_item_status 同一套 confirmed_at/arrived_at 規則）。
  update order_items set quantity = p_bought_qty where id = p_order_item_id;

  update preorder_item_fulfillments
     set status = v_new_status,
         confirmed_at = case when v_new_status in ('confirmed', 'arrived') then coalesce(confirmed_at, now()) else null end,
         arrived_at = case when v_new_status = 'arrived' then coalesce(arrived_at, now()) else null end
   where order_item_id = p_order_item_id;

  -- 新增那列：數量＝沒買到的數量，狀態固定「未買到」，同訂單/商品/規格/
  -- 單價/系列，is_budan、internal_note 一起複製；catalog_snapshot 交給
  -- preorder_capture_catalog trigger 自動補，不手動複製（避免複製到
  -- 過期快照）。
  -- created_at 刻意複製原本那列的時間（不是 now()）：後台列表（按系列／
  -- 按訂單）都是照 created_at 排序分組，兩列 created_at 完全相同，排序時
  -- 才會黏在一起，不會因為拆單時間比較晚被排到最後面、跟原本那行分開。
  insert into order_items (
    order_id, product_id, variant_id, product_name, variant_spec,
    unit_price, quantity, product_url, product_type, created_at
  ) values (
    item_record.order_id, item_record.product_id, item_record.variant_id, item_record.product_name, item_record.variant_spec,
    item_record.unit_price, v_remaining_qty, item_record.product_url, item_record.product_type, item_record.created_at
  )
  returning id into v_new_item_id;

  insert into preorder_item_fulfillments (order_item_id, status, is_budan, internal_note)
  values (v_new_item_id, 'unavailable', fulfillment_record.is_budan, fulfillment_record.internal_note);

  update orders o
     set total = o.total - o.subtotal + agg.new_subtotal,
         subtotal = agg.new_subtotal
    from (
      select order_id, sum(subtotal) as new_subtotal
        from order_items
       where order_id = item_record.order_id
       group by order_id
    ) agg
   where o.id = agg.order_id;

  return jsonb_build_object(
    'boughtItemId', p_order_item_id,
    'boughtQty', p_bought_qty,
    'boughtStatus', v_new_status,
    'unavailableItemId', v_new_item_id,
    'unavailableQty', v_remaining_qty
  );
end;
$$;

revoke all on function public.split_preorder_item_partial(uuid, integer) from public, anon, authenticated;
grant execute on function public.split_preorder_item_partial(uuid, integer) to service_role;

commit;
