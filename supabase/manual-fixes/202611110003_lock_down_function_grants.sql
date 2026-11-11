-- ============================================================================
-- 收回 35 個 SECURITY DEFINER 函式對 anon/authenticated 的 EXECUTE 權限
--
-- 背景：Supabase 建立函式時，除了 public 以外，預設還會「另外」把 EXECUTE
-- 授權給 anon、authenticated 這兩個角色，不是 public 的子集。前一輪盤點
-- 從 migration 檔案裡看到每支函式都有 `revoke all on function ... from
-- public;`，誤判成已經安全——revoke from public 不會收回 anon/
-- authenticated 已經拿到的那份獨立授權，所以 Production 的 Security
-- Advisor 才會列出這 35 個函式仍可被 anon/authenticated 透過
-- /rest/v1/rpc 直接呼叫。使用者已經在 Production 用唯讀查詢證實這份清單，
-- 這支檔案才改成「可以真的被貼去執行」，不是像上一輪一樣整段註解的示範。
--
-- 這支檔案本身目前「沒有」被執行過，也沒有連線到任何資料庫——只是產出
-- 給使用者在 Staging 貼執行用的檔案。
--
-- 使用方式：
--   1. 貼「環境檢查」+「修正前查詢」，確認連的是 Staging，且 anon_can_
--      execute 的結果跟下面「現況」欄一致（如果不一致，先停下來，代表
--      Staging 跟 Production 現況不同，不要照抄這支檔案的假設往下做）。
--   2. 貼 A 段（32個函式，收緊到只剩 service_role）。
--   3. 貼 B 段（2個函式，收緊到 authenticated + service_role）。
--   4. 貼 C 段（1個函式，只收 public，anon/authenticated 刻意保留）。
--   5. 貼「修正後驗證查詢」，核對結果跟下面【修正後應該的狀態】一致。
--   6. 照使用者指示的驗證清單逐項測過一輪，沒問題才考慮要不要搬到
--      Production（搬之前一樣先在 Production 跑一次同款唯讀查詢）。
--   7. 如果任何一步出狀況，貼最底下整段註解起來的「還原」區塊復原。
--
-- G 段（alter default privileges）是「之後再做」的項目，整段用註解包著，
-- 等 A～C 都測過沒問題才考慮要不要貼，這支檔案本身不會因為貼了前面幾段
-- 就自動套用 G 段。
-- ============================================================================

-- ---------------------------------------------------------------------------
-- (a) 環境檢查
-- ---------------------------------------------------------------------------
select
  current_database() as database_name,
  current_user as db_user,
  inet_server_addr()::text as server_addr,
  now() as server_time;

-- ---------------------------------------------------------------------------
-- (a) 修正前查詢 —— 跑這段，核對結果跟使用者在 Production 跑出來的現況
-- 一致（這35個函式 anon_can_execute / authenticated_can_execute 現在
-- 應該都是 true，只有 backend_get_member_detail、backend_hit_rate_limit、
-- backend_list_members 這三個已經正確鎖住的不在這份清單裡，不受這支
-- 檔案影響）。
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
  and p.proname in (
    'add_to_preorder_list', 'approve_community_line_identity',
    'backend_complete_community_refund', 'backend_import_community_orders',
    'backend_list_community_meetup_requests', 'backend_list_community_notebooks',
    'backend_list_community_orders', 'backend_list_community_remittances',
    'backend_list_community_shipment_requests', 'backend_mark_community_notebook_arrived',
    'backend_review_community_remittance', 'backend_update_community_meetup_request',
    'backend_update_community_order', 'backend_update_community_order_item',
    'backend_update_community_shipment_status', 'cancel_storefront_order',
    'create_preorder_registration', 'create_storefront_order',
    'delete_community_order_item', 'guard_community_fulfillment_lock',
    'increment_livestream_product_number', 'lookup_community_orders_by_nickname',
    'mark_livestream_customer_refunded', 'next_storefront_order_no',
    'rescan_community_line_identities_needs_review', 'set_storefront_order_user_id',
    'submit_community_line_identity', 'submit_community_meetup_request',
    'submit_community_remittance', 'submit_community_shipment_request',
    'submit_livestream_order', 'submit_livestream_remittance',
    'unbind_community_line_identity', 'unmark_livestream_customer_refunded',
    'update_storefront_order_status'
  )
order by p.proname;

-- ============================================================================
-- (b) 分類 A —— 32 個函式，只該由伺服器金鑰呼叫：收回 public/anon/
-- authenticated，只留 service_role。
-- 其中 guard_community_fulfillment_lock()、set_storefront_order_user_id()
-- 是 trigger 函式，收緊這兩支的 EXECUTE 不影響它們被觸發（trigger 由
-- 資料庫本身的 trigger 機制呼叫，不透過一般的函式呼叫權限檢查），只是
-- 為了讓 Security Advisor 的紅字清單歸零而一起收。
-- submit_community_meetup_request、submit_community_shipment_request、
-- submit_community_remittance 這三支目前在程式碼裡找不到任何呼叫點
-- （疑似已被 submit_livestream_* 系列取代），這裡只收權限、不 drop 掉。
-- ---------------------------------------------------------------------------
revoke execute on function public.approve_community_line_identity(text) from public, anon, authenticated;
grant execute on function public.approve_community_line_identity(text) to service_role;

revoke execute on function public.backend_complete_community_refund(uuid) from public, anon, authenticated;
grant execute on function public.backend_complete_community_refund(uuid) to service_role;

revoke execute on function public.backend_import_community_orders(text, jsonb) from public, anon, authenticated;
grant execute on function public.backend_import_community_orders(text, jsonb) to service_role;

revoke execute on function public.backend_list_community_meetup_requests(integer) from public, anon, authenticated;
grant execute on function public.backend_list_community_meetup_requests(integer) to service_role;

revoke execute on function public.backend_list_community_notebooks() from public, anon, authenticated;
grant execute on function public.backend_list_community_notebooks() to service_role;

revoke execute on function public.backend_list_community_orders(text, integer, integer) from public, anon, authenticated;
grant execute on function public.backend_list_community_orders(text, integer, integer) to service_role;

revoke execute on function public.backend_list_community_remittances(integer) from public, anon, authenticated;
grant execute on function public.backend_list_community_remittances(integer) to service_role;

revoke execute on function public.backend_list_community_shipment_requests(text, integer, integer) from public, anon, authenticated;
grant execute on function public.backend_list_community_shipment_requests(text, integer, integer) to service_role;

revoke execute on function public.backend_mark_community_notebook_arrived(text) from public, anon, authenticated;
grant execute on function public.backend_mark_community_notebook_arrived(text) to service_role;

revoke execute on function public.backend_review_community_remittance(uuid, text, text) from public, anon, authenticated;
grant execute on function public.backend_review_community_remittance(uuid, text, text) to service_role;

revoke execute on function public.backend_update_community_meetup_request(uuid, text) from public, anon, authenticated;
grant execute on function public.backend_update_community_meetup_request(uuid, text) to service_role;

revoke execute on function public.backend_update_community_order(uuid, text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.backend_update_community_order(uuid, text, text, text, text, boolean) to service_role;

revoke execute on function public.backend_update_community_order_item(uuid, text) from public, anon, authenticated;
grant execute on function public.backend_update_community_order_item(uuid, text) to service_role;

revoke execute on function public.backend_update_community_shipment_status(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.backend_update_community_shipment_status(uuid, text, text, text) to service_role;

revoke execute on function public.cancel_storefront_order(uuid, text) from public, anon, authenticated;
grant execute on function public.cancel_storefront_order(uuid, text) to service_role;

revoke execute on function public.delete_community_order_item(uuid) from public, anon, authenticated;
grant execute on function public.delete_community_order_item(uuid) to service_role;

revoke execute on function public.guard_community_fulfillment_lock() from public, anon, authenticated;
grant execute on function public.guard_community_fulfillment_lock() to service_role;

revoke execute on function public.increment_livestream_product_number(text) from public, anon, authenticated;
grant execute on function public.increment_livestream_product_number(text) to service_role;

revoke execute on function public.lookup_community_orders_by_nickname(text) from public, anon, authenticated;
grant execute on function public.lookup_community_orders_by_nickname(text) to service_role;

revoke execute on function public.mark_livestream_customer_refunded(text, uuid) from public, anon, authenticated;
grant execute on function public.mark_livestream_customer_refunded(text, uuid) to service_role;

revoke execute on function public.next_storefront_order_no(text) from public, anon, authenticated;
grant execute on function public.next_storefront_order_no(text) to service_role;

revoke execute on function public.rescan_community_line_identities_needs_review() from public, anon, authenticated;
grant execute on function public.rescan_community_line_identities_needs_review() to service_role;

revoke execute on function public.set_storefront_order_user_id() from public, anon, authenticated;
grant execute on function public.set_storefront_order_user_id() to service_role;

revoke execute on function public.submit_community_line_identity(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.submit_community_line_identity(text, text, text, text, text) to service_role;

revoke execute on function public.submit_community_meetup_request(text, uuid[], uuid, text) from public, anon, authenticated;
grant execute on function public.submit_community_meetup_request(text, uuid[], uuid, text) to service_role;

revoke execute on function public.submit_community_remittance(text, uuid[], text, text, numeric) from public, anon, authenticated;
grant execute on function public.submit_community_remittance(text, uuid[], text, text, numeric) to service_role;

revoke execute on function public.submit_community_shipment_request(text, uuid[], text, text, text) from public, anon, authenticated;
grant execute on function public.submit_community_shipment_request(text, uuid[], text, text, text) to service_role;

revoke execute on function public.submit_livestream_order(text, uuid, jsonb, uuid[]) from public, anon, authenticated;
grant execute on function public.submit_livestream_order(text, uuid, jsonb, uuid[]) to service_role;

revoke execute on function public.submit_livestream_remittance(text, text, uuid[], text, text, numeric) from public, anon, authenticated;
grant execute on function public.submit_livestream_remittance(text, text, uuid[], text, text, numeric) to service_role;

revoke execute on function public.unbind_community_line_identity(text) from public, anon, authenticated;
grant execute on function public.unbind_community_line_identity(text) to service_role;

revoke execute on function public.unmark_livestream_customer_refunded(text, uuid) from public, anon, authenticated;
grant execute on function public.unmark_livestream_customer_refunded(text, uuid) to service_role;

revoke execute on function public.update_storefront_order_status(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.update_storefront_order_status(uuid, text, text, text) to service_role;

-- ============================================================================
-- (c) 分類 B —— 2 個函式，只該由登入會員呼叫：收回 public/anon，保留
-- authenticated（函式內已經用 auth.uid() 把動作限制在呼叫者自己名下），
-- 另外補一份給 service_role（後台或伺服器端如果之後要代會員執行，不用
-- 再另外補 grant）。
-- ---------------------------------------------------------------------------
revoke execute on function public.add_to_preorder_list(uuid, uuid, integer) from public, anon;
grant execute on function public.add_to_preorder_list(uuid, uuid, integer) to authenticated;
grant execute on function public.add_to_preorder_list(uuid, uuid, integer) to service_role;

revoke execute on function public.create_preorder_registration() from public, anon;
grant execute on function public.create_preorder_registration() to authenticated;
grant execute on function public.create_preorder_registration() to service_role;

-- ============================================================================
-- (d) 分類 C —— 1 個函式，必須保留 anon + authenticated 可呼叫（客人結帳
-- 不一定登入）：只收 public，anon/authenticated 刻意不動；另外明確補一次
-- grant，確保不管 Staging 現況如何，最終狀態都是「anon/authenticated 可
-- 執行，public 不可執行」。
-- ---------------------------------------------------------------------------
revoke execute on function public.create_storefront_order(jsonb) from public;
grant execute on function public.create_storefront_order(jsonb) to anon;
grant execute on function public.create_storefront_order(jsonb) to authenticated;

-- ============================================================================
-- (e) 修正後驗證查詢 —— 跟 (a) 同一份查詢，貼完 b/c/d 後再跑一次這段，
-- 核對：
--   - anon_can_execute 為 true 的，應該只剩 create_storefront_order 一個。
--   - authenticated_can_execute 為 true 的，應該只剩 create_storefront_
--     order、add_to_preorder_list、create_preorder_registration 三個。
--   - service_role_can_execute 全部應該維持 true（確認沒有不小心連
--     service_role 也收掉）。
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
  and p.proname in (
    'add_to_preorder_list', 'approve_community_line_identity',
    'backend_complete_community_refund', 'backend_import_community_orders',
    'backend_list_community_meetup_requests', 'backend_list_community_notebooks',
    'backend_list_community_orders', 'backend_list_community_remittances',
    'backend_list_community_shipment_requests', 'backend_mark_community_notebook_arrived',
    'backend_review_community_remittance', 'backend_update_community_meetup_request',
    'backend_update_community_order', 'backend_update_community_order_item',
    'backend_update_community_shipment_status', 'cancel_storefront_order',
    'create_preorder_registration', 'create_storefront_order',
    'delete_community_order_item', 'guard_community_fulfillment_lock',
    'increment_livestream_product_number', 'lookup_community_orders_by_nickname',
    'mark_livestream_customer_refunded', 'next_storefront_order_no',
    'rescan_community_line_identities_needs_review', 'set_storefront_order_user_id',
    'submit_community_line_identity', 'submit_community_meetup_request',
    'submit_community_remittance', 'submit_community_shipment_request',
    'submit_livestream_order', 'submit_livestream_remittance',
    'unbind_community_line_identity', 'unmark_livestream_customer_refunded',
    'update_storefront_order_status'
  )
order by p.proname;

-- ============================================================================
-- (f) 還原 —— 整段註解，需要恢復成修正前狀態時，自己取消註解再貼。
-- 把 anon/authenticated 的 EXECUTE 權限補回去（恢復成「只 revoke from
-- public」那個不完整但修正前就是這樣的狀態）。
-- ---------------------------------------------------------------------------
-- grant execute on function public.approve_community_line_identity(text) to anon, authenticated;
-- grant execute on function public.backend_complete_community_refund(uuid) to anon, authenticated;
-- grant execute on function public.backend_import_community_orders(text, jsonb) to anon, authenticated;
-- grant execute on function public.backend_list_community_meetup_requests(integer) to anon, authenticated;
-- grant execute on function public.backend_list_community_notebooks() to anon, authenticated;
-- grant execute on function public.backend_list_community_orders(text, integer, integer) to anon, authenticated;
-- grant execute on function public.backend_list_community_remittances(integer) to anon, authenticated;
-- grant execute on function public.backend_list_community_shipment_requests(text, integer, integer) to anon, authenticated;
-- grant execute on function public.backend_mark_community_notebook_arrived(text) to anon, authenticated;
-- grant execute on function public.backend_review_community_remittance(uuid, text, text) to anon, authenticated;
-- grant execute on function public.backend_update_community_meetup_request(uuid, text) to anon, authenticated;
-- grant execute on function public.backend_update_community_order(uuid, text, text, text, text, boolean) to anon, authenticated;
-- grant execute on function public.backend_update_community_order_item(uuid, text) to anon, authenticated;
-- grant execute on function public.backend_update_community_shipment_status(uuid, text, text, text) to anon, authenticated;
-- grant execute on function public.cancel_storefront_order(uuid, text) to anon, authenticated;
-- grant execute on function public.delete_community_order_item(uuid) to anon, authenticated;
-- grant execute on function public.guard_community_fulfillment_lock() to anon, authenticated;
-- grant execute on function public.increment_livestream_product_number(text) to anon, authenticated;
-- grant execute on function public.lookup_community_orders_by_nickname(text) to anon, authenticated;
-- grant execute on function public.mark_livestream_customer_refunded(text, uuid) to anon, authenticated;
-- grant execute on function public.next_storefront_order_no(text) to anon, authenticated;
-- grant execute on function public.rescan_community_line_identities_needs_review() to anon, authenticated;
-- grant execute on function public.set_storefront_order_user_id() to anon, authenticated;
-- grant execute on function public.submit_community_line_identity(text, text, text, text, text) to anon, authenticated;
-- grant execute on function public.submit_community_meetup_request(text, uuid[], uuid, text) to anon, authenticated;
-- grant execute on function public.submit_community_remittance(text, uuid[], text, text, numeric) to anon, authenticated;
-- grant execute on function public.submit_community_shipment_request(text, uuid[], text, text, text) to anon, authenticated;
-- grant execute on function public.submit_livestream_order(text, uuid, jsonb, uuid[]) to anon, authenticated;
-- grant execute on function public.submit_livestream_remittance(text, text, uuid[], text, text, numeric) to anon, authenticated;
-- grant execute on function public.unbind_community_line_identity(text) to anon, authenticated;
-- grant execute on function public.unmark_livestream_customer_refunded(text, uuid) to anon, authenticated;
-- grant execute on function public.update_storefront_order_status(uuid, text, text, text) to anon, authenticated;
-- grant execute on function public.add_to_preorder_list(uuid, uuid, integer) to anon;
-- grant execute on function public.create_preorder_registration() to anon;
-- （create_storefront_order 修正前本來就 anon/authenticated 都可執行，
--  這支沒有被這份還原段落收回過，不需要還原。）

-- ============================================================================
-- (g) 之後再做：預設權限 —— 等 A～C 都測過沒問題，再考慮要不要貼這段。
-- 讓之後用同一個角色（這裡假設跑 migration 的角色是 postgres，如果
-- Staging/Production 實際是別的角色，先用 `select current_user;` 確認
-- 再改這裡的角色名稱）新建的函式，預設就不再額外開放給 anon/
-- authenticated，避免未來新函式重複這次的問題。這條不會影響任何「已經
-- 存在」的函式，只影響「這條指令執行之後，用這個角色新建」的函式。
-- ---------------------------------------------------------------------------
-- alter default privileges for role postgres in schema public
--   revoke execute on functions from anon, authenticated;
