-- 階段3第1項：下單只能走伺服器
--
-- 只做一件事：create_storefront_order 收回 anon / authenticated 的執行權，
-- 只留 service_role（/api/orders 用 service_role 呼叫）。不改函式內容、不動
-- 資料、不建新表，所以不需要處理 RLS。
--
-- ⚠️ 套用順序：先部署「/api/orders 改用 service_role」的新版程式，再貼這支 SQL。
--   如果順序反過來，舊版程式用 anon 呼叫會失敗，前台就無法下單。
-- 先貼到 Staging 測試；Production 要等你說可以才貼。
-- 這支檔案不會被任何程式自動執行。

revoke execute on function public.create_storefront_order(jsonb) from public, anon, authenticated;
grant execute on function public.create_storefront_order(jsonb) to service_role;

-- 驗證（預期：anon=false, authenticated=false, service_role=true）
select
  has_function_privilege('anon', 'public.create_storefront_order(jsonb)', 'execute') as anon,
  has_function_privilege('authenticated', 'public.create_storefront_order(jsonb)', 'execute') as authenticated,
  has_function_privilege('service_role', 'public.create_storefront_order(jsonb)', 'execute') as service_role;

-- 回復（出問題時才貼）：
-- grant execute on function public.create_storefront_order(jsonb) to anon, authenticated;
