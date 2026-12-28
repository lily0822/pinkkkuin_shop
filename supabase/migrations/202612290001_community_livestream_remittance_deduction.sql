-- 社群連線訂單合併頁階段五：賣貨便 $20 預留扣款改成真的會入帳的欄位／
-- 邏輯，取代 202612280002 留下的「前端純顯示估算」；同時把
-- 「一次只能匯一場」從「UI/標籤上的慣例」改成 submit_livestream_remittance
-- 自己擋，不是只靠聊天室流程本來就一次只會挑同一場的訂單。
--
-- 照 202612220001_preorder_remittance_series.sql 同一套做法移植過來，
-- 差異只在livestream 一筆匯款本來就只對應「同一場」，不像預購同一筆可能
-- 橫跨多個系列，所以不需要 series_breakdown 那種 jsonb 陣列，一個
-- deduction_amount 整數欄位就夠。
--
-- 這次刻意不改 submit_livestream_remittance 的參數簽名（沒有新增
-- p_deduction_amount 參數）：扣款金額改成在這支 function 內部自己算
-- （跟預購不同，預購的 $20 可能要攤進好幾個系列，必須由呼叫端先算好再
-- 傳進來；livestream 一筆只對應一場，function 自己查「這個客人這一場
-- 有沒有用過一次 $20」就夠），這樣三個呼叫端（聊天室 handleRemitStartLive
-- → handleRemitLast5Submission、連線下單視窗 remittance/submit、後台
-- 手動登記匯款）完全不用改呼叫方式，呼叫端只需要同步「顯示給客人看的
-- 應匯金額」預覽（這部分是另外在 TS 檔案改，不在這支 SQL 裡）。
--
-- review_livestream_remittance／update_livestream_remittance_amount 這兩支
-- 完全不動：approve 分支一樣補到訂單全額（$20 賣貨便預留是客人另外付
-- 給賣貨便的，不算進 paid_amount，這支本來就沒有動過 paid_amount 以外
-- 的扣款邏輯，跟預購那邊的 review_preorder_remittance 同一個結論）；
-- 改申報金額（鉛筆）改的是客人申報的 amount，跟 deduction_amount 是兩
-- 回事，不用跟著動。
--
-- 這支 SQL 不會自動套用到任何環境，需要在 Staging（之後要上 Production
-- 時也要跑）手動執行（按檔名順序，接在 202612280002 之後）。

begin;

-- ── 1. community_livestream_remittances 加欄位 ──────────────────────
alter table public.community_livestream_remittances
  add column if not exists deduction_amount integer not null default 0;

comment on column public.community_livestream_remittances.deduction_amount is
  '這筆申報實際被扣掉的賣貨便預留金額（通常是 0 或 20）——同一個客人
   同一場只會有一筆 pending/approved 的申報扣到這筆錢，之後同一場再申報
   （例如補匯差額）就不會再扣一次。expected_amount_at_submit 已經是扣掉
   這筆之後的應匯金額，不用再自己減一次。';

-- 回填既有資料：202612280002 之前／之後送出的申報全部沒有真的扣過這筆
-- 錢（deduction_amount 預設 0 已經是正確值，這裡不需要特別回填，只是
-- 留一筆查詢語法方便老闆娘確認回填前的筆數——見檔案最後的驗證 SQL）。

-- ── 2. 重寫 submit_livestream_remittance ────────────────────────────
-- 跟 202612280002 版本的差異：
--   a. 新增「同一批訂單必須屬於同一場」的擋：用
--      count(distinct session_id)（null 也算一種場次）算出勾選的訂單
--      橫跨幾場，超過 1 就丟 'multiple_sessions'（聊天室流程本來就只會
--      挑同一場的訂單，不會踩到這個擋；這是防呆，不是改變既有客人體
--      驗）。
--   b. v_session_id 改成直接從（已確認只有一種值的）訂單裡面取，不再
--      是「挑最近開始的那一場」的猜測寫法。
--   c. 新增扣款計算：查這個客人在這一場有沒有任何一筆還在 pending 或
--      已經 approved、且 deduction_amount>0 的申報——有就這筆不扣
--      （代表同一場已經扣過一次了），沒有就扣 20（不管這筆金額多少，
--      不會夾到 0 以上才扣——跟預購那邊同一個規則：扣完如果 <=0 就直接
--      擋下來，不會自動夾成 0）。
--   d. 扣完算出 v_payable，<=0 就丟 'non_positive_payable'（這筆連 $20
--      都不夠扣，前端應該要在客人送出前就先擋下來，這裡是最後一層防
--      呆）。
--   e. expected_amount_at_submit 改存 v_payable（扣完之後的應匯金額），
--      不再是原始的 v_total_owed；deduction_amount 存這筆實際扣的值。
create or replace function public.submit_livestream_remittance(
  p_line_user_id text,
  p_nickname text,
  p_order_ids uuid[],
  p_bank_name text,
  p_account_last5 text,
  p_reported_amount numeric
)
returns public.community_livestream_remittances
language plpgsql
security definer
set search_path = public
as $$
declare
  v_requested_count integer;
  v_locked_count integer;
  v_pending_count integer;
  v_session_count integer;
  v_session_id uuid;
  v_total_owed numeric(12, 2);
  v_deduction_used boolean;
  v_deduction_amount integer;
  v_payable numeric(12, 2);
  v_remittance public.community_livestream_remittances;
begin
  v_requested_count := coalesce(array_length(p_order_ids, 1), 0);
  if v_requested_count = 0 then
    raise exception 'empty_order_ids';
  end if;

  select count(*) into v_locked_count
  from (
    select 1
    from public.community_livestream_orders
    where id = any(p_order_ids)
      and line_user_id = p_line_user_id
      and order_status = 'submitted'
    for update
  ) locked_rows;

  if v_locked_count <> v_requested_count then
    raise exception 'already_remitted';
  end if;

  select count(*) into v_pending_count
  from public.community_livestream_orders o
  join public.community_livestream_remittances pr on pr.id = o.remittance_id
  where o.id = any(p_order_ids)
    and pr.status = 'pending';

  if v_pending_count > 0 then
    raise exception 'pending_review';
  end if;

  -- 「一次只能匯一場」：勾選的訂單只能屬於同一個 session_id（含全部都
  -- 是 null 的情形），超過一種就擋下來，不再像舊版那樣悄悄挑一場。
  select count(distinct coalesce(o.session_id::text, '__none__'))
  into v_session_count
  from public.community_livestream_orders o
  where o.id = any(p_order_ids);

  if v_session_count > 1 then
    raise exception 'multiple_sessions';
  end if;

  select o.session_id into v_session_id
  from public.community_livestream_orders o
  where o.id = any(p_order_ids)
  limit 1;

  select coalesce(sum(
    greatest(0,
      coalesce(o.purchased_quantity, o.quantity) * coalesce(o.seller_unit_price, o.customer_unit_price, o.unit_price, 0)
      - o.paid_amount
    )
  ), 0)
  into v_total_owed
  from public.community_livestream_orders o
  where o.id = any(p_order_ids);

  if v_total_owed <= 0 then
    raise exception 'already_remitted';
  end if;

  select exists(
    select 1
    from public.community_livestream_remittances pr
    where pr.line_user_id = p_line_user_id
      and pr.status in ('pending', 'approved')
      and pr.deduction_amount > 0
      and (
        (v_session_id is not null and pr.session_id = v_session_id)
        or (v_session_id is null and pr.session_id is null)
      )
  ) into v_deduction_used;

  v_deduction_amount := case when v_deduction_used then 0 else 20 end;
  v_payable := v_total_owed - v_deduction_amount;

  if v_payable <= 0 then
    raise exception 'non_positive_payable';
  end if;

  insert into public.community_livestream_remittances (
    line_user_id, nickname, order_ids, bank_name, account_last5,
    amount, expected_amount_at_submit, deduction_amount, kind, session_id, status
  ) values (
    p_line_user_id, p_nickname, p_order_ids, p_bank_name, p_account_last5,
    p_reported_amount, v_payable, v_deduction_amount, 'live', v_session_id, 'pending'
  )
  returning * into v_remittance;

  -- 只掛上這筆申報，paid_amount 不動——等核對完成才會真的加上去。
  update public.community_livestream_orders o
  set remittance_id = coalesce(o.remittance_id, v_remittance.id)
  where o.id = any(p_order_ids)
    and (
      coalesce(o.purchased_quantity, o.quantity) * coalesce(o.seller_unit_price, o.customer_unit_price, o.unit_price, 0)
      - o.paid_amount
    ) > 0;

  return v_remittance;
end;
$$;

revoke all on function public.submit_livestream_remittance(text, text, uuid[], text, text, numeric) from public, anon, authenticated;
grant execute on function public.submit_livestream_remittance(text, text, uuid[], text, text, numeric) to service_role;

commit;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 驗證 SQL（套用後請在 Staging 執行；非破壞性查詢）：
--
-- 1. 確認欄位加上去、舊資料都是 0（還沒有任何一筆真的被扣過）：
--    select deduction_amount, count(*) from public.community_livestream_remittances
--    group by deduction_amount;
--
-- 2. 送一筆新的申報後，確認 expected_amount_at_submit 已經是扣完的金額、
--    deduction_amount=20（第一次）：
--    select id, line_user_id, session_id, amount, expected_amount_at_submit,
--           deduction_amount, status, submitted_at
--    from public.community_livestream_remittances
--    order by submitted_at desc
--    limit 20;
--
-- 3. 同一個客人同一場再送第二筆（例如補匯差額）確認這次 deduction_amount=0
--    （不會重複扣）：對照上面那筆的 line_user_id/session_id 查第二筆。
--
-- 4. 手動測試「故意勾兩場的訂單」送出，應該收到 multiple_sessions 錯誤
--    （正常使用流程不會踩到，這是防呆層，测試时要直接呼叫 RPC 或用
--    後台手動登記匯款故意勾兩場訂單）。
-- ---------------------------------------------------------------------------
