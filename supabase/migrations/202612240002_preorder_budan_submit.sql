-- 預購補單——客人自己上傳照片補單的送出邏輯。
--
-- p_items 是前端已經逐列組好的陣列，每項 {photoStoragePath, quantity,
-- unitPrice}——照片本身在這之前已經透過另一支 API／uploadPrivateFile()
-- 上傳到 community-livestream-photos bucket（跟連線下單同一個 bucket，
-- 路徑前綴不同，不是另開新 bucket），這裡只負責存路徑字串，不碰
-- storage。檔案大小/型別檢查、是否已經綁定社群帳號、rate limit，都是
-- API 路由（service_role 呼叫這支 RPC 之前）的責任——這裡仍然原地
-- 重新檢查「數量>=1、單價>0、最多20件」這三條，因為這是「錢」跟「資料
-- 正確性」的最後一道防線，不能只靠前端/API 層做掉就假設一定沒問題
-- （跟 create_preorder_registration_core 對「前端已經檢查過」的商品
-- 清單還是會重新查庫存/狀態一樣的態度）。
--
-- 這支 SQL 不會自動套用到任何環境，需要之後在 Staging／Production 手動
-- 執行，接在 202612240001 之後、202612240003 之前。

begin;

create or replace function submit_preorder_budan(p_user_id uuid, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_customer_name text;
  item jsonb;
  v_quantity integer;
  v_unit_price numeric(12, 2);
  v_photo_path text;
  order_subtotal numeric(12, 2) := 0;
  generated_order_no text;
  created_order orders%rowtype;
  created_item_id uuid;
  created_item_ids uuid[] := array[]::uuid[];
begin
  if p_user_id is null then
    raise exception '請先登入會員。' using errcode = 'P0001';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception '補單清單是空的，請先上傳照片。' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_items) > 20 then
    raise exception '補單最多只能一次送出 20 個商品。' using errcode = 'P0001';
  end if;

  for item in select value from jsonb_array_elements(p_items)
  loop
    v_quantity := floor(coalesce((item->>'quantity')::numeric, 0))::integer;
    v_unit_price := coalesce((item->>'unitPrice')::numeric, 0);
    v_photo_path := nullif(trim(coalesce(item->>'photoStoragePath', '')), '');

    if v_photo_path is null then
      raise exception '補單清單裡有商品沒有照片，請重新整理後再試。' using errcode = 'P0001';
    end if;
    if v_quantity < 1 then
      raise exception '補單商品的數量要至少 1 個。' using errcode = 'P0001';
    end if;
    if v_unit_price <= 0 then
      raise exception '補單商品要填寫金額。' using errcode = 'P0001';
    end if;
  end loop;

  select display_name into v_customer_name from member_profiles where user_id = p_user_id;
  v_customer_name := coalesce(nullif(trim(coalesce(v_customer_name, '')), ''), '預購會員');

  select coalesce(sum(coalesce((value->>'unitPrice')::numeric, 0) * floor(coalesce((value->>'quantity')::numeric, 0))), 0)
    into order_subtotal
    from jsonb_array_elements(p_items);

  generated_order_no := next_storefront_order_no('preorder');

  insert into orders (
    order_no, order_type, customer_name, shipping_status, shipping_fee,
    payment_status, status, subtotal, discount_amount, total, source, legacy_payload, user_id
  ) values (
    generated_order_no, 'preorder', v_customer_name, 'pending', 0,
    'pending', 'pending', order_subtotal, 0, order_subtotal, 'line_preorder_budan',
    jsonb_build_object('items', p_items), p_user_id
  )
  returning * into created_order;

  for item in select value from jsonb_array_elements(p_items)
  loop
    v_quantity := floor(coalesce((item->>'quantity')::numeric, 0))::integer;
    v_unit_price := coalesce((item->>'unitPrice')::numeric, 0);
    v_photo_path := trim(item->>'photoStoragePath');

    insert into order_items (
      order_id, product_id, variant_id, product_name, variant_spec,
      unit_price, quantity, product_url, product_type
    ) values (
      created_order.id, null, null, '補單商品（分類中）', null,
      v_unit_price, v_quantity, null, 'preorder'
    )
    returning id into created_item_id;

    insert into preorder_item_fulfillments (order_item_id, status, is_budan, classify_status, photo_storage_path)
    values (created_item_id, 'pending', true, 'pending', v_photo_path);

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

revoke all on function submit_preorder_budan(uuid, jsonb) from public, anon, authenticated;
grant execute on function submit_preorder_budan(uuid, jsonb) to service_role;

commit;
