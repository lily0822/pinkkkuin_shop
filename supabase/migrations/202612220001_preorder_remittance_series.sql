-- LINE 預購視窗「匯款」分頁改成以系列為單位（客人勾系列，不是勾單一
-- 商品），後台「預購訂單→匯款」頁同步改成按訂購者／按系列的樹狀畫面。
--
-- 這支 migration 只新增欄位／重寫 RPC，不動既有資料：
--   1. preorder_remittances 新增 deduction_amount（這筆申報總共扣了多少
--      賣貨便預留）、series_breakdown（jsonb，這筆申報涵蓋哪些系列、
--      各自的小計/扣款/應付——核對完成／退回之後，這些數字要永遠保留
--      當初送出時的樣子，不能因為後台改了賣貨便預留設定值就跟著變動）、
--      review_note（退回原因，選填）。
--   2. submit_preorder_remittance() 改參數：多收 p_deduction_amount、
--      p_series_breakdown，簽名改變，舊簽名整個砍掉重建（不留兩個重載
--      版本）。核心的鎖定/白名單檢查邏輯不變，只是多存兩個欄位，並且
--      多一道「應匯金額必須大於0」的後端防呆（業務規則：前端不會讓這
--      發生，但後端一定要擋）。
--   3. review_preorder_remittance() 多收 p_reason（退回原因，選填，只在
--      action='reject' 時才會寫入 review_note），approve 分支不變。
--
-- 這支 SQL 不會自動套用到任何環境，需要在 Staging 和 Production 都手動
-- 執行（按 migrations 檔名順序，接在 202612210001 之後）。

begin;

-- ── 1. preorder_remittances 加三個欄位 ──────────────────────────────
-- 既有資料 deduction_amount 一律補 0（這些舊申報早於「賣貨便預留」這個
-- 概念存在，不用回補；series_breakdown 預設空陣列，review_note 預設
-- null，都不用额外 backfill。
alter table preorder_remittances
  add column if not exists deduction_amount integer not null default 0,
  add column if not exists series_breakdown jsonb not null default '[]'::jsonb,
  add column if not exists review_note text;

-- ── 2. 重寫 submit_preorder_remittance：多收扣款相關的兩個參數 ───────
-- 舊簽名 (uuid, uuid[], text, text, numeric) 整個砍掉，不留兩個重載
-- 版本（AGENTS.md 開發守則）。核心邏輯照抄 202612170006 那版（鎖列、
-- confirmed/arrived 白名單、pending_review 擋重複申報、already_remitted
-- 擋欠款為0），只多存 deduction_amount / series_breakdown，並且新增
-- 「應匯必須 > 0」的檢查——業務規則說前端不會讓使用者點出這個情況，但
-- 後端一定要防呆擋下來，不能讓 payable<=0 的申報寫進資料庫。
drop function if exists submit_preorder_remittance(uuid, uuid[], text, text, numeric);

create or replace function submit_preorder_remittance(
  p_user_id uuid,
  p_order_item_ids uuid[],
  p_bank_name text,
  p_account_last5 text,
  p_reported_amount numeric,
  p_deduction_amount integer,
  p_series_breakdown jsonb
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
    status, deduction_amount, series_breakdown
  ) values (
    p_user_id, p_order_item_ids, p_bank_name, p_account_last5, p_reported_amount, v_payable,
    'pending', coalesce(p_deduction_amount, 0), coalesce(p_series_breakdown, '[]'::jsonb)
  )
  returning * into v_remittance;

  -- 只掛上這筆申報，paid_amount 不動——等後台核對完成才會真的加上去。
  update preorder_item_fulfillments f
  set remittance_id = v_remittance.id
  from order_items oi
  where f.order_item_id = oi.id
    and oi.id = any(p_order_item_ids)
    and (oi.unit_price * oi.quantity - f.paid_amount) > 0;

  return v_remittance;
end;
$$;

revoke all on function submit_preorder_remittance(uuid, uuid[], text, text, numeric, integer, jsonb) from public, anon, authenticated;
grant execute on function submit_preorder_remittance(uuid, uuid[], text, text, numeric, integer, jsonb) to service_role;

-- ── 3. review_preorder_remittance：多收 p_reason（退回原因，選填）────
-- approve 分支完全不變（paid_amount 一樣補到全額，20元賣貨便預留是
-- 客人另外付給賣貨便的，不算進 paid_amount，這支函式本來就沒有動
-- paid_amount 以外的扣款邏輯）；reject 分支多把 p_reason 寫進
-- review_note（沒填就存 null，不是空字串，方便前端判斷「有沒有填」）。
drop function if exists review_preorder_remittance(uuid, text);

create or replace function review_preorder_remittance(p_remittance_id uuid, p_action text, p_reason text default null)
returns preorder_remittances
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_remittance preorder_remittances;
begin
  if p_action not in ('approve', 'reject') then
    raise exception 'invalid_action';
  end if;

  select * into v_remittance
  from preorder_remittances
  where id = p_remittance_id
  for update;

  if not found then
    raise exception 'remittance_not_found';
  end if;

  if v_remittance.status <> 'pending' then
    raise exception 'already_reviewed';
  end if;

  if p_action = 'approve' then
    update preorder_item_fulfillments f
    set paid_amount = f.paid_amount + greatest(0, oi.unit_price * oi.quantity - f.paid_amount)
    from order_items oi
    where f.order_item_id = oi.id
      and f.remittance_id = p_remittance_id;

    update preorder_remittances
    set status = 'approved', reviewed_at = now()
    where id = p_remittance_id
    returning * into v_remittance;
  else
    update preorder_item_fulfillments
    set remittance_id = null
    where remittance_id = p_remittance_id;

    update preorder_remittances
    set status = 'rejected', reviewed_at = now(), review_note = nullif(trim(coalesce(p_reason, '')), '')
    where id = p_remittance_id
    returning * into v_remittance;
  end if;

  return v_remittance;
end;
$$;

revoke all on function review_preorder_remittance(uuid, text, text) from public, anon, authenticated;
grant execute on function review_preorder_remittance(uuid, text, text) to service_role;

commit;
