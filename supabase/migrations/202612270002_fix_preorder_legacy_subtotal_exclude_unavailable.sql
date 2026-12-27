-- 修正 202612270001：update_preorder_legacy_order 算 orders.subtotal/total
-- 時用 sum(unit_price*quantity) 把「未買到」(unavailable)、「已取消」
-- (cancelled) 的商品也算進去，導致這兩欄存的金額比實際應該的虛高。
--
-- GET /api/backend/community/preorder-legacy（src/app/api/backend/
-- community/preorder-legacy/route.ts:122）算舊單表格顯示用的 subtotal
-- 時，本來就排除 preorder_item_fulfillments.status 是 unavailable／
-- cancelled 的商品；舊單畫面、催款複製文字看到的數字因為走這支 GET
-- 自己重算，一直都是對的，使用者不會看到錯誤數字。但 orders.subtotal／
-- total 這兩欄本身被 202612270001 存成虛高的值——目前沒有畫面直接讀
-- 這兩欄，可是以後如果有帳表/報表直接拿這兩欄加總，金額會對不上。
--
-- 這裡只改 v_subtotal 的計算方式（改成 left join
-- preorder_item_fulfillments 排除 unavailable/cancelled，跟 GET 路由
-- 同一套排除邏輯；用 left join + coalesce(status,'pending') 是因為
-- preorder_item_fulfillments 理論上每個 order_item 都有一筆（1:1
-- primary key），但跟 GET 路由「找不到 fulfillment 就當 pending」的
-- 容錯邏輯保持一致，不假設一定存在），其餘邏輯（驗證、update
-- order_items/preorder_item_fulfillments、payable 計算、revoke/grant）
-- 完全不動，整支函式用 create or replace 覆蓋，簽名不變。

begin;

create or replace function update_preorder_legacy_order(
  p_order_id uuid,
  p_items jsonb,
  p_remit_status text,
  p_remit_note text,
  p_payable numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  order_record orders%rowtype;
  item jsonb;
  v_item_id uuid;
  v_price numeric(12, 2);
  v_qty numeric;
  v_status text;
  v_count integer;
  v_subtotal numeric(12, 2) := 0;
  v_payable numeric(12, 2);
begin
  if p_order_id is null then
    raise exception 'order_id_required';
  end if;
  if p_remit_status not in ('paid', 'unpaid', 'cod', 'cancelled') then
    raise exception 'invalid_remit_status';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'invalid_items';
  end if;

  select * into order_record from orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if order_record.order_type <> 'preorder' or order_record.source <> 'legacy_import' then
    raise exception 'not_legacy_order';
  end if;

  for item in select value from jsonb_array_elements(p_items) loop
    v_item_id := nullif(item->>'itemId', '')::uuid;
    v_price := (item->>'unitPrice')::numeric;
    v_qty := (item->>'quantity')::numeric;
    v_status := item->>'status';

    if v_item_id is null then
      raise exception 'item_id_required';
    end if;
    if v_price is null or v_price < 0 then
      raise exception 'invalid_unit_price';
    end if;
    if v_qty is null or v_qty < 0 or v_qty <> floor(v_qty) then
      raise exception 'invalid_quantity';
    end if;
    if v_status not in ('pending', 'confirmed', 'arrived', 'unavailable', 'cancelled') then
      raise exception 'invalid_item_status';
    end if;

    update order_items
      set unit_price = v_price, quantity = v_qty::integer
      where id = v_item_id and order_id = p_order_id;
    get diagnostics v_count = row_count;
    if v_count = 0 then
      raise exception 'item_not_found';
    end if;

    update preorder_item_fulfillments
      set status = v_status,
          confirmed_at = case when v_status in ('confirmed', 'arrived') then coalesce(confirmed_at, now()) else null end,
          arrived_at = case when v_status = 'arrived' then coalesce(arrived_at, now()) else null end,
          cancelled_at = case when v_status = 'cancelled' then coalesce(cancelled_at, now()) else null end,
          paid_amount = case
            when p_remit_status = 'paid' and v_status in ('confirmed', 'arrived') then v_price * v_qty::integer
            else 0
          end
      where order_item_id = v_item_id;
  end loop;

  -- 比照 GET 路由：排除 unavailable/cancelled 商品，兩邊算法對齊。
  select coalesce(sum(oi.unit_price * oi.quantity), 0)
    into v_subtotal
    from order_items oi
    left join preorder_item_fulfillments f on f.order_item_id = oi.id
    where oi.order_id = p_order_id
      and coalesce(f.status, 'pending') not in ('unavailable', 'cancelled');

  v_payable := greatest(0, coalesce(p_payable, 0));

  update orders
    set legacy_remit_status = p_remit_status,
        legacy_remit_note = nullif(trim(coalesce(p_remit_note, '')), ''),
        legacy_payable = v_payable,
        subtotal = v_subtotal,
        total = v_subtotal
    where id = p_order_id;

  return jsonb_build_object('orderId', p_order_id, 'subtotal', v_subtotal, 'payable', v_payable);
end;
$$;

revoke all on function update_preorder_legacy_order(uuid, jsonb, text, text, numeric) from public, anon, authenticated;
grant execute on function update_preorder_legacy_order(uuid, jsonb, text, text, numeric) to service_role;

commit;
