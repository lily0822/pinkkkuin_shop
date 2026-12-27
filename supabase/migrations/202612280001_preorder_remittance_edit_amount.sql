-- 後台改「預購匯款申報」的金額。
--
-- 背景：客人在 LINE 預購視窗申報匯款時「你匯的金額」是自己填的數字，
-- 偶爾會填錯。老闆娘核對匯款時要能在後台手動改掉這筆申報記錄的金額，
-- 客人端完全不碰（live-preorder-view.tsx、/api/live/preorder/remittance/*
-- 都不動，這支 migration 只新增欄位／函式，不改任何既有欄位的語意）。
--
-- 只影響「申報記錄本身顯示的金額」，不影響核對完成的業務邏輯——
-- review_preorder_remittance() 核對完成是照 remittance_id 涵蓋的商品
-- 補 paid_amount 到「單價×數量」全額，從頭到尾沒有讀過
-- reported_amount，這支 migration 完全不動 review_preorder_remittance，
-- 改金額跟核對结果互不影響。
--
-- 只有 status='pending'（核對中）的申報可以改；已經 approved/rejected
-- 的申報已經是歷史紀錄，不能再回頭改金額，由
-- update_preorder_remittance_amount() 自己檢查並 raise
-- 'already_reviewed'，不是只靠前端藏起編輯按鈕。

begin;

-- ── 1. preorder_remittances 加三個欄位 ──────────────────────────────
-- original_reported_amount：第一次被改之前，客人原本填的數字——只在
-- 第一次改的時候從 reported_amount 複製過來存一份，之後再改也不會
-- 覆蓋這個欄位（coalesce(original_reported_amount, reported_amount)），
-- 讓畫面可以一直顯示「客人填 $X → 已改為 $Y」。
-- amount_edit_note：老闆娘改金額時的選填備註。
-- amount_edited_at：最後一次改金額的時間，null 代表沒被改過。
alter table preorder_remittances
  add column if not exists original_reported_amount numeric null,
  add column if not exists amount_edit_note text null,
  add column if not exists amount_edited_at timestamptz null;

-- ── 2. update_preorder_remittance_amount：後台改申報金額 ────────────
create or replace function update_preorder_remittance_amount(
  p_remittance_id uuid,
  p_amount numeric,
  p_note text default null
)
returns preorder_remittances
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_remittance preorder_remittances;
begin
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

  if p_amount is null or p_amount <= 0 or p_amount <> trunc(p_amount) or p_amount > 1000000 then
    raise exception 'invalid_amount';
  end if;

  update preorder_remittances
  set
    original_reported_amount = coalesce(original_reported_amount, reported_amount),
    reported_amount = p_amount,
    amount_edit_note = nullif(trim(p_note), ''),
    amount_edited_at = now()
  where id = p_remittance_id
  returning * into v_remittance;

  return v_remittance;
end;
$$;

-- AGENTS.md 規則 12：新函式預設會額外授權給 anon/authenticated，一定要
-- 明確收回，只留 service_role（後台 API 走 service role key 呼叫）。
revoke all on function update_preorder_remittance_amount(uuid, numeric, text) from public, anon, authenticated;
grant execute on function update_preorder_remittance_amount(uuid, numeric, text) to service_role;

commit;

notify pgrst, 'reload schema';
