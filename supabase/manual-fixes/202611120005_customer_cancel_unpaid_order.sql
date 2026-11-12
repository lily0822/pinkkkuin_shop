-- 客人自己取消「還沒付款」的現貨訂單
--
-- ⚠️ 先貼到 Staging 的 Supabase SQL Editor 測試。Production 要等你說可以才貼。
-- 這支檔案不會被任何程式自動執行；不建新表、不改既有表結構，不需要處理 RLS。
--
-- 規則（跟你確認過的決定）：
--   * 信用卡待付款的單：客人可以取消
--   * ATM 還沒取得虛擬帳號的單：客人可以取消
--   * ATM 已取得虛擬帳號的單：不開放客人取消（避免取消後客人又轉帳、要人工退款），
--     等 2 天逾期自動取消，或客人聯繫客服由你在後台取消
--   * 已付款、已取消、預購單、其他來源的單：一律不能用這個函式取消
--   * 取消後商品庫存立即放回（跟逾期自動取消同一套邏輯），cancel_reason 記為 customer_cancelled
--   * 憑證是「訂單編號＋結帳批次 ID」（下單時才拿得到的隨機 UUID），跟付款頁同一套
--
-- 函式只給 service_role 執行（由 /api/orders/cancel 伺服器端呼叫）。

create or replace function public.cancel_unpaid_order_by_customer(p_order_no text, p_group_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  o orders%rowtype;
begin
  select * into o
    from orders
   where order_no = p_order_no and checkout_group_id = p_group_id
   for update;

  if not found then
    raise exception '找不到這筆訂單。' using errcode = 'P0001';
  end if;
  if o.source <> 'shop_frontend' or o.order_type <> 'stock' or o.payment_method not in ('credit_card', 'atm') then
    raise exception '這筆訂單不能自行取消，請聯繫客服。' using errcode = 'P0001';
  end if;
  if o.status = 'cancelled' then
    raise exception '這筆訂單已經取消了。' using errcode = 'P0001';
  end if;
  if o.payment_status = 'paid' then
    raise exception '這筆訂單已經付款，無法自行取消，請聯繫客服。' using errcode = 'P0001';
  end if;
  if o.status <> 'pending' or o.payment_status <> 'pending' then
    raise exception '這筆訂單目前無法取消，請聯繫客服。' using errcode = 'P0001';
  end if;
  if o.payment_method = 'atm' and o.atm_virtual_account is not null then
    raise exception '這筆訂單已經取得 ATM 轉帳帳號，無法自行取消。請不要轉帳，逾期後訂單會自動取消；如需協助請聯繫客服。' using errcode = 'P0001';
  end if;

  -- 放回庫存：有規格的加回規格庫存，沒規格的加回商品庫存
  update product_variants v
     set stock_quantity = v.stock_quantity + oi.quantity,
         status = case when v.status = 'sold_out'::product_status and v.stock_quantity + oi.quantity > 0
                       then 'active'::product_status else v.status end
    from order_items oi
   where oi.order_id = o.id and oi.variant_id is not null and v.id = oi.variant_id;

  update products p
     set stock_quantity = p.stock_quantity + oi.quantity,
         status = case when p.status = 'sold_out'::product_status and p.stock_quantity + oi.quantity > 0
                       then 'active'::product_status else p.status end
    from order_items oi
   where oi.order_id = o.id and oi.variant_id is null and p.id = oi.product_id;

  update orders
     set status = 'cancelled',
         shipping_status = 'cancelled',
         payment_status = 'failed',
         cancelled_at = now(),
         cancel_reason = 'customer_cancelled'
   where id = o.id;

  return jsonb_build_object('result', 'cancelled', 'orderNo', o.order_no);
end;
$$;

revoke execute on function public.cancel_unpaid_order_by_customer(text, uuid) from public, anon, authenticated;
grant execute on function public.cancel_unpaid_order_by_customer(text, uuid) to service_role;

-- 驗證權限（預期：anon=false, authenticated=false, service_role=true）
select
  has_function_privilege('anon', 'public.cancel_unpaid_order_by_customer(text, uuid)', 'execute') as anon,
  has_function_privilege('authenticated', 'public.cancel_unpaid_order_by_customer(text, uuid)', 'execute') as authenticated,
  has_function_privilege('service_role', 'public.cancel_unpaid_order_by_customer(text, uuid)', 'execute') as service_role;

-- 回復（出問題時才貼）：
-- drop function if exists public.cancel_unpaid_order_by_customer(text, uuid);
