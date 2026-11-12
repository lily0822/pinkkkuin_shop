-- 訂單編號改短：PKS2026111200005 → PKS26111200005（年份 4 碼改 2 碼）
--
-- ⚠️ 先貼到 Staging 的 Supabase SQL Editor 測試。Production 要等你說可以才貼。
-- 這支檔案不會被任何程式自動執行。
--
-- 只改「之後新產生」的訂單編號：
--   * 現貨訂單 PKS、預購訂單 PKP 都會套用（兩種共用同一支產生函式）
--   * 已經存在的舊訂單編號完全不動，新舊格式並存不會衝突（長度與內容都不同）
--   * 每天每種訂單的流水號（5 碼）規則不變，仍然每天從 00001 開始
--   * 沒有任何程式依賴編號格式（已檢查前台、後台、付款程式），綠界付款編號
--     （訂單編號＋第幾次付款）也只會變短，不影響
--
-- create or replace 會保留原本的權限設定（已在 202611110003 收緊為只給 service_role），
-- 下面仍重新宣告一次權限，確保不會因為重建函式而放寬。

create or replace function public.next_storefront_order_no(p_order_type text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  normalized_type text := lower(trim(coalesce(p_order_type, '')));
  prefix text;
  next_value integer;
begin
  if normalized_type not in ('stock', 'preorder') then
    raise exception 'Unsupported order type.' using errcode = 'P0001';
  end if;

  prefix := case normalized_type
    when 'stock' then 'PKS'
    when 'preorder' then 'PKP'
  end;

  insert into daily_order_counters (order_date, order_type, current_value)
  values (current_date, normalized_type, 1)
  on conflict (order_date, order_type)
  do update
    set current_value = daily_order_counters.current_value + 1,
        updated_at = now()
  returning current_value into next_value;

  return prefix || to_char(current_date, 'YYMMDD') || lpad(next_value::text, 5, '0');
end;
$$;

revoke execute on function public.next_storefront_order_no(text) from public, anon, authenticated;
grant execute on function public.next_storefront_order_no(text) to service_role;

-- 驗證權限（預期：anon=false, authenticated=false, service_role=true）
select
  has_function_privilege('anon', 'public.next_storefront_order_no(text)', 'execute') as anon,
  has_function_privilege('authenticated', 'public.next_storefront_order_no(text)', 'execute') as authenticated,
  has_function_privilege('service_role', 'public.next_storefront_order_no(text)', 'execute') as service_role;

-- 回復（出問題時才貼）：把 to_char 的 'YYMMDD' 改回 'YYYYMMDD' 後重新執行本函式即可。
