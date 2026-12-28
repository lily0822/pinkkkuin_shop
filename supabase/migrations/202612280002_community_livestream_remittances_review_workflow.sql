-- 社群連線訂單合併頁「匯款」分頁退回重做：照預購匯款
-- （202612170006_preorder_remittance_review.sql、
-- 202612280001_preorder_remittance_edit_amount.sql）同一套做法，把
-- community_livestream_remittances 從「送出就立刻算已收，reviewed_at
-- 純粹是後台自己的核對進度標記」改成真的會擋錢的
-- pending／approved／rejected 狀態機：
--   送出申報（submit_livestream_remittance）→ 只建立 pending 申報、
--     把 remittance_id 掛到涵蓋的訂單上（鎖定/防止同一批訂單被重複
--     申報用），不動 paid_amount——客人還沒被算進「已收」。
--   核對完成（review_livestream_remittance 的 approve）→ 這時候才真的
--     把 paid_amount 補上去，status 改 approved。
--   退回（review_livestream_remittance 的 reject，附選填原因）→
--     paid_amount 完全沒動過，只要把訂單的 remittance_id 清空，訂單自
--     動回到「尚未匯款」，客人可以重新申報；status 改 rejected 並記錄
--     原因。
-- 後台「鉛筆改申報金額」比照 update_preorder_remittance_amount，只能改
-- 還在 pending 的申報，第一次改之前的原始金額另外存一份
-- （original_amount），已核對/已退回的申報視為歷史紀錄不能再改。
--
-- 這支 SQL 不會自動套用到任何環境，需要在 Staging（之後要上 Production
-- 時也要跑）手動執行（按檔名順序，接在 202612280001 之後）。
--
-- 這次不處理「賣貨便預留 $20 怎麼從這些錢裡扣」的實際入帳邏輯（跟
-- 階段五的扣款 RPC 一起做；這批 migration 只負責核對狀態機本身，前端
-- 畫面上的「賣貨便預留」標籤目前是純顯示用的估算，不影響這裡任何一個
-- 欄位的計算）。

begin;

-- ── 1. community_livestream_remittances 加欄位 ──────────────────────
-- status：pending（預設，剛申報/還沒核對）／approved（核對完成，這時
--   候 paid_amount 才真的補上去）／rejected（退回，paid_amount 從頭到
--   尾沒動過）。
-- rejected_reason：退回原因（選填），只有 status=rejected 才有值——這
--   欄預購那邊沒有，是這個功能照模板多出來的規格（老闆娘 2026-12-28
--   指示：退回要能填原因）。
-- original_amount／amount_edit_note／amount_edited_at：鉛筆改申報金額
--   用，命名跟計算方式照 update_preorder_remittance_amount 那套（第一
--   次改之前的金額存一份，之後再改不會覆蓋；amount_edited_at 獨立於
--   reviewed_at，改金額本身不算「核對完成」）。
alter table public.community_livestream_remittances
  add column if not exists status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  add column if not exists rejected_reason text,
  add column if not exists original_amount numeric(12, 2),
  add column if not exists amount_edit_note text,
  add column if not exists amount_edited_at timestamptz;

-- 回填既有資料：這批全部是舊流程「送出當下就直接套用 paid_amount」的
-- 資料，等同新模型的「核對完成」，沒有「退回」狀態可以回推。
-- reviewed_at 不為空＝已經核對過＝approved；reviewed_at 為空＝還沒核對
-- ＝pending（這批舊 pending 資料的 paid_amount 其實已經被舊流程套用過
-- 了——這是唯一跟新模型不完全一致的地方：新模型下 pending 不該動
-- paid_amount，但這批是舊資料，回填只改狀態欄位，不去動 paid_amount，
-- 避免無端讓已經算過的金額消失；之後只要這批舊 pending 被核對或退回，
-- 走新的 review_livestream_remittance 就會跟新資料一致）。
update public.community_livestream_remittances
set status = case when reviewed_at is not null then 'approved' else 'pending' end
where status = 'pending';

comment on column public.community_livestream_remittances.status is
  '核對狀態：pending=核對中（尚未套用到訂單 paid_amount，新流程下送出
   申報只會是這個狀態）、approved=已核對（已套用 paid_amount）、
   rejected=已退回（不會套用，訂單的 remittance_id 會清空，客人可重新
   申報）。2026-12-28 之前的舊資料是回填的，當時 paid_amount 已經在送
   出當下套用過，跟欄位語意不完全一致，見本 migration 說明。';
comment on column public.community_livestream_remittances.reviewed_at is
  '核對完成時間（approved 或 rejected 都會寫入這欄當「做出核對決定的
   時間」，沿用舊欄位名稱，語意從單純的「已核對」擴充成「已處理（含
   退回）」）。';
comment on column public.community_livestream_remittances.rejected_reason is
  '退回原因（選填），只有 status=rejected 才會有值。';
comment on column public.community_livestream_remittances.original_amount is
  '客人原始申報金額快照，只有後台第一次改過申報金額（鉛筆改）才會有
   值，之後再改不會覆蓋這欄。';
comment on column public.community_livestream_remittances.amount_edit_note is
  '後台改申報金額時填的備註（選填）。';
comment on column public.community_livestream_remittances.amount_edited_at is
  '最後一次改申報金額的時間，null 代表沒被改過；跟 reviewed_at 是兩回
   事，改金額本身不算核對完成。';

-- ── 2. 重寫 submit_livestream_remittance：送出只建立 pending 申報 ───
-- 跟原本（202610290003）的差異：
--   a. 多一層檢查：勾選的訂單只要有任何一筆目前的 remittance_id 指向
--      一筆還在 pending 的申報，就丟 'pending_review'（客人不能在賣家
--      核對完成/退回之前重複申報同一批訂單；LINE 端已加上對應的回覆
--      文案，見 src/lib/line/livestream-orders.ts
--      handleRemitLast5Submission）。
--   b. 新增的申報一律 status='pending'（明確寫出，雖然欄位本身有
--      default）。
--   c. 更新訂單只設定 remittance_id（coalesce，只在目前是 null 時才設
--      成這筆，維持「remittance_id＝這筆訂單第一次被匯款連到的紀錄」
--      的既有慣例，供 DELETE 路由 hasTopup 判斷/客人端取消訂單擋
--      「已在匯款流程中」用），「不」再把 paid_amount 加上去——等後台
--      review_livestream_remittance 核對完成才會真的套用。payment_status
--      欄位這次完全不碰（它已經不是任何結算判斷的依據，見
--      livestream-pricing.ts computeLivestreamSettlement 的註解）。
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
  v_session_id uuid;
  v_total_owed numeric(12, 2);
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

  select s.id into v_session_id
  from public.community_livestream_orders o
  join public.community_livestream_sessions s on s.id = o.session_id
  where o.id = any(p_order_ids)
  order by s.starts_at desc
  limit 1;

  insert into public.community_livestream_remittances (
    line_user_id, nickname, order_ids, bank_name, account_last5,
    amount, expected_amount_at_submit, kind, session_id, status
  ) values (
    p_line_user_id, p_nickname, p_order_ids, p_bank_name, p_account_last5,
    p_reported_amount, v_total_owed, 'live', v_session_id, 'pending'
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

-- ── 3. review_livestream_remittance：後台「核對完成／退回」共用 ─────
-- p_action='approve'：這筆申報涵蓋的訂單（remittance.order_ids）
--   paid_amount 補到「有效單價×有效數量」全額（欠多少補多少，照既有
--   「補到全額」的邏輯——跟舊版 submit_livestream_remittance 原本在送
--   出當下做的事完全同一套公式，只是現在挪到核對完成這一步才做）；
--   remittance_id 維持指著這筆申報（已經在 submit 時設定過）；申報本身
--   status='approved'、reviewed_at=now()。
-- p_action='reject'：把這筆申報涵蓋、remittance_id 指著它的訂單
--   remittance_id 清回 null（只清指向這一筆的，不會誤清到別筆申報的
--   訂單），paid_amount 完全不動（本來就還沒套用）；申報本身
--   status='rejected'、reviewed_at=now()、rejected_reason=p_reason。
-- 已經處理過的申報（status 不是 pending）再呼叫會丟 'already_reviewed'，
-- 不會重複扣款或重複清空。
create or replace function public.review_livestream_remittance(
  p_remittance_id uuid,
  p_action text,
  p_reason text default null
)
returns public.community_livestream_remittances
language plpgsql
security definer
set search_path = public
as $$
declare
  v_remittance public.community_livestream_remittances;
begin
  if p_action not in ('approve', 'reject') then
    raise exception 'invalid_action';
  end if;

  select * into v_remittance
  from public.community_livestream_remittances
  where id = p_remittance_id
  for update;

  if not found then
    raise exception 'remittance_not_found';
  end if;

  if v_remittance.status <> 'pending' then
    raise exception 'already_reviewed';
  end if;

  if p_action = 'approve' then
    update public.community_livestream_orders o
    set paid_amount = o.paid_amount + greatest(0,
      coalesce(o.purchased_quantity, o.quantity) * coalesce(o.seller_unit_price, o.customer_unit_price, o.unit_price, 0)
      - o.paid_amount
    )
    where o.id = any(v_remittance.order_ids)
      and (
        coalesce(o.purchased_quantity, o.quantity) * coalesce(o.seller_unit_price, o.customer_unit_price, o.unit_price, 0)
        - o.paid_amount
      ) > 0;

    update public.community_livestream_remittances
    set status = 'approved', reviewed_at = now()
    where id = p_remittance_id
    returning * into v_remittance;
  else
    update public.community_livestream_orders
    set remittance_id = null
    where remittance_id = p_remittance_id;

    update public.community_livestream_remittances
    set status = 'rejected', reviewed_at = now(), rejected_reason = nullif(trim(p_reason), '')
    where id = p_remittance_id
    returning * into v_remittance;
  end if;

  return v_remittance;
end;
$$;

revoke all on function public.review_livestream_remittance(uuid, text, text) from public, anon, authenticated;
grant execute on function public.review_livestream_remittance(uuid, text, text) to service_role;

-- ── 4. update_livestream_remittance_amount：後台鉛筆改申報金額 ──────
-- 只有 status='pending' 的申報可以改；已經 approved/rejected 的視為
-- 歷史紀錄，由這支函式自己檢查並 raise 'already_reviewed'，不是只靠
-- 前端藏起編輯按鈕。只改申報記錄本身顯示的金額，不影響
-- review_livestream_remittance 核對完成的業務邏輯（approve 分支從頭到
-- 尾沒讀過 amount，是照訂單的有效單價/有效數量補到全額，跟這支改的
-- 「客人說他匯了多少」完全是兩回事）。
create or replace function public.update_livestream_remittance_amount(
  p_remittance_id uuid,
  p_amount numeric,
  p_note text default null
)
returns public.community_livestream_remittances
language plpgsql
security definer
set search_path = public
as $$
declare
  v_remittance public.community_livestream_remittances;
begin
  select * into v_remittance
  from public.community_livestream_remittances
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

  update public.community_livestream_remittances
  set
    original_amount = coalesce(original_amount, amount),
    amount = p_amount,
    amount_edit_note = nullif(trim(p_note), ''),
    amount_edited_at = now()
  where id = p_remittance_id
  returning * into v_remittance;

  return v_remittance;
end;
$$;

revoke all on function public.update_livestream_remittance_amount(uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.update_livestream_remittance_amount(uuid, numeric, text) to service_role;

commit;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 驗證 SQL（套用後請在 Staging 執行，確認回填結果合理；非破壞性查詢）：
--
-- 1. 狀態分布：
--    select status, count(*) from public.community_livestream_remittances
--    group by status;
--
-- 2. 新流程送出的申報（amount_edited_at／rejected_reason／
--    original_amount 都應該還是 null，這是新欄位剛加上去的預期狀態）：
--    select id, status, rejected_reason, original_amount, amount_edit_note,
--           amount_edited_at
--    from public.community_livestream_remittances
--    order by submitted_at desc
--    limit 20;
-- ---------------------------------------------------------------------------
