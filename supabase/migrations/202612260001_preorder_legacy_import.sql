-- 預購「舊單」── 匯入以前試算表的 LINE 預購訂單。
--
-- 背景：老闆娘手上有一份整理好的 JSON（317 列／113 位客人／30 個系列／
-- 205 組 customer+series），要搬進資料庫，但完全不能跟現有的按系列／
-- 按訂單／匯款／客人補單、預購系列與商品管理、客人 LINE 預購頁混在一起
-- ──舊系列／舊商品／舊訂單只能在後台新增的「舊單」畫面看到。
--
-- 做法：
--   1. product_series 加 is_legacy（舊系列一律 is_active=false、
--      is_legacy=true；「私人訂購」這個名字例外，直接對應既有的
--      is_private_bucket 固定 bucket，不新建系列）。
--   2. orders 加三個舊單專用欄位（legacy_remit_status／legacy_payable／
--      legacy_remit_note），訂單本身已經用 source='legacy_import' 跟
--      user_id is null + unbound_customer_name 標記「這是舊單、沒連
--      LINE」，不需要另外一張「舊訂單」表──沿用既有 orders/order_items/
--      preorder_item_fulfillments，之後開賣貨便賣場才能直接把「已到貨＋
--      已付清」的舊單一起列進去。
--   3. 新表 preorder_legacy_import_rows：sheet_row 當主鍵，記這一列試算表
--      已經匯入成哪個 order_item──可以重複執行整個匯入，已經匯入過的列
--      會被跳過，不會重複建立訂單或匯款。
--   4. 四支函式：
--      - resolve_preorder_legacy_series()：系列名稱 → 舊系列 id（「私人
--        訂購」導去既有 private bucket；其餘找不到就新建 is_legacy=true
--        的系列，同名不會重複建立）。
--      - resolve_preorder_legacy_product()：同系列＋同名＋同單價共用一個
--        隱藏商品（status='draft'，source='legacy_import'）。
--      - record_legacy_preorder_remittance()：舊單專用的「登記匯款」──
--        ⚠️ 這裡刻意沒有沿用 preorder_remittances 表（那張表
--        user_id not null references auth.users，舊單客人在綁定LINE之前
--        完全沒有 user_id，插不進去）。改成直接把這張訂單裡已買到/已到貨
--        的項目 paid_amount 補到全額、在 orders 記 legacy_remit_status=
--        'paid'／legacy_payable／legacy_remit_note──客人端「已匯款」
--        （owed<=0）、後台舊單畫面的匯款狀態两邊都只看這些欄位，效果跟
--        「已核對的匯款」完全一樣，只是沒有在 preorder_remittances 留一筆
--        正式申報紀錄。同一張訂單只會被標記一次（legacy_remit_status=
--        'paid' 時再呼叫會丟 already_paid），避免重複計算。匯入時（groups
--        remit='paid'）跟後台舊單畫面手動按「登記匯款」兩個入口都呼叫
--        這一支，不要分別各寫一次。
--      - import_preorder_legacy_batch()：主要匯入流程，整批 rows+groups
--        一次呼叫，按 customer+series 分組，每組各自一個 PL/pgSQL
--        exception block（＝隱性 savepoint）──任何一組中途出錯，只有那
--        一組的訂單/項目會被捲回去，不影響其他組，失敗清單用
--        sheetRows+reason 回報。
--
-- 這支 SQL 不會自動套用到任何環境，需要之後在 Staging／Production 手動
-- 執行，接在 202612240004 之後。

begin;

-- ── 1. product_series：舊系列標記 ────────────────────────────────────
alter table product_series
  add column if not exists is_legacy boolean not null default false;

-- 同名舊系列只能存在一筆（避免匯入流程重複呼叫時意外建出兩個同名系列）。
-- 跟一般（非舊）系列的名稱完全不衝突──這是 partial unique index，只管
-- is_legacy=true 的那些列。
create unique index if not exists product_series_legacy_name_uidx
  on product_series (name)
  where is_legacy;

create index if not exists product_series_is_legacy_idx
  on product_series (is_legacy)
  where is_legacy;

-- ── 2. orders：舊單匯款狀態／應匯金額／登記備註 ─────────────────────
-- legacy_remit_status 是舊單畫面「匯款」欄位跟「登記匯款／綁定LINE」
-- 按鈕顯不顯示的唯一依據，只在匯入／record_legacy_preorder_remittance()
-- 裡被寫入，跟一般預購訂單完全無關（一般訂單這欄位永遠是 null）。
alter table orders
  add column if not exists legacy_remit_status text
    check (legacy_remit_status is null or legacy_remit_status in ('paid', 'unpaid', 'cancelled', 'cod')),
  add column if not exists legacy_payable numeric(12, 2),
  add column if not exists legacy_remit_note text;

create index if not exists orders_legacy_remit_status_idx
  on orders (legacy_remit_status)
  where legacy_remit_status is not null;

-- ── 3. preorder_legacy_import_rows：匯入鍵，支援重複執行時略過 ───────
create table if not exists preorder_legacy_import_rows (
  sheet_row integer primary key,
  order_item_id uuid not null references order_items(id) on delete cascade,
  imported_at timestamptz not null default now()
);

create index if not exists preorder_legacy_import_rows_order_item_idx
  on preorder_legacy_import_rows (order_item_id);

alter table preorder_legacy_import_rows enable row level security;
revoke all on preorder_legacy_import_rows from public, anon, authenticated;
grant select, insert, update, delete on preorder_legacy_import_rows to service_role;

-- ── 4. resolve_preorder_legacy_series：系列名稱 → 舊系列 id ──────────
create or replace function resolve_preorder_legacy_series(p_name text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_id uuid;
begin
  if v_name is null then
    raise exception 'series_name_required';
  end if;

  if v_name = '私人訂購' then
    select id into v_id from product_series where is_private_bucket limit 1;
    if v_id is null then
      raise exception 'private_bucket_missing';
    end if;
    return v_id;
  end if;

  select id into v_id from product_series where name = v_name and is_legacy limit 1;
  if v_id is not null then
    return v_id;
  end if;

  insert into product_series (name, is_active, is_legacy, sort_order)
  values (v_name, false, true, -1)
  on conflict (name) where is_legacy
    do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from product_series where name = v_name and is_legacy limit 1;
  end if;

  if v_id is null then
    raise exception 'series_create_failed';
  end if;

  return v_id;
end;
$$;

revoke all on function resolve_preorder_legacy_series(text) from public, anon, authenticated;
grant execute on function resolve_preorder_legacy_series(text) to service_role;

-- ── 5. resolve_preorder_legacy_product：同系列＋同名＋同單價共用一個 ──
create or replace function resolve_preorder_legacy_product(p_series_id uuid, p_name text, p_unit_price numeric)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_price numeric(12, 2) := coalesce(p_unit_price, 0);
  v_id uuid;
begin
  if p_series_id is null then
    raise exception 'series_required';
  end if;
  if v_name is null then
    raise exception 'product_name_required';
  end if;

  select id into v_id
    from products
    where series_id = p_series_id
      and name = v_name
      and base_price = v_price
      and product_type = 'preorder'
      and status = 'draft'
      and source = 'legacy_import'
    limit 1;

  if v_id is not null then
    return v_id;
  end if;

  insert into products (name, product_type, status, series_id, image_url, base_price, stock_quantity, preorder_quota, source)
  values (v_name, 'preorder', 'draft', p_series_id, null, v_price, 0, null, 'legacy_import')
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function resolve_preorder_legacy_product(uuid, text, numeric) from public, anon, authenticated;
grant execute on function resolve_preorder_legacy_product(uuid, text, numeric) to service_role;

-- ── 6. record_legacy_preorder_remittance：舊單專用登記匯款 ───────────
-- 只能用在 source='legacy_import' 的訂單；同一張訂單只能登記一次
-- （legacy_remit_status 已經是 'paid' 時再呼叫會丟例外，避免重複計算）。
create or replace function record_legacy_preorder_remittance(
  p_order_id uuid,
  p_amount numeric,
  p_admin_note text default '舊單匯入（試算表）'
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  order_record orders%rowtype;
  v_amount numeric(12, 2) := coalesce(p_amount, 0);
  v_count integer;
begin
  if p_order_id is null then
    raise exception 'order_id_required';
  end if;
  if v_amount <= 0 then
    raise exception 'amount_required';
  end if;

  select * into order_record from orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if order_record.order_type <> 'preorder' or order_record.source <> 'legacy_import' then
    raise exception 'not_legacy_order';
  end if;
  if order_record.legacy_remit_status = 'paid' then
    raise exception 'already_paid';
  end if;
  if order_record.legacy_remit_status = 'cancelled' then
    raise exception 'cancelled_group';
  end if;

  -- 只有已買到／已到貨的項目才會被收錢（跟 record_manual_preorder_
  -- remittance 同一套既有規則），直接補到全額已付清。
  update preorder_item_fulfillments f
    set paid_amount = f.paid_amount + greatest(0, oi.unit_price * oi.quantity - f.paid_amount)
    from order_items oi
    where f.order_item_id = oi.id
      and oi.order_id = p_order_id
      and f.status in ('confirmed', 'arrived')
      and (oi.unit_price * oi.quantity - f.paid_amount) > 0;
  get diagnostics v_count = row_count;

  update orders
    set legacy_remit_status = 'paid',
        legacy_payable = v_amount,
        legacy_remit_note = nullif(trim(coalesce(p_admin_note, '')), '')
    where id = p_order_id;

  return jsonb_build_object('orderId', p_order_id, 'amount', v_amount, 'itemsMarkedPaid', v_count);
end;
$$;

revoke all on function record_legacy_preorder_remittance(uuid, numeric, text) from public, anon, authenticated;
grant execute on function record_legacy_preorder_remittance(uuid, numeric, text) to service_role;

-- ── 7. import_preorder_legacy_batch：主要匯入流程 ────────────────────
-- p_rows：[{sheetRow,series,customer,product,quantity,unitPrice,
--          purchaseStatus,note}]
-- p_groups：[{customer,series,remit,payable}]
-- 一位客人＋一個系列＝一張訂單；每組各自一個 exception block（隱性
-- savepoint），一組失敗不影響其他組；sheetRow 當匯入鍵，已經匯入過的
-- 列（所在的組全部列都已匯入過）整組跳過，不會重複建立訂單或匯款。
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
        v_remit, v_payable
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
