-- 修正 202612260001：remit='paid' 的舊單整組匯入失敗。
--
-- 現象（Staging 實際跑過 0001 之後匯入真實資料）：匯入後只有 73 張舊單
-- （unpaid 70、cod 1、cancelled 2）、106 列進來；remit='paid' 的 132 組
-- 全部沒有進來；29 個舊系列裡只看得到 17 個有訂單。
--
-- 原因：import_preorder_legacy_batch() 在 insert into orders 時，
-- legacy_remit_status 直接寫成 v_remit──paid 組一建立，orders.
-- legacy_remit_status 就已經是 'paid' 了。接著同一個 exception block 裡
-- 呼叫 record_legacy_preorder_remittance(v_order_id, ...)，那支函式一看
-- orders.legacy_remit_status = 'paid' 就 raise 'already_paid'（這是它
-- 原本設計用來防止「同一張訂單被標記兩次已匯款」的保護，但在匯入流程
-- 裡被自己先插入的值誤觸發），於是整組（訂單＋所有 order_items／
-- fulfillments／preorder_legacy_import_rows）被 exception block 捲回，
-- 132 組 paid 全軍覆沒，只留下失敗清單。
--
-- 修法：只 create or replace import_preorder_legacy_batch(jsonb, jsonb)，
-- 其他三支函式、兩張表、product_series/orders 的欄位都不動（Staging 已經
-- 套用過 0001，不要重複改那些部分）。差異只有一行：insert into orders 時
-- legacy_remit_status 改成
--   case when v_remit = 'paid' then 'unpaid' else v_remit end
-- 讓訂單先以「尚未匯款」的狀態建立，後面 record_legacy_preorder_remittance()
-- 才負責把它改成 'paid'（連同補 paid_amount、legacy_payable、
-- legacy_remit_note 一起做）。legacy_payload 裡記錄的 remit 欄位仍然照
-- 原始資料存 v_remit（這欄只是留底用的原始快照，不是判斷用的欄位，不受
-- 影響）。
--
-- 這支函式仍然維持「整批 rows+groups 一次呼叫、按 customer+series 分組、
-- 每組各自一個 exception block（隱性 savepoint）、sheetRow 當匯入去重鍵」
-- 的設計──修好後重新匯入同一個檔案，已經成功的 73 組/106 列會因為
-- sheetRow 已經在 preorder_legacy_import_rows 裡而整組被略過（不會重複
-- 建單、不會重複登記匯款），只有先前失敗的 132 組 paid 會被補進來。
--
-- 這支 SQL 不會自動套用到任何環境，需要之後在 Staging／Production 手動
-- 執行（Staging 已經套用過 0001，接著套用這支即可；不用清掉 Staging 現有
-- 的 73 組舊單）。

begin;

create or replace function import_preorder_legacy_batch(p_rows jsonb, p_groups jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  grp jsonb;
  row_item jsonb;
  v_customer text;
  v_series text;
  v_remit text;
  v_payable numeric(12, 2);
  v_series_id uuid;
  group_rows jsonb;
  v_sheet_row integer;
  v_order_id uuid;
  v_order_no text;
  v_subtotal numeric(12, 2);
  v_item_id uuid;
  v_product_id uuid;
  v_quantity integer;
  v_unit_price numeric(12, 2);
  v_status text;
  v_note text;
  v_group_imported_rows integer;
  v_sheet_rows_in_group integer[];
  v_imported_groups integer := 0;
  v_skipped_groups integer := 0;
  v_imported_rows integer := 0;
  v_failures jsonb := '[]'::jsonb;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'invalid_rows';
  end if;
  if p_groups is null or jsonb_typeof(p_groups) <> 'array' then
    raise exception 'invalid_groups';
  end if;

  -- Step 1：先把這批資料涉及到的舊系列全部建好（跟逐組建單分開，系列
  -- 建立失敗的機率極低，不特別包 exception；真的失敗就讓整批呼叫失敗，
  -- 比起讓 205 組各自半途用不同的系列集合更安全）。
  for grp in select value from jsonb_array_elements(p_groups) loop
    perform resolve_preorder_legacy_series(grp->>'series');
  end loop;

  -- Step 2：逐組（customer+series）處理。
  for grp in select value from jsonb_array_elements(p_groups) loop
    v_customer := nullif(trim(coalesce(grp->>'customer', '')), '');
    v_series := nullif(trim(coalesce(grp->>'series', '')), '');
    v_remit := grp->>'remit';
    v_payable := nullif(grp->>'payable', '')::numeric;

    if v_customer is null or v_series is null then
      v_failures := v_failures || jsonb_build_object('sheetRows', '[]'::jsonb, 'customer', grp->>'customer', 'series', grp->>'series', 'reason', 'group_missing_customer_or_series');
      continue;
    end if;

    begin
      -- 這組底下還沒匯入過的列（sheetRow 不在 preorder_legacy_import_rows
      -- 裡）。整組的列都已經匯入過就直接跳過這組（不重建訂單、不重登
      -- 匯款）。
      select coalesce(jsonb_agg(r order by (r->>'sheetRow')::int), '[]'::jsonb)
        into group_rows
        from jsonb_array_elements(p_rows) r
        where r->>'customer' = v_customer
          and r->>'series' = v_series
          and not exists (
            select 1 from preorder_legacy_import_rows lr where lr.sheet_row = (r->>'sheetRow')::int
          );

      if jsonb_array_length(group_rows) = 0 then
        v_skipped_groups := v_skipped_groups + 1;
        continue;
      end if;

      v_series_id := resolve_preorder_legacy_series(v_series);

      select coalesce(sum(coalesce((r->>'unitPrice')::numeric, 0) * coalesce((r->>'quantity')::numeric, 0)), 0)
        into v_subtotal
        from jsonb_array_elements(group_rows) r;

      v_order_no := next_storefront_order_no('preorder');

      insert into orders (
        order_no, order_type, customer_name, unbound_customer_name, shipping_status, shipping_fee,
        payment_status, status, subtotal, discount_amount, total, source, legacy_payload, user_id,
        legacy_remit_status, legacy_payable
      ) values (
        v_order_no, 'preorder', v_customer, v_customer, 'pending', 0,
        'pending', 'pending', v_subtotal, 0, v_subtotal, 'legacy_import',
        jsonb_build_object('series', v_series, 'remit', v_remit, 'payable', v_payable), null,
        -- 修正處：paid 組先以 'unpaid' 建立，交給下面
        -- record_legacy_preorder_remittance() 負責改成 'paid'（它會看到
        -- 目前還不是 'paid' 才會真的執行，不會一插入就先自我阻擋）。
        case when v_remit = 'paid' then 'unpaid' else v_remit end, v_payable
      )
      returning id into v_order_id;

      v_group_imported_rows := 0;
      v_sheet_rows_in_group := array[]::integer[];

      for row_item in select value from jsonb_array_elements(group_rows) loop
        v_sheet_row := (row_item->>'sheetRow')::integer;
        v_sheet_rows_in_group := v_sheet_rows_in_group || v_sheet_row;
        v_quantity := floor(coalesce((row_item->>'quantity')::numeric, 0))::integer;
        v_unit_price := coalesce((row_item->>'unitPrice')::numeric, 0);
        v_status := coalesce(row_item->>'purchaseStatus', 'pending');
        if v_status not in ('pending', 'confirmed', 'arrived', 'unavailable') then
          v_status := 'pending';
        end if;
        v_note := nullif(trim(coalesce(row_item->>'note', '')), '');

        v_product_id := resolve_preorder_legacy_product(v_series_id, row_item->>'product', v_unit_price);

        insert into order_items (order_id, product_id, variant_id, product_name, variant_spec, unit_price, quantity, product_url, product_type)
        values (v_order_id, v_product_id, null, row_item->>'product', null, v_unit_price, v_quantity, null, 'preorder')
        returning id into v_item_id;

        insert into preorder_item_fulfillments (order_item_id, status, is_budan, internal_note, confirmed_at, arrived_at)
        values (
          v_item_id, v_status, false, coalesce(v_note, ''),
          case when v_status in ('confirmed', 'arrived') then now() else null end,
          case when v_status = 'arrived' then now() else null end
        );

        insert into preorder_legacy_import_rows (sheet_row, order_item_id) values (v_sheet_row, v_item_id);

        v_group_imported_rows := v_group_imported_rows + 1;
      end loop;

      if v_remit = 'cancelled' then
        update preorder_item_fulfillments f
          set status = 'cancelled', cancelled_at = now()
          from order_items oi
          where f.order_item_id = oi.id and oi.order_id = v_order_id;
      elsif v_remit = 'cod' then
        update preorder_item_fulfillments f
          set internal_note = case
            when position('取貨付款' in coalesce(f.internal_note, '')) > 0 then f.internal_note
            else trim(both ' ' from (coalesce(f.internal_note, '') || ' 取貨付款'))
          end
          from order_items oi
          where f.order_item_id = oi.id and oi.order_id = v_order_id;
      elsif v_remit = 'paid' then
        perform record_legacy_preorder_remittance(v_order_id, coalesce(v_payable, v_subtotal), '舊單匯入（試算表）');
      end if;
      -- remit='unpaid'：不用額外動作，legacy_remit_status 已經在建單時設定。

      v_imported_groups := v_imported_groups + 1;
      v_imported_rows := v_imported_rows + v_group_imported_rows;
    exception when others then
      v_failures := v_failures || jsonb_build_object(
        'sheetRows', to_jsonb(coalesce(v_sheet_rows_in_group, array[]::integer[])),
        'customer', v_customer,
        'series', v_series,
        'reason', sqlerrm
      );
    end;
  end loop;

  return jsonb_build_object(
    'importedGroups', v_imported_groups,
    'skippedGroups', v_skipped_groups,
    'importedRows', v_imported_rows,
    'failures', v_failures
  );
end;
$$;

revoke all on function import_preorder_legacy_batch(jsonb, jsonb) from public, anon, authenticated;
grant execute on function import_preorder_legacy_batch(jsonb, jsonb) to service_role;

commit;
