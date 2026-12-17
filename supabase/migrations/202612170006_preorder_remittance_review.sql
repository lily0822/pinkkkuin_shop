-- 緊急修正：LINE 預購視窗「我已匯款」從 12/4 上線起一律失敗，正式站已
-- 有客人卡住。preorder_remittances 目前完全沒有資料（還沒有任何一筆
-- 申報成功過），不用處理舊資料，直接改規則即可。
--
-- 原因 1（真正讓每次申報都報錯的 bug）：submit_preorder_remittance()
-- 原本寫 `select count(*) into v_locked_count ... for update;`——
-- PostgreSQL 不允許對聚合函式（count(*)）的結果加 FOR UPDATE，每次呼叫
-- 都會丟出 0A000「FOR UPDATE is not allowed with aggregate functions」，
-- 已在 Staging 重現確認。這支 migration 改成用 `perform 1 ... for
-- update of f` 先鎖住列，筆數另外用不帶 FOR UPDATE 的 count(*) 查。
--
-- 原因 2：匯款分頁／送出 API 都接受 preorder_item_fulfillments.status
-- in ('confirmed','arrived')（已確認購買／已到貨都可以匯款），但舊的
-- RPC 只檢查 status = 'confirmed'，已到貨的商品永遠過不了白名單。
--
-- 這次同時把規則從「客人按我已匯款→立刻算已付款」改成「客人按我已匯款
-- →只是建立一筆『核對中』的申報，商品還不算已付款；老闆娘在後台核對
-- 完成才真的算已付款，核對退回則申報作廢、商品回到可以重新申報的狀態」
-- ——新增 status 欄位＋改寫 submit_preorder_remittance＋新增
-- review_preorder_remittance。
--
-- 這支 SQL 不會自動套用到任何環境，需要在 Staging 和 Production 都手動
-- 執行（按 migrations 檔名順序，接在 202612170005 之後）。

begin;

-- ── 1. preorder_remittances 加 status 欄位 ──────────────────────────
-- pending＝核對中（預設，剛申報時）；approved＝核對完成（商品才真的
-- 算已付款）；rejected＝退回（申報作廢，商品回到尚未匯款，可以重新
-- 申報）。沿用既有的 reviewed_at：核對完成和退回都會填這欄當「處理
-- 時間」，不新增額外的時間欄位。
alter table preorder_remittances
  add column if not exists status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected'));

-- ── 2. 重寫 submit_preorder_remittance（參數不變，行為大改）──────────
-- 改動重點：
--   a. count(*) 不能加 FOR UPDATE——改成先用 perform 1 ... for update
--      of f 鎖住要用到的 fulfillment 列，筆數再用一個不帶 FOR UPDATE
--      的 count(*) 查。
--   b. 狀態條件從只收 'confirmed' 改成 'confirmed' 或 'arrived'，跟
--      匯款分頁/送出 API 原本就接受的範圍一致。
--   c. 多一層檢查：勾選的商品裡只要有任何一筆的 remittance_id 指向一
--      筆還在 pending 的申報（代表已經申報過、正在等核對，客人不能
--      重複申報同一批商品），就丟出 'pending_review'（用獨立訊息，
--      讓 API 層分辨出這不是「找不到可以匯款的商品」那種一般錯誤，
--      可以回更明確的文字給客人）。
--   d. 新增的申報一律 status='pending'；更新 fulfillments 只掛上
--      remittance_id，「不」再把 paid_amount 直接加滿——商品要等老闆娘
--      在後台核對完成（下面 review_preorder_remittance 的 approve
--      分支）才真的算已付款。
create or replace function submit_preorder_remittance(
  p_user_id uuid,
  p_order_item_ids uuid[],
  p_bank_name text,
  p_account_last5 text,
  p_reported_amount numeric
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
  v_remittance preorder_remittances;
begin
  v_requested_count := coalesce(array_length(p_order_item_ids, 1), 0);
  if v_requested_count = 0 then
    raise exception 'empty_order_item_ids';
  end if;

  -- 先鎖住這些列（不對 count(*) 的結果加 FOR UPDATE，這是原本一律
  -- 報錯的原因）。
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

  insert into preorder_remittances (
    user_id, order_item_ids, bank_name, account_last5, reported_amount, expected_amount_at_submit, status
  ) values (
    p_user_id, p_order_item_ids, p_bank_name, p_account_last5, p_reported_amount, v_total_owed, 'pending'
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

revoke all on function submit_preorder_remittance(uuid, uuid[], text, text, numeric) from public, anon, authenticated;
grant execute on function submit_preorder_remittance(uuid, uuid[], text, text, numeric) to service_role;

-- ── 3. 新增 review_preorder_remittance：後台「核對完成／退回」共用 ──
-- p_action='approve'：把這筆申報涵蓋的每個商品 paid_amount 補到
--   unit_price×quantity（欠多少補多少，不是整筆覆蓋，照既有「補到
--   全額」的既有邏輯），remittance_id 維持指著這筆申報；申報本身
--   status='approved'、reviewed_at=now()。
-- p_action='reject'：把這筆申報涵蓋的商品 remittance_id 清成 null
--   （只清指向這筆申報的，不會誤清到別筆申報的商品），paid_amount
--   不動；申報 status='rejected'、reviewed_at=now()，客人端因為
--   remittance_id 變回 null，可以重新申報。
-- 已經處理過的申報（status 不是 pending）再按一次會丟
-- 'already_reviewed'，不會重複扣款或重複清空。
create or replace function review_preorder_remittance(p_remittance_id uuid, p_action text)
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
    set status = 'rejected', reviewed_at = now()
    where id = p_remittance_id
    returning * into v_remittance;
  end if;

  return v_remittance;
end;
$$;

revoke all on function review_preorder_remittance(uuid, text) from public, anon, authenticated;
grant execute on function review_preorder_remittance(uuid, text) to service_role;

commit;
