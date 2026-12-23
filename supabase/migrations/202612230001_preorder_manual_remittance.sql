-- 後台「預購訂單→匯款」新增「手動登記匯款」：客人私下轉帳、或匯款功能
-- 故障期間已經匯款時，老闆娘可以在後台直接幫客人登記，登記完就算「已
-- 核對」，不用再走一次「申報→核對」兩階段流程。
--
-- 這支 migration 只新增欄位／新增一支 RPC，不動既有資料、不改既有的
-- submit_preorder_remittance／review_preorder_remittance：
--   1. preorder_remittances 新增 source（這筆申報是客人自己送出的
--      'customer'，還是老闆娘後台登記的 'admin'）、admin_note（後台登記
--      時的備註，選填）。既有資料一律補 source='customer'（都是客人自己
--      申報的，符合事實），admin_note 預設 null。
--   2. 新函式 record_manual_preorder_remittance()：在同一個交易內完成
--      「送出申報」＋「核對完成」兩件事——核心的鎖定/白名單/欠款檢查邏輯
--      照抄 submit_preorder_remittance，寫入時直接 status='approved'、
--      reviewed_at=now()、source='admin'，並且比照 review_preorder_
--      remittance 的 approve 分支把 fulfillments.paid_amount 補到全額。
--      account_last5 欄位維持 not null（不改成可以 null），沒填的情況由
--      呼叫端傳空字串 ''，這支函式不另外處理。
--
-- 這支 SQL 不會自動套用到任何環境，需要在 Staging 和 Production 都手動
-- 執行（按 migrations 檔名順序，接在 202612220001 之後）。

begin;

-- ── 1. preorder_remittances 加 source／admin_note 兩個欄位 ───────────
alter table preorder_remittances
  add column if not exists source text not null default 'customer'
    check (source in ('customer', 'admin')),
  add column if not exists admin_note text;

-- ── 2. 新函式 record_manual_preorder_remittance：後台手動登記匯款 ────
-- 跟 submit_preorder_remittance 共用同一套檢查順序（鎖列→confirmed/
-- arrived 白名單→擋 pending 中的重複申報→欠款必須>0→應匯必須>0），只是
-- 登記完直接是「已核對」狀態，不用再等老闆娘按一次核對完成。
create or replace function record_manual_preorder_remittance(
  p_user_id uuid,
  p_order_item_ids uuid[],
  p_bank_name text,
  p_account_last5 text,
  p_reported_amount numeric,
  p_deduction_amount integer,
  p_series_breakdown jsonb,
  p_admin_note text default null
)
returns preorder_remittances
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_requested_count integer;
  v_locked_count integer;
  v_pending_count integer;
  v_total_owed numeric(12, 2);
  v_payable numeric(12, 2);
  v_remittance preorder_remittances;
begin
  v_requested_count := coalesce(array_length(p_order_item_ids, 1), 0);
  if v_requested_count = 0 then
    raise exception 'empty_order_item_ids';
  end if;

  if coalesce(p_deduction_amount, 0) < 0 then
    raise exception 'invalid_deduction_amount';
  end if;

  -- 先鎖住這些列（不對 count(*) 的結果加 FOR UPDATE）。
  perform 1
  from order_items oi
  join orders o on o.id = oi.order_id
  join preorder_item_fulfillments f on f.order_item_id = oi.id
  where oi.id = any(p_order_item_ids)
    and o.user_id = p_user_id
    and o.order_type = 'preorder'
  for update of f;

  select count(*) into v_locked_count
  from order_items oi
  join orders o on o.id = oi.order_id
  join preorder_item_fulfillments f on f.order_item_id = oi.id
  where oi.id = any(p_order_item_ids)
    and o.user_id = p_user_id
    and o.order_type = 'preorder'
    and f.status in ('confirmed', 'arrived');

  if v_locked_count <> v_requested_count then
    raise exception 'not_eligible';
  end if;

  select count(*) into v_pending_count
  from order_items oi
  join preorder_item_fulfillments f on f.order_item_id = oi.id
  join preorder_remittances pr on pr.id = f.remittance_id
  where oi.id = any(p_order_item_ids)
    and pr.status = 'pending';

  if v_pending_count > 0 then
    raise exception 'pending_review';
  end if;

  select coalesce(sum(greatest(0, oi.unit_price * oi.quantity - f.paid_amount)), 0)
  into v_total_owed
  from order_items oi
  join preorder_item_fulfillments f on f.order_item_id = oi.id
  where oi.id = any(p_order_item_ids);

  if v_total_owed <= 0 then
    raise exception 'already_remitted';
  end if;

  v_payable := v_total_owed - coalesce(p_deduction_amount, 0);
  if v_payable <= 0 then
    raise exception 'non_positive_payable';
  end if;

  insert into preorder_remittances (
    user_id, order_item_ids, bank_name, account_last5, reported_amount, expected_amount_at_submit,
    status, deduction_amount, series_breakdown, source, admin_note, reviewed_at
  ) values (
    p_user_id, p_order_item_ids, p_bank_name, coalesce(p_account_last5, ''), p_reported_amount, v_payable,
    'approved', coalesce(p_deduction_amount, 0), coalesce(p_series_breakdown, '[]'::jsonb), 'admin',
    nullif(trim(coalesce(p_admin_note, '')), ''), now()
  )
  returning * into v_remittance;

  -- 登記直接算「已核對」：掛上這筆申報，並且比照 review_preorder_
  -- remittance 的 approve 分支把 paid_amount 補到全額（欠多少補多少）。
  update preorder_item_fulfillments f
  set remittance_id = v_remittance.id,
      paid_amount = f.paid_amount + greatest(0, oi.unit_price * oi.quantity - f.paid_amount)
  from order_items oi
  where f.order_item_id = oi.id
    and oi.id = any(p_order_item_ids)
    and (oi.unit_price * oi.quantity - f.paid_amount) > 0;

  return v_remittance;
end;
$$;

revoke all on function record_manual_preorder_remittance(uuid, uuid[], text, text, numeric, integer, jsonb, text) from public, anon, authenticated;
grant execute on function record_manual_preorder_remittance(uuid, uuid[], text, text, numeric, integer, jsonb, text) to service_role;

commit;
