-- 預購系列管理新增欄位：收單時間（系列層級，取代「系列顯示取商品最早
-- 截止時間」這個推算值，改成系列自己存一個明確的值）、日本出貨年/月/旬、
-- 預購類型（近期/長期）、折扣（只給後台看）。
--
-- 單一來源設計：products.deadline 欄位保留（不刪），但從這次之後「系列
-- 底下商品的截止時間一律跟著系列走」——saveBackendSeries() 存檔系列時，
-- 會把這個系列的 deadline 同步寫回底下全部商品的 deadline 欄位
-- （cascade），saveBackendProduct() 存檔商品時也會改成直接讀取所屬系列
-- 的 deadline 寫入，不再採信前端表單自己送的商品層級截止時間——後台
-- 商品編輯表單這次把「截止時間」輸入框改成唯讀的「跟隨系列」文字顯示，
-- 不是拿掉這個功能，只是不能再各自分開填。
--
-- 舊系列回填：這次新增的 product_series.deadline 一開始是 null，用「這個
-- 系列目前底下商品裡最早的截止時間」回填一次（跟現有 storefront-
-- preorder.ts::earliestDeadline() 的既有推算邏輯一致，只是搬進資料庫做
-- 一次性計算），回填完之後才做上面說的 cascade（把同一個系列底下所有
-- 商品的 deadline 統一成回填後的系列值）——這一步會改動部分既有商品的
-- deadline 資料（如果同一系列裡商品原本的截止時間彼此不一致，會被統一
-- 成系列的最早值），這是刻意的、為了達成「單一來源，避免系列與商品兩個
-- 時間不一致」這個明確要求，不是誤改。沒有商品、或底下商品全部沒填
-- 截止時間的系列，回填後維持 null（畫面顯示「截止時間未定」，跟現在
-- 行為一致，不會變成新的「已截止」或其他意外狀態）。

alter table product_series
  add column if not exists deadline timestamptz,
  add column if not exists japan_ship_year integer,
  add column if not exists japan_ship_month integer check (japan_ship_month is null or (japan_ship_month between 1 and 12)),
  add column if not exists japan_ship_period text check (japan_ship_period is null or japan_ship_period in ('early', 'mid', 'late')),
  add column if not exists preorder_type text not null default 'short_term' check (preorder_type in ('short_term', 'long_term')),
  add column if not exists discount_percent numeric(5, 2) check (discount_percent is null or (discount_percent >= 0 and discount_percent <= 100));

-- 舊系列回填（只補目前是 null 的，不覆蓋之後可能已經有值的情況——雖然
-- 這個欄位是這次才新增，不可能有既有值，但用 where deadline is null 寫
-- 法本身就是「只補空白」的保險，不是多餘的）。
update product_series ps
set deadline = (
  select min(p.deadline)
  from products p
  where p.series_id = ps.id and p.deadline is not null
)
where ps.deadline is null;

-- cascade：系列回填完之後，把同一系列底下所有商品的 deadline 統一成
-- 系列的值——這是「單一來源」要求下唯一能避免系列與商品顯示不一致的
-- 做法，會改動部分既有商品的 deadline（見上方說明）。沒有系列（series_id
-- is null，理論上預購商品不該發生，但不假設一定沒有）或系列 deadline
-- 還是 null（代表這個系列底下商品原本就全部沒填）的商品不受影響。
update products p
set deadline = ps.deadline
from product_series ps
where p.series_id = ps.id
  and ps.deadline is not null
  and p.deadline is distinct from ps.deadline;

-- 折扣欄位只給後台看：product_series 現有 grant 是整張表 select 給
-- anon/authenticated（公開預購頁需要讀系列名稱/主圖/排序），改成先
-- revoke 整張表的 select，再只用「欄位層級 grant」把 discount_percent
-- 排除在外——anon/authenticated 能查到的欄位名單要跟著這次新增的欄位
-- 一起更新（deadline/日本出貨/預購類型都可以公開，只有折扣不行）。
-- 這是資料庫層的防呆（之後萬一有人直接用 anon/authenticated key 查這張
-- 表也擋得住）；真正的防線是應用層：/api/live/preorder、
-- storefront-preorder.ts 這些客人端會用到的查詢，全部走 service_role、
-- 完全不信任資料庫層的這道牆，select 欄位清單裡本來就沒有、也不會加入
-- discount_percent（見這輪程式碼變更，沒有用 select(*)）。
revoke select on product_series from anon, authenticated;
grant select (
  id, name, cover_image_url, sort_order, created_at,
  deadline, japan_ship_year, japan_ship_month, japan_ship_period, preorder_type
) on product_series to anon, authenticated;
