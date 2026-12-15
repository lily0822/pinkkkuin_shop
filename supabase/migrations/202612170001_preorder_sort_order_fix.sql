begin;

-- 第四輪背景：上一輪 D1 只改了前端「沒存過排序」的 fallback，但資料庫
-- 本來就存了 10/20/30 這種跳號，而且 202612090001 當初回填用
-- created_at DESC（最新排前面），跟這次定案的規則（商品＝上傳順序，
-- 越早上傳越前面；系列＝越新越前面）方向相反或刻度不對。這支
-- migration 把「現有資料」跟「以後新增」兩塊一起修掉。

-- =====================================================================
-- 1) 現有商品：每個系列各自依 created_at ASC 重新編 1..N（上傳順序，
--    先上傳的排前面）。series_id 用 partition by，NULL 會自動分成
--    「未分類」自己一組，不用另外特判。
--    created_at 相同時的次序鍵：用 id 當 tiebreak——這是誠實的局限，
--    schema 裡沒有任何欄位真正記錄「同一批裡的上傳順序」，id
--    （gen_random_uuid()）本身也跟上傳順序無關，只是拿來當一個穩定、
--    確定性的排序鍵，確保這支 migration 可以重複執行、結果一致，不是
--    因為它能反映真正的上傳順序。這批資料套用之後，日後的批次新增
--    （見下面「後台程式」那段）會在寫入當下就明確依照片順序給排序號，
--    就不會再有這個局限。
with ranked_products as (
  select id,
         row_number() over (
           partition by series_id
           order by created_at asc, id asc
         ) as rn
  from public.products
  where product_type = 'preorder'
)
update public.products p
set preorder_sort_order = ranked_products.rn
from ranked_products
where p.id = ranked_products.id
  and p.preorder_sort_order is distinct from ranked_products.rn;

-- =====================================================================
-- 2) 現有系列：依「目前的 sort_order 相對順序」重新編成 1..N 連號，不是
--    重排成依建立時間。這裡刻意用跟三個讀取端（後台系列列表、
--    storefront-preorder.ts、live-preorder-catalog.ts）完全相同的排序
--    鍵（sort_order asc, name asc, id asc）去編號，保證套用前後「使用者
--    現在看到的順序」不會變，只是把裡面的數字換成連號，手動調過的
--    相對順序原封不動。
with ranked_series as (
  select id,
         row_number() over (order by sort_order asc, name asc, id asc) as rn
  from public.product_series
)
update public.product_series s
set sort_order = ranked_series.rn
from ranked_series
where s.id = ranked_series.id
  and s.sort_order is distinct from ranked_series.rn;

-- =====================================================================
-- 3) 新商品自動排序 trigger：接在最後面改成 max+1（原本是 +10）。
create or replace function public.append_preorder_product_sort()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.product_type <> 'preorder' or new.series_id is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.preorder_sort_order is not null then return new; end if;
  elsif new.series_id is not distinct from old.series_id then
    return new;
  end if;
  select least(coalesce(max(p.preorder_sort_order), 0)::bigint + 1, 2147483647)::integer
    into new.preorder_sort_order
  from products p where p.series_id = new.series_id and p.product_type = 'preorder';
  return new;
end;
$$;
revoke execute on function public.append_preorder_product_sort() from public, anon, authenticated;
grant execute on function public.append_preorder_product_sort() to service_role;
-- 既有 trigger（before insert or update of series_id）不用重建，函式用
-- create or replace 原地換掉內容就會生效。

-- =====================================================================
-- 4) 新系列自動排最前面：新增系列一律排 1，同一個 transaction 裡把其他
--    系列全部 +1。用 trigger（不是 RPC）的理由：
--    a. 跟現有 append_preorder_product_sort（商品的自動排序）同一套
--       架構，後台不管是單筆新增還是批量新增系列，都是呼叫同一支
--       POST /api/backend/preorder-series，這支 API 本來就是直接
--       insert 這張表，trigger 不需要任何應用層程式碼改動就能保證
--       「不管哪個入口建立系列，規則都一定生效」，不會有漏掉某個呼叫
--       路徑忘記呼叫 RPC 的風險。
--    b. BEFORE INSERT row trigger 執行時 NEW.id 已經由欄位 default
--       （gen_random_uuid()）算好，而且 trigger 本身就是呼叫端那個
--       INSERT 語句所在交易的一部分，不用額外處理就滿足「同一個
--       transaction」的要求。
--    c. 這裡刻意覆蓋掉呼叫端送來的 sort_order（不管後台表單填了
--       什麼，一律強制變成 1），因為定案規則是「新增系列時自動排
--       第1」，不是「預設建議值，使用者可以蓋掉」——後台「排序」
--       輸入框這次保留在新增系列視窗裡，但新增當下不管填多少都會被
--       這支 trigger 蓋掉；它在「編輯既有系列」時還是有意義的（只有
--       INSERT 會觸發這支 trigger，UPDATE 不會，手動改某個系列的
--       排序欄位不會連帶打亂其他系列）。
--    批量新增系列會連續呼叫好幾次同一支 INSERT（後台迴圈逐列送出），
--    每次都會把「這之前所有系列」往後推一格——後台那段程式改成反過來
--    送出（最後一列先送、第一列最後送），確保批次存完後，畫面上第一列
--    還是排在最前面，細節見這次同一輪的後台程式修改。
create or replace function public.prepend_preorder_series_sort()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  update public.product_series set sort_order = sort_order + 1;
  new.sort_order := 1;
  return new;
end;
$$;
revoke execute on function public.prepend_preorder_series_sort() from public, anon, authenticated;
grant execute on function public.prepend_preorder_series_sort() to service_role;

drop trigger if exists preorder_series_prepend_sort on public.product_series;
create trigger preorder_series_prepend_sort
  before insert on public.product_series
  for each row execute function public.prepend_preorder_series_sort();

commit;

-- =====================================================================
-- 預覽查詢（純 SELECT，不改任何資料）：套用前先確認某個系列重排前後
-- 的商品順序會不會跟預期不一樣。把下面 <填入系列UUID> 換成要檢查的
-- 系列 id（未分類商品請把整個 where 條件換成 series_id is null）。
--
-- with ranked as (
--   select id, name, created_at, preorder_sort_order as old_sort_order,
--          row_number() over (order by created_at asc, id asc) as new_sort_order
--   from public.products
--   where product_type = 'preorder' and series_id = '<填入系列UUID>'
-- )
-- select id, name, created_at, old_sort_order, new_sort_order
-- from ranked
-- order by new_sort_order;
--
-- 系列本身重排前後對照（同樣是純 SELECT）：
--
-- with ranked as (
--   select id, name, sort_order as old_sort_order,
--          row_number() over (order by sort_order asc, name asc, id asc) as new_sort_order
--   from public.product_series
-- )
-- select id, name, old_sort_order, new_sort_order
-- from ranked
-- order by new_sort_order;
