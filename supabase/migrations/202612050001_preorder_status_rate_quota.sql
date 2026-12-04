-- 後台統一元件改版，第③段，預購後台相關資料面調整：
-- 1) product_series 新增「下單狀態」「貨運狀態」兩個後台管理用欄位。
-- 2) product_series.discount_percent 改名成 discount_rate，語意從「折扣
--    百分比」改成「折數」（85 代表 ×0.85）——Production 這個欄位目前
--    還沒有人填過值，所以這裡只改欄位名稱/語意/註解，不做資料換算。
-- 3) products 新增「初始價格（日圓）」「存檔當下使用的匯率」兩個欄位，
--    給後台批量新增預購商品時自動算成本價用。
-- 4) preorder_quota 修成「null＝不限名額」：原本的 RPC 用
--    coalesce(preorder_quota, 0)，等於「沒填名額」會被當成 0 件、直接擋下
--    登記——這是這次要修的bug。改成「null 就完全不檢查、不異動這個欄位」，
--    舊商品如果本來就有填實際名額（非 null），行為完全不變。
--    有規格（product_variants.stock_quantity）的商品不受影響，這次只動
--    「沒有規格、商品層級 preorder_quota」這條分支，沒有規格商品本來就是
--    另一條獨立邏輯，不會被這次改動波及。

-- ── 1. 下單狀態／貨運狀態 ────────────────────────────────────────────
-- 「下單狀態」只有這三種值，沒有額外的「未訂貨以外的中間狀態」；預設
-- '未訂貨' 符合新系列建立時「還沒跟日方下單」的起始狀態。
-- 「貨運狀態」需求文件這輪列出來的是「日本出貨/已抵達台灣/已到貨」三個
-- 值（沒有重複列出「未出貨」），但這三個都是「已經出貨之後」的進度，
-- 一個還沒出貨的系列需要有起始狀態可以落——保留「未出貨」當預設值，
-- 跟上一輪任務說明的四個值一致，视為這輪只是列出「後續會變化」的三個
-- 值、不是刻意拿掉預設狀態，如果這個理解有誤請之後再告知調整。
alter table product_series
  add column if not exists order_status text not null default 'not_ordered'
    check (order_status in ('not_ordered', 'ordered', 'cancelled_out_of_stock')),
  add column if not exists shipping_status text not null default 'not_shipped'
    check (shipping_status in ('not_shipped', 'shipped_from_japan', 'arrived_taiwan', 'arrived'));

comment on column product_series.order_status is
  '下單狀態（後台用）：not_ordered=未訂貨 / ordered=已訂貨 / cancelled_out_of_stock=缺貨取消。';
comment on column product_series.shipping_status is
  '貨運狀態（後台用）：not_shipped=未出貨 / shipped_from_japan=日本出貨 / arrived_taiwan=已抵達台灣 / arrived=已到貨。';

-- ── 2. discount_percent → discount_rate（改名＋改語意，不換算資料）──
alter table product_series rename column discount_percent to discount_rate;

comment on column product_series.discount_rate is
  '折數（後台專用，絕不能出現在任何客人端API/頁面/LINE訊息）。語意從
  202612040002 版的「折扣百分比」改成「折數」：85 代表 ×0.85（原價打
  8.5折），不是「打85%折扣」。成本價＝初始價格(日圓) × discount_rate ÷ 100
  × 當下匯率。這次改名當下 Production 這個欄位全部是 null，沒有任何
  既有值需要換算，純粹是欄位名稱/註解/應用層解讀方式的調整。';

-- ── 3. 初始價格（日圓）／存檔時使用的匯率 ───────────────────────────
-- 這兩個欄位只給後台批量新增預購商品時算成本價用，比照 products.cost_price
-- 既有的做法（202610150001），不另外加欄位層級 grant 限制，只靠應用層
-- （service_role、沒有 select(*)）避免流到客人端。
alter table products
  add column if not exists original_price_jpy numeric(12, 2),
  add column if not exists exchange_rate_at_save numeric(10, 4);

comment on column products.original_price_jpy is
  '初始價格（日圓，後台填寫，用來算成本價：初始價格×折數÷100×匯率）。';
comment on column products.exchange_rate_at_save is
  '存檔當下使用的日圓匯率，跟初始價格一起用來算成本價，不是即時匯率。';

-- ── 4. product_series 欄位層級 grant 更新（改名＋新欄位都要重列一次）──
-- order_status/shipping_status 目前的用途只有後台管理列表點選切換，
-- 客人端完全沒有讀取需求，比照 discount_rate 一起排除在外，defense-in-
-- depth，跟折數欄位一樣。
revoke select on product_series from anon, authenticated;
grant select (
  id, name, cover_image_url, sort_order, created_at,
  deadline, japan_ship_year, japan_ship_month, japan_ship_period, preorder_type
) on product_series to anon, authenticated;

-- ── 5. create_preorder_registration_core：preorder_quota null＝不限名額 ──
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
