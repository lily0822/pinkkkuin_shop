-- 金流＋物流整合 階段 1 + 階段 1 補修 + 階段 2
--
-- ⚠️ 這份檔案是「累積版」：階段1、階段1補修(A/B)、階段2(C) 的改動全部
-- 疊在同一支檔案裡，不是三份分開要貼的檔案。不管你之前有沒有貼過舊版，
-- 現在都只需要把這支檔案「完整內容」整段貼到 Staging Supabase 的 SQL
-- Editor 執行一次（create or replace function 會整個覆蓋掉舊版本，
-- 不是疊加），就會是最新、涵蓋全部規則的狀態。這支檔案只是「要手動貼
-- 執行」的檔案，不會被任何程式自動套用、agent 也不會自己執行。套用前
-- 請先確認目前連的是 Staging 專案，不要貼到 Production。
--
-- 這支 function 做了以下幾件事（只動 create_storefront_order 這一個
-- function 跟它的 grants，不建立新表、不改既有表結構，所以不需要額外
-- 處理 RLS）：
--   1)（階段1）現貨訂單的運費改由伺服器端重新計算：讀 schedule_settings
--      type='storefront-shipping' 的 {feeAmount, freeShippingThreshold,
--      freeShippingEnabled}（後台「運營管理 > 運費設定」頁存的那一筆），
--      依「現貨那一張單的商品小計」判斷要不要免運。讀不到或格式不對時
--      退回預設值（運費 60、不免運）並記一筆 warning log，不會讓結帳
--      失敗。預購訂單的運費維持現狀，固定是 0，不受這筆設定影響。
--   2)（階段1）新訂單如果 shipping.method 是 'home_delivery'，一律擋
--      下來、回覆友善錯誤訊息；既有舊訂單的 home_delivery 資料與各處
--      顯示（會員訂單、後台訂單、Email、LINE 通知）完全不受影響，這支
--      function 只管「新建訂單」那一刻的驗證，不會去動任何既有資料列。
--   3)（階段1補修A）shipping.method 是 'meetup' 時，購物車如果含任何
--      現貨商品，一律拒絕，回「現貨商品不提供面交。」——面交只給預購用。
--   4)（階段1補修B）同一次結帳的購物車如果同時含現貨與預購商品，一律
--      拒絕，回「現貨與預購請分開結帳。」；下面依類型拆單的迴圈邏輯
--      保留不動，只是現在實際上不會再進入混合情況。
--   5)（階段2）移除「超商取貨尚未開放」的整段拒絕，7-11 超商取貨現在
--      開放給現貨訂單；shipping.method 是 'convenience_store' 時，
--      購物車如果含任何預購商品，一律拒絕，回「預購商品不提供 7-11
--      超商取貨。」（跟第3點對稱的同一條規則）。門市代碼/名稱/地址由
--      Next.js 端的簽章 cookie 解出來後寫進
--      shipping->>'convenienceStoreId'/'convenienceStoreName'/
--      'convenienceStoreAddress'，這支 function 只負責原樣存進
--      orders 表，不在這裡重新驗證門市資料格式（前端完全不會把門市
--      資料塞進送到這裡的 payload，所以也沒有「要不要信任前端」的
--      問題——見 src/app/api/orders/route.ts 的 resolveConvenienceStore()）。
--   6)（階段2）grants 補上 service_role 可執行（見檔尾），anon/
--      authenticated 可執行、public 不可執行維持不變——這跟另一條並行
--      工作 202611110003_lock_down_function_grants.sql 訂的狀態是同一個
--      最終結果，兩支檔案不管哪個先貼、貼幾次，收斂到的 grants 都一樣，
--      不會互相打架。
--
-- 執行方式：Supabase Dashboard -> SQL Editor，整段貼上執行即可
-- （create or replace function 可以重複執行，不會報錯）。

create or replace function create_storefront_order(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  item jsonb;
  validated_item jsonb;
  validated_items jsonb := '[]'::jsonb;
  group_items jsonb;
  product_record products%rowtype;
  variant_record product_variants%rowtype;
  created_order orders%rowtype;
  created_orders jsonb := '[]'::jsonb;
  customer jsonb := coalesce(payload->'customer', '{}'::jsonb);
  recipient jsonb := coalesce(payload->'recipient', '{}'::jsonb);
  shipping jsonb := coalesce(payload->'shipping', '{}'::jsonb);
  payment jsonb := coalesce(payload->'payment', '{}'::jsonb);
  items jsonb := coalesce(payload->'items', '[]'::jsonb);
  requested_quantity integer;
  product_lookup text;
  variant_lookup text;
  unit_price numeric(12, 2);
  order_subtotal numeric(12, 2);
  order_shipping_fee numeric(12, 2) := 0;
  order_discount_amount numeric(12, 2) := 0;
  order_total numeric(12, 2);
  group_id uuid := gen_random_uuid();
  current_order_type text;
  generated_order_no text;
  has_stock boolean := false;
  has_preorder boolean := false;
  shipping_settings jsonb;
  shipping_fee_amount numeric(12, 2);
  shipping_free_threshold numeric(12, 2);
  shipping_free_enabled boolean;
begin
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) = 0 then
    raise exception '購物車是空的，請先選擇商品。' using errcode = 'P0001';
  end if;

  if nullif(trim(customer->>'name'), '') is null then
    raise exception '請填寫顧客姓名。' using errcode = 'P0001';
  end if;

  if nullif(trim(customer->>'phone'), '') is null then
    raise exception '請填寫顧客手機。' using errcode = 'P0001';
  end if;

  if nullif(trim(customer->>'email'), '') is null then
    raise exception '請填寫 Email。' using errcode = 'P0001';
  end if;

  if nullif(trim(recipient->>'name'), '') is null then
    raise exception '請填寫收件人姓名。' using errcode = 'P0001';
  end if;

  if nullif(trim(recipient->>'phone'), '') is null then
    raise exception '請填寫收件人手機。' using errcode = 'P0001';
  end if;

  if nullif(trim(shipping->>'method'), '') is null then
    raise exception '請選擇配送方式。' using errcode = 'P0001';
  end if;

  -- 階段2：超商取貨（7-11）開放給現貨訂單，不再整段拒絕；門市資料
  -- 是否齊備交給下面的 has_preorder 判斷跟應用層（/api/orders）負責
  -- （門市代碼/名稱/地址由 Next.js 的簽章 cookie 解出來後寫進
  -- shipping->>'convenienceStoreId' 等欄位，這支 function 只負責把
  -- 它們原樣存進 orders 表，不在這裡重新驗證格式）。

  -- 階段 1：宅配永久關閉，新訂單一律拒絕；既有舊訂單資料與各處顯示不受影響。
  if shipping->>'method' = 'home_delivery' then
    raise exception '宅配目前暫不提供，請選擇其他配送方式。' using errcode = 'P0001';
  end if;

  if shipping->>'method' = 'home_delivery' and nullif(trim(coalesce(shipping->>'address', '')), '') is null then
    raise exception '請填寫配送地址。' using errcode = 'P0001';
  end if;

  -- 讀「運費設定」(schedule_settings type='storefront-shipping')，只用於
  -- 現貨訂單；讀不到或格式不對時退回預設值（運費 60、不免運），並記一筆
  -- warning log，不讓結帳失敗。
  begin
    select (image::jsonb) into shipping_settings
      from schedule_settings
      where type = 'storefront-shipping'
      limit 1;
  exception when others then
    shipping_settings := null;
  end;

  if shipping_settings is null then
    raise warning 'storefront-shipping settings not found, falling back to defaults (fee=60, free shipping disabled)';
    shipping_fee_amount := 60;
    shipping_free_threshold := 0;
    shipping_free_enabled := false;
  else
    begin
      shipping_fee_amount := (shipping_settings->>'feeAmount')::numeric;
      shipping_free_threshold := (shipping_settings->>'freeShippingThreshold')::numeric;
      shipping_free_enabled := coalesce((shipping_settings->>'freeShippingEnabled')::boolean, false);
    exception when others then
      shipping_fee_amount := null;
      shipping_free_threshold := null;
      shipping_free_enabled := false;
    end;

    if shipping_fee_amount is null or shipping_fee_amount < 0 then
      raise warning 'storefront-shipping feeAmount invalid, falling back to default 60';
      shipping_fee_amount := 60;
    end if;
    if shipping_free_threshold is null or shipping_free_threshold < 0 then
      raise warning 'storefront-shipping freeShippingThreshold invalid, falling back to default 0 (disabled)';
      shipping_free_threshold := 0;
      shipping_free_enabled := false;
    end if;
  end if;

  for item in select value from jsonb_array_elements(items)
  loop
    product_lookup := nullif(trim(coalesce(item->>'productId', '')), '');
    variant_lookup := nullif(trim(coalesce(item->>'variantId', '')), '');
    requested_quantity := greatest(1, floor(coalesce((item->>'quantity')::numeric, 1))::integer);

    if product_lookup is null then
      raise exception '商品資料不完整，請重新整理後再試。' using errcode = 'P0001';
    end if;

    select *
      into product_record
      from products
      where id::text = product_lookup
         or legacy_id = product_lookup
      for update;

    if not found or product_record.status <> 'active' then
      raise exception '商品目前無法購買，請重新確認購物車。' using errcode = 'P0001';
    end if;

    if product_record.product_type = 'stock' then
      has_stock := true;
    elsif product_record.product_type = 'preorder' then
      has_preorder := true;
    else
      raise exception '商品類型不支援結帳。' using errcode = 'P0001';
    end if;

    if variant_lookup is not null then
      select *
        into variant_record
        from product_variants
        where (id::text = variant_lookup or legacy_id = variant_lookup)
          and product_id = product_record.id
        for update;

      if not found or variant_record.status <> 'active' then
        raise exception '商品規格目前無法購買，請重新確認購物車。' using errcode = 'P0001';
      end if;

      if requested_quantity > coalesce(variant_record.stock_quantity, 0) then
        raise exception '商品庫存不足，請重新確認購買數量。' using errcode = 'P0001';
      end if;

      unit_price := coalesce(variant_record.price, product_record.base_price, 0);
      validated_item := jsonb_build_object(
        'orderType', product_record.product_type::text,
        'productId', product_record.id,
        'variantId', variant_record.id,
        'productName', product_record.name,
        'variantSpec', variant_record.spec,
        'unitPrice', unit_price,
        'quantity', requested_quantity,
        'productUrl', variant_record.product_url,
        'productType', product_record.product_type::text
      );
    else
      if product_record.product_type = 'preorder' then
        if requested_quantity > coalesce(product_record.preorder_quota, 0) then
          raise exception '商品名額不足，請重新確認購買數量。' using errcode = 'P0001';
        end if;
      else
        if requested_quantity > coalesce(product_record.stock_quantity, 0) then
          raise exception '商品庫存不足，請重新確認購買數量。' using errcode = 'P0001';
        end if;
      end if;

      unit_price := coalesce(product_record.base_price, 0);
      validated_item := jsonb_build_object(
        'orderType', product_record.product_type::text,
        'productId', product_record.id,
        'variantId', null,
        'productName', product_record.name,
        'variantSpec', null,
        'unitPrice', unit_price,
        'quantity', requested_quantity,
        'productUrl', null,
        'productType', product_record.product_type::text
      );
    end if;

    validated_items := validated_items || jsonb_build_array(validated_item);
  end loop;

  -- 階段 1 補修：現貨與預購不能同一次結帳送出（要回購物車分開選），
  -- 面交只給預購（現貨不提供面交）。has_stock/has_preorder 在上面那個
  -- 逐項驗證迴圈裡已經設好，這裡不用重新掃一次 items。
  if has_stock and has_preorder then
    raise exception '現貨與預購請分開結帳。' using errcode = 'P0001';
  end if;

  if shipping->>'method' = 'meetup' and has_stock then
    raise exception '現貨商品不提供面交。' using errcode = 'P0001';
  end if;

  -- 階段2補修：7-11 超商取貨對稱地只給現貨，預購不提供（跟上面
  -- 「面交只給預購」是同一條規則的另一邊）。
  if shipping->>'method' = 'convenience_store' and has_preorder then
    raise exception '預購商品不提供 7-11 超商取貨。' using errcode = 'P0001';
  end if;

  -- 上面三條擋住之後，下面這個「依類型拆單」的迴圈實際上永遠只會有
  -- 一種類型非空（因為混合購物車已經被擋掉），保留不動是因為拆單
  -- 邏輯本身沒有問題、之後如果政策改回允許混買也不用重寫這段。
  foreach current_order_type in array array['stock', 'preorder']
  loop
    select coalesce(jsonb_agg(value), '[]'::jsonb)
      into group_items
      from jsonb_array_elements(validated_items)
      where value->>'orderType' = current_order_type;

    if jsonb_array_length(group_items) = 0 then
      continue;
    end if;

    order_subtotal := (
      select coalesce(sum(((value->>'unitPrice')::numeric) * ((value->>'quantity')::integer)), 0)
      from jsonb_array_elements(group_items)
    );

    -- 運費只套用在現貨訂單，預購訂單維持現狀（固定 0，不受運費設定影響）。
    if current_order_type = 'stock' then
      if shipping_free_enabled and order_subtotal >= shipping_free_threshold then
        order_shipping_fee := 0;
      else
        order_shipping_fee := shipping_fee_amount;
      end if;
    else
      order_shipping_fee := 0;
    end if;

    order_total := order_subtotal + order_shipping_fee - order_discount_amount;
    generated_order_no := next_storefront_order_no(current_order_type);

    insert into orders (
      order_no,
      order_type,
      checkout_group_id,
      customer_name,
      customer_phone,
      customer_email,
      recipient_name,
      recipient_phone,
      delivery_method,
      delivery_address,
      shipping_status,
      shipping_fee,
      convenience_store_type,
      convenience_store_id,
      convenience_store_name,
      convenience_store_address,
      payment_method,
      payment_status,
      payment_transaction_id,
      status,
      subtotal,
      discount_amount,
      total,
      notes,
      source,
      legacy_payload
    ) values (
      generated_order_no,
      current_order_type,
      group_id,
      trim(customer->>'name'),
      trim(customer->>'phone'),
      trim(customer->>'email'),
      trim(recipient->>'name'),
      trim(recipient->>'phone'),
      trim(shipping->>'method'),
      nullif(trim(coalesce(shipping->>'address', '')), ''),
      'pending',
      order_shipping_fee,
      nullif(trim(coalesce(shipping->>'convenienceStoreType', '')), ''),
      nullif(trim(coalesce(shipping->>'convenienceStoreId', '')), ''),
      nullif(trim(coalesce(shipping->>'convenienceStoreName', '')), ''),
      nullif(trim(coalesce(shipping->>'convenienceStoreAddress', '')), ''),
      coalesce(nullif(trim(payment->>'method'), ''), 'pending'),
      'pending',
      nullif(trim(coalesce(payment->>'transactionId', '')), ''),
      'pending',
      order_subtotal,
      order_discount_amount,
      order_total,
      nullif(trim(coalesce(payload->>'note', '')), ''),
      'shop_frontend',
      jsonb_set(payload, '{items}', group_items, true)
    )
    returning * into created_order;

    for item in select value from jsonb_array_elements(group_items)
    loop
      if item->>'variantId' is not null then
        update product_variants
           set stock_quantity = stock_quantity - ((item->>'quantity')::integer),
               status = case when stock_quantity - ((item->>'quantity')::integer) <= 0 then 'sold_out'::product_status else status end
         where id = (item->>'variantId')::uuid;

        insert into order_items (
          order_id,
          product_id,
          variant_id,
          product_name,
          variant_spec,
          unit_price,
          quantity,
          product_url,
          product_type
        ) values (
          created_order.id,
          (item->>'productId')::uuid,
          (item->>'variantId')::uuid,
          item->>'productName',
          nullif(item->>'variantSpec', ''),
          (item->>'unitPrice')::numeric,
          (item->>'quantity')::integer,
          nullif(item->>'productUrl', ''),
          item->>'productType'
        );
      else
        if current_order_type = 'preorder' then
          update products
             set preorder_quota = preorder_quota - ((item->>'quantity')::integer),
                 status = case when preorder_quota - ((item->>'quantity')::integer) <= 0 then 'sold_out'::product_status else status end
           where id = (item->>'productId')::uuid;
        else
          update products
             set stock_quantity = stock_quantity - ((item->>'quantity')::integer),
                 status = case when stock_quantity - ((item->>'quantity')::integer) <= 0 then 'sold_out'::product_status else status end
           where id = (item->>'productId')::uuid;
        end if;

        insert into order_items (
          order_id,
          product_id,
          product_name,
          unit_price,
          quantity,
          product_type
        ) values (
          created_order.id,
          (item->>'productId')::uuid,
          item->>'productName',
          (item->>'unitPrice')::numeric,
          (item->>'quantity')::integer,
          item->>'productType'
        );
      end if;
    end loop;

    created_orders := created_orders || jsonb_build_array(jsonb_build_object(
      'id', created_order.id,
      'orderNo', created_order.order_no,
      'orderType', created_order.order_type,
      'checkoutGroupId', created_order.checkout_group_id,
      'subtotal', created_order.subtotal,
      'shippingFee', created_order.shipping_fee,
      'discountAmount', created_order.discount_amount,
      'total', created_order.total,
      'paymentStatus', created_order.payment_status,
      'shippingStatus', created_order.shipping_status,
      'status', created_order.status
    ));
  end loop;

  return jsonb_build_object(
    'checkoutGroupId', group_id,
    'orders', created_orders
  );
end;
$$;

revoke all on function create_storefront_order(jsonb) from public;
grant execute on function create_storefront_order(jsonb) to anon;
grant execute on function create_storefront_order(jsonb) to authenticated;
grant execute on function create_storefront_order(jsonb) to service_role;
