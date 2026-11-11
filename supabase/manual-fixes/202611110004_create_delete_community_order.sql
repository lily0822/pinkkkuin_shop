-- ============================================================================
-- 補建 delete_community_order(uuid)（有保護版）—— Staging 已有舊版（無
-- 保護）、Production 完全沒有這支函式
--
-- 背景：上一輪盤點發現 src/app/api/backend/community/orders/route.ts:210
-- 會呼叫 delete_community_order(p_order_id)，但 repo 裡找不到定義；後來
-- 確認 Staging 有一支舊版（直接刪，不檢查任何歷史紀錄），Production
-- 完全沒有這支函式。舊版報告裡指出：community_remittance_submission_
-- orders / community_remittance_submissions / community_payment_refunds /
-- community_shipment_requests / community_meetup_requests 這5張表都用
-- 沒有外鍵約束的 order_id/order_ids 欄位存著指向 community_orders 的值，
-- 直接刪訂單會讓這些表留下「指向不存在訂單」的孤兒資料，使用者看過這個
-- 風險後決定不要用無保護版本，改成這支：刪除前先檢查這5張表有沒有跟這
-- 筆訂單相關的紀錄，有就擋下來不刪，回一個固定的錯誤訊息給呼叫端判斷。
--
-- 這支檔案目前完全沒有被執行過，我沒有連線到任何資料庫（Staging 也
-- 沒有）。要貼到 Staging 還是直接貼 Production，請見檔案最後的
-- 「需要你決定」說明。
-- ============================================================================

-- ---------------------------------------------------------------------------
-- (1) 環境檢查
-- ---------------------------------------------------------------------------
select
  current_database() as database_name,
  current_user as db_user,
  inet_server_addr()::text as server_addr,
  now() as server_time;

-- ---------------------------------------------------------------------------
-- (1) 建立前查詢 —— 在Production貼這段應該回0筆（函式不存在）；在
-- Staging貼這段應該回1筆（Staging已經有舊版，這支會用create or replace
-- 直接換成新版，參數簽章不變，不需要先drop）。貼之前先跑這段確認跟你
-- 預期的現況一致。
-- ---------------------------------------------------------------------------
select
  n.nspname as schema_name,
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as arg_signature,
  p.prosecdef as is_security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'delete_community_order';

-- ============================================================================
-- (2) 函式本體（有保護版）——先確認訂單存在,再檢查5張「軟關聯」表有沒有
-- 跟這筆訂單相關的紀錄,有的話整個擋下來不刪、raise exception
-- 'order_has_history',完全不動任何資料;都沒有才真的刪。
--
-- community_order_items 這裡選擇保留明確的
-- `delete from community_order_items where order_id = p_order_id`，
-- 不是靠 community_order_items.order_id 的 ON DELETE CASCADE
-- 外鍵自動帶走——兩種寫法最終刪除結果完全一樣(上一輪已確認過這一點)，
-- 保留明確寫法是為了讓這支函式的刪除行為「自己講清楚刪了什麼」，不用
-- 依賴讀這支函式的人額外去查community_order_items表定義才知道明細會
-- 被一起清掉，之後如果這條外鍵定義被改掉(例如改成ON DELETE RESTRICT),
-- 這支函式的行為也不會因此被動改變。
-- ---------------------------------------------------------------------------
create or replace function public.delete_community_order(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_deleted_count integer;
begin
  if not exists (select 1 from public.community_orders where id = p_order_id) then
    return false;
  end if;

  if exists (
      select 1 from public.community_remittance_submission_orders
      where order_id = p_order_id
    )
    or exists (
      select 1 from public.community_remittance_submissions
      where p_order_id = any(order_ids)
    )
    or exists (
      select 1 from public.community_payment_refunds
      where order_id = p_order_id
    )
    or exists (
      select 1 from public.community_shipment_requests
      where p_order_id = any(order_ids)
    )
    or exists (
      select 1 from public.community_meetup_requests
      where p_order_id = any(order_ids)
    )
  then
    raise exception 'order_has_history' using errcode = 'P0001';
  end if;

  delete from public.community_order_items where order_id = p_order_id;
  delete from public.community_orders where id = p_order_id;
  get diagnostics v_deleted_count = row_count;
  return v_deleted_count > 0;
end;
$function$;

-- ============================================================================
-- (3) 建立後明確收權 —— 延續202611110003學到的教訓,建立當下就一次收緊,
-- 不要再只revoke from public。
-- ---------------------------------------------------------------------------
revoke execute on function public.delete_community_order(uuid) from public, anon, authenticated;
grant execute on function public.delete_community_order(uuid) to service_role;

-- ============================================================================
-- (4) 驗證查詢 —— 貼完(2)(3)後跑這段,anon_can_execute/authenticated_
-- can_execute應該都是false,service_role_can_execute應該是true。
-- ---------------------------------------------------------------------------
select
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as arg_signature,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'delete_community_order';

-- ============================================================================
-- (5) 還原（整段註解，需要時自己取消註解再貼）—— 這次Staging本來就有
-- 舊版函式存在，不是「原本不存在」，所以還原方式是換回舊版內容（無
-- 保護、不檢查任何歷史紀錄），不是drop掉。换回舊版之後，权限收紧
-- （段落3）不會被還原段落動到，除非你自己在下面也貼等效的
-- revoke/grant anon、authenticated 回去（這裡故意不附,避免你為了還原
-- 行為、卻不小心連權限也一起還原回有風險的狀態）。
-- ---------------------------------------------------------------------------
-- create or replace function public.delete_community_order(p_order_id uuid)
-- returns boolean
-- language plpgsql
-- security definer
-- set search_path to 'public'
-- as $function$
-- declare
--   v_deleted_count integer;
-- begin
--   delete from public.community_order_items where order_id = p_order_id;
--   delete from public.community_orders where id = p_order_id;
--   get diagnostics v_deleted_count = row_count;
--   return v_deleted_count > 0;
-- end;
-- $function$;
