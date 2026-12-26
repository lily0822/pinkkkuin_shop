-- 🗂舊單：新增編輯／刪除。
--
-- 背景：202612260001 只做了「匯入」跟（後來202612260002修正）「登記
-- 匯款」，舊單資料目前只能看不能改。使用者實際用過匯入功能後，發現
-- 試算表/人工輸入難免有誤，需要能夠：
--   1. 修正某一筆舊單（一位客人×一個舊系列）裡每個商品的單價／數量／
--      採購狀態、整張訂單的匯款狀態、備註；
--   2. 整筆刪掉某一筆舊單（匯錯系列、測試資料等）。
-- 這兩個動作都只能作用在 orders.source='legacy_import' 的訂單上，
-- 不能被拿去改/刪現在真正在用的預購訂單——兩支函式都在一開始就檢查
-- order_type='preorder' and source='legacy_import'，不符合就直接
-- raise exception 'not_legacy_order'，由呼叫端（API層）接住轉成錯誤
-- 訊息，不會更新/刪除到任何一筆現在的訂單。
--
-- update_preorder_legacy_order(p_order_id, p_items, p_remit_status,
-- p_remit_note, p_payable)：
--   - p_items 是這張訂單底下「全部」商品的最新單價/數量/狀態
--     （前端的「編輯舊單」視窗每次都送全部商品，不是只送改過的那幾
--     筆，比較單純，也不用額外處理「漏送=不變」的語意）。
--   - 狀態欄位沿用 preorder_item_fulfillments.status 既有的
--     pending/confirmed/arrived/unavailable/cancelled 五個值（跟既有
--     CHECK constraint、既有「採購狀態」下拉選單共用同一套，沒有另外
--     定義新的狀態集合）。編輯視窗的 UI 只給「已買到／未買到／已取消」
--     三個選項，但「已買到」對應到 confirmed 或 arrived 由前端決定
--     （原本就是 arrived 的維持 arrived，不是的話存 confirmed），
--     avoided 在 SQL 這層重新判斷「這筆之前是不是 arrived」這種跟前端
--     顯示邏輯耦合的規則——SQL 只單純接受前端送來的合法狀態值。
--   - p_payable 由前端算好直接傳進來，不在 SQL 這層重新用公式推
--     （「扣賣貨便預留」在不同舊系列/私人訂購的歷史算法不完全一樣，
--     匯入時就是直接信賴試算表给的 payable，不是統一用「-$20」公式反
--     推——這裡比照辦理，前端沿用舊單表格/催款已經在用的同一個
--     「prededuction = 原本 subtotal − 原本 payable，改商品後
--     新 payable = max(0, 新 subtotal − prededuction)」算法，不另外
--     在這支函式裡重寫一份）。
--   - 已匯款（p_remit_status='paid'）時，已買到（confirmed/arrived）
--     的商品 paid_amount 補到「單價×數量」全額；其他狀態或非已匯款
--     一律歸 0──跟 202612260001 的 record_legacy_preorder_remittance
--     付款時的補齊規則、202612240003 的 review_preorder_remittance
--     核准時的規則是同一套邏輯，只是這裡要處理「改了單價/數量後要
--     重新算」，所以直接寫一次性的 UPDATE，沒有再呼叫那兩支（那兩支
--     設計成「核准/登記匯款」當下觸發一次，不是給「已經是paid、只是
--     改了商品內容」這種情境用的）。
--
-- delete_preorder_legacy_order(p_order_id)：
--   - 檢查完 source='legacy_import' 之後直接 delete from orders；
--     order_items.order_id／preorder_item_fulfillments.order_item_id／
--     preorder_legacy_import_rows.order_item_id 三個外鍵都是
--     on delete cascade（見 202606180001、202612040001、
--     202612260001），刪掉 orders 這一列就會把底下商品、採購狀態、
--     匯入去重紀錄一次刪乾淨，不用自己手動照順序一張一張刪。
--   - 刪掉後重新匯入同一份 JSON，這個 sheetRow 因為
--     preorder_legacy_import_rows 的對應紀錄也被刪了，會被當成新資料
--     再匯入一次——這是預期行為，不是bug，使用者已經確認過這個行為
--     可以接受。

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

  select coalesce(sum(oi.unit_price * oi.quantity), 0)
    into v_subtotal
    from order_items oi
    where oi.order_id = p_order_id;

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

create or replace function delete_preorder_legacy_order(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  order_record orders%rowtype;
begin
  if p_order_id is null then
    raise exception 'order_id_required';
  end if;

  select * into order_record from orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if order_record.order_type <> 'preorder' or order_record.source <> 'legacy_import' then
    raise exception 'not_legacy_order';
  end if;

  delete from orders where id = p_order_id;

  return jsonb_build_object('orderId', p_order_id, 'deleted', true);
end;
$$;

revoke all on function delete_preorder_legacy_order(uuid) from public, anon, authenticated;
grant execute on function delete_preorder_legacy_order(uuid) to service_role;

commit;
