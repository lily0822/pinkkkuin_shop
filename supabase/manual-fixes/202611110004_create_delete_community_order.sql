-- ============================================================================
-- 補建 delete_community_order(uuid) —— Staging 已經有、Production 沒有
--
-- 背景：上一輪（202611110003）盤點時發現
-- src/app/api/backend/community/orders/route.ts:210 會呼叫
-- delete_community_order(p_order_id)，但整個 repo（migrations、
-- manual-fixes）找不到這支函式的定義。後來確認：Staging 已經有這支
-- 函式（應該是之前手動在 Staging 的 Supabase Dashboard 建立的，沒有留下
-- 對應的 migration 檔案），Production 完全沒有。這支檔案把 Staging
-- 現有的函式本體原封不動補成一份有檔案記錄的版本，並直接套用這次
-- 202611110003 學到的教訓：建立時就同時收緊 anon/authenticated，不要
-- 再只 revoke from public。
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
-- (1) 建立前查詢 —— 在 Production 貼這段應該回 0 筆（函式不存在）；
-- 在 Staging 貼這段應該回 1 筆（Staging 已經有這支函式）。貼之前先跑
-- 這段確認跟你預期的現況一致，不一致要先停下來，不要往下貼。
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
-- (2) 函式本體 —— 跟 Staging 現有的完全一致，不改行為。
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
  delete from public.community_order_items where order_id = p_order_id;
  delete from public.community_orders where id = p_order_id;
  get diagnostics v_deleted_count = row_count;
  return v_deleted_count > 0;
end;
$function$;

-- ============================================================================
-- (3) 建立後明確收權 —— 直接套用這次學到的教訓，建立當下就收緊，不要
-- 再只 revoke from public。
-- ---------------------------------------------------------------------------
revoke execute on function public.delete_community_order(uuid) from public, anon, authenticated;
grant execute on function public.delete_community_order(uuid) to service_role;

-- ============================================================================
-- (4) 驗證查詢 —— 貼完 (2)(3) 後跑這段，anon_can_execute／
-- authenticated_can_execute 應該都是 false，service_role_can_execute
-- 應該是 true。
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
-- (5) 還原（整段註解，需要時自己取消註解再貼）—— 這是「建立」這支函式，
-- 不是「收緊既有函式的權限」，所以還原方式是整支刪掉，不是補 grant 回去。
-- 刪掉之後，後台刪除社群訂單那條路徑會回到跟現在 Production 一樣的
-- 「函式不存在」錯誤。
-- ---------------------------------------------------------------------------
-- drop function public.delete_community_order(uuid);
