# AI Handoff — Pinkkkuin Staging

## Current baseline

- **後台統一新外觀（多輪重做，目前完成第 1＋2＋3＋4＋5＋6＋7＋8＋9＋10 輪，已部署 Staging，待使用者驗收）**：使用者提供兩份模板
  （`backend-style.html` 整體風格 + `remit-overview.html` 匯款紀錄頁細節）作為視覺的單一事實來源，要求整個後台
  換成統一的淺色系新外觀（粉白底 `#fdf5f8`／白卡片／淡邊線 `#eadde4`／主色 `#d9467e`／Noto Sans TC 字型），
  鐵則是「只改 CSS/class/HTML 包裝，不動任何 JS 函式、事件處理、id、onclick、data-*」，一次只做一層，
  每層部署 Staging 給使用者驗收後才做下一層。第 3 輪起（其餘頁面逐一換）要等使用者驗收完第 2 輪才會開始。
  - **第 1 輪（基礎層，已完成）**：只改 `.backend-product-publish/lily-backend.html` 最上面那個主要 `<style>`
    區塊（整個後台共用的全域樣式），完全沒有碰任何 HTML 標籤、`<script>` 內容。改的範圍：`:root` 色票（沿用
    既有變數名稱改值，新增 `--gray-bg`/`--surface-color`/`--status-refund/-topup/-abnormal/-review/-success-fg/-bg`
    系列）、Noto Sans TC 字型、側欄（深色改白底，連帶修正 hover/active 文字色）、頂欄/分頁標籤、`.btn` 按鈕
    家族（圓角 10px、字級 13px；只改 `.btn-primary`/`.btn-secondary` 的顏色，`.btn-success`/`.btn-danger`/
    `.btn-line`/`.btn-action-edit`/`.btn-action-delete` 的顏色刻意沒動）、表格、共用篩選卡/輸入框家族、彈窗、
    開關、手機版對應的頂欄/選單按鈕/STAGING 徽章/底部導覽/表格外框（只換色，尺寸排版沒動）。各頁面自己
    客製化的卡片/輸入框/膠囊（`product-`/`appearance-`/`ledger-`/`schedule-`/`brand-`/`mobile-dashboard-`/
    `community-livestream-` 等前綴）留給後續輪次。
    - commit：後台子模組 `cc6d388`→`5b835c5`，主專案 `f714422`（子模組指標）。
  - **第 2 輪（匯款紀錄頁，照 `remit-overview.html`，已完成）**：只改 `community-remittances-*` 這組 class，
    不動共用 class、不影響其他頁。
    - 篩選卡：電腦寬度改成模板的場次/銀行（3fr/2fr）＋搜尋列左右並排同一行（新增
      `@media (min-width:641px)`），手機寬度（≤640px，既有斷點）維持上下疊；搜尋鈕 38px→40px；圓角統一成
      全站輸入框一致的 0.625rem（10px）；拿掉幾個硬寫色碼（#fff/#f8fafc/#64748b 等）全部換成共用變數。同時
      清掉兩處已經沒有任何 HTML 在用的死選擇器 `.community-remittances-filter-grid`（上一版改版留下的殘留，
      確認過整份檔案沒有任何元素帶這個 class）。
      - **場次／銀行比例這輪跟第 1 輪搭配 Round E 做的「等寬」不一樣**：使用者這次新規格明確寫「場次(3fr)＋
        銀行(2fr)」，已照新規格改成 3:2，不是等寬，這點跟上一輪的驗收結果不同，特別記錄。
    - 總覽卡：四張＋未核對/全部這輪改成預設白底＋淺邊框，選中才換成淡底＋同色邊框（模板 `.card`/`.card.on`，
      上一版是「永遠淡底」，這輪照模板改掉）；空值卡 opacity 從 0.45 改成模板指定的 0.6；未核對/全部兩張
      電腦寬度也改成跟上面四張同一套白底/邊框/圓角外觀（手機寬度維持既有 `@media` 的圓角膠囊樣式不變，
      模板手機寬度本來就是切到完全不同的 pills 版面，這點已確認跟模板一致）。
    - 客人卡：外框改成跟其他頁一致的白底/細邊框/無陰影（拿掉粉邊框＋陰影），標頭下方＋每筆紀錄下方改成
      實線分隔線（原本是上面虛線），字重從 800/900 大量改成模板實際用的 500/700，顏色改用共用變數
      （`--text-dark`/`--text-muted`/`--gray-bg`）取代硬寫色碼。
    - 匯款列：✓ 按鈕核對後改成模板的實心綠底＋白勾（原本是淺綠底淺綠字，這輪改掉）；展開鈕改成無邊框/無
      底色的純圖示（模板 `.tg` 是 `all:unset`）；銀行下拉／末五碼／回報金額改成模板那種「1px 邊線＋淺底
      靜態小框」外觀（圓角 6px，回報金額 8px），**維持原本的 `<select>`/`<input>`，照樣可以點選/打字**，
      只是外觀比較不像傳統表單欄位——不影響既有 `onchange` 互動；「未匯款」那一行拿掉原本的粉底/圓角修飾，
      跟其他匯款列一樣改成素色＋分隔線。
    - 展開明細：左右欄標題改成模板的「色塊標頭」（背景色＋圓角，左邊文字右邊件數/金額靠右對齊——為了讓
      左右對齊，`communityRemittanceOrdersDetailHtml` 的標題文字從單一字串拆成兩個 `<span>`，純外觀輸出
      改動，沒有任何資料/邏輯變化）；沒買到的商品名稱改紅字、金額加刪除線（這條是使用者這輪明確列出的
      要求）；「沒買到」跟「訂 N・買 M」兩種小標改成不同樣式（前者實心色塊、後者描邊，比照模板
      `.tag`/`.tag.soft`——`communityRemittanceOrderItemHtml` 多判斷 `opts.badge` 文字是不是「沒買到」來決定
      套哪個 class，純外觀用的 class，沒有新增/修改任何資料欄位）。
    - commit：後台子模組 `95c8457`（push 到 `backend-staging`），主專案 `58235b3`（子模組指標）。這輪除了
      `<style>` 區塊外，diff 還有 3 行落在 `<script>` 裡，都是上面說明的純 HTML 輸出改動（badge class、
      欄位標題拆 span），已用 `git diff` 逐行確認沒有任何一行碰到 id/onclick/onchange/data-*/事件綁定；
      `node --check` 通過，CSS 三個 `<style>` 區塊花括號數量前後都平衡。
    - 已部署 Staging：`https://pinkkkuin-shop-ibs2uvyfd-lilys-projects-2a8e834c.vercel.app`（已設為
      `pinkkkuin-staging.vercel.app`），`/`、`/backend` 皆 200，`/backend` 回應內容確認含新 CSS（3fr 2fr 比例、
      is-full/is-partial 新 class 都有出現）。
    - 手機寬度檢查（390px/360px，沒有瀏覽器，純靠 CSS 邏輯推導，不是實機截圖）：這輪在 `.community-remittances-*`
      範圍內的改動都是顏色/邊框/圓角/字重/padding 數值替換，沒有新增任何會撐爆版面的固定寬度；唯一新增的
      `@media (min-width:641px)` 區塊只在桌面寬度生效，跟既有 `@media (max-width:640px)` 剛好互補不重疊，
      理論上不會在手機寬度造成新的擠壓/換行錯位/橫向溢出；既有的 16px 防 iOS 縮放輸入框字級規則沒有被
      動到。這些推導沒有實機驗證，需要使用者貼 390px/360px 截圖才能真正確認。
    - **還沒做/待確認**：未核對/全部兩張卡在「數字 0 時 opacity 0.6」這條，目前前端完全沒有計算這兩個
      類別的人數（`renderCommunityRemittancesOverview` 的 `totals` 只算 refundDue/owedPaid/unpaid/anomaly 四類），
      要支援這兩張卡的 zero 判斷需要新增計數邏輯（不是純 CSS），這輪沒有擅自加，列成問題請使用者決定要不要做；
      銀行下拉這輪只調整了邊框/底色/字重，沒有隱藏原生下拉箭頭（仍然看起來像可互動的下拉選單，只是比模板
      的純靜態展示多一點「這是可以點的」提示），如果使用者覺得太搶眼要再收斂請回報。
    - 承接第 1 輪的待確認項目（`.status-pill` 衝突是否要處理；`.btn-success`/`.btn-danger`/`.btn-line`/
      `.btn-action-edit`/`.btn-action-delete` 顏色要不要也照模板改；手機 390/360px 實機截圖）這輪沒有處理，
      維持原狀，使用者尚未回覆。
  - **第 3 輪（社群連線訂單頁，沒有專屬模板，比照 `backend-style.html` 全站模板＋已換好的匯款紀錄頁，
    已完成）**：只改 `community-livestream-orders`/`community-livestream-*` 這組 class，不動共用 class、
    不影響其他頁（關鍵字設定／訊息文案設定／收款帳號設定等彈窗內容這輪沒有列在使用者的規格項目裡，刻意
    沒有處理，留給之後需要時再做）。
    - 頂部「待補款／應退款」統計列：從純文字改成白底卡片＋淺底深字數字（比照模板 `.stat`／匯款頁總覽卡），
      數字與判斷條件完全不變，只是 `renderCommunityLivestreamOrders` 改用 `innerHTML` 組出卡片而不是一行
      文字。顏色沿用既有的 `--status-topup-fg/bg`、`--status-refund-fg/bg`（跟匯款頁 `--cr-owed-fg/bg`、
      `--cr-refund-fg/bg` 同一組數值），沒有新增變數。
    - 快速篩選膠囊（未購買/已購買/一般商品/扭蛋/無法辨識價格）：預設白底＋邊框不變，選中這輪從「實心粉底」
      改成模板風格的「淡粉底＋主色字/邊框」（用跟模板 `--accent-bg` 同數值的既有變數 `--sidebar-active`）。
      **這個 class 同時是「社群綁定」頁籤分頁按鈕共用的同一顆 class**（既有共用，不是這輪新增的耦合），改了
      之後那邊的分頁按鈕外觀會一起變成一致的淡粉底切換效果，這點有特別留意確認是合理的副作用。
    - 訂單卡片／依客人統計卡片：邊框、圓角（14px）、字重大量從 800/900 改成 500/700，顏色改用共用變數，
      卡片本身拿掉陰影（模板卡片本來就不用陰影）；縮圖預留框的虛線邊框改成跟其他地方一致的實線。
    - 「尚未輸入單價」警示：從單純一行紅字改成淺紅底小標籤（沿用匯款頁的 `--cr-notbought-fg/bg/border`），
      比照模板「異常用淺紅底」的風格。
    - 清掉兩處完全沒有 HTML 在用的死選擇器 `.community-livestream-filter-grid`（跟第 2 輪清掉的
      `.community-remittances-filter-grid` 同一類殘留，這頁實際的手機版 2 欄篩選 grid 是靠
      `.backend-member-filter-row` 這顆已經在清單裡的共用 class 生效，`.community-livestream-filter-grid`
      從頭到尾沒有任何元素帶過這個 class）。
    - **刻意沒有統一的顏色**：買到(✓)/沒買到(✗) 按鈕的綠/紅色號、編輯區刪除按鈕 hover 的紅色，這輪都維持
      原本的色號（`#16a34a`/`#dc2626`/`#fca5a5` 等），沒有強制換成跟匯款頁一樣的 `--cr-reviewed-fg`/
      `--cr-notbought-fg`——理由跟使用者在規格第 6 項明講的「刪除、危險操作維持目前的紅色辨識度，不要為了
      統一而改掉」一致，但這條規格字面上只講刪除/危險操作，買到/沒買到嚴格說不是危險操作，這輪保守沒有
      自己決定要不要統一，列成問題請使用者裁示。扭蛋徽章（扭蛋／已扭好）跟匯款結算小標籤
      （`communityLivestreamSettlementBadgeHtml` 的 pending/paid/attention 三色）的背景/文字色目前還是寫在
      JS 字串裡的 inline style 寫死色碼，這輪沒有動（改動範圍要伸進更多 `<script>` 行，風險/效益比偏低，
      先留著，需要的話下輪可以處理）。
    - commit：後台子模組 `95c8457`→`7c0d9dc`（push 到 `backend-staging`），主專案 `8083633`（子模組指標）。
      這輪除了 `<style>` 區塊外，diff 還有 2 處非樣式改動：① 統計列那顆 `<div>` 的 `class`/`style` 屬性置換
      （拿掉舊的 `community-livestream-count-line`／`style="color:#9a5b1f"`，換成新的
      `community-livestream-settlement-stats`，沒有新增/修改任何 `id`）；② `renderCommunityLivestreamOrders`
      裡統計列從 `statsEl.textContent = 字串` 改成 `statsEl.innerHTML = 卡片HTML`，變數/判斷邏輯（`topup`/
      `refundDue` 的算法）完全沒有變。已用 `git diff` 確認新增的行沒有任何一行碰到 `id`/`onclick`/`onchange`/
      `data-*`/`fetch`/事件綁定；`node --check` 通過；三個 `<style>` 區塊花括號數量前後都平衡（1084/1084、
      28/28、4/4）。
    - 已部署 Staging：`https://pinkkkuin-shop-giiwmmbok-lilys-projects-2a8e834c.vercel.app`（已設為
      `pinkkkuin-staging.vercel.app`），`/`、`/backend` 皆 200，`/backend` 回應內容確認含新 CSS
      （`community-livestream-settlement-stat`、新的 filter-btn 邊框變數、`cr-notbought-fg` 都有出現）。
    - 手機寬度檢查（390px/360px，沒有瀏覽器，純靠 CSS 邏輯推導，不是實機截圖）：這輪在
      `.community-livestream-*` 範圍內的改動都是顏色/邊框/圓角/字重數值替換，沒有新增任何固定寬度；新的
      統計列卡片用 `flex-wrap:wrap`，跟既有快速篩選膠囊/批次列一樣會自動換行，理論上不會在窄螢幕擠出
      橫向溢出。這些推導沒有實機驗證，需要使用者貼 390px/360px 截圖才能真正確認。
    - **還沒做/待確認**：買到/沒買到按鈕與刪除 hover 的紅/綠色號要不要跟著統一成共用變數（上面已說明理由
      保留，請使用者裁示）；扭蛋徽章／匯款結算小標籤的 inline 寫死色碼這輪沒有處理；關鍵字設定／訊息文案
      設定／收款帳號設定三個彈窗內容這輪沒有列入規格項目，沒有處理；承接第 1＋2 輪的待確認項目
      （`.status-pill` 衝突、`.btn-success`/`.btn-danger`/`.btn-line` 等顏色、未核對/全部 opacity 0 判斷、
      手機 390/360px 實機截圖）這輪同樣沒有處理，使用者尚未回覆。
  - **第 4 輪（訂單管理頁／客戶訂單明細頁，沒有專屬模板，比照 `backend-style.html` 全站模板＋已換好的
    匯款紀錄頁／社群連線訂單頁，已完成）**：訂單管理頁只改 `storefront-order-*` 這組 class；客戶訂單明細頁
    原本完全沒有專屬 class（外觀都靠 inline style／跟其他頁共用 `.filter-bar`），這輪新增 3 個頁面專屬 class
    （`customer-order-filterbar`/`-source-label`/`-meta-banner`）取代 inline 寫死色碼，不動共用 class、不影響
    其他頁。
    - 訂單管理頁：篩選區／搜尋框／分頁按鈕／展開明細面板／商品明細表／狀態操作區全部從 800~950 字重、
      `#fbcfe8`/`#334155`/`#64748b`/`#be185d` 等硬寫色碼換成共用變數（`--border-color`/`--text-dark`/
      `--text-muted`/`--primary-color`/`--gray-bg`/`--surface-color`），focus 陰影改用跟第 3 輪一致的
      `rgba(217,70,126,...)`。訂單金額欄位、商品明細表「小計」欄、匯款頁風格的合計列這輪補上
      `text-align:right`＋`font-variant-numeric:tabular-nums`（原本小計欄是置中、沒有 tabular-nums）。
    - **訂單/付款/配送狀態膠囊、取消訂單警示框、`.storefront-cancel-modal-note`**：顏色改用既有的
      `--status-review/-topup/-success/-abnormal/-refund-fg/bg` 五色（待處理→review、處理中/備貨中→topup、
      已完成/已出貨/已付款→success、已取消/失敗→abnormal、已退款→refund），不是只換色號、是重新對應語意，
      請使用者確認這個對應是否合理。商品類型膠囊（現貨/預購/不明）也改用同一組變數。
    - **修掉第 1／2 輪就留下的 `.status-pill` 命名衝突**：訂單管理頁的訂單/付款/配送狀態膠囊 class 叫
      `.status-pill`，商品管理頁「上架/下架」切換鈕的 class 也叫 `.status-pill`（兩者互不相干，純粹同名），
      因為商品頁那個宣告在檔案後面、覆蓋掉了訂單頁這個的圓角/字重/邊框——這輪才發現訂單狀態膠囊一直沒有
      真正顯示出設計稿要的樣子。修法：把商品頁的那個改名成 `.product-listing-toggle-pill`（連同唯一一處
      HTML 使用、`.product-name-desc-row` 底下的巢狀選擇器），數值完全不變，商品管理頁「上架/下架」按鈕
      外觀沒有任何變化；訂單狀態膠囊從這次起才真的套用到圓角 999px／500 字重／淺底深字樣式。
    - 清掉兩組跟上面同一個斷點（`max-width:720px`）重複宣告、一直被後面另一段全站共用 mobile 規則蓋掉、
      從未真正生效的死 CSS：`.storefront-order-search-row` 的直向堆疊版本、`.storefront-order-table` 的
      1280px／0.68rem padding 版本（真正生效的是後面那段共用規則的 2 欄 grid／1180px／0.72rem padding，
      這次清掉的只是從沒生效過的舊宣告，外觀沒有改變）。
    - 手機版推導時發現「複製訂單編號」的提示 toast 固定在 `bottom:1rem`，會被手機版固定在最下面的底部導覽
      蓋住／蓋住底部導覽（兩者 z-index 都在最上層），這輪直接修正，手機寬度下 toast 改貼在導覽列上方。
    - 客戶訂單明細頁：篩選區原本跟「廠商叫貨明細」「購物網站叫貨明細」共用 `.filter-bar` 且外觀整個寫在
      inline style 裡（`#f8fafc`/`#e2e8f0`），這輪只把**這一頁**換成新的 `customer-order-filterbar`
      class、拿掉 inline style，另外兩頁的 `.filter-bar` 元素（class 與 inline style）完全沒有被動到；
      手機版 2 欄 grid 堆疊規則同步把新 class 加進原本 `.filter-bar`/`.backend-member-filter-row`/
      `.storefront-order-search-row` 那個共用 `@media` 清單，確保手機版版面跟改名前一樣。「前台客戶訂單」
      來源標籤、備註橫幅改用新增的 `customer-order-source-label`/`customer-order-meta-banner` 取代 inline
      硬寫色碼；商品明細空清單提示改用既有的 `.empty-state` class（比照第 300 行左右「沒有商品明細」已有
      的用法，補上 `style="padding:1rem"` 避免套到預設 3rem 大留白）。表格本身（`.table-wrapper`＋全站
      `th`/`td`）在第 1 輪就已經符合「白底/1px邊線/16px圓角/淺底表頭/muted次字」，這輪沒有再改。
    - **有意沒有處理的跨頁共用 class**：`.storefront-order-page-btn`（分頁數字按鈕）這次補上共用變數色票，
      同時也是「會員管理」分頁按鈕共用的同一顆 class（既有共用，不是這輪新增），改了之後會員管理的分頁
      按鈕外觀會一起變成一致的樣式，這點跟第 3 輪的 `filter-btn` 共用／社群綁定分頁按鈕是同一種情況，判斷
      為合理副作用才處理，沒有另外詢問。`.btn-success`/`.btn-danger`/`.btn-action-edit`/`.btn-action-delete`
      （客戶訂單明細頁用到，分別還有 9/26/16/15 處其他地方在用）、`.sub-table-container`/`.sub-table`（跟
      廠商叫貨明細/購物網站叫貨明細三頁共用）這輪完全沒有碰，維持原狀。
    - commit：後台子模組 `7c0d9dc`→`8a3e5e0`（push 到 `backend-staging`），主專案 `c467a7f`（子模組指標）。
      這輪除了 `<style>` 區塊外，diff 還有 5 處非樣式改動：①客戶訂單明細頁篩選區容器 `class` 置換（拿掉
      `filter-bar`＋inline style，換成 `customer-order-filterbar`，沒有新增/修改 `id`）；②商品管理頁上下架
      按鈕 `class` 置換（`status-pill`→`product-listing-toggle-pill`，`id`/`data-active`/`onclick` 三個屬性
      逐字比對完全沒變）；③④⑤客戶訂單明細頁 `renderCustomerOrders()` 內三處 `style="color:...-"` 置換成
      class（來源標籤、備註橫幅、空清單提示），皆為純輸出樣式置換，沒有任何資料/邏輯/事件綁定變動。已用
      `git diff` 逐行確認新增/修改的行沒有任何一行碰到 `id`/`onclick`/`onchange`/`data-module-item-key`/
      `addEventListener`；`node --check` 通過；三個 `<style>` 區塊花括號數量前後都平衡（1085/1085、28/28、
      4/4）。
    - 已部署 Staging：`https://pinkkkuin-shop-bu883u1rv-lilys-projects-2a8e834c.vercel.app`（已設為
      `pinkkkuin-staging.vercel.app`），`/`、`/backend` 皆 200，`/backend` 回應內容確認含新 CSS
      （`customer-order-filterbar`、`product-listing-toggle-pill`、`storefront-order-copy-toast` 新的
      `var(--primary-color)`/`rgba(217,70,126,...)` 都有出現）。
    - 手機寬度檢查（390px/360px，沒有瀏覽器，純靠 CSS 邏輯推導，不是實機截圖）：這輪改動幾乎都是顏色/
      圓角/字重數值替換＋刪除確認過的死 CSS，沒有新增會撐爆版面的固定寬度；訂單管理頁篩選列在手機寬度本來
      就會被既有全站 `@media (max-width:720px)` 規則擠成每格 100% 寬直向堆疊，這點沒有被動到；客戶訂單
      明細頁篩選區改名後已確認同步加進同一個共用 `@media` 清單，手機版版面跟改名前一樣會變成 2 欄
      grid 堆疊；複製訂單編號 toast 的底部導覽遮擋問題已直接修正（見上）。這些推導沒有實機驗證，需要
      使用者貼 390px/360px 截圖才能真正確認。
    - **還沒做/待確認**：①訂單/付款/配送狀態膠囊從 5 色隨意對應改成語意對應（待處理→review、處理中/
      備貨中→topup、已退款→refund）是這輪的判斷，不是使用者原本明講的規格，請確認這個對應合理；
      ②`.storefront-order-page-btn` 顏色統一會連帶影響會員管理頁分頁按鈕外觀，判斷為合理但沒有另外詢問；
      ③承接第 1＋2＋3 輪的待確認項目（買到/沒買到按鈕與刪除 hover 的紅/綠色號是否統一、扭蛋徽章／匯款
      結算小標籤的 inline 寫死色碼、`.btn-success`/`.btn-danger`/`.btn-line`/`.btn-action-edit`/
      `.btn-action-delete` 顏色是否照模板改、未核對/全部 opacity 0 判斷、手機 390/360px 實機截圖）這輪
      同樣沒有處理，使用者尚未回覆。
  - **第 5 輪（商品管理四頁：現貨商品管理、預購商品管理、預購系列管理、商品標籤管理，沒有專屬模板，比照
    `backend-style.html`「商品管理（表格）」頁籤＋已換好的其他頁，已完成）**：以 `product-`/`product-tag-`/
    `preorder-` 前綴 class 為主，不動共用 class、不影響其他頁。
    - 現貨/預購商品管理：表格縮圖（`productImageCell`，兩個表格與預購系列管理共用同一個函式）從 56px 改成
      模板規格的 36px／圓角 8px，新增 `.product-thumb-cell`/`.product-thumb-cell-empty` 取代原本的 inline
      寫死色碼。新增 `.product-table` class（兩個 `<table>` 都加了這個 class），讓「庫存/名額、成本價、
      定價」（兩張表都剛好在第 7/8/9 欄）靠右對齊＋`tabular-nums`。商品描述／結單倒數副標、規格合計字樣
      這幾處 inline `color:#64748b`/`#94a3b8` 換成 `var(--text-muted)`。篩選卡（`.product-filter-card`）本身
      桌面版白底/1px邊線/16px圓角其實第 1 輪就靠 `.table-wrapper` 做好了，這輪補的是手機版：桌面版三個
      欄位（關鍵字/標籤/狀態）用 inline `max-width` 讓寬度不同，手機版直向堆疊時這個 max-width 還留著，
      會讓每一欄縮成一小塊、旁邊留空白，這輪加了 `.product-filter-card .form-group { max-width: none
      !important; }`（用 `!important` 是因為要蓋掉 inline style，不是疊加另一條共用 `!important`），只影響
      這兩頁，不影響其他用 `.form-row`/`.form-group` 的頁面。
    - **上下架切換鈕（`.product-listing-toggle-pill`，上一輪剛從 `.status-pill` 改名避免命名衝突）**：這輪把
      外觀從實心綠/紅底白字，改成跟其他狀態膠囊一致的「淺底深字」（沿用既有 `--status-success/-abnormal`
      色票，沒有新增色碼）；`id`/`onclick`/`data-active` 完全沒有變，點擊仍然正常呼叫
      `setProductActive`/`toggleEditingProductActive` 切換上下架，純粹只是顏色外觀改變。
    - 商品標籤管理（`product-tag-*`）：卡片／清單／拖曳把手／顯示狀態切換（`.product-tag-status.on/.off`
      改用 `--status-success`/`--gray-bg`）／標籤預覽膠囊（`.product-tag-preview-pill`／
      `.product-tag-check-chip` 的「沒有自訂顏色時」預設淡色）全部從硬寫色碼＋800~900 字重換成共用變數＋
      500/700 字重；標籤卡片用的是既有的淺色調（`tagStyleVars` 用 `color+22` 透明度做底色、不是純色塊），
      標籤類型（IP／商品類別）的資料與儲存邏輯完全沒有動，只換外觀。清掉一處確認過零使用的死選擇器
      `.product-tag-columns`（商品標籤管理手機版的 2 欄→1 欄其實是靠 `.product-tag-board` 生效）。
    - **修掉另一處既有的 class 命名衝突**：`.tag-select-button`（商品管理篩選區的標籤篩選下拉按鈕）跟第 1
      輪「全站共用篩選輸入框」那條規則同名，後面一條後宣告的規則覆蓋掉大半屬性（寬度/邊框/圓角/底色），
      只有 `font-size`/`font-weight`/`outline` 透過前面那條共用規則「漏」下來——這次只在後面這條（真正決定
      外觀的那條）補 `font-weight:500`、把邊框圓角對齊既有輸入框規格，完全沒有去動前面那條所有頁面共用
      的規則本身，不影響其他使用 `.filter-bar`/`.schedule-filter-card` 的頁面。
    - 商品編輯表單（現貨/預購共用的 `productEditRow`）：編輯卡（`.product-edit-card`）拿掉陰影、分隔線/
      輸入框/規格表頭/「新增規格」按鈕都換成共用變數；規格的「小縮圖挑選器」(`.variant-thumb*`)、商品圖片
      上傳區（`.product-image-*`、拖曳時 `ondragover`/`ondrop` 直接改 `this.style.borderColor` 的 inline JS）、
      預設圖編輯（`.product-default-image-*`）這些「圖片上傳區/拖曳排序/預覽的元件」維持原狀完全沒有動，
      只列入下面的回報清單，沒有改顏色也沒有動裡面的邏輯。
    - 讀取用（非編輯）的規格展開列（`.product-variant-view-table` 及其縮圖/靠右金額等）這輪也一併做了
      色票/字重清理，跟上面「圖片上傳區」那組不同，這個是桌面表格展開列的唯讀顯示，不是編輯用元件。
    - commit：後台子模組 `8a3e5e0`→`77484a0`（push 到 `backend-staging`），主專案 `747987b`（子模組指標）。
      這輪除了 `<style>` 區塊外，diff 還有 12 處非樣式改動：①②現貨/預購商品表格各補上
      `class="product-table"`（純屬性新增，無其他變動）；③商品標籤管理頁說明文字 `style` 色碼置換；④⑤
      預購連結文案設定/產生連結兩個彈窗的說明段落色碼置換；⑥`productQuantityCell`「規格合計」字樣色碼/
      字重置換；⑦`productImageCell`（縮圖/預留框）改用新 class 取代 inline 樣式，`onclick` 完全不變；
      ⑧`tagPillsByType`「—」佔位色碼置換；⑨`tagCheckboxesInlineHtml`「尚無可選項目」色碼置換（含
      `data-product-type`/`data-product-id` 屬性，逐字比對未變）；⑩`productDisplayRow` 兩個近乎重複的
      stock/preorder 分支各改 2 處色碼（描述文字、結單倒數日期），`onclick`/`class`/`data-*` 全部逐字比對
      未變；⑪`productBatchTagCheckboxes`「尚無可選項目」色碼置換（含 `data-row-id`，逐字比對未變）；
      ⑫`renderProductTagList` 空清單提示色碼/字重置換。已用 `git diff` 逐行確認所有新增/修改的行沒有任何
      一行碰到 `id`/`onclick`/`onchange`/`data-product-type`/`data-product-id`/`data-row-id`/`data-active`/
      `addEventListener` 的**值**（屬性本身出現在同一行是因為整行色碼變了，但屬性值逐字比對後確認完全
      相同）；特別確認：標籤類型（IP／商品類別）資料與儲存邏輯沒有被碰到；圖片上傳相關程式碼
      （`productImagesEditorHtml`/`handleProductImageDrop`/`handleProductImageFiles` 等）沒有被碰到；
      上下架切換（`setProductActive`/`toggleEditingProductActive`/`isProductActive`）邏輯沒有被碰到，只有
      `.active`/`.inactive` 兩條 CSS 規則的顏色值改變。`node --check` 通過；三個 `<style>` 區塊花括號數量
      前後都平衡（1088/1088、28/28、4/4）。
    - 已部署 Staging：`https://pinkkkuin-shop-my7d8wme2-lilys-projects-2a8e834c.vercel.app`（已設為
      `pinkkkuin-staging.vercel.app`），`/`、`/backend` 皆 200，`/backend` 回應內容確認含新 CSS
      （`product-thumb-cell`、`product-table`、`product-listing-toggle-pill.active` 新的 `var()` 色票都有
      出現）。
    - 手機寬度檢查（390px/360px，沒有瀏覽器，純靠 CSS 邏輯推導，不是實機截圖）：這輪改動幾乎都是顏色/
      圓角/字重數值替換＋縮圖尺寸縮小（56→36px，只會更不擠），表格本身繼續靠既有的
      `.table-wrapper`/`.table-wrapper table{min-width:720px}` 手機版橫向捲動（頁面本身不捲）；篩選卡在
      手機版靠既有的 `.form-row{flex-direction:column}` 直向堆疊，這輪另外修正了桌面版 `max-width` 殘留
      造成的留白問題；商品標籤管理／預購系列管理頁面結構沒有新增任何固定寬度。這些推導沒有實機驗證，
      需要使用者貼 390px/360px 截圖才能真正確認。
    - **這輪列出、沒有動裡面邏輯的圖片上傳/拖曳排序/預覽元件（寫死色碼都還在）**：
      - `.product-image-dropzone`／`.product-image-list`／`.product-image-thumb`／`.product-image-thumb-delete`
        （商品編輯表單的圖片上傳區，含拖曳 `ondragover`/`ondrop` 直接改 `style.borderColor` 的 inline JS）
      - `.variant-thumb`／`.variant-thumb-picker`／`.variant-thumb-picker-panel`（規格表格的小縮圖挑選器）
      - `.product-default-image-preview`／`.product-default-image-control`／`.product-default-modal-preview`
        （篩選區「預設圖編輯」按鈕旁的縮圖預覽與彈窗內的大預覽）
      - `.series-image-box`（預購系列管理「新增/編輯系列」彈窗的封面圖預覽）
    - **還沒做/待確認**：承接第 1＋2＋3＋4 輪的待確認項目（買到/沒買到按鈕與刪除 hover 紅/綠色是否統一、
      扭蛋徽章/匯款結算小標籤 inline 寫死色碼、`.btn-success`/`.btn-danger`/`.btn-line`/`.btn-action-edit`/
      `.btn-action-delete` 顏色是否照模板改、未核對/全部 opacity 0 判斷、訂單狀態膠囊五色語意對應是否合理、
      `.storefront-order-page-btn` 顏色統一連帶影響會員管理分頁按鈕、手機 390/360px 實機截圖）這輪同樣沒有
      處理，使用者尚未回覆；上面列出的圖片上傳/拖曳排序/預覽元件是否要在之後某輪處理，也請使用者裁示。
  - **第 6 輪（社群管理四頁：社群訂單／社群綁定／面交管理／連線場次，已完成）**：範圍是社群管理模組裡還沒換
    的四頁，`community-orders`/`community-line-identities`(含 `community-binding-*`)/`community-fulfillment`/
    `community-livestream-sessions`；已換好的「社群連線訂單」「匯款紀錄」這輪沒有動回去。表格/篩選卡/標題列
    這輪大部分已經靠第 1 輪的共用 class（`.backend-member-filterbar`/`.backend-member-filter-row`/
    `.backend-member-table`/`.table-wrapper`/`.page-title`）自動合格，這輪主要是清寫死色碼與字重：
    - 社群訂單／面交管理共用的待處理摘要卡（`.community-pending-summary-*`）、付款審核膠囊
      （`.community-payment-status.*`）、社群訂單狀態下拉（`.community-order-status-select`／
      `.community-status-green/-red/-yellow/-neutral`）、出貨申請卡片（`.community-shipment-*`）、記事本
      展開列（`.community-notebook-*`）、LINE 文案設定清單（`.community-line-template-row*`）全部從硬寫色碼
      ＋800~900 字重換成共用變數＋500/700 字重，拿掉兩處粉色大色塊背景（`.community-shipment-card`/
      `.community-notebook-detail-row`/`.community-line-template-row` 的 `#fff7fb`／`#fce7f3`）。
    - `.community-payment-status.overpaid`（多匯待退款）**刻意保留原本色碼 `#dbeafe`/`#1d4ed8`**：共用色票
      只有 5 組（refund/topup/abnormal/review/success），refund 配給 refunded（退款完成）、topup 配給需補款，
      沒有第 6 組可用，不新增色碼就只能先留著，已加註解說明，列入下面的待確認事項。
    - 連線場次清單狀態（未開始／進行中／已結束）原本是借用 `.community-order-status-select`（select 專用
      class）再疊一段 inline style，這輪新增 `.community-livestream-session-status-pill` 取代，純外觀小膠囊
      class，沒有碰 `<span>` 本身結構（這個 span 原本就沒有任何 `onclick`/`data-*`）。
    - 社群綁定（`community-line-identities`）：待核准／撞名兩個旗標改用新增的
      `.community-identity-flag-badge.pending/.collision`（取代重複的 inline style 字串）；已綁定／未綁定／
      IG 類型徽章（`.community-binding-badge-nick/-ig/-none`，這組 class 跟已完成的「社群連線訂單卡片／依
      客人統計／匯款紀錄」共用）這輪順手把硬寫色碼換成既有共用狀態色票（nick→success、ig→review、
      none→gray-bg/text-muted），純色值代換、沒有改結構，不影響已完成頁面的外觀。
    - 修掉散落在社群訂單頁六處的小標題（記事本管理／訂單明細／出貨申請／LINE 通知紀錄／匯入紀錄／付款
      審核）統一改用 `class="page-title"` + 字級覆寫，取代寫死 `color:#2563eb` 藍色＋900 字重。
    - **共用 class 沒有動，列入回報**：`.site-feature-flag-*`（社群綁定頁「下單前必須先綁定」那顆開關借用
      的是另一個設定頁在用的共用 class）這輪完全沒有改，只把社群綁定頁自己那個使用點上疊加的 inline
      `border-bottom` 覆寫色碼換成變數（不影響共用 class 本身，也不影響另一個設定頁）。
    - commit：後台子模組 `77484a0`→`dd3b3d7`（push 到 `backend-staging`），主專案 `3a128a6`（子模組指標）。
      這輪除了 `<style>` 區塊外，diff 還有 26 處非樣式改動，全部是 inline `style`/`class` 屬性裡的顏色、
      字重數值置換，或是把重複的 inline style 字串改成新 class；用 `git diff` 逐行確認過，所有新增/修改的
      行沒有一行碰到 `onclick`/`onchange`/`data-*` 的**值**（已針對整份 diff grep 這三種屬性，完全沒有命中，
      代表連帶著這些屬性的行這輪一行都沒改到）；標籤綁定／解除綁定邏輯
      （`approveCommunityLineIdentity`/`submitCommunityLineIdentityEdit`/`submitCommunityLineIdentityUnbind`）、
      面交狀態變更（`updateCommunityShipmentStatus`/`updateCommunityMeetupRequest`）、連線場次資料邏輯
      （`loadCommunityLivestreamSessions`/`saveCommunityLivestreamSession`）全部沒有被碰到，純粹外觀代換。
      `node --check` 通過；三個 `<style>` 區塊花括號數量前後都平衡。
    - 已部署 Staging：`https://pinkkkuin-shop-lyivvy6fl-lilys-projects-2a8e834c.vercel.app`（已設為
      `pinkkkuin-staging.vercel.app`），`/`、`/backend` 皆 200，`/backend` 回應內容確認含新 class
      （`community-livestream-session-status-pill`、`community-identity-flag-badge`、
      `community-pending-summary-count` 都有出現）。
    - 手機寬度檢查（390px/360px，沒有瀏覽器，純靠 CSS 邏輯推導，不是實機截圖）：這輪改動幾乎都是顏色/
      字重數值替換，沒有新增任何固定寬度或新排版結構，表格繼續靠既有 `.table-wrapper`/`.backend-member-table`
      手機版橫向捲動（頁面本身不捲）、篩選區繼續靠既有 `.backend-member-filter-row`/`.form-row` 直向堆疊
      （第 1 輪就已修好），待處理摘要卡 `repeat(auto-fit, minmax(150px,1fr))` 在 360px 寬度下可並排 2 張、
      不會擠出頁面。這些推導沒有實機驗證，需要使用者貼 390px/360px 截圖才能真正確認。
    - **還沒做/待確認**：承接第 1＋2＋3＋4＋5 輪所有待確認項目（買到/沒買到按鈕紅/綠色是否統一、扭蛋徽章/
      匯款結算小標籤 inline 寫死色碼、`.btn-success`/`.btn-danger`/`.btn-line`/`.btn-action-edit`/
      `.btn-action-delete` 顏色、未核對/全部 opacity 0 判斷、`.storefront-order-page-btn` 顏色統一、商品頁
      圖片上傳/拖曳排序/預覽元件、手機 390/360px 實機截圖）這輪同樣沒有處理；新增的待確認項目：
      `.community-payment-status.overpaid` 沒有共用色票可用是否要新增一組；`.site-feature-flag-*` 共用 class
      本身的硬寫色碼是否要在某輪一併處理（需要先確認另一個使用它的設定頁是否同時在範圍內）；出貨/面交
      狀態下拉（`COMMUNITY_SHIPMENT_STATUS_OPTIONS`/`COMMUNITY_MEETUP_STATUS_OPTIONS`）目前全部落在
      `communityStatusTone` 的「neutral」分支（灰色），因為該函式的已知值清單沒有包含這些狀態值——這是既有
      行為、不是這輪造成的退化，但如果要讓這些狀態也有顏色區分，需要修改 `communityStatusTone` 的判斷邏輯
      （屬於 JS 邏輯變動，這輪鐵則範圍之外，列出來請使用者裁示要不要排進之後某輪）。
  - **第 7 輪（運營管理四頁：數據總覽／匯率報表／品牌管理／網站功能開關，已完成）**：另外處理了上一輪留下的
    尾巴——`.community-payment-status.overpaid`（多匯待退款）改用 `--status-refund-bg`/`-fg`（跟匯款紀錄頁
    的待退款同色，因為都是「要退錢給客人」）；`.refunded`（退款完成）改用 `--status-success-bg`/`-fg`（綠色，
    代表已處理完畢）。
    - 數據總覽：這個頁面桌機／手機其實是同一套 `.mobile-dashboard-*` 卡片（沒有另外獨立的桌機統計卡格線），
      所以題目「桌機統計卡」與「手機首頁卡」兩項要求這輪是同時套用在這一套卡片上。`.mobile-dashboard-hero`
      原本是整張飽和粉色漸層大色塊＋白字，改成跟其他卡片一致的白底／1px 邊線／不用陰影；裡面「目前商品
      總數」數字、「即時資料」膠囊、KPI 分隔線原本配深色底寫的白字/半透明白線，底色換白後會完全看不到，
      已改回一般深色文字＋共用邊框色／`--status-success` 綠色膠囊；`::before` 那個疊在深色漸層上的裝飾圓點
      （半透明白色）已移除，因為底色換白後本來就不可見，純粹死效果清理。數字（目前商品總數、現貨/預購/
      標籤三個 KPI）補上 `font-variant-numeric: tabular-nums`，字級沿用原本的結構沒有改（題目對手機卡只要
      求換顏色/圓角/字重/陰影，沒有要求改字級）。`.mobile-dashboard-actions span`／`.overview-icon` 的粉/藍/
      綠/紫四色圖示方塊，色值剛好跟共用狀態色票（`--primary-color`/`--status-refund`/`--status-success`/
      `--status-review`）對得上，直接換成共用變數，沒有新增色碼。
    - 匯率報表：日幣／人民幣數字補上靠右＋`tabular-nums`（表頭同步靠右對齊）；原本用 `#ec4899`/`#3b82f6` 把
      兩種幣別數字塗成粉色/藍色裝飾色，沒有對應的共用色票，這輪判斷取捨拿掉改成一般文字色——**這是一個
      判斷取捨，列入待確認**，如果使用者希望保留兩種幣別的顏色區分，需要另外決定要不要新增色碼。
    - 品牌管理（`appearance-*`／`brand-*`）：`.brand-setting-card`／`.brand-logo-*`／`.brand-asset-preview`／
      `.brand-watermark-preview-stage` 卡片邊框/底色/說明文字全部換成共用變數，卡片陰影拿掉；`.appearance-*`
      （分頁按鈕、側邊卡片、危險小按鈕、狀態膠囊、導覽排序列、日期選擇器彈窗）同步換成共用變數與 500/700
      字重。`.appearance-danger-small`（刪除公告/Banner 用的小紅按鈕）改用 `--status-abnormal` 那組紅色，
      維持危險操作的紅色辨識度（item 6）。**logo 裁切拖曳編輯器（`.logo-editor-stage`/`-grid`/`-mask`/
      `-circle`）維持原狀，只換了 `.logo-editor-stage` 本身的邊框/底色跟 `.logo-editor-help` 說明文字顏色，
      裡面的三分格對齊線／暗角遮罩／粉色裁切圈沒有動**（功能性拖曳引導色，不是卡片配色，列入下方的未動
      清單）。**LOGO 上傳區沿用跟商品管理圖片上傳區一樣的 `.product-image-dropzone` class，加上拖曳時
      `this.style.borderColor='#ec4899'`/`'transparent'` 的 inline JS，這輪沒有動**（第 5 輪就定下的
      item-6 例外，這次確認是同一顆共用 dropzone，不是品牌管理自己另外寫的）。
    - 清掉這輪順手發現、確認過全檔案零使用的死選擇器：`.appearance-pane`/`.appearance-layout`/
      `.appearance-preview*`/`.appearance-grid-2`/`.appearance-image-field`（舊版改版殘留，現在實際的分頁
      內容容器是 `.home-appearance-pane`，預覽卡片已經不存在）；三處手機版 `!important` 規則裡的
      `.appearance-list-item`/`.site-feature-flag-card`（從來沒有任何 HTML 用過這兩個 class 名稱）、
      `.appearance-tabs`（同樣沒有實際用到，只留下真正在用的 `.appearance-subnav`）、`.brand-setting-grid`
      （打字錯誤，真正的 class 是 `.brand-settings-grid`，本來就是 `auto-fit`，手機窄螢幕本來就會自動收成
      1 欄，不需要額外規則）。
    - 網站功能開關（`.site-feature-flag-*`，這輪第一次把這個頁面本身排進範圍）：`.site-feature-flag-name`/
      `-desc` 字級補到題目指定的 14px/12px；整組加上白底卡片外框（直接在 `.site-feature-flag-list` 本身補
      `background`/`border`/`border-radius`，不用額外包一層 wrapper）；列間維持既有 1px 分隔線；
      `.site-feature-flag-status` 開＝成功綠／關＝邊線灰的色碼換成共用變數。這組 class 同時被「社群綁定」頁
      （第 6 輪已完成）借用顯示「下單前必須先綁定」那顆開關，但那個頁面用的是 `.site-feature-flag-table-row`
      單獨一列（沒有包在 `.site-feature-flag-list` 容器裡），所以這次新加的白底卡片外框不會影響到它，純
      色值代換對它的外觀也沒有影響——已確認過。
    - commit：後台子模組 `dd3b3d7`→`b02111d`（push 到 `backend-staging`），主專案 `f70deb8`（子模組指標）。
      這輪除了 `<style>` 區塊外，diff 還有 12 處非樣式改動，全部是 inline `style` 屬性裡的顏色/字重/對齊
      數值置換；已針對整份 diff grep `onclick=`/`onchange=`/`data-*=`/`addEventListener`，完全沒有命中，
      代表這些屬性所在的行這輪一行都沒改到。品牌設定儲存/上傳（`saveBrandSetting`/`handleBrandLogoFiles`/
      `handleBrandAssetFile`/`saveBrandLogoEditor`）、網站功能開關儲存（`saveSiteFeatureFlags`/
      `handleSiteFeatureFlagSwitchChange`）、數據計算（手機首頁卡的統計數字來源）相關的 JS 邏輯完全沒有被
      碰到，純粹外觀代換。`node --check` 通過；三個 `<style>` 區塊花括號數量前後都平衡。
    - 已部署 Staging：`https://pinkkkuin-shop-ebc4qrpdd-lilys-projects-2a8e834c.vercel.app`（已設回
      `pinkkkuin-staging.vercel.app`），`/`、`/backend` 皆 200，`/backend` 回應內容確認含
      `mobile-dashboard-live`/`overview-icon`/`appearance-danger-small`/`site-feature-flag-list`。
    - 手機寬度檢查（390px/360px，沒有瀏覽器，純靠 CSS 邏輯推導，不是實機截圖）：這輪改動主要是顏色/字重/
      陰影數值替換，`.mobile-dashboard-hero` 改掉大色塊後結構完全沒變（照樣是白底卡片，不會因為換色而跑版）；
      `.mobile-dashboard-actions`/`.overview-icon` 本來就是既有的手機版格線排版，顏色置換不影響排版；
      `.appearance-subnav`/`.appearance-nav` 既有的橫向捲動 (`overflow-x:auto`) 沒有被動到；網站功能開關
      新加的白底卡片外框在窄螢幕上套用既有的 `@media (max-width:860px)` 單欄堆疊規則，没有新增固定寬度。
      這些是推導，不是實機結果，需要使用者貼 390px/360px 截圖才能真正確認。
    - **還沒做/待確認**：承接第 1～6 輪所有待確認項目（買到/沒買到按鈕紅/綠色是否統一、扭蛋徽章/匯款結算
      小標籤 inline 寫死色碼、`.btn-success`/`.btn-danger`/`.btn-line`/`.btn-action-edit`/`.btn-action-delete`
      顏色、未核對/全部 opacity 0 判斷、`.storefront-order-page-btn` 顏色統一、商品頁圖片上傳/拖曳排序/預覽
      元件、出貨/面交狀態下拉落在灰色中性色、手機 390/360px 實機截圖）這輪同樣沒有處理；新增的待確認
      項目：匯率報表的日幣/人民幣數字是否要保留顏色區分（這輪拿掉了，改成一般文字色）；logo 裁切拖曳
      編輯器（三分格線/暗角遮罩/裁切圈）跟商品管理共用的圖片上傳 dropzone 是否要在之後某輪處理顏色。
  - **第 8 輪（叫貨管理四頁＋擺攤連線管理兩頁，共六頁，已完成）**：會員管理
    （`backend-members`）、叫貨處管理（`vendors`）、廠商叫貨明細（`vendors-orders`）、購物網站叫貨明細
    （`website-orders`）、擺攤時程（`stall-schedules`）、連線時程（`connection-schedules`）。這六頁沒有專屬
    模板，比照全站模板「商品管理（表格）」頁籤＋已換好的訂單管理/商品管理頁。
    - `.filter-bar`（廠商/購物網站叫貨明細共用，原本外觀完全靠 inline style 寫死 `#f8fafc`/`#e2e8f0`）這輪
      補上跟 `.customer-order-filterbar` 同一套白底/1px邊線/1rem圓角規格，兩個使用點的 inline style 已拿掉。
    - `.sub-table-container`/`.sub-table`（廠商叫貨明細／購物網站叫貨明細／客戶訂單明細 3 個展開明細頁共用）
      原本是粉色左側 4px 色條＋陰影，改成跟訂單管理 `.storefront-order-inline-detail` 一致的白底/1px邊線/
      0.875rem圓角/無陰影；數量/單價/總價格 3 欄（這 3 頁欄位順序剛好一致，都是第 5/6/7 欄）補上靠右+
      tabular-nums。**客戶訂單明細頁是第 4 輪已驗收的頁面，這次只透過共用 class 跟著變白底+靠右數字，没有
      碰它自己的 `<script>` 內容（inline 顏色/項目編號色沒有動）**，確認過只會更一致不會變難看。
    - 新增 4 個表格專用 class 只用來掛金額/件數/費用欄位的靠右 CSS 選擇器，不影響排版：
      `vendor-order-group-table`（JS 動態建表，`table.className` 這輪補上）、`website-order-table`（靜態
      表格補上 class）、`schedule-table-stall`、`schedule-table-connection`。全部用 `>` 直接子選擇器，避免
      連帶選到展開明細裡巢狀的 `.sub-table`。
    - 廠商叫貨明細「出貨狀態」切換鈕比照第 5 輪商品上下架 `.product-listing-toggle-pill` 的做法，從實心
      `.btn-success`/`.btn-danger` 換成淺底深字膠囊（新增 `.order-shipped-pill`/`.shipped`/`.unshipped`，
      沿用 `--status-success`/`--status-abnormal`），`toggleItemShipped` 只有這一個使用點，onclick/id 完全
      沒變。**購物網站叫貨明細的「出貨狀態」按鈕共用 `toggleOrderStatus` 這個函式，客戶訂單明細（已驗收頁面）
      的出貨狀態按鈕也呼叫同一個函式，點擊後函式會自己把 className 寫回 `btn-success`/`btn-danger`，若把它
      改成膠囊會連帶改到客戶訂單明細，所以這輪刻意沒有動，購物網站叫貨明細的出貨狀態維持原本實心按鈕**，
      列入下方待確認。
    - 會員管理：`.backend-member-pill`（啟用/停用、已綁定/未綁定膠囊）、`.backend-member-detail-card`/
      `-header`/`-title`/`-section h4`/`-kv`/`-address-item`/`-order-item`（會員詳情卡，原本整組寫死粉色
      `#fbcfe8`/`#be185d`/`#9d174d`/`#fff7fb` 跟 800/900/950 字重）全部換成共用變數跟 500/700 字重，啟用/
      已綁定用 `--status-success`、停用/未綁定用 `--status-abnormal`。`member-line-settings-card`（LINE 設定
      卡）實際上不在這頁，是訂單管理頁「會員 LINE 通知」區塊借用的名字，本來就已經是共用變數，沒有要改的。
      會員列表分頁按鈕共用的 `.storefront-order-page-size-select`/`.storefront-order-pagination`（跟訂單
      管理第 4 輪統一過）這輪確認外觀仍一致，沒有重複改。
    - 叫貨處管理：廠商/購物網站清單＋新增/編輯表單（`vendorModal`/`websiteModal`）本來就已經是共用
      `.modal-*`/`.form-group` 規格，這輪確認符合，沒有要改的；只把列表裡網站連結圖示的 inline 寫死
      `#ec4899` 換成 `var(--primary-color)`。
    - 擺攤時程／連線時程：`.schedule-preview`/`.schedule-image-preview`/`.schedule-time-lines`/
      `.stall-day-row input` 寫死色碼換成共用變數；日期欄位是原生 `input[type=date]`，不是自製元件，不適用
      「自製日期選擇器寫死色碼」那條；這兩頁的實際資料沒有「狀態」欄位（只有名稱/地點/日期/費用），所以
      item 7 提到的「狀態用淺底膠囊」沒有對應的東西可以改。
    - 清掉這輪順手發現、確認過全檔案零使用的死選擇器：`.order-group`（手機版 `!important` 規則裡的
      選擇器字串，從來沒有任何元素帶這個 class，跟 `.module-order-group` 是不同名字）、
      `.stall-day-row .btn-icon`（刪除按鈕實際 class 是 `.btn-danger` 不是 `.btn-icon`，從來沒套用到；拿掉
      死規則後補一條對到真正 class 的 `.stall-day-row > .btn-danger`，讓刪除按鈕在手機 2 欄版面下跟日期欄
      一樣滿版，不卡成半寬——這是這輪順手修的小排版問題，不是這輪新引入的）。
    - `.backend-member-pagination-footer`（跟社群訂單頁第 6 輪共用）、`.dynamic-header`（跟廠商/購物網站/
      客戶訂單明細批量新增彈窗、商品批量新增共用）這兩個只做純色值代換（`#64748b`→`var(--text-muted)`，
      900→700），不影響任何版面結構，兩邊看起來只會更一致。
    - commit：後台子模組 `b02111d`→`c4fd952`（push 到 `backend-staging`），主專案子模組指標
      `5f9596c`。這輪除了 `<style>` 區塊外，diff 還有數十處非樣式改動，
      全部是 class 名稱/inline style 屬性裡的顏色/字重代換跟新增 `table.className`/HTML class 屬性；已針對
      整份 diff grep `onclick=`/`onchange=`/`data-*=`/`addEventListener`，只有一行命中（廠商叫貨明細出貨
      狀態按鈕那行），但該行的 `onclick=` 屬性值本身逐字未變，只有 `class=` 屬性值改了，確認沒有碰到任何
      邏輯。叫貨狀態變更（`toggleItemShipped`/`toggleOrderStatus` 的狀態切換邏輯）、會員資料
      （`updateBackendMemberStatus`/`loadBackendMembers`/`openBackendMemberDetail`）、時程儲存
      （`saveSchedule`/`collectStallDays`/`saveScheduleDefaultImage`）相關的 JS 邏輯完全沒有被碰到，純粹
      外觀代換。`node --check` 通過；三個 `<style>` 區塊花括號數量前後都平衡。
    - 手機寬度檢查（390px/360px，沒有瀏覽器，純靠 CSS 邏輯推導，不是實機截圖）：這輪改動主要是顏色/邊框/
      圓角/陰影代換跟新增純外觀 CSS class，沒有改任何 HTML 子元素數量或既有 `@media` 斷點的結構規則，既有
      的手機版 `.filter-bar`/`.table-wrapper`/`.modal-*`/`.sub-table-container` 行為不受影響；唯一的排版
      相關修正是上面提到的 `.stall-day-row` 刪除按鈕滿版修正（改善，非新問題）。**發現一個這輪沒有修正的
      既有小瑕疵**：廠商叫貨明細的 `.filter-bar` 在手機 2 欄格線下有 6 個直接子元素（1 個欄位滿版＋3 個
      欄位＋2 個按鈕剩 5 個排進 2 欄），最後一列會有一格空白，這是修改前就存在的版面安排、不是這輪造成的
      退步，修正需要調整欄位/按鈕數量（版面結構層級），超出這輪「只換外觀」的範圍，沒有動，列入下方
      待確認。
    - 已部署 Staging：`https://pinkkkuin-shop-2hh8buals-lilys-projects-2a8e834c.vercel.app`（已設回
      `pinkkkuin-staging.vercel.app`），`/`、`/backend` 皆 200，`/backend` 回應內容確認含
      `vendor-order-group-table`/`website-order-table`/`schedule-table-stall`/`schedule-table-connection`/
      `order-shipped-pill`/`backend-member-pill`。
    - **還沒做/待確認**：承接第 1～7 輪所有待確認項目（買到/沒買到按鈕紅/綠色是否統一、扭蛋徽章/匯款結算
      小標籤 inline 寫死色碼、`.btn-success`/`.btn-danger`/`.btn-line`/`.btn-action-edit`/`.btn-action-delete`
      顏色、未核對/全部 opacity 0 判斷、`.storefront-order-page-btn` 顏色統一、商品頁圖片上傳/拖曳排序/預覽
      元件、出貨/面交狀態下拉落在灰色中性色、手機 390/360px 實機截圖、匯率報表數字顏色區分、logo 裁切拖曳
      編輯器顏色）這輪同樣沒有處理；新增的待確認項目：購物網站叫貨明細「出貨狀態」按鈕是否要跟著改成膠囊
      （需要先處理 `toggleOrderStatus` 跟客戶訂單明細共用的問題才能動）；廠商叫貨明細 `.filter-bar` 手機版
      最後一列空一格的版面安排是否要調整欄位數量。
  - **第 9 輪（帳表管理，目前規劃的最後一輪，已完成）**：範圍是帳表管理四頁，其中總帳表（`.ledger-*`）、
    集運帳表實際存在並換了外觀，擺攤帳表／連線帳表這兩個選單項目目前只有文字、沒有 `onclick`、沒有對應的
    `section-container`、沒有 render 函式，後台還沒真的做出這兩頁，這輪沒有新增任何頁面或 JS，只確認了
    這個事實。
    - 總帳表：`.ledger-search-panel`/`.ledger-filter-card`/`.ledger-check-option` 拿掉寫死粉色框線
      `#fbcfe8`/`#f472b6`、陰影、灰藍色碼 `#334155`/`#64748b`，全部換成共用變數；`.ledger-type-income`/
      `.ledger-type-expense`/`.ledger-amount-income`/`.ledger-amount-expense` 原本寫死綠/紅
      `#dcfce7`/`#15803d`/`#fee2e2`/`#b91c1c`，改用 `--status-success`/`--status-abnormal` 色票，金額欄位
      補上靠右+`tabular-nums`（表頭同步靠右）；`.ledger-summary-item`（總支出/總收入/總營利彙總卡）改成
      白底/1px 邊線/0.875rem 圓角，數字改 1.375rem(22px)粗+`tabular-nums`，總支出/總收入補上
      `expense`/`income` 修飾 class 對應狀態色；分頁的 `#ledger-page-size` 補上跟其他頁一致的
      `.storefront-order-page-size-select` 共用 class（之前漏掉，沒套到）；JS 裡 `updateLedgerSummary` 的
      `profitEl.style.color = profit >= 0 ? '#15803d' : '#b91c1c'` 改成讀 CSS 變數
      `var(--status-success-fg)`/`var(--status-abnormal-fg)`，純色值代換，三元運算的判斷邏輯本身沒有動。
    - 集運帳表：`.btn-action-square`（明細/發票/貨況查看，三個都是一般操作、不是刪除等危險操作）原本實心
      橘色方塊，改成淺灰底比照「一般動作淺灰底」規格；`.f-tab` 這個 class 確認全檔案零使用，是死 CSS，
      這輪清掉；`#freight-company-filter` 原本一大段 inline style 寫死邊框粉色，改成專屬 class
      `.freight-company-select`，邊框換共用變數，自畫箭頭 SVG 線條色也從 `#475569` 換成同色系的
      `#7b6f82`（data URI 內的顏色沒辦法用 `var()`，只能换成實際色碼）；「新增集運單」/「保存」按鈕拿掉
      寫死橘色 inline style，改用預設主色；集運費用欄位補靠右+`tabular-nums`；三筆示範資料的「付款狀態」
      文字包成 `.freight-payment-status.paid` 淺綠底膠囊（沿用 `--status-success` 色票）。
    - commit：後台子模組 `c4fd952`→`b067dea`（push 到 `backend-staging`），主專案子模組指標 `be60884`。
      這輪除了 `<style>` 區塊外，diff 還有約 10 處非樣式改動：`ledger-page-size` 補 class（`onchange` 值
      逐字未變）、兩個彙總卡補 `expense`/`income` class、`<th>金額</th>` 補 `style="text-align:right"`、
      freight 的 select/button 拿掉 inline style 改用 class/預設樣式（`onclick` 值逐字未變）、3 筆
      `freight-amount-cell`/`freight-payment-status` 的 class/wrapper 改動（文字內容「已付款」/金額數字本身
      沒有變）、以及上面提到的 `profitEl.style.color` 那一行 JS 顏色值代換。已針對整份 diff grep
      `onclick=`/`onchange=`/`data-*=`/`addEventListener`，三個命中都確認只是同一標籤上的 `class=`/`style=`
      屬性變了，`onclick=`/`onchange=` 的屬性值本身一字未改；帳務計算（`updateLedgerSummary` 的加總邏輯、
      `ledgerMatchesAppliedFilters` 篩選邏輯）、資料儲存（`persistGeneralLedger`/`saveLedgerEntry`/
      `deleteLedgerEntry`）相關程式碼完全沒有被碰到。花括號數量前後平衡（3 個 `<style>` 區塊分別
      1081/30/7 組，開合一致），抽出所有 `<script>` 區塊逐一用 `new Function()` 做語法檢查全部通過。
    - 手機寬度檢查（390px/360px，沒有瀏覽器，純靠 CSS 邏輯推導，不是實機截圖）：這輪只改顏色/邊框/圓角/
      字重/陰影數值跟新增純外觀 class/wrapper，沒有改動任何既有 `@media` 斷點或版面結構；總帳表原本就有
      手機版覆寫（`.ledger-filter-card` 1 欄、`.ledger-summary` 3 欄等 `@media (max-width: 720px)`
      規則），這輪沒有改到這些規則本身，顏色代換後行為不受影響；集運帳表沒有專屬的 `.filter-bar`，下拉與
      按鈕本來就是 `width:100%`／`.page-header .toolbar` 既有的手機版 2 欄 grid，跟其他已完成頁面「單顆
      按鈕在 2 欄 grid 裡只占一半寬度」的既有行為一致，不是這輪新引入的問題，沒有特別處理。
    - 已部署 Staging：`https://pinkkkuin-shop-hnh141lu7-lilys-projects-2a8e834c.vercel.app`（已設回
      `pinkkkuin-staging.vercel.app`），`/`、`/backend` 皆 200，`/backend` 回應內容確認含
      `freight-company-select`/`freight-payment-status`/`freight-amount-cell`/`ledger-summary-item`。
    - **全站收尾檢查（這輪新增項目，只檢查、沒有在這一步修改任何東西）**：
      a. 殘留舊色碼：`#fbcfe8`(1 處，匯款紀錄頁 `.community-remittances-overview-row1`)、`#be185d`(3 處，
         商品管理 variant-thumb-clear／品牌管理 banner 預覽按鈕／預購商品管理 `getPreorderCountdown` 倒數
         文字)、`#9d174d`(0 處，已清乾淨)、`#fff7fb`(1 處，品牌管理 banner 預覽舞台背景)、`#ec4899`(19 處，
         多數是 `<meta theme-color>`、商品標籤預設色欄位值、logo 裁切圈/圖片拖放元件既有例外、扭蛋徽章)、
         `#2563eb`(5 處，`.btn-action-edit:hover` 全站共用、社群會員舊版面板 `.community-member-panel-*`
         [零 HTML 使用、死 CSS]、品牌管理「模塊排序」彈窗 `.module-order-group-header` 與其 JS 樣板字串、
         訂單管理展開明細的訂單號強調色)、`#64748b`(10 處實際使用，分散在社群連線關鍵字開關／商品圖片
         拖放元件[既有例外]／預購系列 IP 晶片／多個 modal 說明文字[品牌管理模塊排序、appearance 日期
         選擇器、商品預設圖片]／會員 LINE 設定狀態訊息／社群訂單分頁文字／客戶訂單明細序號欄)、
         `#334155`(2 處，商品管理批量新增輸入框／`readableTextColor` 對比色計算函式本身是演算法邏輯、
         不是裝飾色碼，不建議當外觀項目處理)。
      b. `font-weight: 800/900/950`：800 共 18 處、900 共 10 處、950 共 1 處，分散在歡迎頁裝飾字
         (`.welcome-text`/`.demo-text`)、`.backend-toast`、會員管理篩選標籤、社群連線相關（關鍵字開關/
         客人暱稱/陣列預覽縮放文字）、商品管理（series-ip-chip/batch-row-error/商品標籤篩選標題）、手機版
         STAGING 徽章/底部導覽/更多功能選單、匯款紀錄卡片數字、社群訂單分頁文字、訂單管理訂單號強調字、
         這輪的 `.ledger-filter-card input/select`（刻意保留 800，跟 `.filter-bar`/`.product-filter-card`
         等全站共用的篩選輸入框規格一致，不是殘留）。
      c. `box-shadow`（彈窗/下拉選單除外）：大部分是表單欄位 focus 時的提示光圈（`box-shadow: 0 0 0 3px
         rgba(...)`），這類屬於有意為之的互動回饋、不是裝飾陰影，分散在社群連線/會員/商品/匯款紀錄等多個
         已完成頁面，風格彼此一致；真正偏裝飾性、還沒清的陰影集中在：品牌管理「模塊排序」拖曳中的
         `.appearance-nav-sortable-chosen`/`-drag`（還帶一點舊版粉色 rgba）、手機版「更多功能」彈出選單
         `.mobile-module-sheet-panel`/`.mobile-module-grid button`（整組用的是完全沒換過的舊色系
         `#fbf8f9`/`#efe1e6`/`#43363b`，不是這次新色票）、手機離線提示 `.mobile-offline-banner`（舊色系
         `#3f3035`）、`.community-member-panel-*`（死 CSS）、商品/品牌管理圖片編輯器相關 popover（既有
         例外延續）。`.variant-thumb-picker-panel`/`.appearance-date-picker-popover`/`.tag-select-panel`
         這幾個雖然外觀像陰影，但功能上是下拉式彈出面板，歸在「下拉選單」例外裡。
      d. 歷輪待確認項目整理成最終清單（位置｜目前狀態｜要不要動 JS｜風險）：
         - 買到/沒買到按鈕顏色統一｜承接第4輪起｜不用動 JS，純 class 色值｜低
         - 扭蛋徽章 `.community-livestream-gacha-badge-btn` 用 `#ec4899`｜承接第6輪｜不用動 JS｜低
         - `.btn-success`/`.btn-danger`/`.btn-line`/`.btn-action-edit`/`.btn-action-delete` 全站共用按鈕色｜
           承接第1輪起｜不用動 JS（但影響全站，要先盤點所有使用點）｜中
         - 未核對/全部 opacity 0 判斷｜承接第6輪｜待確認是否要動邏輯｜中
         - `.storefront-order-page-btn` 顏色統一｜承接第4輪｜不用動 JS｜低
         - 商品頁圖片上傳/拖曳排序/預覽元件（含 logo 裁切圈、variant-thumb-picker、banner 預覽）寫死
           `#ec4899`/`#be185d`/`#fff7fb` 等｜承接第5/7輪的既定例外｜大多是 inline JS drag 狀態色，要伸進
           `<script>` 改才能處理｜中～高（已經是刻意留到以後的例外，不是這輪新發現）
         - 出貨/面交狀態下拉落在灰色中性色｜承接第6輪｜待確認是否要新增狀態判斷｜中
         - 手機 390/360px 從未提供實機截圖，所有輪次都只是 CSS 推導｜承接第1輪起｜不用動 JS｜低（但是
           「推導≠實測」，建議至少挑幾頁實機看一次）
         - 匯率報表 JPY/CNY 數字顏色區分（第7輪拿掉）｜承接第7輪｜不用動 JS｜低
         - 購物網站叫貨明細「出貨狀態」按鈕是否跟著改膠囊（卡在跟客戶訂單明細共用 `toggleOrderStatus`）｜
           承接第8輪｜不用動 JS，但要先處理共用函式的影響範圍｜中
         - 廠商叫貨明細 `.filter-bar` 手機版最後一列空一格｜承接第8輪｜不用動 JS，純版面微調｜低
         - 這輪新發現：`getPreorderCountdown`（預購商品管理倒數文字）、`.product-batch-row`/
           `.series-batch-row`（商品管理批量新增輸入框）、`.community-livestream-keyword-toggle`、品牌
           管理「模塊排序」彈窗（`.module-order-group-header` 及其 JS 樣板字串）、會員 LINE 設定狀態訊息
           函式（`el.style.color`，訂單管理/會員管理共用）、社群訂單分頁文字、客戶訂單明細序號欄——這些
           都是先前輪次範圍內、但當時沒掃到的零星寫死色碼殘留｜不用動 JS，純色值代換｜低
         - `.community-member-panel-*`／`.module-order-group`系列裡只有後者是活的（品牌管理模塊排序，
           前者整組是死 CSS，零 HTML 使用）｜不用動 JS｜低（死碼可考慮直接刪，不只是換色）
      e. 沒被任何輪次涵蓋的頁面/元件：`#section-welcome`（預設歡迎頁，`.welcome-text`/`.demo-text` 裝飾
         字完全沒換過）、`.backend-toast`（全站 toast 通知，成功/失敗色 `#15803d`/`#b91c1c` 剛好跟
         `--status-success-fg`/`--status-abnormal-fg` 同值，換起來風險很低）、`.mobile-offline-banner`
         （手機離線提示）、手機版「更多功能」彈出選單 `.mobile-module-sheet-panel`/`.mobile-module-grid`
         （用的是整套沒換過的舊色系）；檔案裡沒有找到獨立的登入頁或列印版面（`@media print`），這兩者
         應該不在這個檔案裡，如果存在應該在別的檔案/路由。
    - **還沒做/待確認**：見上面 d／e 兩項收尾檢查清單，以及第 1～8 輪原有、尚未處理的項目（已整理進 d
      項，不再重複列出）。
  - **第 10 輪（全站收尾，已完成）**：範圍取自第 9 輪收尾檢查清單 d／e 裡使用者核准處理的那一批，純色值/
    字重代換與死 CSS 清理，沒有新增任何頁面或功能。
    - 手機「更多功能」彈出選單（`.mobile-module-sheet-panel`/`.mobile-module-grid` 整組，含 JS 樣板字串裡
      「尚未啟用」的顏色）：換成白底+1px 邊線、淺灰按鈕、圖示淡粉底(`--sidebar-active`)+主色字
      （比照 `.menu-item.active` 既有的「淡粉底+主色字」配色慣例），拿掉裝飾陰影，字重 800→700。
    - 手機離線提示 `.mobile-offline-banner` 背景改用 `var(--status-abnormal-fg)`。
    - `.backend-toast` 成功/失敗色改用 `var(--status-success-fg)`/`var(--status-abnormal-fg)`，字重 900→700。
    - 歡迎頁 `.welcome-text`/`.demo-text` 字重 800/900→700，裝飾性漸層/ghost 文字顏色本身沒有動（不是狀態色，
      沒有對應的共用變數可換）。
    - 手機 STAGING 徽章、底部導覽小字、匯款紀錄卡片數字/標題、社群訂單分頁文字、訂單管理展開明細訂單號
      強調字，字重統一改 500/700；訂單號強調色同時換成 `var(--primary-color)`。
    - 零星寫死色碼換共用變數：`getPreorderCountdown`（只改三個分支的顏色值，字重保留原樣，使用者這條
      明確只要求換色）、`.product-batch-row`/`.series-batch-row` 輸入框與後者本身的邊框/背景、
      `.community-livestream-keyword-toggle`（只換色，字重 900 保留，未列入字重清單）、品牌管理「模塊
      排序」`.module-order-group-header` 與拖曳中 `.appearance-nav-sortable-chosen` 陰影的舊粉色 rgba（換成
      目前主色 `#d9467e` 對應的 rgb 數值，沿用全站既有「陰影色寫實際 rgb 而非 var()」的慣例）、會員
      LINE 設定狀態訊息函式 `setMemberLineNotificationStatus`（三元運算的三個色值）、客戶訂單明細序號欄、
      匯款紀錄 `.community-remittances-overview-row1` 邊框、品牌管理 banner 預覽舞台背景、
      `.variant-thumb-clear`（背景一併換成同組 `--status-abnormal-bg`，因為原本是背景+文字成對的兩色小
      標籤，只換文字色會變成背景跟文字不搭配）、banner 預覽按鈕文字色。這些都是嚴格只換使用者點名的那個
      色碼，沒點名的鄰近屬性（例如 banner 預覽舞台/按鈕上沒被點名的邊框色 `#f9a8d4`）刻意沒有動，列入
      下方待確認。
    - 刪除死 CSS：`.community-member-panel`/`.community-member-panel-header`/
      `.community-member-panel-header h3`/`.community-member-panel .table-wrapper`（全檔案 grep 確認
      `class="..."` 零使用才刪）。確認過同一區塊的 `.community-member-grid`/`.community-member-table`/
      `.community-member-searches`/`.community-member-actions` 其實也是零使用，但使用者這輪只點名
      `-panel-*`，這批額外發現的死碼沒有一併刪，列入下方待確認。
    - 廠商叫貨明細 `.filter-bar` 手機版（≤720px）最後一列空一格：新增
      `#section-vendors-orders .filter-bar > *:last-child { grid-column: 1 / -1; }`，只讓最後一個按鈕跨兩欄
      補滿，不改欄位/按鈕數量，只影響這一頁（購物網站叫貨明細的 `.filter-bar` 欄位數剛好整除，不受影響）。
    - commit：後台子模組 `b067dea`→`3c1814d`（push 到 `backend-staging`），主專案子模組指標 `b31457d`。
      這輪除了 `<style>` 區塊外，diff 還有 6 處非樣式改動：`getPreorderCountdown` 三個分支的顏色字串、
      `setMemberLineNotificationStatus` 的顏色字串、社群訂單分頁文字的顏色字串、訂單管理展開明細訂單號
      的顏色/字重字串、客戶訂單明細序號欄的顏色字串、「尚未啟用」小字的顏色字串——全部是純顏色/字重值
      代換，輸出文字本身沒有新增任何使用者輸入直接進 innerHTML 的情況（`order.orderNo` 這行沿用既有的
      `escapeHtml` 包裝，沒有新增風險）。已針對整份 diff grep `onclick=`/`onchange=`/`data-*=`/
      `addEventListener`，零命中。三個 `<style>` 區塊花括號數量前後平衡（1078/30/7 組，比第 9 輪的
      1081 少 3——剛好等於刪除 4 條死 CSS 規則再新增 1 條規則的淨差）。
    - 手機寬度檢查（390px/360px，沒有瀏覽器，純靠 CSS 推導）：這輪改動主要是顏色/字重/陰影代換跟一條
      新增的 `grid-column` 規則，沒有動既有 `@media` 斷點結構；手機「更多功能」選單、離線提示、toast 都
      只換色不換版面，原有的定位/尺寸規則（固定在底部導覽之上、toast 置頂置中）沒有被動到，理論上不會
      新增擠在一起/重疊/被蓋住的情況；廠商叫貨明細的新規則只在 ≤720px 生效，跟 390/360px 的既有兩欄
      grid 疊加後讓最後一顆按鈕滿版，不會造成橫向溢出。這些都是推導，沒有實機驗證。
    - 已部署 Staging：`https://pinkkkuin-shop-mqwaqgxsx-lilys-projects-2a8e834c.vercel.app`（已設回
      `pinkkkuin-staging.vercel.app`），`/`、`/backend` 皆 200，`/backend` 回應內容確認含
      `mobile-module-grid button` 新樣式、`status-abnormal-fg`、`section-vendors-orders .filter-bar`。
    - **還沒做/待確認（這輪刻意排除或發現但未處理）**：圖片上傳/拖曳排序/logo 裁切相關 JS 內寫死色碼、
      `.btn-success`/`.btn-danger`/`.btn-line`/`.btn-action-edit`/`.btn-action-delete` 全站按鈕色、買到/
      沒買到按鈕色、扭蛋徽章、出貨/面交狀態下拉的灰色中性色、未核對/全部 opacity 判斷、購物網站叫貨明細
      出貨狀態按鈕（卡在跟客戶訂單明細共用 `toggleOrderStatus`）、資料語意色（商品標籤預設色欄位值、
      `meta theme-color`、`readableTextColor` 對比色演算法）——以上都是使用者這輪明確列為「不要做」的
      項目，刻意沒動；另外banner 預覽舞台/按鈕上沒被點名的 `#f9a8d4` 邊框色、`.community-remittances-
      overview-row1` 沒被點名的裝飾陰影（舊粉色 rgba）、`.community-member-grid`/`-table`/`-searches`/
      `-actions` 這組確認零使用但沒被明確點名的死 CSS、`.banner-image-preview-zoom`/控制按鈕上沒被點名
      的 `font-weight:900`——這些是這輪过程中順手發現、嚴格對照「只改點名的色碼」原則後決定不擴大範圍的
      項目，列出來供使用者決定要不要開下一輪處理。
    確認第 1＋2＋3＋4＋5＋6＋7＋8＋9＋10 輪都沒問題後，目前規劃的輪次就全部跑完了，等使用者整體驗收；後續
    要不要再開新輪次（例如上面列出的待確認項目），由使用者決定優先順序。
- Branch: `official-next`.
- Feature commit: `6e152c3`（連線代購 LINE 匯款完成清單補上數量與單價：`handleRemitLast5Submission` 的「本次匯款涵蓋的商品」完成清單改用既有 `buildRemitItemBlock` 畫成「單價 × 數量 = 小計」格式（原本只有圖片+商品名稱），owed 固定傳 0 避免誤判「補差額」 — see "連線代購 LINE 匯款完成清單補上數量與單價" below）。只改 `src/lib/line/livestream-orders.ts`，不動 migration、不動後台子模組。Builds on `6158a29`（連線代購 LINE 匯款流程按鈕微調：選銀行三顆按鈕改成同一行（`buildCuteButtonFooter` 新增選用 `perRow` 參數，選銀行傳 3，字級自動縮成 xs 避免截斷）、按鈕文字補銀行代號（例如「中信 822」）、複製帳號 `clipboardText` 改回只放帳號本身（不再加代號），`withBankCode` 已刪除 — see "連線代購 LINE 匯款流程按鈕微調" below）。只改 `src/lib/line/flex-buttons.ts`、`src/lib/line/livestream-orders.ts`，不動 migration、不動後台子模組。Builds on `fa0832e`（社群連線訂單卡片改版：標題獨佔一行、內容區只顯示社群暱稱、「買到幾個」改成 ✓／✗／自填三顆按鈕，只動 `.backend-product-publish/lily-backend.html` 的 `buildCommunityLivestreamOrderCardHtml` 與對應 CSS — see "社群連線訂單卡片改版" below）。不動 migration，不動主專案任何檔案。後台子模組 `bad64f4`（卡片改版本體，detached HEAD，尚未 push 到 `backend-staging`）。Builds on `5d13bb0`（確認訂單頁文案調整：標題改顯示場次名稱（沒有場次名稱退回「確認訂單」）、副標題簡化成「請調整商品數量，扭蛋商品請打勾」、移除黃色單價提醒框 — see "確認訂單頁文案調整" below）。不動 migration，純文字/排版異動，沒有後台子模組變動。Builds on `aecb0e6`（連線代購 LINE 匯款/下單體驗調整：複製帳號補銀行代號、「傳好了」與選銀行從 Quick Reply 改成一般 Flex 按鈕、匯款清單顯示「單價×數量＝小計」— see "LINE 匯款／下單體驗調整 ＋ 手機版後台三項" below）。後台子模組 `addb6a1`（手機版後台：底部導覽改開連線訂單、頂部工具列按鈕改 4 欄 2 排、搜尋列合併成同一格＋方形按鈕、「訊息文案設定」/「LINE 通知文案設定」共用清單補 min-width:0 修手機橫向跑版，detached HEAD，尚未 push 到 `backend-staging`）。Builds on `87499bc`（連線代購新增「一般商品／扭蛋」分類 v2：新 migration `202610290005`（`product_category` 欄位＋重寫 `submit_livestream_order`）、確認頁勾選框、調整頁編輯＋鎖定、後台篩選/標籤/分類下拉、「我要匯款」直接進連線匯款不再問連線/預購 — see "連線代購新增商品分類（一般商品／扭蛋）v2" below）。**`202610290005` 已套用到 Staging（2026-10-29）並用真實資料驗證過**（見下方小節）。後台子模組 `330b249`（分類快篩/標籤/下拉編輯，detached HEAD，尚未 push 到 `backend-staging`）。Builds on `311a708`（連線代購 **小調整四項**：取消這項改淺紅底黑字膠囊靠右、匯款完成訊息補「【以上商品】」、確認頁單價輸入框縮字、查詢訂單卡片單價與狀態標籤同一行 — see "小調整四項" below）。不動 migration，程式碼/文案異動而已。後台子模組 `41b6b61`（補登 `remittance_done_topup` 到後台回覆文案設定，原本漏掉，detached HEAD，尚未 push 到 `backend-staging`）。Builds on `f13171f`（連線代購 LINE 下單改版 第三版 階段二 **審查修正**：`computeLivestreamSettlement` 不再讓 `refundedAt` 覆蓋 owed/refundDue 計算、新增 migration `202610290004` 讓「標記已退款」RPC 支援重複處理 — see "第三版 階段二 審查修正" below）。**`202610290004` 已套用到 Staging（2026-10-29）並用真實資料驗證過**（標記→重新出現應退款→再次標記成功、`refunded_amount` 正確累加、取消標記一次還原全部累加金額、冪等性，6/6 項全過，見下方小節）。後台子模組 `28c0ad2`（標記退款確認視窗補充累加語意說明，detached HEAD，尚未 push 到 `backend-staging`）。Builds on `7964d15`（連線代購 LINE 下單改版 第三版 **階段二**：結算模型（`paid_amount`/`refunded_at`/`refunded_amount`，支援同一筆訂單補差額）＋查詢訂單聊天室/`/live/orders` 網頁改成採買/付款雙狀態標籤＋還沒匯款/已匯款兩組＋匯款流程改用 owed 判斷資格＋後台待補款/應退款篩選與標記已退款 — see "第三版 階段二" below）。**`202610290003` 已套用到 Staging 並驗證過**（結算 16+4 項情境、70 筆查詢訂單容量整合測試、真實補差額匯款流程、10 併發只成功一筆、回歸測試全部通過，見下方小節）。後台子模組 `2b8e976`（結算模型後台 UI，detached HEAD，尚未 push 到 `backend-staging`）。Builds on `97db0bc`（統一綁定 審查修正：rescan 不再翻案已核准的綁定、歧義查找改回空不任選＋新增「撞名」偵測 — see "第三版 階段一" below 的「審查修正」小節。`202610290001` 已套用並驗證過；**`202610290002`（審查修正）這輪開始時仍然還沒套用**，這點沒有改變，見下方「統一綁定 審查修正」小節），後台子模組 `f97a7ce`（社群綁定頁新增「撞名」標籤/篩選/統計，detached HEAD on `463875e`，尚未 push 到 `backend-staging`）。Builds on `a1c5948`（連線代購 LINE 下單改版 第三版 階段一：客人頁面 LOGO 修正、預購卡片按鈕統一、下單前必須先綁定、統一綁定（移除舊社群名單）— see "第三版 階段一" below）、後台子模組 `d90da6c`。`202610290001` 已套用到 Staging 並驗證過（搬移 3/3 成功、0 撞名略過、RPC 行為 19/19 測試通過、三個原本會退化的地方全部恢復正常）。Builds on `44524aa`（查詢訂單卡片：補位元組大小防護，避免超過 LINE 50KB 限制整則回覆失敗 — see "聊天室卡片改版（粉紅膠囊按鈕）" below 的「位元組大小防護」小節）。Builds on `374548b`（連線代購 LINE 下單改版：聊天室卡片改版（粉紅膠囊按鈕）＋查詢訂單直接列商品＋閒置提醒補「傳好了」按鈕 — see "聊天室卡片改版（粉紅膠囊按鈕）" below）。Builds on `da0e7b6`（連線代購 LINE 下單改版：新增社群綁定（暱稱／IG）功能 — see "社群綁定（暱稱／IG）" below）。後台子模組 `a73cb47`（social binding 管理頁 + 三處名稱顯示改用徽章，detached HEAD on `463875e`，尚未 push 到 `backend-staging`，見下方「Backend submodule safety」）。Builds on `ffbffaf`（連線代購：客人專用頁面改用獨立版面＋顯示客人身分 — see "客人專用頁面：獨立版面 + 顯示客人身分" below）。Builds on `2cf76c9`（連線代購：機器人卡片改用 LIFF 開半屏視窗＋送出後自動查詢訂單＋修兩個已知問題 — see "LIFF 整合 + 兩個已知問題修正" below）。Builds on `ce13afc`（連線代購 LINE 下單改版 第三階段審查修正：金額可回報＋送出匯款改單一交易 RPC＋匯款紀錄記場次 — see "第三階段審查修正" below）、後台子模組 `dbd3a45`（匯款紀錄新增場次篩選＋文案設定補 4 個新 key）。Builds on `e89abb2`（連線代購 LINE 下單改版 第三階段：匯款流程全面改版＋買到幾個上限 — see "LINE 圖片下單 + 社群連線訂單" below）、後台子模組 `9e69abf`（買到幾個上限的前端 clamp）。Builds on `e27c4cd`（第二階段：後台採買「買到幾個」＋查詢/修改/取消訂單網頁）、後台子模組 `04af446`；`07521c6`（第一階段：移除自動辨識、改成連線場次＋客人網頁自填數量單價）、後台子模組 `0279be3`（連線場次頁籤，detached HEAD on `d741839`）。Prior feature commit: `5c27528` (關鍵字設定每組新增啟用/停用開關 — see "Configurable trigger keywords" below). Builds on `53f1865` (修正匯款格式誤判＋後台手動新增匯款紀錄＋匯款紀錄匯出 Excel — see 功能五/八 below), `ec430d7` (社群連線訂單新增「依客人統計」檢視＋匯款紀錄頁籤改成「人名→匯款紀錄」雙層結構 — see 功能三/九 below), `914b4a7` (社群連線訂單卡片重新排版，修正手機版按鈕超框問題 — see 功能三 below), `716517c` (新增「已購買」快速打勾按鈕＋狀態變更改成免刷新局部更新 — see 功能三 below), `5dc8223` (數量改成常駐輸入框免刷新＋新增批次編輯模式＋修正商品編號競態條件 — see 功能三/功能二 below), `eb982b9` (後台新增「匯款紀錄」頁籤 — see 功能八 below), `66fffe8` (拆分獨立「查詢訂單」功能＋取消訂單排版改直向 — see 功能六/七 below), `1b78922` (「傳好了」改回純文字確認＋新增「查詢訂單」關鍵字 — see 功能二/六 below), `229861e` (匯款等待格式時優先辨識其他指令＋新增「取消匯款」逃生指令 — see 功能五 below), `e6d7750` (共用清單圖片改回舊版 60px 小圖＋橫向排列 — see 功能二/五 below), `fb5ff58` (統一「傳好了」確認與匯款清單的圖片+商品名稱樣式), `6e66c20` (新增「傳好了」確認信號——先查有沒有收到照片再回覆), `11e68b7` (匯款流程全面調整：純圖片清單＋三顆銀行複製按鈕＋固定格式回報 — see 功能三/五 below), `3b69c0b` (移除形同虛設的「價格異常」篩選按鈕與紅色提示), `80e1b81` (拿掉客人端數量/價格互動，匯款/取消訂單改成純展示 — see 功能二/五/六 below), `1f85eda` (移除暱稱綁定/審核機制 — see 功能一 below), `2a54dcc` (batch-delete button), `e276e2f` (customer self-delete for pending items + card photo aspect-ratio/height fix), `5ca7e2b` (price-dispute reporting, 7th pending migration), `32af0ee` (card image/layout round), and `32f8a08` (tesseract.js worker-thread Vercel crash fix — tesseract.js/sharp and the OCR feature it backed were removed entirely in `07521c6` above, so this fix is now moot history).
- **Staging 最新（2026-11-12）**：`https://pinkkkuin-staging.vercel.app` → `pinkkkuin-shop-5cr11ij53-lilys-projects-2a8e834c.vercel.app`，commit `1053d9d`（金流物流階段 1、2 ＋「禁止接收信用卡資料」：備註等自由文字欄位偵測疑似卡號即拒絕；AGENTS.md 最前面新增安全規則第一條），後台子模組 `03cb271`。Vercel Preview 環境變數已設 `ECPAY_LOGISTICS_MERCHANT_ID`／`_HASH_KEY`／`_HASH_IV`／`_ENV`（綠界公開測試資料，ENV=staging）；選店 API 已不再回 503。Staging Supabase 已套用累積版 `202611110001`。階段 3（綠界付款）尚未開始。
- Storefront/shared backend Staging（較舊紀錄）: `https://pinkkkuin-staging.vercel.app` → `pinkkkuin-shop-fh96hd7fg-lilys-projects-2a8e834c.vercel.app`（2026-10-30 更新：commit `6e152c3`，內容為「連線代購 LINE 匯款完成清單補上數量與單價」，見下方小節。真實走過一次完整匯款流程（本機 dev server 模擬 LINE webhook＋真實 Staging Supabase 資料），抓到完成清單真正送出的 Flex JSON 內容，不是只看程式碼；`npm run build` 通過。後台子模組這輪沒有變動，仍是 `bad64f4`。前一版（可一行指令切回，`vercel alias set <網址> pinkkkuin-staging.vercel.app`）：`pinkkkuin-shop-9kqpb08uw-lilys-projects-2a8e834c.vercel.app`（commit `6158a29`，內容為「連線代購 LINE 匯款流程按鈕微調」）。更早一版：`pinkkkuin-shop-cw00sygx9-lilys-projects-2a8e834c.vercel.app`（commit `fa0832e`，後台子模組 `bad64f4`，內容為「社群連線訂單卡片改版」，手機 375/430px 截圖沒有拍）。更早一版：`pinkkkuin-shop-8qfvfxoyh-lilys-projects-2a8e834c.vercel.app`（commit `5d13bb0`，內容為「確認訂單頁文案調整」）。更早一版：`pinkkkuin-shop-lc0vwtne5-lilys-projects-2a8e834c.vercel.app`（commit `aecb0e6`，後台子模組 `addb6a1`，內容為「LINE 匯款／下單體驗調整 ＋ 手機版後台三項」）。**`202610290005` 已套用並驗證過**——`community_livestream_orders` 新增 `product_category`（預設 `general`）、`submit_livestream_order` 支援每項商品選填分類；確認頁/調整頁/後台篩選/匯款流程直達全部驗證通過，見下方小節。前一版（可一行指令切回，`vercel alias set <網址> pinkkkuin-staging.vercel.app`）：`dpl_AUqSU4o1W6ASLqcLdRhnk1M3TTiq`（commit `311a708`，內容為「小調整四項」）。**`202610290004` 已套用並驗證過**——「標記已退款」現在對已經標記過、後來又重新出現應退款的項目能正確再次處理，`refunded_amount` 正確累加；**`202610290003` 已套用並驗證過**，階段二全部功能（查詢訂單雙狀態標籤、結算模型、匯款補差額、後台待補款/應退款）已可正常使用。連線代購結算模型這條功能線到這裡**沒有已知未套用的 migration**。`202610290001` 已套用並驗證過；`202610290002`（審查修正，屬於統一綁定功能線，跟結算模型無關）還沒套用，套用前 rescan 可能翻案已核准的綁定、找人函式遇到歧義可能任選一個，見下方「統一綁定 審查修正」小節——這點跟上一輪比沒有變化）。
- **Production（2026-11-11 更版，後台統一新外觀第 1～10 輪＋會員匯款場次範圍修正，目前線上版本）**: `https://pinkkkuin-shop.vercel.app` → `https://pinkkkuin-shop-jxo0ll40q-lilys-projects-2a8e834c.vercel.app`，主專案打包自 commit `84c9beb`、後台子模組 `3c1814d`（子模組內容另外匯出打包；GitHub Pages 後台已停用，只剩停用說明頁，後台 repo main 不可再推）。回滾點：`pinkkkuin-shop-pboistzeh-lilys-projects-2a8e834c.vercel.app`（`vercel alias set <網址> pinkkkuin-shop.vercel.app`）。同日正式 Supabase 另外完成：4 張備份表開 RLS、35 個 SECURITY DEFINER 函式收回 anon／authenticated 執行權（`202611110003`），Security Advisor 0 errors。正式環境尚未包含金流物流階段 1、2（運費設定、移除宅配、7-11 選店等只在 Staging），上正式前必須先把累積版 `202611110001`、`202611110003` 相關 SQL 貼到正式 Supabase。
- **（較舊的 Production 紀錄）Production (2026-11-05 更版，扭蛋照片＋看扭到什麼按鈕)**: `https://pinkkkuin-shop.vercel.app` → `https://pinkkkuin-shop-7pq0thq3c-lilys-projects-2a8e834c.vercel.app`，程式碼為 commit `d834f49`、後台子模組 `45e24be`（皆已 push）。內容：扭蛋訂單後台商品圖相機鈕上傳扭蛋照片（Cloudinary live/gacha-results）、客人查詢（LINE 卡片／訂單網頁）縮圖不變、扭蛋有照片的多一顆「看扭到什麼」；需要 migration 202611050001（正式已手動貼上，兩個 gacha_result 欄位）；回滾點 `907q5zdp9`。上一版內容：「我要匯款」只列本次連線的訂單（跟查詢訂單同一定義），本次沒有但其他場次有欠款時回新提示範本（後台可編輯）；不需新 migration；回滾點 `b8bjne8gq`。上一版內容：匯款清單與匯款完成清單依大小切成多則訊息（修正單數多時 LINE 回 400 客人沒反應）、選銀行狀態改為訊息送出成功才寫入；不需新 migration；回滾點 `b1kworr0u`。上一版內容：匯款完成後的「本次匯款涵蓋的商品」清單每項顯示「NT$單價 × 數量 = NT$小計」；不需新 migration；回滾點 `u3djmt5xe`。上一版內容：選銀行三顆銀行按鈕同一行並顯示代號（中信 822／富邦 012／國泰 013）、複製帳號改為只複製帳號（按鈕文字帶代號）；不需新 migration；回滾點 `cjmbpqhcd`。上一版內容：後台社群連線訂單卡片改版（商品名稱獨佔一行、編輯／刪除在右上角、灰字只顯示暱稱、數量純文字且固定用下單數量算、買到幾個改為 ✓ ✗ 與自填按鈕）；不需新 migration。上一版內容：複製帳號補銀行代號（822/012/013）、「傳好了」與選銀行改一般 Flex 按鈕、匯款清單顯示「單價 × 數量 = 小計」、手機後台（底部「社群」改開社群連線訂單、頂部按鈕 4 欄、搜尋鈕方形、文案設定彈窗不橫向溢出）、確認訂單頁文案（標題改場次名稱、副標題簡化、移除黃色提示框）；不需新 migration。上一版內容：連線商品分「一般商品／扭蛋」（確認頁與調整頁勾選、後台篩選／標籤／分類編輯；「我要匯款」直接進連線匯款，不再問連線／預購；migration `202610290005` 已在正式 Supabase 套用並驗證，既有 220 筆訂單皆為 general）＋上一版內容：小調整四項（取消這項淺紅膠囊、匯款完成訊息補「【以上商品】」、確認頁單價框縮字、查詢訂單卡片單價與狀態標籤同一行）＋連線代購 LINE 下單改版全三階段（含階段二：結算模型＝先匯款／事後採買／事後改價，查詢訂單分「未匯款／已匯款」兩組並顯示採買與匯款雙狀態、按鈕【調整訂單】【我要匯款】、匯款補差額、後台付款狀態徽章／待補款／應退款篩選與標記已退款）＋聊天室卡片粉紅膠囊（含預購）＋社群綁定（`/live/bind`、後台「社群綁定」頁）＋LIFF 入口 `/live`＋客人專用獨立版面。正式 Supabase 已套用全部 migration：`202610140001`～`202610190002`、`202610270001`～`202610270005`、`202610280001`～`202610280006`（綁定用合併版）、`202610290001`～`202610290004`（290003＋004 在正式環境合併執行，回填加 `paid_amount = 0` 保護；已驗證）。Vercel Production 的 `NEXT_PUBLIC_LIFF_ID` 為正式那組 `2011439114-0iUOPMzM`（Preview 是測試那組 `2011439114-TRoWuo6K`）。上一版（可一行指令切回，`vercel alias set <網址> pinkkkuin-shop.vercel.app`）：`https://pinkkkuin-shop-au5dg40qc-lilys-projects-2a8e834c.vercel.app`。預購匯款按鈕維持「尚未開放」。待處理：使用者手機測階段二；正式環境測試場次「連線測試」與測試資料需清理；網站 404 頁沒有標頭（route group 搬移副作用，影響小）。部署方式提醒：從 `git archive` 乾淨匯出的資料夾部署，不要用 git worktree、不要從有他人未提交修改的主資料夾部署。
  - **部署注意**：不要從 `git worktree` 資料夾部署，Vercel 會一直卡在 Building（狀態 UNKNOWN），實測三次都卡；要部署「只含已提交內容」的版本時，用 `git archive <commit>` 匯出到沒有 `.git` 的資料夾（後台子模組也要用 `git -C .backend-product-publish -c core.autocrlf=false archive <commit>` 匯出並逐檔比對 hash），複製 `.vercel/project.json` 進去再 `vercel deploy --prod --yes`，約 45 秒完成。主資料夾若有他人未提交的修改（例如 Codex 的手機後台），不要直接從主資料夾部署正式環境。
- **正式資料修正（2026-11-05 匯款拆分，已完成並驗證）**：「我要匯款」改成只列本次連線之前，客人一次匯款可能把上次連線的舊訂單一起帶進同一筆 `community_livestream_remittances.order_ids`。使用者在正式 Supabase SQL Editor 自己貼 SQL 處理（沒有部署、不是程式碼變更）。
  - 結果：9 筆匯款（楊惠茹、Amy 涵、Alyssa、CYX、黃偉哲、廖玟怡 Winnie、Ellen / 靜怡、チｲ、Lian Yu Huei）、33 筆舊訂單從 `order_ids` 移出；匯款 `amount`／`expected_amount_at_submit` 沒動；舊訂單 `paid_amount`／`payment_status` 沒動（方案 A：部分客人上次已私下收款）；舊訂單 `remittance_id` 21 筆改指向它們更早的舊匯款、12 筆清成 null。處理後重跑預覽只剩「總計」0 筆。
  - 「舊訂單」定義：訂單 `session_id` 為 null 且 `created_at` 早於匯款場次 `starts_at`（場次功能 10/28 上線前建立）；或 `session_id` 不為 null 但與匯款場次不同。無法判斷的整筆匯款不動。10/2～10/22 那 18 筆匯款本身沒有 `session_id`，完全沒動。
  - **待使用者手動退款共 NT$2600**：Ellen / 靜怡 1950（匯 8710、本次應付 6760；使用者要先跟她確認是否有意順便付舊商品 1430）、楊惠茹 300、黃偉哲 290（本次那筆商品算出來是 0 元，可能單價還沒填）、廖玟怡 60。
  - 備份表（正式 Supabase `public`，先留著，確認沒問題一陣子後再由使用者決定是否刪除）：`_bak_remit_split_v2_20261105_remittances`（16 筆＝9 筆被處理匯款＋7 筆舊訂單指向的舊匯款，後者只供比對）、`_bak_remit_split_v2_20261105_orders`（67 筆）。另有 v1 備份 `_bak_remit_split_20261105_remittances`（18）／`_orders`（67），是舊判斷（只認場次不同）備的，v1 在正式環境抓不到問題資料、沒用來修正，可直接刪。
  - 腳本在 `supabase/manual-fixes/`（目前仍是未追蹤檔案，沒有 commit）：`v2_01_backup.sql`、`v2_02_preview.sql`（【A】【A2】【B】三段要分開跑）、`v2_03_fix.sql`（`v_expected_remittances`／`v_expected_orders` 預設 -1，要填預覽筆數才會執行）、`v2_04_rollback.sql`（只適合剛修完、客人還沒有新動作時使用）、`v2_03_fix_run_prod.sql`（本次實際貼上的版本，已填 9／33）、`v2_00_staging_test_data*.sql`（選配 Staging 假資料）。`00_*`、`01_*`～`04_*`（沒有 v2 前綴）是 v1 舊版，已作廢，不要在正式環境執行。
  - 後續：使用者手動退款；之後若再出現類似混場次的匯款，改用 v2 腳本重跑 01→02→03（備份表已存在會跳過，要先改名或刪舊備份表才會重新備份）。
- **後台匯款紀錄頁改版（總覽卡片＋客人卡＋商品明細分欄，已部署 Staging，待使用者手動驗證）**：在先前已部署的「打勾不整頁刷新」基礎上（`loadCommunityLivestreamRemittances({ silent: true })`，邏輯不變），這輪整頁改版：
  - 篩選區改成場次＋銀行下拉並排（移除銀行膠囊列）；篩選卡視覺後來又照設計模板重做一次，見下方「篩選卡對齊設計模板」小節，這裡只保留目前最終狀態的描述。
  - 新增總覽卡片：待退款／待補款／未匯款／金額異常（人數＋金額）＋未核對／全部（純文字），點擊在前端篩選客人列表（母體數字＝目前場次/銀行/搜尋篩選後的客人，不受卡片選取影響）；人數/金額全部由後端 `GET /api/backend/community/livestream-remittances` 新增的 `customer.summary` 算好，前端不重算結算邏輯。
  - 客人卡標題改成「人名(IG：xxx)」或「人名(社群：xxx)」，移除綠色暱稱膠囊與「LINE：」前綴；場次／待退款／待補款／金額異常標籤移到標題列（不顯示「未匯款」標籤）。
  - 匯款列移除已核對/未核對文字（只靠 ✓ 按鈕顏色），桌機單行／手機兩行（金額另起一行，✓/垃圾桶固定在第一行右側）。
  - 展開後商品明細改成左（有買到）右（沒買到）兩欄（手機疊成上下兩欄），沒買到的項目標「沒買到」或「訂 N・買 M」並用淺紅底；API 補 `orderedQuantity`/`purchasedQuantity` 支援這個分欄。
  - 後台目前整體沒有深色模式系統（無切換開關、無 `prefers-color-scheme` 覆寫），這次顏色變數只用 `@media (prefers-color-scheme: dark)` 局部覆寫新增的匯款紀錄元件，不影響其他頁面。
  - **總覽卡片依選中場次重算**：選了特定場次時，summary（待退款/待補款/未匯款金額、金額異常/未核對判斷）只算該場次的訂單/匯款，不再混入其他場次；"unassigned" 比對 `session_id` 為 null。客人列表的場次篩選改成「該場次有匯款，或該場次有任何訂單」（原本只看匯款，會漏掉只有訂單還沒匯款的人）。客人卡「未匯款」行同樣只列該場次訂單。沒選場次時算法不變（跟改之前一樣算全部）。前端切換場次本來就會重打 API 並帶 `sessionId`，靜默重新載入沿用目前選的場次，卡片選取不受場次切換影響——這三點都是既有架構已經滿足，沒有額外改動；唯一的前端改動是篩選後 0 人時提示文字換成「OO目前沒有人」（不是籠統的「沒有符合條件」），且不會自動取消卡片選取。
  - **客人卡的匯款列也依選中場次收斂（這輪新增）**：選了場次時，`customer.remittances` 回傳值改成跟 summary 同一份 `scopedRemittances`（已經依 session 篩過），不再混入其他場次的匯款列；沒選場次時維持全部。連帶效果（都是既有前端邏輯自動吃到，沒有額外改動）：客人卡標題的場次標籤只會顯示選中那個場次（標籤來源就是 `customer.remittances` 去重）；只有訂單、該場次還沒匯款的客人，卡片只會出現「未匯款」那一行，不會冒出「目前沒有匯款紀錄」空列（空列文字的顯示條件本來就是 `!remittances.length && !unpaid`，`unpaid` 存在就不會顯示）；排序邏輯用 `remittances[0]` 判斷最新匯款/銀行，本來就有 `remittances.length > 0` 的保護，過濾後變空不會出錯。`summary` 的算法完全沒有動，匯出 Excel 也會自動只匯出目前篩選範圍內的匯款（用的是同一份已載入資料，沒有另外改）。
  - commit：主專案 `7a4c2e5`→`0c3074c`（只改 `route.ts` 一行回傳值＋註解，後台子模組這輪沒有變動，仍是 `c48fe10`）。`npm run build`、`npx eslint` 該檔皆通過；後台子模組沒改，不用重跑語法檢查。
  - 已用 `git archive` 乾淨匯出部署到 Staging：`https://pinkkkuin-shop-88xhkhj5q-lilys-projects-2a8e834c.vercel.app`（已設為 `pinkkkuin-staging.vercel.app`）。**部署時踩到一個雷**：第一次只匯出主專案（`git archive HEAD`）就部署，`.backend-product-publish` 是 git submodule，`git archive` 不會帶出子模組內容，結果 `/backend` 500；補一次 `git -C .backend-product-publish archive HEAD` 匯出子模組內容到同一個資料夾再重新部署才正常。目前這版 `/`、`/backend` 皆 200，`/backend` 內容確認含 `communityRemittanceCustomerTagsHtml` 等既有函式（子模組檔案完整）。
  - **篩選卡對齊設計模板（這輪新增）**：使用者指出手機版篩選卡沒照模板做，照模板（白底卡片＋細邊框圓角、場次/銀行兩個下拉等寬同一行、搜尋列＝輸入框＋放大鏡／✕ 兩顆固定尺寸方形圖示鈕同一行）重做桌機/手機共用的同一份版面（不是只改手機，桌機也是這個樣子——使用者這次的文字需求跟模板本身在「桌機是不是搜尋列獨立一行」這點上有出入，依文字需求為準，保留桌機也是「下拉一行、搜尋列在下面」兩行堆疊，不是模板 demo 那種桌機寬度下拉跟搜尋並排在同一行）。改用全新的專屬 class（`.community-remittances-filter-card`/`-filter-selects`/`-filter-select`/`-search-row`/`-search-btn`），不再沿用 `.backend-member-filter-row`/`-field`/`.btn`——那組 class 在全站多個手機斷點有 `!important` 覆寫，是「搜尋框獨佔一行、下面兩顆各半寬長按鈕」的根因；換掉後桌機/手機自然用同一份版面，不需要額外斷點。兩個下拉統一加自畫 SVG 箭頭（跟既有的 `#freight-company-filter` 自畫箭頭同招），確保原生箭頭顯示一致。顏色沿用既有 `--primary-color`/`--border-color`/`--text-dark` 色票，沒有寫死新顏色（箭頭 SVG data URI 的 `#475569` 是沿用同一個既有自畫箭頭的顏色）。功能完全沒變：下拉 onchange、Enter 搜尋、搜尋/✕ 清除都還是接回原本的 `applyCommunityRemittancesFilters`/`clearCommunityRemittancesFilters`；**確認過現有的「清除」本來就會一併重設搜尋字、場次下拉、銀行下拉、總覽卡片選取（不是只清搜尋字），這次維持原行為不變**。順手清掉因此變成死 CSS 的 `.community-remittances-session-field` 手機斷點覆寫規則。
    - commit：後台子模組 `471b69d`→`cc6d388`（已 push 到 `backend-staging`），主專案 `b233546`（子模組指標）。沒有改主專案程式碼檔案；後台內嵌 JS `node --check` 通過。
    - 已部署 Staging：`https://pinkkkuin-shop-qvvr0ljyt-lilys-projects-2a8e834c.vercel.app`（已設為 `pinkkkuin-staging.vercel.app`），`/`、`/backend` 皆 200，`/backend` 內容確認含新的 `community-remittances-filter-card`/`-filter-select`/`-search-btn` 等新 class。
    - **還沒做**：沒有瀏覽器可以實際點——手機（約 390px）跟桌機寬度實際渲染是否跟模板一致（尤其兩個下拉等寬、搜尋列三個元素同一行不換行）、跟其他篩選（場次/銀行/搜尋/總覽卡片）並用時排版是否正常，都要使用者自己在 Staging 核對後回報。
  - **還沒做（匯款紀錄頁整體，前幾輪遺留）**：沒有瀏覽器可以實際點——六張總覽卡片的人數/金額是否跟畫面列表一致、點卡片篩選/清除、商品明細左右分欄三種情境（全買到/部分買到/還沒採買）、深色模式、選場次後卡片數字與客人列表是否一致（含「未匯款」卡片能不能看到只有訂單沒匯款的人）、同一客人在 A/B 兩個場次各有不同狀態時切換場次匯款列是否正確收斂、標題場次標籤是否跟著變、切換場次後打勾/改欄位/刪除是否仍靜默且場次不跳掉、以及上一輪「打勾不整頁刷新」本身（捲動位置/展開狀態保留），都要等使用者自己在 Staging 用 TEST 資料驗證後回報。確認沒問題前不會更版 Production。
- **後台「社群連線訂單」頁：移除客人回報黃框＋精簡快速篩選只留 5 顆（已部署 Staging，待使用者手動驗證）**：
  - 客人卡上原本訂單 `paymentStatus==='confirming'` 時會多顯示一個黃色「客人回報：銀行／金額／末五碼」框（`remittanceInfo` 變數＋卡片模板引用＋對應 CSS），整個移除，三處都清乾淨，沒留下沒用到的變數/樣式；只動顯示，匯款資料本身跟「匯款紀錄」頁完全沒碰。
  - 快速篩選列原本 8 顆砍成 5 顆：移除付款狀態三顆（未付款/匯款確認中/已付款）與需補款（`needsTopupOnly`）/待退款（`hasRefundDueOnly`）兩顆；保留未購買/已購買/一般商品/扭蛋/無法辨識價格（`unrecognizedOnly`），行為不變。確認過被移除按鈕對應的 `communityLivestreamFilters.paymentStatus`/`needsTopupOnly`/`hasRefundDueOnly` 三個欄位、查詢字串組裝、清除重設，在前端沒有其他地方還在用（只有這 5 顆按鈕在用），已一併清掉；`COMMUNITY_LIVESTREAM_BOOLEAN_FILTER_FIELDS` 只留 `unrecognizedOnly`。
  - **偏離/沒清的地方**：後端 `src/app/api/backend/community/livestream-orders/route.ts` 的 GET 路由仍然保留 `paymentStatus`/`needsTopupOnly`/`hasRefundDueOnly` 這三個 query 參數的處理邏輯（第 55/62/63/104/155/156 行）——這次只動了 `lily-backend.html`，沒有改 API 路由；移除前端按鈕後，這三個參數現在沒有任何呼叫方會送出，變成後端的死程式碼（不會造成任何功能異常，純粹是沒人用到），要不要連同後端一起清掉，請使用者確認。另外，頁面頂端既有的「待補款 N 位・合計」「應退款 N 位・合計」統計列（`community-livestream-settlement-stats`）是另一個獨立顯示功能，沒有被要求移除，這次沒有動它。
  - commit：主專案 `4fab166`（子模組指標），後台子模組 `c48fe10`→`471b69d`（已 push 到 `backend-staging`）。沒有改主專案程式碼檔案，不需要跑 `npm run build`；後台內嵌 JS `node --check` 通過。
  - 已用 `git archive` 乾淨匯出部署到 Staging（主專案 + 子模組都各自匯出）：`https://pinkkkuin-shop-rmvlhjteb-lilys-projects-2a8e834c.vercel.app`（已設為 `pinkkkuin-staging.vercel.app`），`/`、`/backend` 皆 200；已用文字比對確認頁面上黃框字串與「匯款確認中」等被移除按鈕文字都不存在、保留的 5 顆按鈕文字仍存在。
  - **還沒做**：沒有瀏覽器可以實際點——快速篩選列在桌機/手機版面是否正常換行不破版、剩下 5 顆的點擊/取消/跟其他篩選（場次/銀行/搜尋）並用是否正常、黃框移除後卡片版面有沒有留下空隙或間距跑掉，都要使用者自己在 Staging 用 TEST 資料驗證後回報。確認沒問題前不會更版 Production。
- Backend source commit: `491306a`, pushed to `backend-staging` and referenced by `official-next`.
- Community frontend feature commit: `df2f453` (single outer card for the whole order-content area; payment submission moved from an always-visible form into a "我要匯款" modal with a selected-items breakdown).
- Community frontend: `https://pinkkkuin-community-orders.vercel.app` → `dpl_1iinyss7Uy4ndqjCmNmGfXDMfNVV`.
- **"Production is untouched" is no longer accurate** (discovered during a past tesseract.js Production incident, since resolved by removing the OCR feature entirely — see `07521c6`'s history for detail if needed). Production (`https://pinkkkuin-shop.vercel.app`, same Vercel project as Staging) has its own active, independent deploy history completely separate from anything in this file's prior rounds — `vercel ls --prod` showed deploys as recent as 1 and 12 minutes before this incident was reported, by the account owner directly, continuing a cadence of roughly one deploy every 1-2 hours going back weeks. None of that deploy activity, nor whatever triggers it, is something this file has ever tracked. The rule going forward is unchanged in spirit — never deploy, migrate, or write to Production without explicit authorization — but the assumption that Production simply doesn't move is false; always check `vercel ls --prod`/`vercel alias ls` rather than assuming.

## LINE 圖片下單 + 社群連線訂單（連線代購 LINE 下單改版 第一、二、三階段，2026-10-28）

**這輪把自動辨識整個拿掉，改成「客人自己在網頁上填數量與單價」的新流程，並新增「連線場次」時間範圍概念。** 舊版（客人傳照片 → `recognizeProductPhoto`/`recognizePriceFromPhoto` 用 Anthropic 視覺辨識＋tesseract.js OCR 猜商品名稱與價格、數量永遠是 1）已完全移除——`src/lib/line/vision.ts`、`src/lib/line/price-ocr.ts` 兩個檔案整個刪除，`tesseract.js`/`sharp` 也從 `package.json` 移除，`next.config.ts` 的 `serverExternalPackages`/`outputFileTracingIncludes` 裡所有 tesseract 相關設定一併拿掉。（這個 OCR 機制先前在 Production 造成過一次真正當機——tesseract.js worker 在 Vercel 上 exit 129、整個 webhook process 直接掛掉；修好過一次 `serverExternalPackages`+`workerPath` 的根因，但這輪評估後決定連同整個辨識機制一起拿掉，不只是修 bug，詳細事故經過已隨本節一起清掉，需要可查 commit history。）

### 整體流程（功能一～四，全部改寫）

1. **連線場次**（新概念，`community_livestream_sessions` 表）：時間範圍 `starts_at`/`ends_at`，`exclude using gist (tstzrange(...) with &&)` 確保同一時間只有一個場次進行中。所有客人下單都綁在「目前進行中的場次」上，沒有進行中場次就不能下單。
2. 客人按「我要下單」（`order` 關鍵字組，觸發詞設定不變）→ `getCurrentSession()` 查無進行中場次就回 `order_no_session`；有的話設定 `community_line_bot_states.order_mode='ordering'`、綁定 `order_session_id`、`order_last_activity_at=now()`，回歡迎文字（`order_welcome`，沿用舊 key 只改文案）+ Quick Reply「傳好了」按鈕。
3. 客人傳照片：**不再做任何辨識**，直接存成 `order_status='staged'`、`product_name`/`unit_price` 皆為 null。每一輪第一張照片用 PostgREST 的 `update().eq("order_burst_replied", false).select()`（單一 `UPDATE...WHERE...RETURNING` 陳述式，Postgres 自動序列化同列並行寫入）原子搶權回覆一次 `order_photo_first`，同一輪後續照片完全靜默——這個原子搶權邏輯已用 6 個真正同時打進來的 webhook 請求驗證過，確認剛好只有 1 個會回覆。
4. 客人按「傳好了」：查目前 `staged` 張數，0 張回 `photo_confirm_empty`（沿用舊 key 改文案）；有張數就用 `createLivestreamMagicLink(lineUserId, "order-confirm")`（仿 `preorder-magic-link.ts` 的 HMAC 簽章模式，`purpose` 欄位區分用途，TTL 60 分鐘）產生連結，回一則 Flex 卡片（`order_photo_confirm_card`）帶「確認數量」按鈕連到 `/live/confirm?token=...`，同時重置 `order_burst_replied=false`（`order_mode` 不清，客人可能還會繼續傳）。
5. **`/live/confirm` 網頁**（`src/app/live/confirm/page.tsx` 伺服器端驗證 token + 查 staged 列 + signed URL，`src/components/live-confirm-form.tsx` 純 client component 處理互動）：列出每張照片、數量 ±（1-99）、單價輸入框（必填正整數，空值紅框）、移除連結；全部用本地 React state，調數量/填單價/移除都不打網路請求，不會整頁重載、不會丟失焦點。底部固定列顯示「共 N 種・M 件」+ 總金額，單價沒填完「送出訂單」會 disabled。送出呼叫 `POST /api/live/confirm/submit`，成功後**原地切換成完成畫面**（不導頁、不發 LINE push）。
6. **送出訂單 API**（`src/app/api/live/confirm/submit/route.ts`）：重新驗證 token、重新呼叫 `getCurrentSession()`（不信任 token/前端帶的場次，當下重查）——查無進行中場次回 400 `session_not_active`，前端顯示「這場連線已經結束，沒辦法再送出訂單了」。呼叫 RPC `submit_livestream_order(line_user_id, session_id, items, remove_ids)`：商品編號改成**送出當下**才用既有的 `increment_livestream_product_number` RPC 配號（不再是收到照片時），命名規則不變（`{LINE顯示名稱}-商品{N}`）；已經是 `submitted` 的列會被直接跳過不重複處理——**已用真正平行的兩個送出請求測試過冪等性**：同一批照片同時送出兩次，只有一次真的建立訂單，商品編號也不重複。

### 閒置逾時 / 場次結束（惰性檢查，不用排程、不用 push）

全專案規則「不主動推播」延伸出的設計：沒有任何 cron/scheduler，所有逾時都是**客人下一次互動時才檢查**。`resolveOrderingGate()`（`livestream-orders.ts`）在 `handleTextMessage`/`handleImageMessage` 最前面呼叫：

- **場次已結束**（`order_session_id` 指向的場次 `ends_at` 已過）：刪除該客人全部 `staged` 列（含 Storage 檔案，`deletePrivateFiles`），清空 `order_mode`/`order_session_id`/`order_burst_replied`，回 `order_session_ended`（帶清除張數）。
- **閒置超過 10 分鐘**（`order_last_activity_at`）：只清 `order_mode`，**`staged` 照片不清、`order_session_id` 不清**，回 `order_idle_closed`（帶保留張數）。因為只清 `order_mode`，客人之後按「傳好了」仍可用保留的照片正常開確認頁；閒置關閉後傳的新照片會被正確忽略（已驗證：`order_mode` 不是 `ordering` 時 `handleImageMessage` 直接略過，不存）。
- 兩種情況命中時，當次事件本身即使剛好符合其他關鍵字也**不會**接著處理，客人要再送一次。
- **這兩個惰性檢查只套用在文字/圖片訊息，不套用在 `handlePostback`**——這是這輪自行判斷的設計取捨，不是逐字規格，需要使用者核對是否符合預期。
- 以上行為（場次結束清除、閒置保留、閒置後新照片忽略、閒置後傳好了仍可用）都已用竄改 `order_last_activity_at`/`ends_at` 到過去的方式模擬並實測通過，不是只看程式碼推論。

### 我要匯款——維持第一階段的「只加過濾條件」狀態

`handleRemittanceTrigger` 這輪**沒有動**，只在第一階段補過 `order_status='submitted'` 過濾（排除 `staged` 暫存照片）。整個匯款流程改版是第三階段的範圍，還沒開始。

### 查詢訂單／取消訂單——第二階段整個重寫，兩個關鍵字現在共用同一個網頁

舊版（LINE 聊天室內純文字清單 + 取消訂單輪播卡片，各自獨立、都不篩選場次、超過 40 筆會被 `chunk`+`slice` 靜默截斷）整個拿掉，改成跟第一階段「傳好了」同一套模式：**`order_query`/`cancel` 兩個關鍵字組現在都呼叫同一個 `handleOrderManageTrigger`**（`src/lib/line/livestream-orders.ts`），查「目前這一波連線」（`getCurrentOrMostRecentSession`，沒有場次時退回顯示全部）的 `submitted` 訂單筆數——0 筆回 `order_query_empty`，有筆數就用 `createLivestreamMagicLink(userId, "order-edit")` 產生連結，回一張 Flex 卡片（`order_manage_card`）+「查看訂單」按鈕連到 `/live/orders?token=...`。舊的 `handleCancelTrigger`/`handleCancelOrder`/`buildCancelItemBlock`（輪播+postback 取消）、postback `action=cancel_order` 的 dispatch 都已整個刪除——`handlePostback` 目前沒有任何已知 action，所以直接拿掉了這支函式本身，`handleLineEvent` 的 postback 分支改成純 no-op 註解。

**新網頁 `/live/orders`**（`src/app/live/orders/page.tsx` 伺服器端驗 token + 查資料，`src/components/live-orders-view.tsx` 純 client component）：列出這一波連線的全部訂單，每項顯示採買/付款狀態小標籤、單價、（已採買的話）買到幾個；頁首顯示「尚未匯款金額」合計（`purchased_quantity is not null AND remittance_id is null` 的項目，用**實際買到的數量**×單價加總，還沒採買的項目不計入）。**已採買（`purchased_quantity` 有值）或已匯款（`remittance_id` 有值）的項目鎖定、不可修改/取消**，其餘項目可以調數量（1-99）或按「取消這項」（本地暫存，按「儲存修改」才送出）。送出呼叫 `POST /api/live/orders/update`（`{token, items:[{id,quantity}], cancelIds:[...]}`），**每一筆各自用 guarded update 當成單一 `UPDATE...WHERE...RETURNING`**（`id + line_user_id + order_status='submitted' + purchased_quantity is null + remittance_id is null`）——不需要額外的 RPC，因為每筆修改互相獨立，鎖定條件本身就在資料庫層面保證了原子性跟「已採買/已匯款不可改」的規則；回應帶每筆的成功/失敗，前端對失敗的項目（送出當下才被後台標記採買）明確提示並復原畫面，不是靜默失敗。**取消訂單改成軟取消**（`order_status='cancelled'`，不是刪除資料列——這是第一階段 migration 2 就幫 `cancelled` 這個值留的用途），後台/會員列表的查詢預設排除 `cancelled`，等於客人自助取消的東西從所有清單消失，但資料庫裡還留著紀錄。已用真正的鎖定測試驗證過：對已採買的項目直接呼叫 API 修改/取消，兩者都正確回 `success:false`，資料庫完全沒被改動。

**連帶發現並一併修正的既有問題**（跟 LINE 聊天室的查詢/取消訂單是不同入口，但共用同一套鎖定/過濾邏輯，原本沒人告知這些路徑存在，是這輪探索 codebase 時才發現的）：
- `src/app/api/member/livestream-orders/route.ts`（會員中心「連線下單紀錄」頁面讀取用）原本沒有 `order_status` 過濾，會把 `staged`/`cancelled` 都顯示出來；`unitPrice`/`totalPrice` 也還在讀舊的 `unit_price`——都已修正成跟後台 GET 路由同一套「`customer_unit_price` 優先、退回 `unit_price`」算法，並補上 `order_status='submitted'` 過濾。
- `src/app/api/member/livestream-orders/[id]/route.ts`（會員自助取消，`MemberLivestreamOrders` 元件的「取消這項」按鈕）原本用舊的 `purchase_status`/`payment_status` 二元判斷+硬刪除；已改成跟 `/api/live/orders/update` 同一套鎖定規則（`purchased_quantity`/`remittance_id`）+ 軟取消，兩個已刪除的 reply-template key（`cancel_blocked_bought`/`cancel_blocked_paying`）被這支路由引用造成編譯錯誤，已改成直接寫死中文錯誤訊息（符合既有慣例：邊界/錯誤文案不開放後台編輯）。
- `src/app/api/backend/community/livestream-customer-summary/route.ts`（後台「依客人統計」的「訂單總額」）原本也只讀舊的 `unit_price`、沒有 `order_status` 過濾；已修正成同樣的有效單價算法 + 排除 `staged`/`cancelled`。

### 後台「社群連線訂單」：買到幾個取代已購買打勾 + 單價改用客人填的（管理員仍可覆蓋）

- GET 列表路由新增回傳 `customerUnitPrice`/`purchasedQuantity`/`remittanceId`；`unitPrice` 回應值改成 `customer_unit_price ?? unit_price`（優先用客人自己填的，退回舊欄位只是為了第一階段以前的舊資料）。
- PATCH 路由：`unitPrice` 的寫入目標從 `unit_price` 改成 `customer_unit_price`——**往後只有這一個欄位是有效單價**，管理員改單價一律覆蓋到這裡（已跟使用者確認：單價維持可編輯，不是唯讀）。新增 `purchasedQuantity`（`null` 或 `≥0` 整數，沒有特別跟 `quantity` 比上限——買到比訂的多理論上可能發生，後端不擋），寫入的同時自動把 `purchase_status` 設成 `null→not_bought`/`其餘→bought`，維持既有讀 `purchase_status` 的程式碼（會員自助取消、匯款流程）不用改。
- `lily-backend.html`：原本卡片右上角的「標記已購買」打勾圖示按鈕拿掉，改成一個「買到」數量輸入框（摘要行+展開表單各一個，空值代表未採買，跟數量/單價同一套雙處同步+批次編輯暫存手法）。總價公式統一改成 `(買到幾個 ?? 訂購數量) × 單價`——還沒採買時顯示訂購總價，填了買到幾個後自然切換成實際總價。**移除**原本的「購買」批次下拉+套用按鈕（每筆訂購數量不同，批次套用同一個數字沒有意義），匯款狀態的批次下拉維持不動。展開表單的 2x2 grid 新增「買到幾個」欄位（原本 3 欄改 2x2，4 欄在窄螢幕容易擠爆）。
- 已用 playwright 實測：在摘要列直接填「買到 2 個」，總價即時變成 `單價×2`、購買狀態小圓點自動變「已購買」，資料庫確認真的寫進 `purchased_quantity`/`purchase_status`；展開表單視覺截圖確認排版正常（第一輪截圖曾發現「買到」輸入框因為 placeholder 文字「未採買」太長被裁切、視覺上像超出卡片邊框，已改成單字 placeholder「—」+ 稍微加寬輸入框修正，重新截圖確認正常）。

### 後台「連線場次」新頁籤 + 「社群連線訂單」加場次篩選

- 新頁籤（社群管理底下，`community-livestream-sessions`）：列表顯示名稱/時間（Asia/Taipei 格式，如「10/27 18:16 → 10/28 07:00」，純前端用 UTC getter 直接做 +8 小時偏移運算，不依賴瀏覽器時區設定）/狀態膠囊（進行中/未開始/已結束）/客人數・商品數。新增/編輯會先查重疊（`starts_at < 對方.ends_at and ends_at > 對方.starts_at`），擋下時回可讀中文訊息「和「{對方名稱}」的時間重疊了，同一時間只能有一個場次。」，不是丟資料庫 exclusion constraint 的原始錯誤。有訂單的場次不能刪除（409「這個場次已經有訂單，不能刪除。」）。API：`src/app/api/backend/community/livestream-sessions/route.ts`（GET 列表+統計、POST 新增）、`.../[id]/route.ts`（PATCH、DELETE）。
- 「社群連線訂單」頁籤篩選列加場次下拉選單（`community-livestream-session-filter`）：選項為「目前連線（自動判斷）」/各場次/「未分場次（舊資料）」。不選時後端用 `getCurrentOrMostRecentSession()` 當預設值。**已驗證「未分場次（舊資料）」選項能正確顯示 migration 前就存在、`session_id is null` 的真實舊訂單**，數字/金額/狀態都正常，向下相容沒有破壞。

### 已套用到 Staging 的 5 個 migration

`supabase/migrations/202610270001~0005`：新表 `community_livestream_sessions`；`community_livestream_orders` 加 `session_id`/`order_status`（`staged`/`submitted`/`cancelled`）/`customer_unit_price`/`purchased_quantity`/`remittance_id`/`submitted_at`；`community_line_bot_states` 加 `order_mode`/`order_session_id`/`order_last_activity_at`/`order_burst_replied` + 第三階段要用的 `remit_*` 系列欄位（這輪順便一次建好，還沒開始寫入）；`community_livestream_remittances` 加 `session_id`/`kind`；新 RPC `submit_livestream_order`。使用者已於本輪套用到 Staging 並確認（之後程式碼才動工）。

### 已知的設計假設（這輪自行判斷，需要使用者核對）

**第一階段：**
1. 閒置／場次結束的惰性判斷只套用在文字/圖片訊息，不套用在 postback（第二階段已把唯一的 postback action 拿掉，這點現在已經沒有實際影響，純歷史記錄）。
2. 命中「閒置關閉」或「場次結束」提示時，當次事件本身即使剛好符合其他關鍵字，也不會在同一輪接著處理，客人要再送一次。
3. 確認頁「移除」照片一律直接刪除該筆暫存列與 Storage 檔案，不是標記 `cancelled`（`cancelled` 狀態第二階段已經實際用上，見下方「查詢訂單／取消訂單」小節——這點當初的假設成立）。
4. `order_welcome`／`photo_confirm_empty` 沿用既有 reply-template key、只更新預設文案，不是另開新 key。

**第二階段（部分已被第三階段修正，見下方標註）：**
5. 「查詢訂單」「取消訂單」兩個 LINE 關鍵字都改成打開同一個新網頁 `/live/orders`，不再各自維護一套聊天室內清單/輪播（已跟使用者確認）。
6. ~~後台單價欄位維持可編輯，管理員仍可覆蓋客人填的金額，寫入目標是 `customer_unit_price`~~ **第三階段修正**：管理員改單價的寫入目標改回新欄位 `seller_unit_price`，不再跟客人自己填的 `customer_unit_price` 共用——理由見下方第三階段小節。
7. 「買到幾個」~~不特別跟 `quantity` 比上限~~ **第三階段修正**：改成限制在 0～訂購數量之間（使用者這輪明確要求，避免缺貨數出現負數）。
8. ~~「未匯款金額」定義：只算已採買但還沒匯款的項目，用實際買到的數量×單價~~ **第三階段修正**：定義沿用「已採買（含買到 0 個）但還沒匯款」為基礎，但現在**排除缺貨（`purchased_quantity=0`）**的項目（跟第三階段匯款清單同一套規則），其餘不變。

**第三階段（審查後已修正，見下方「第三階段審查修正」小節）：**
9. 「確認金額」這步驟實際做成一顆明確的「我已經完成轉帳」postback 按鈕，不是選完銀行就直接跳去問末五碼——這點審查後**維持**，只是流程拉長成獨立一步（見下方審查修正）。
10. 「缺貨」的判斷嚴格等於 `purchased_quantity === 0`（賣家明確填過 0，不是「還沒填」的 `null`）——`null` 一律當成「還沒採買」，用訂購數量估算金額納入清單，不是當成缺貨排除。（維持不變）
11. ~~`community_livestream_remittances.session_id` 這次「連線」匯款一律留 `null`~~ **審查後否決並修正**：改填「這批訂單所屬的場次」，見下方審查修正小節。
12. ~~匯款送出時對 `remit_order_ids` 快照做 guarded update，不是包一個新 RPC 做成單一交易~~ **審查後否決並修正**：改成單一交易 RPC，見下方審查修正小節。

### 已知限制：Staging 資料庫殘留的少量測試資料

三輪驗證測試在 Staging 用 `Utest` 開頭的假 `line_user_id` 測試，`service_role` 對 `community_line_bot_states` 表**沒有 DELETE 權限**（`GRANT DELETE ON public.community_line_bot_states TO service_role` 從未被授予，推測是刻意只開放 select/insert/update），導致測試用的 bot 狀態列（累計 16 筆）、以及被外鍵卡住連帶刪不掉的 2 筆測試場次沒辦法透過 API 清乾淨（`community_livestream_orders`/`community_livestream_remittances` 跟 Storage 裡的測試照片每輪都已經確認清乾淨，零殘留）。這些殘留都是 `Utest` 開頭、不會出現在任何客人看得到的地方，也不影響任何現有功能，但如果要徹底清乾淨，需要使用者自己在 Supabase SQL Editor 跑：

```sql
delete from public.community_line_bot_states where line_user_id like 'Utest%';
delete from public.community_livestream_sessions where name like 'Utest%';
```

### 第三階段：匯款流程全面改版 + 兩個補強（2026-10-28）

**新增 migration**（`202610280001`，使用者已套用到 Staging 與正式環境）：`community_livestream_orders` 加 `seller_unit_price numeric(12,2)` 欄位，並加一條 CHECK constraint `purchased_quantity is null or purchased_quantity <= quantity`。

**補強 1：買到幾個上限 0～訂購數量。** PATCH 路由的驗證交給上面的 DB constraint 擋（違反時錯誤碼 `23514`），route 捕捉到之後查一次實際 `quantity` 組出帶數字的友善訊息（「買到的數量不能超過訂購數量（N）。」）；後台 `lily-backend.html` 的「買到」輸入框加 `max` 屬性 + JS clamp（`patchCommunityLivestreamPurchasedQuantity`/`stageCommunityLivestreamFieldChange` 兩處），超過時 toast 提示「已經自動調整為訂購數量 N」。已用 API 直接測試（填 999 被擋、資料庫沒被改動）+ playwright 截圖測試（前端填 999 自動變成訂購數量）雙重確認。

**關鍵設計決定：新增「賣家單價」欄位，`seller_unit_price`。** 第二階段原本讓管理員改單價直接寫回 `customer_unit_price`（跟客人自己填的共用一個欄位）。但這輪「匯款金額用『賣家單價 ?? 客人單價』」的需求，代表兩種價格必須分開保存——賣家一旦改價，客人原始輸入不能被蓋掉。因此新增 `seller_unit_price`，管理員端的 PATCH 改寫這個新欄位，`customer_unit_price` 之後只在客人送出訂單當下寫入。**全專案統一改用 `effectiveLivestreamUnitPrice(seller, customer, legacy)` = `seller_unit_price ?? customer_unit_price ?? unit_price`** 這個公式（新增共用檔案 `src/lib/line/livestream-pricing.ts`，同時也有 `effectiveLivestreamQuantity`），取代第二階段各檔案各自複製貼上的算法——這 7 個地方全部改用同一套公式：後台訂單列表 GET、後台 PATCH（寫入端）、依客人統計、會員中心連線下單紀錄、客人 `/live/orders`、後台匯款紀錄 GET、匯款流程本身（`handleRemitStartLive`）。

**補強 2：「連線」匯款清單規則重新定義。** `src/lib/line/livestream-orders.ts::handleRemitStartLive` 查這個客人 `order_status='submitted' AND remittance_id is null` 的全部連線訂單，**不限場次、不管連線有沒有結束**（「隨時開放匯款」）：
- `purchased_quantity is null`（還沒採買）→ 納入清單，數量用**訂購數量**，標記「還沒採買，用訂購數量估算」。
- `purchased_quantity > 0`（買到一部分或全部）→ 納入清單，數量用**買到的數量**。
- `purchased_quantity = 0`（缺貨，賣家已確認買不到）→ **不納入清單**，只計入「另有 N 樣缺貨，不用匯款」的提示筆數。
- 單價用 `seller_unit_price ?? customer_unit_price ?? unit_price`。
- 全部排除後若清單是空的：還有缺貨筆數就回「都缺貨，不用匯款」（`remittance_all_shortage`），否則回一般的「沒有待匯款訂單」（`remittance_empty`）。
- **只能整批一起匯款，沒有單筆挑選**——查到的全部 id 直接存進 `remit_order_ids` 快照。

**匯款流程全面改版：文字固定格式回報整個拿掉，改成按鈕/Quick Reply 引導。** 新狀態機用 `community_line_bot_states` 的 `remit_step`/`remit_kind`（`live`/`preorder`）/`remit_bank`/`remit_expected_amount`/`remit_order_ids`（第一階段就建好欄位、這輪第一次真的讀寫，取代舊的 `awaiting_remittance_last5`/`remittance_order_ids`，這兩個舊欄位已經整個不讀不寫但不刪，留著不影響）：
1. 「我要匯款」→ 回一張「連線」「預購」兩顆 postback 按鈕的 Flex 卡片（不再是直接列清單）。
2. 「預購」→ 回「尚未開放」文字，不異動任何狀態（**已跟使用者確認這輪只做「連線」**，預購的資料來源——網站 `orders` 表 × `member_line_accounts` 綁定——還沒設計）。
3. 「連線」→ `handleRemitStartLive`（見上方補強 2），有內容就算好系統金額存進 `remit_expected_amount`、`remit_step='select_bank'`，回商品清單 + 缺貨提示 + 銀行 Quick Reply（只列有填帳號的銀行，`action=remit_bank&bank=<key>`）。
4. 選銀行（postback，只有 `remit_step==='select_bank'` 時生效）→ 回收款帳號複製按鈕（只顯示選中那家）+「我已經完成轉帳」postback 按鈕，`remit_step` 進到 `confirm_transfer`。**這一步不再顯示金額**，金額確認是獨立的下一步。
5. 「我已經完成轉帳」（postback，只有 `confirm_transfer` 時生效，`handleRemitTransferConfirm`）→ `remit_step` 進到 `confirm_amount`，回「應匯金額 NT$X，你匯的金額是這個嗎？」+「金額正確」/「我匯的不一樣」兩顆按鈕。
6. 「金額正確」（postback，只有 `confirm_amount` 時生效）→ `remit_step` 進到 `await_last5`，`remit_expected_amount` 維持系統算的值。
7. 「我匯的不一樣」（postback，只有 `confirm_amount` 時生效）→ `remit_step` 進到 `await_custom_amount`，回文字請客人輸入實際匯款金額。
8. 自訂金額（純文字訊息，`await_custom_amount` 時觸發，`handleRemitCustomAmountSubmission`）：只收正整數（`/^\d+$/` 且 `>0`，0/負數/小數/文字都會被擋、留在原步驟請客人重新輸入）；驗證通過覆蓋 `remit_expected_amount` 成客人輸入的值、`remit_step` 進到 `await_last5`。
9. 末五碼（純文字訊息，`await_last5` 時觸發，`handleRemitLast5Submission`）：不是 5 碼數字就回格式錯誤、留在這一步重試；驗證通過才呼叫 RPC `submit_livestream_remittance`（見下方「審查修正」）真的寫入，`p_reported_amount` 用當下 `remit_expected_amount`（可能是系統算的，也可能是客人改過的）。成功清空 `remit_*` 狀態、回 Flex 完成卡片；RPC 回傳 `already_remitted` 時回覆「這批商品已經申報過匯款了，請按「查詢訂單」查看。」。
10. `remittance_cancel`（預設「取消匯款」）在 `remit_step` 不是 `null` 的任何一步都能直接清空狀態逃生；已知指令（`order`/`remittance`/`cancel`/`order_query`/`photo_confirm`）在 `await_last5`/`await_custom_amount` 兩個文字輸入步驟一樣能自動逃生改走別的分派，在 `select_bank`/`confirm_transfer`/`confirm_amount` 這三個按鈕導向的步驟也能逃生，其餘文字直接忽略不回覆。
11. **postback 處理重新引入**：第二階段把取消訂單改成網頁操作後，`handlePostback` 整支函式被刪掉了；這輪匯款改用按鈕，重新加回 `handlePostback`，目前分派 `remit_start`/`remit_bank`/`remit_confirm`/`remit_amount_correct`/`remit_amount_different` 五種 action。

**連帶修正的既有 bug（這輪第一次讓 `remittance_id` 真的被寫入才發現）：**
- `community_livestream_orders.remittance_id` 有外鍵指向 `community_livestream_remittances`（預設 `NO ACTION`，不是 `ON DELETE SET NULL`）——後台「匯款紀錄」頁籤的 **DELETE** 路由原本直接刪除紀錄本身，只要有訂單真的連到那筆紀錄就會因為外鍵限制失敗。已修正：刪除前先把關聯訂單的 `remittance_id` 清回 `null`、`payment_status` 退回 `unpaid`。已用真實資料測試過（刪除前確認會失敗的情境模式、刪除後確認關聯訂單正確解鎖）。
- 後台手動新增匯款紀錄（**POST**）原本只改 `payment_status`，沒有寫 `remittance_id`——這輪補上，跟 LINE 自動流程的寫入方式一致；查詢條件也補上 `order_status='submitted'`/`remittance_id is null`。
- 後台匯款紀錄 **GET** 路由原本沒有 `order_status='submitted'` 過濾（`staged`/`cancelled` 會混進去）、單價/數量也還在用舊欄位——都已修正成跟其他地方一致的公式。
- 已刪除確認無用的死碼：舊版文字格式解析（`parseRemittanceReport`/`extractReportFieldValue`/`RemittanceReport` type/`handleRemittanceLast5Submission` 的舊版本）、`normalizeLivestreamBankName`（銀行名稱自由文字正規化，新流程改用固定 Quick Reply 選銀行，不再需要）。

### 第三階段審查修正（2026-10-28，使用者審過第一版後要求的 3 項必改）

審查後指出第一版有三個問題：(1) 金額永遠用系統算的快照存成 `amount`，後台的「金額不符」標示永遠不會觸發，等於失效；(2) 送出匯款是 insert 匯款紀錄 + guarded update 兩個分開的陳述式，不是單一交易，LINE webhook 重送或客人連點可能產生兩筆匯款紀錄；(3) `session_id` 一律留 `null`，後台沒辦法依場次篩選匯款紀錄。三項都已修正：

**新 migration `202610280002`**（已套用到 Staging 與正式環境）：
- `community_livestream_remittances` 新增 `expected_amount_at_submit numeric(12,2)`——送出匯款當下系統即時重算出來的應收金額，純供參考對照，跟客人實際回報的 `amount` 分開存。
- 新 RPC `submit_livestream_remittance(p_line_user_id, p_nickname, p_order_ids, p_bank_name, p_account_last5, p_reported_amount)`（`security definer`，只開放 `service_role`）：在同一個交易裡，先用子查詢 `SELECT 1 ... FOR UPDATE` 鎖定「這批 id 裡現在仍然符合資格（`order_status='submitted' AND remittance_id is null` 且屬於這個客人）」的訂單列，外層再 `count(*)` 比對是否等於請求筆數——不相等就 `raise exception 'already_remitted'`，整批拒絕；通過才即時重算 `expected_amount_at_submit`、取涵蓋訂單所屬場次中 `starts_at` 最晚的一場當 `session_id`、insert 匯款紀錄、更新訂單 `remittance_id`/`payment_status='confirming'`，全部在同一個交易裡完成。
- **這支 RPC 的第一版有一個語法 bug**：`SELECT count(*) ... FOR UPDATE` 在 Postgres 裡不合法（`FOR UPDATE` 不能跟聚合函式放在同一個 SELECT，會丟 `0A000` 語法錯誤），導致第一次套用後**所有匯款送出都會失敗**——這是本機用簽章 webhook 實際跑過一輪才抓到的，光看 SQL 文字看不出來。已修正成子查詢先鎖定、外層再數筆數的寫法，鎖定/防重複的保證不變，使用者已重新套用修正版到兩個環境並經過完整測試確認正常。

**Fix 1（金額可回報）：** 詳見上方「匯款流程全面改版」第 4～9 點——選銀行後不再直接顯示金額，改成「我已經完成轉帳」→「應匯金額 NT$X，你匯的金額是這個嗎？」+「金額正確」/「我匯的不一樣」→（選不一樣）輸入實際金額（只收正整數）→末五碼。`remittances.amount` 存客人最終確認/回報的金額，`expected_amount_at_submit` 存送出當下系統即時重算的參考金額；後台「匯款紀錄」頁籤的金額不符比對（`mismatch`）**維持用即時重算**（`GET` 路由當下的 `systemCalculatedTotal`，賣家事後改價格/採買結果都會反映），不是讀 `expected_amount_at_submit`。已用測試證明：客人選「我匯的不一樣」輸入 150（系統算的是 120）後，後台該筆 `amount=150`、`systemCalculatedTotal=120`、`mismatch=true`，Flex 截圖確認 UI 上有 ⚠ 標示。

**Fix 2（單一交易防重複）：** 已用兩種方式證明同一批 `order_ids`重複送出只會產生一筆匯款紀錄——(a) 同一個末五碼文字訊息連續呼叫兩次（模擬 webhook 重送）；(b) 同一批 10 個完全並行的 fetch 請求同時打進 webhook（模擬極端連點），兩種情境 `community_livestream_remittances` 最後都只有 1 筆，其餘呼叫都收到 `already_remitted` 被擋下、不影響已經成功的那一筆。

**Fix 3（匯款紀錄記場次）：** `submit_livestream_remittance` RPC 寫入 `session_id`（橫跨多場時取 `starts_at` 最晚的一場，訂單都沒有場次歸屬時是 `null`）；後台手動新增匯款紀錄（POST 路由）比照同一套邏輯自行計算 `session_id`/`expected_amount_at_submit`（沒有共用 RPC，因為 POST 路由的資格檢查條件跟 RPC 不完全一樣，見下方「已知設計取捨」）。後台 `GET /api/backend/community/livestream-remittances` 新增 `sessionId` query 參數（空字串＝不篩選、`unassigned`＝沒有場次歸屬、其餘當作場次 id），回應也多帶每筆 `sessionId`/`expectedAmountAtSubmit`；`lily-backend.html` 「匯款紀錄」頁籤新增場次篩選下拉選單（跟「社群連線訂單」頁籤共用同一支場次列表 API，但預設是「全部場次」不是自動判斷目前連線——匯款本身隨時開放、不限場次），每筆匯款紀錄也顯示場次標籤。已用三種情境證明篩選正確：篩「橫跨兩場、取最晚那場」的場次 id → 顯示；篩另一場（較早那場）→ 不顯示（因為 RPC 取的是最晚那場）；篩「未分場次」→ 只顯示訂單完全沒有場次歸屬的那筆。

**已知設計取捨：** 後台手動新增匯款紀錄（POST）這次**沒有**改成呼叫 `submit_livestream_remittance` RPC，維持自己的 insert+update——RPC 的資格條件是 `order_status='submitted' AND remittance_id is null`（給 LINE 自助流程用），但 POST 路由多檢查一條 `payment_status='unpaid'`（容許管理員事後手動把某筆訂單標成 `paid`，例如客人現場付現，即使 `remittance_id` 還是 `null`）——這條防呆如果換成呼叫共用 RPC 會遺失，因此選擇讓 POST 路由自己算 `session_id`/`expected_amount_at_submit`（邏輯跟 RPC 一致，只是沒有共用程式碼）。這個路徑原本就只有後台管理員會點，不像 LINE webhook 會被重送，重複送出的風險本來就低很多，沒有這支 RPC 的原子鎖定保護。

**已用本機模擬 webhook 完整測試過**：連線匯款全流程（4 種訂單狀態混合：未採買、部分採買、缺貨、未採買，驗證金額/清單/缺貨提示都正確）、預購按鈕回尚未開放、完全沒有訂單時觸發不開始流程、全部缺貨時回對應文案、取消匯款在 `select_bank` 步驟正確逃生且不影響非流程中的誤觸發、API 層直接驗證鎖定項目無法修改/取消（沿用第二階段的 guarded update 機制）、後台刪除匯款紀錄正確解鎖關聯訂單、後台手動新增正確連結 `remittance_id`/`session_id`/`expected_amount_at_submit`、自訂金額輸入的 6 種不合法格式（0/負數/小數/文字/空字串/純空白）全部被擋且合法值仍可正常往下走、10 個完全並行的末五碼送出只產生 1 筆匯款紀錄、後台場次篩選的 3 種情境（取最晚場次/較早場次不顯示/未分場次）。

**還沒驗證到的部分**：「預購」匯款的實際資料來源/流程完全還沒設計（這輪範圍明確排除）；本機沒有真實 LINE 憑證，Staging 也還沒綁定真實 LINE OA，真實 LINE App 上 Quick Reply/postback 按鈕的實際顯示效果（包含這次新增的「金額正確」/「我匯的不一樣」兩顆按鈕）沒有驗證過，只確認了程式邏輯跟訊息格式正確。

### LIFF 整合 + 兩個已知問題修正（2026-10-28）

**背景**：機器人卡片上開 `/live/confirm`、`/live/orders` 的按鈕改用 LIFF（Tall 尺寸，半屏開啟），送出訂單/儲存修改成功後用 `liff.sendMessages` 幫客人送出一則「查詢訂單」文字——這是客人自己傳給官方帳號的訊息（不算 LINE 推播額度），機器人照既有邏輯用回覆自動顯示最新訂單清單。身分驗證**沒有**改成 LIFF ID Token，仍然沿用既有的簽章 token（`livestream-magic-link.ts`）——LIFF 這次只負責「半屏顯示」跟「sendMessages」兩件事，不是身分驗證機制的一部分，日後如果要升級成 ID Token 驗證是獨立的另一輪工作。

**LIFF 網址**：新增 `src/lib/line/liff-url.ts::buildLiveLiffUrl(subPath, token)`，`handlePhotoConfirmTrigger`/`handleOrderManageTrigger`（`livestream-orders.ts`）的按鈕網址都改呼叫這支——`NEXT_PUBLIC_LIFF_ID` 有設定時組 `https://liff.line.me/{LIFF_ID}/confirm?token=...`／`.../orders?token=...`（LIFF 會把 `{LIFF_ID}` 後面的子路徑/查詢參數原樣接在 Endpoint URL 後面，兩個 LIFF app 的 Endpoint URL 都設定成 `/live`，所以會對應到 `/live/confirm`／`/live/orders`）；**沒設定時直接退回原本的直接網址**（`getSiteOrigin()/live/...`），整個下單/查詢流程不會因為 LIFF 沒設定好而壞掉。

**客戶端 LIFF SDK**：用 npm 套件 `@line/liff`（鎖死版本 `2.31.2`，package.json 寫死不用 `^`），不是 CDN script——理由：這個專案本來就是用 npm 管理依賴的 Next.js app，npm 套件可以直接拿到完整型別定義（`node_modules/@line/liff` 自帶 `.d.ts`），也不用額外處理 CDN script 載入時機/CSP 的問題。新增 `src/lib/line/use-liff.ts`（`"use client"` hook）：
- 用**動態** `import('@line/liff')`（不是檔案最上面的 top-level import）——這個 SDK 假設瀏覽器環境，top-level import 會在 Next.js SSR 階段於 Node 環境噴錯；動態 import 確保只有真的進到 `useEffect`（已經在瀏覽器、元件掛載後）才會載入執行。
- 頁面掛載時呼叫 `liff.init({ liffId })`，`NEXT_PUBLIC_LIFF_ID` 沒設定/初始化失敗（含客人拒絕授權）/`liff.isInClient()===false`（不是從官方帳號卡片按鈕開的，是一般瀏覽器）這三種情況都歸類成同一種「不可用」狀態，整個流程退回原本的直接網址/純完成畫面行為，不會卡住客人、也不影響送出訂單/儲存修改這個主流程本身（LIFF 從頭到尾只是錦上添花）。
- 回傳的 `trySendMessageAndClose(text)` 只有狀態是 `ready`（已經在 LIFF 裡、初始化成功）才會真的呼叫 `liff.sendMessages([{type:"text",text}])`，成功後才 `liff.closeWindow()`；失敗（含 sendMessages 本身被拒絕）不會關閉視窗，回傳值讓呼叫端決定要不要多顯示一行「請回到 LINE 輸入「{關鍵字}」查看最新訂單」的提示。
- `/live/confirm`（`live-confirm-form.tsx`）：送出訂單成功、完成畫面（`LiveConfirmDone`）顯示出來之後，才用 `useEffect` 呼叫 `trySendMessageAndClose`——保證「先顯示完成畫面、再 sendMessages、成功才 closeWindow」的順序。`/live/orders`（`live-orders-view.tsx`）：儲存修改這個 API 呼叫本身成功後（不要求每一筆子項目都成功），直接在 `handleSave` 裡 `await trySendMessageAndClose`，根據結果決定 `saveNotice` 要不要多帶一行手動查詢提示。
- 傳出的文字是「查詢訂單」關鍵字組目前設定的**第一個詞**，由伺服器端 `page.tsx` 呼叫 `getLivestreamKeywordSettings()` 讀出來當 prop 往下傳，不是寫死「查詢訂單」三個字——後台改了查詢訂單的關鍵字，這裡會自動跟著變。**已知限制**：如果後台把 `order_query` 這組關鍵字整組停用，LIFF 照樣會把這個詞傳給機器人，但機器人不會回覆（`matchesEnabledGroup` 檔下停用的組），這種情況沒有特別處理——預期管理員不會停用「查詢訂單」這個核心功能。

**LIFF 傳的訊息在 webhook 裡跟一般訊息完全一樣**：LINE 的 webhook payload 不會標示這則訊息是不是透過 LIFF `sendMessages` 送出的——`event.type==="message"`、`event.message.type==="text"`、`event.source.userId` 都是這個已登入 LIFF 的真實客人的 LINE user id，跟客人自己在聊天室打字傳送完全無法區分。這代表既有的 `handleTextMessage`（`livestream-orders.ts`）完全不用改，`order_query` 關鍵字組的比對邏輯原封不動就能處理 LIFF 送來的「查詢訂單」文字。

**Bug A 修正：送出訂單後沒有關閉下單模式。** 客人在 `/live/confirm` 按「送出訂單」成功後，`community_line_bot_states.order_mode` 原本一直沒被清掉，導致客人之後不小心多傳的照片還是被當成新一輪下單暫存。新 migration `202610280003`（已套用到 Staging 與正式環境）直接改 `submit_livestream_order` 這支 RPC 本身，在場次驗證通過、處理完 `p_items`/`p_remove_ids` 之後，同一個交易裡多一行 `update community_line_bot_states set order_mode = null, order_burst_replied = false where line_user_id = p_line_user_id`——選擇改 RPC 而不是在呼叫端 API route（`/api/live/confirm/submit`）另外補一次 UPDATE，理由是「訂單狀態轉換」跟「關閉下單模式」語意上是同一個操作的兩個副作用，包在同一個交易裡可以保證要嘛一起成功、要嘛一起不生效（場次已結束時整個函式連同這行一起不會執行），不需要呼叫端另外處理失敗回滾。**這個修正不需要改動任何應用層程式碼**——`handleImageMessage` 原本就有的 `if (state.order_mode !== "ordering") return;` 門檻、`handleOrderTrigger`（「我要下單」）原本就會重新把 `order_mode` 設回 `"ordering"`，這兩段邏輯從 Stage 1 就存在且正確，只是因為 `order_mode` 一直沒被清掉才沒生效。還沒出現在這次送出的 `p_items`/`p_remove_ids` 裡的其他 `staged` 照片（客人在「傳好了」之後、送出訂單之前又多傳的）不受影響，繼續保持 `staged`，客人再按一次「傳好了」仍可用新連結進確認頁處理——這點也是既有邏輯本來就支援的（`submit_livestream_order` 只處理明確列在參數裡的項目），不需要額外程式碼。

**Bug B 修正：客人自填匯款金額加上限。** `handleRemitCustomAmountSubmission`（`livestream-orders.ts`）在正整數驗證通過後，多擋一條 `amount > 1_000_000` 的上限（回新的 `remittance_custom_amount_too_large` 文案「金額太大了，請確認後重新輸入。」，留在 `await_custom_amount` 讓客人重新輸入）——避免手誤多打幾個零、順便擋掉 `remittances.amount numeric(12,2)` 實際放不下的誇張數字（那種情況原本 RPC insert 會失敗，客人只會看到不明確的「匯款申報失敗」）。

**已用本機模擬 webhook + Playwright 完整測試過**：
- Bug A：「我要下單」→ 傳照片（`staged`）→ 直接呼叫 `submit_livestream_order` RPC（模擬 `/live/confirm` 送出）→ 確認 `order_mode`/`order_burst_replied` 變成 `null`/`false`→ 再傳照片確認不會新增 `staged` 列（用暫時的 `LIVE_TEST_BYPASS_DOWNLOAD=1` 旗標讓本機圖片下載走假資料路徑，驗證的是「真的被 `order_mode` 門檻擋下」而不是「下載剛好失敗」這種巧合）→ 重新輸入「我要下單」確認能再次開啟。另外確認 `/api/live/orders/update`（修改訂單頁）呼叫前後都不會建立/開啟 `order_mode`，符合「修改訂單頁不應重新開啟或影響下單模式」的要求。
- Bug B：客人輸入 `1000001` 被擋、留在 `await_custom_amount`；輸入 `1000000`（上限本身）正確通過、金額正確存成 1000000。
- LIFF 退回方案（4 種情況，`/live/confirm` 跟 `/live/orders` 都測過）：完全沒設定 `NEXT_PUBLIC_LIFF_ID`、用假 ID 讓真實 SDK 對 LINE 伺服器初始化失敗、用 `window.__LIFF_TEST_OVERRIDE__`（測試期間暫時加在 `use-liff.ts` 裡的注入點，驗證完已經移除）模擬 `isInClient()===false`（不在 LINE 內開啟）、模擬 `sendMessages()` 拋出例外——四種情況下送出訂單/儲存修改都正確成功、畫面都正確顯示手動查詢提示，沒有任何一種情況讓頁面卡住或讓主流程失敗。
- LIFF 成功路徑的呼叫順序（同樣用注入的假 liff 物件）：確認 `init→isInClient→sendMessages→closeWindow` 的順序，且 `sendMessages` 被呼叫當下完成畫面已經在 DOM 裡、傳的文字正確是後台當下設定的查詢訂單關鍵字第一個詞。

**還沒驗證到、也沒辦法在 Staging 驗證到的部分**：Staging 沒有綁定真實 LINE 官方帳號，所以——真實 LINE App 裡從官方帳號卡片按鈕點開 LIFF 半屏視窗的實際顯示效果（Tall 尺寸的真實呈現）；真實 LIFF 授權畫面（客人第一次開啟時 LINE 顯示的同意畫面）；真實 `liff.sendMessages` 送出後，機器人在真實 webhook 收到並回覆的端到端流程（程式邏輯已經用本機模擬 webhook 間接驗證過「LIFF 傳的訊息跟一般訊息處理方式完全相同」這個前提，但沒有真的透過 LIFF SDK + 真實 LINE 帳號觸發過一次完整端到端）。這些都需要使用者上線後用手機在真實 LINE 環境驗證。

### 客人專用頁面：獨立版面 + 顯示客人身分（2026-10-28）

**背景**：/live/confirm、/live/orders 這兩個客人透過 LIFF 開啟的頁面，原本直接套用網站的根版面（網站標頭、購物車/預購清單懸浮面板、頁尾、STAGING 徽章都會出現）——這次改成完全獨立的版面，客人不會發現背後有個網站，並在頁面上顯示客人自己的身分（LINE 名稱 + 綁定的社群暱稱/IG）。

**版面拆分：Next.js route group，不是條件判斷。** 評估過兩種做法：(a) 把網站本體搬進 `(site)` route group、`/live` 開自己的 layout；(b) 在單一根版面裡用 `headers()` 讀路徑、條件式渲染殼層。選了 (a)——route group 是 Next.js 官方就是為了「同一個 app 裡幾組路由要用完全不同的根層級版面」設計的機制，括號資料夾不影響網址，移動頁面檔案本身不需要改任何程式碼（這個專案的 import 全部是 `@/` 絕對路徑，不受檔案實際位置影響）。(b) 需要額外的 middleware 注入路徑 header 才能在 Server Component 版面讀到當下路徑，而且單一檔案同時管兩種模式，改壞其中一種很容易波及另一種——風險明顯更高，不符合使用者「這是改動根版面，影響範圍大，請特別小心，寧可保守」的要求。

- `src/app/layout.tsx`（根版面，保留）：現在只剩 `<html>`/`<body>`、Noto Sans TC 字型、`generateMetadata()`（全站預設 title/description/OG）。
- `src/app/(site)/layout.tsx`（新增）：原本根版面的內容整個搬過來——`CartProvider`/`PreorderListProvider`/`StagingBadge`/`SiteHeader`/`SiteFooter`/浮動「LINE 小企鵝」按鈕、`getPreorderAccess()`、`export const dynamic = "force-dynamic"`。
- 網站本體全部頁面（首頁、分類、商品詳情、會員中心、購物車、checkout、community-orders、campaigns、contact、faq、guide、login/signup/reset-password/forgot-password、order-success、admin、auth/callback）整批用 `git mv` 搬進 `src/app/(site)/` 底下，純粹搬檔案、零程式碼改動，網址完全不變（`git mv` 保留 history，最終 diff 顯示為 100% rename，不是新增+刪除）。
- `src/app/live/layout.tsx`（新增）：客人頁面的獨立版面——只渲染品牌 LOGO（取自 `getBrandSettings()`，套用既有的 scale/position 設定，跟網站頭部同一套邏輯，`<img>` 不包 `<Link>`、不可點擊）+ `{children}`，高度壓在 56px 以內。不渲染任何網站殼層，`CartProvider`/`PreorderListProvider` 等整個不在這個分支的元件樹裡——不是用 CSS 隱藏，是結構上就不存在，所以它們掛載時各自會打的請求（購物車/會員/預購清單）完全不會發生。已用 Playwright 攔截網路請求證明：`/live/confirm`、`/live/orders` 整個頁面載入過程只有「頁面本身」這一個 HTTP 請求，零購物車/會員/預購相關 API 呼叫。
- `middleware.ts`：`/live` 開頭的路徑額外加 `X-Robots-Tag: noindex, nofollow` 回應標頭；`src/app/live/layout.tsx` 另外用 `export const metadata = { robots: {...} }` 輸出 `<meta name="robots" content="noindex, nofollow">`，雙保險（一個給不解析 HTML 只看標頭的爬蟲，一個給一般爬蟲）。兩個頁面各自的 `export const metadata = { title: "連線下單" }`／`{ title: "我的訂單" }`——中性標題，不出現網站名稱或「購物」字眼。
- `src/components/live-error-screen.tsx`（新增）：客人頁面共用的錯誤畫面（連結過期等），只有文字，沒有任何連回網站其他頁面的連結——LOGO 已經由 `live/layout.tsx` 顯示在上方，不用重複放。

**顯示客人身分：LINE 名稱 + 綁定標籤。**
- `src/lib/line/live-bindings.ts::getLineUserBindingLabel(lineUserId)`：讀 `community_line_bindings`，`nickname` 有值且 `review_status='approved'` 才算已綁定、回傳 `{type:'nickname', value}`；目前這張表還沒有 IG 類型，回傳型別已經先把 `'ig'` 留好位置，日後做 IG 綁定功能時**只需要改這一支函式**（跟它讀的資料表/欄位），`live-customer-identity.ts`、兩個頁面的元件完全不用改。
- `src/lib/line/live-customer-identity.ts::getLiveCustomerIdentity(lineUserId)`：名稱來源優先用 `getLineUserProfile()`（既有的 LINE Profile API 呼叫，client.ts）包一層 2 秒 `Promise.race` 逾時——逾時或任何失敗都不拋出，直接走 fallback，不修改 `getLineUserProfile` 本體（避免影響其他呼叫端，例如機器人組訊息用的顯示名稱邏輯）；拿不到才退回這個客人最近一筆 `community_livestream_orders.line_display_name`，再不行顯示「客人」。綁定查詢跟 LINE Profile 查詢用 `Promise.all` 平行跑，不互相拖累。
- `src/components/live-identity-row.tsx`：純展示元件，LOGO 下方、標題上方那一行——LINE 名稱（粗體）+ 一個標籤：綠色「社群暱稱　{暱稱}」／紫色「IG　@{帳號}」／灰色「尚未綁定」三選一，`flex-wrap` 讓長文字（長名稱、長帳號）自動換行不超出畫面，已用竄改資料的長名稱/長 IG 帳號測試過。

**兩個頁面視覺改版（照使用者提供的設計示意稿）**：純白背景（不用網站的裝飾背景/米色底）、字型沿用 Noto Sans TC；查詢頁把原本「採買狀態」+「付款狀態」兩個分開的小標籤，改成單一狀態標籤（`src/app/live/orders/page.tsx::computeStatusChip`）——已匯款（`remittance_id` 不是 null，粉紅）優先於其餘任何狀態；其餘依 `purchased_quantity`：null 是待採買（灰）、0 是缺貨（紅）、等於訂購數量是已買到（綠）、其餘是「買到 X・缺 Y」（黃）。鎖定判斷（`lockReason`，已採買/已匯款不可改/取消）完全沒有改，只是顯示的標籤文字/顏色換了一套。

**已用本機模擬測試過**：Playwright 在 390×844、360×740 兩種視窗尺寸下，截圖確認——確認頁單價缺漏（紅框+disabled 送出鈕）/填完（正常送出鈕）兩種狀態；查詢頁五種狀態標籤（待採買/已買到/買到部分/缺貨/已匯款）同時出現在同一頁都正確顯示；客人身分列三種狀態（已綁社群暱稱、已綁 IG——用暫時的測試鉤子模擬，驗證完已移除、資料庫目前還沒有真實 IG 資料來源、尚未綁定）都正確顯示，長名稱/長帳號正確換行不溢出；錯誤畫面（連結過期）只有 LOGO+文字，沒有多餘連結。Playwright 網路請求攔截證明兩個頁面零購物車/會員/預購相關請求。`curl` 確認 production build（`npm run start`）下 `/live/confirm` 回應標頭正確帶 `x-robots-tag: noindex, nofollow`，首頁沒有被誤加這個標頭；HTML 裡的 `<meta name="robots">`、`<title>` 都正確。改版前後用 6 個代表頁面（首頁/分類頁/商品詳情頁/會員登入頁/購物車懸浮面板/購物車手機抽屜，各自桌面 1280×900 + 手機 390×844）截圖比對，10 組裡 8 組像素級位元組完全相同、其餘 2 組（首頁桌面版/手機版）目視比對像素級相同，差異純粹是輪播橫幅極小幅度的非決定性渲染雜訊，不是真正的視覺差異——證明網站其他頁面完全沒有被這次改動影響。

**已知環境限制**：`npx next dev`（Turbopack 開發模式）在這台機器上，middleware.ts 設定的回應標頭（含這次新增的 `X-Robots-Tag`，也包含原本就有的 `X-Frame-Options` 等安全標頭）整批都不會出現在 `curl` 看到的回應裡——這是本機 dev server 的既有環境限制，不是這次改動造成的（連首頁都一樣，改之前就這樣），而且 production build（`npm run start`，Vercel 實際部署用的模式）下完全正常，已經驗證過。

**還沒驗證到的部分**：真實 LINE App 裡 LIFF 半屏視窗實際看到的畫面效果（Tall 尺寸、LOGO 區高度在真實裝置上的視覺比例）；LINE Profile API 真正「逾時」（而不是「完全沒設定 token 所以立刻不呼叫」）那個分支——本機沒有真實、會變慢的 LINE API 可以測，`Promise.race` 加 2 秒逾時是標準寫法，邏輯上兩種情況（逾時/未設定）最終都走同一條 fallback，但沒有真的測過「API 回應很慢」這個具體情境；真實綁定資料（社群暱稱/未來的 IG）在正式環境的實際顯示效果（這輪測試的「已綁社群暱稱」是真的寫一筆測試資料到 `community_line_bindings` 驗證，不是模擬）。

### 社群綁定（暱稱／IG）（2026-10-28）

**用途**：純粹讓賣家在後台認出「這個 LINE 帳號是社群裡的誰」，跟既有「記事本」審核/通知/出貨機制完全獨立、不互相影響，也不做任何授權用途。客人在 LINE 輸入「綁定」等關鍵字 → 收到卡片 →按【綁定】/【修改】開 LIFF 頁面 →填一次暱稱或 IG →立即生效，不用賣家審核。

**新表 + RPC**（`supabase/migrations/202610280004~0006_community_line_identities*.sql`，已套用到 Staging；202610280006 是最終修正版，004/005 的 RPC 版本已被取代，三個檔案都要依序套用）：
- `community_line_identities`（`line_user_id` unique、`binding_type` 'nickname'/'ig'、`binding_value` 已正規化、`unique index on (binding_type, lower(binding_value))`）+ `community_line_identity_logs`（append-only，`action` 含 `bind`/`edit`/`blocked`/`unbind`/`admin_bind`/`admin_edit`）。兩表都明確 `grant ... to service_role`（含 DELETE，這專案 service_role 對新表預設沒有權限，必須每次都明確寫）。**完全不動**舊表 `community_line_bindings`（記事本審核還在用）。
- RPC `submit_community_line_identity(line_user_id, line_display_name, binding_type, binding_value, actor)`：`pg_advisory_xact_lock(hashtext(line_user_id))` 擋同一人雙擊/webhook 重試；衝突（新表同值被別人用，或 `binding_type='nickname'` 時舊表有別人已核准的同名暱稱）回傳 `{ok:false,error:'conflict'}` 且（`actor='customer'` 時）寫一筆 `blocked` 紀錄；內容跟目前一樣回 `{ok:false,error:'unchanged'}`，不寫紀錄。**關鍵教訓**：這支函式回傳型別是 `jsonb`、業務失敗一律用 `RETURN`、不用 `RAISE EXCEPTION`——因為 PL/pgSQL 的 exception handler 雖然會建立 savepoint，但只要函式最終還是讓呼叫端的這句 SQL 以錯誤收場，**整個交易（含 handler 裡的 insert）都會被回滾**；202610280005 曾經只改 exception handler 想讓 blocked 紀錄活下來，測試証明沒用，202610280006 改成函式永遠正常 `RETURN`、只有輸入格式錯誤（`invalid_type`/`invalid_value`/`invalid_actor`）才用 `RAISE EXCEPTION`，才是對的。日後任何「失敗也要留紀錄」的 RPC 都該用這個模式，不要用 exception handler 硬插。
- RPC `unbind_community_line_identity(line_user_id)`：admin-only，刪除 + 寫 `unbind` 紀錄，沒有「失敗也要留痕」的需求，維持單純 `RAISE EXCEPTION 'not_bound'`。

**LINE 機器人**（`src/lib/line/livestream-keywords.ts`/`livestream-orders.ts`）：新關鍵字組 `bind`（預設 `["綁定","綁定帳號","修改綁定"]`，刻意不含單獨的「修改」），在 `order` 組之前判斷；`order` 組比對時動態排除「目前也出現在 bind 組」的詞（`matchesOrderGroupExcludingBindWords`），避免正式環境舊設定如果還殘留「綁定」在 order 組裡會誤判——已用竄改正式 `schedule_settings` 的方式模擬過，確認仍正確走 bind 流程。命中後回 Flex 卡片（未綁定/已綁定兩種文案，皆可後台編輯，見 `livestream-reply-templates.ts` 新增的 5 個 `bind_*` key）+【綁定】【修改】兩個 URI 按鈕，連到 `/live/bind?token=...&mode=bind|edit`（`createLivestreamMagicLink` 新增 `purpose:'bind'`，60 分鐘 TTL，跟 `order-confirm`/`order-edit` 不互通）。

**`/live/bind` 頁面**（`src/app/live/bind/page.tsx` + `src/components/live-bind-form.tsx`）：沿用 `/live` 的獨立版面 + `LiveIdentityRow`。四種畫面狀態（`mode` × 有無綁定）之間的切換、以及「已綁定/未綁定提示」裡的【修改】/【綁定】按鈕，全部是**頁內 React state 切換**，不會整頁重載或導航——已用 Playwright 驗證點擊後 `framenavigated` 事件不觸發。表單驗證（暱稱 1-20 字收合空白、IG 去頭 @/空白/小寫/只允許 `a-z0-9_.` 30 字內）寫在 `src/lib/line/live-identity-validation.ts`，前後端共用同一份純函式（不含 `server-only`），伺服器端一律重新驗證、不信任前端。成功畫面只呼叫 `useLiff().tryClose()`，**不會**像確認頁/查詢頁那樣自動傳「查詢訂單」——這個流程刻意不自動發任何訊息。頁面判斷「現在該顯示綁定表單還是修改表單」用的是**直接查新表**（不經過 `getLineUserBindingLabel` 的舊表 fallback），因為 RPC 本身的 bind-vs-edit 判斷也只看新表；舊表 fallback 是給「顯示」用的，兩者故意分開，`page.tsx` 裡有註解說明。

**既有身分顯示自動套用新資料**：`src/lib/line/live-bindings.ts::getLineUserBindingLabel` 改成新表優先、查無才退回舊表（`nickname` 有值且 `review_status='approved'`）。`/live/confirm`、`/live/orders` 既有的 `LiveIdentityRow` **沒有改任何程式碼**，綁了 IG 的客人會自動出現紫色「IG」徽章（已用已有測試資料實測確認）。新增 `getLineUserBindingLabelsBatch(lineUserIds[])`——固定 2 個 `.in()` 查詢，不管幾個客人都一樣，給後台三處列表用，避免一筆訂單一次查詢。

**後台**（`.backend-product-publish/lily-backend.html`）：新增「社群綁定」子頁籤，位置放在「社群名單」正下方（選這裡是因為兩者都是「認識這位社群客人是誰」的功能，動線最直覺；完全沒有改動「社群名單」本身的審核邏輯/UI）。三個分頁：已綁定（搜尋+統計+編輯/解除）、尚未綁定（有訂單但沒綁定的客人，「幫他綁定」）、綁定紀錄（時間軸，`blocked` 事件淡橘色高亮）。「社群連線訂單」「依客人統計」「匯款紀錄」三處客人名稱顯示統一改用共用函式 `communityBindingLineHtml()`，格式「暱稱／@IG＋類型徽章＋LINE 名稱」，未綁定顯示灰色「未綁定」徽章；三處的客人搜尋框都已能搜暱稱/IG。關鍵字設定新增「綁定觸發詞」群組（含啟用/停用開關）；訊息文案設定新增「社群綁定」分組（5 個 key）。

**已驗證**（Staging 本機模擬 + Playwright，皆用 `Utest_bind*` 假資料，測完已清除——詳見下方「殘留測試資料」）：RPC 21 項資料庫測試全過（含 10 個平行請求搶同一綁定只會成功 1 筆、legacy 核准暱稱衝突、IG 正規化）；webhook 10 項測試全過（含正式設定污染保護、bind 組停用不回應、「我要下單」等既有指令不受影響）；LIFF 網頁 16 項 Playwright 測試全過（390×844，含四種畫面狀態、錯誤畫面、格式錯誤、衝突擋下、成功畫面、焦點保持）+ 360×740 三張截圖目視確認無溢出；另外補測頁內「修改」/「綁定」按鈕切換（5/5 過，確認不整頁重載）；後台「社群綁定」三個分頁、編輯/解除/幫他綁定三個 modal、綁定紀錄的橘色高亮，均截圖確認正確；三處客人名稱新顯示格式（暱稱綠徽章/IG 紫徽章/未綁定灰徽章）截圖確認正確，其中匯款紀錄頁還意外證實了舊表 fallback 對真實既有客人（非測試資料）也正常運作；`/live/confirm`、`/live/orders` 兩個既有頁面重新截圖確認身分列正確顯示新綁定且無 console 錯誤，是這次改動範圍內僅有的既有程式碼（`live-bindings.ts`）有被動到的頁面；「社群名單」頁籤截圖確認畫面與既有審核功能完全沒有變化。

**還沒驗證到的部分**：真實 LINE App 裡實際點擊卡片按鈕開啟 LIFF 半屏視窗的效果（本機只能用直接組 URL 的方式模擬 LIFF token 驗證通過後的頁面，無法測真正的 LIFF SDK 授權流程）；真實客人在正式環境大量綁定後的後台效能（這輪用的測試資料筆數很小）。

**已知限制：殘留測試資料**。跟先前所有輪次一樣，`service_role` 對 `community_line_bot_states` 沒有 DELETE 權限，這輪測試留下 1 筆（`Utest_bindweb_005`）。新表 `community_line_identities`/`community_line_identity_logs` 這輪一開始就刻意授權了 DELETE，測試腳本自己已經清乾淨、零殘留。需要使用者自己在 Supabase SQL Editor 跑：

```sql
delete from public.community_line_bot_states where line_user_id like 'Utest_bind%';
```

### 聊天室卡片改版（粉紅膠囊按鈕）＋查詢訂單直接列商品＋閒置提醒補按鈕（2026-10-28）

**背景**：卡片按鈕原本用 Flex 原生 `button` 元件（`style: "primary"` 是 LINE 內建綠色、`"secondary"` 是灰色，文字顏色由 LINE 自己決定，沒辦法保證是黑色），改成自己組一個可點擊的 box（粉紅底 `#ffebf1`、粉紅邊 `#ff8fb3`、圓角膠囊 `cornerRadius:"xxl"`、裡面一個黑字 `#111111` 的 `text`），原本的 action（message/postback/uri/clipboard）不變，只是放到 box 的 `action` 上而不是 `button` 元件上——這個做法是官方支援的，Flex box 本身就能帶 `action` 變成整塊可點擊。使用者選的是 A 款（純文字、不加任何圖示/emoji）。只改這一個檔案：`src/lib/line/livestream-orders.ts`（25 files→1 file，這輪完全沒有碰後台子模組、沒有新 migration）。

**共用函式**（檔案最上面）：
- `BUTTON_ICONS: Record<string, string>` ——集中設定表，key 是按鈕的「語意角色」（例如 `confirm_quantity`/`bind`/`remit_live`），不是顯示文字本身；這輪全部留空字串（A 款）。之後想幫特定按鈕加圖示，只需要改這裡對應的值，不用動任何一張卡片的程式碼。
- `buildCuteButton(spec, flex?)` ——組出單顆粉紅膠囊 box。
- `buildCuteButtonFooter(buttons)` ——卡片 footer 的共用容器：1 顆按鈕置中滿版；2 顆（含）以上同一行排列、各自 `flex:1` 平分寬度，超過 2 顆才換行（每行最多 2 顆）。

**套用的 8 處**：確認數量卡片、查詢訂單卡片（含取消訂單，見下）、我要匯款（連線／預購並排）、收款帳號複製按鈕（clipboard action 保留）、我已經完成轉帳、金額正確／我匯的不一樣（並排）、綁定卡片【綁定】【修改】（並排）。**完全沒有動**：「傳好了」Quick Reply（`photoConfirmQuickReply`）、匯款流程選銀行那一步的 Quick Reply（`handleRemitStartLive` 組的 `bankQuickReplyItems`）——這兩個是 LINE 原生 `quickReply`，使用者明確要求維持原樣，架構上也沒有去動到。**列給使用者判斷、這輪沒有改的其他按鈕**：`src/lib/line/preorder-messaging.ts` 裡預購清單卡片的「進入」按鈕（已經是 `color:"#ec4899"` 品牌粉紅，只是形狀還是方角、文字顏色由 LINE 決定）跟「開啟全部預購」按鈕（灰色 `secondary`）——使用者要求先不要動，只列出清單。

**查詢訂單／取消訂單（功能六/七）整個重寫**：不再只回一張「查看訂單」按鈕的卡片，直接把「目前這一波連線」（跟 `/live/orders` 網頁同一個 `getCurrentOrMostRecentSession` 定義）的全部 `submitted` 訂單用 Flex carousel 列在聊天室裡——縮圖（52px）/商品名稱/單價 × 數量/狀態標籤，客人不用點進網頁就看得到每一項。單價公式統一用共用函式 `effectiveLivestreamUnitPrice`（賣家單價 ?? 客人單價 ?? 舊欄位）。數量顯示規則：還沒採買／已經全部買到／缺貨（買到 0）都只顯示訂購數量；只有「買到一部分」才特別標註「買到 N（訂 M）」——缺貨已經被狀態標籤說明了，不需要再顯示「買到 0」讓人誤會。狀態標籤五種（跟 `/live/orders` 網頁的 `computeStatusChip` 同一套規則，已匯款優先）：待採買（灰 `#eef0f4`）／已買到（綠 `#e9f8ef`）／買到X・缺Y（黃 `#fff9df`）／缺貨（紅 `#ffe9e9`）／已匯款（粉 `#ffebf1`），文字一律黑色。卡片頂端顯示場次名稱＋「共 N 樣商品」，底部顯示「還沒匯款 NT$X」（還沒匯款的項目裡缺貨不計入，單價未定視為 0——跟 `/live/orders` 網頁同一套公式）或「已經全部匯款」（**用 `rows.every(remittance_id!==null)` 判斷，不是看金額是否恰好等於 0**——這是這輪特別處理的一個邊界：全部缺貨或全部還沒定價時金額也會是 0，如果只看金額會被誤判成「已經全部匯款」，已用竄改資料的方式驗證這個邊界）。底部「取消／調整數量」按鈕（URI 開 `/live/orders`）只在還有「未採買且未匯款」（跟網頁 `lockReason===null` 定義一致）的商品時才顯示。分頁與大小防護（**審查後修正，見下方「位元組大小防護」**）：每張 bubble 最多 8 筆，**商品卡最多 5 張（40 筆）+ 1 張提示卡**（第一道保險，原本是 10 張/80 筆，審查時發現照片簽章網址很長，真的塞滿只靠張數上限仍可能超過 LINE 單則 Flex 訊息 50KB 的硬限制，整則回覆會直接被拒絕、客人什麼都收不到），加上**位元組大小防護**（第二道保險）：組好 carousel 後實際用 `Buffer.byteLength(JSON.stringify(...))` 量測大小，超過 `ORDER_MANAGE_MAX_FLEX_BYTES`（40KB，留了 50KB 硬限制的安全餘裕）就從尾端減少商品卡，每減一張就把那張的筆數併入「還有 N 樣，請按下面的按鈕查看全部」提示卡，直到低於門檻；兩道保險都用盡（商品卡降到 0 張、只剩提示卡）理論上不會再超標，但為了絕對不讓整則回覆因為超過 LINE 限制而完全失敗，再加一層最終防線——退回最精簡的純文字＋「取消／調整數量」粉紅膠囊按鈕（沒有可調整項目時退回純文字不附按鈕）。`order_manage_card` 這個文案 key 這版開始不再被任何程式碼讀取（新卡片是直接列商品，沒有一句通用說明文字可以放）——**刻意保留 key 本身不刪**，後台「訊息文案設定」畫面目前仍會顯示「查詢/取消訂單卡片說明文字」這個可編輯欄位，只是改了也不會反映在任何畫面上；是否要把這個欄位從後台設定畫面移除，留給使用者判斷。

**閒置提醒補「傳好了」快速按鈕**：`resolveOrderingGate`（`order_idle_closed` 分支）新增一個 `keywords` 參數——還有暫存照片（`count>0`）時改用 `sendLineReply` 附上 `photoConfirmQuickReply(keywords)`（跟「我要下單」那則提醒同一套），客人不用自己打字；`count===0` 時維持純文字，沒有東西可以確認。文字/圖片兩種觸發路徑（`handleTextMessage`/`handleImageMessage`）都已更新呼叫端傳入 `keywords`。**既有行為沒有變**：命中閒置提示的這一次事件本身仍然不會接著處理客人原本打算做的事（例如客人閒置後第一次打「傳好了」，這次只會收到附按鈕的提醒、`order_mode` 被清空；要再送一次「傳好了」才會真的進確認頁）——這是這輪開始之前就有的既有設計，不是這輪改動或引入的限制。

**已驗證**（Staging 本機模擬簽章 webhook，用 `Utest_card_*`/`Utest_reg_*`/`Utest_remit_e2e` 假 `line_user_id`，測完已清除）：
- 卡片外觀結構檢查 14/14 通過（確認數量、我要匯款連線/預購並排、銀行複製帳號、我已經完成轉帳、金額正確/不一樣並排、綁定卡片並排——逐一解析回傳的 Flex JSON，確認 `backgroundColor`/`borderColor`/`cornerRadius`/文字顏色正確、完全沒有原生 `button` 元件殘留、2 顆按鈕是 `flex:1` 同一行並排）。
- 查詢訂單卡片基本結構 26/26 通過：1 筆（單一 bubble）、剛好 8 筆（單一 bubble）、9 筆（carousel 2 張，8+1）、25 筆（carousel 4 張，8+8+8+1，不觸發任何一道保險）、全部已匯款（顯示「已經全部匯款」、無按鈕）、全部缺貨（顯示「還沒匯款 NT$0」而非誤判成已匯款、無按鈕）。
- **位元組大小防護**（審查後補測，每筆都刻意掛照片模擬「真實情境最糟的狀況」——這是審查時發現的真正風險：上一版只有 85 筆這種「沒有照片的」情境測過，沒有測過「有照片、筆數中等」的情境，而真實訂單幾乎都會有照片）：1／8／9／25／40／41／72／85／200 筆共 53/53 項通過。實測結果：8 筆（1 張商品卡）約 10.8KB；25 筆（4 張商品卡）約 34.0KB，逼近 40KB 門檻但仍在以內；**40 筆原本該是 5 張商品卡，但實測會到 ~54KB（超過 LINE 50KB 硬限制），位元組防護正確介入縮減到 3 張商品卡（24 筆）、約 32.5KB**——41／72／85／200 筆也都同樣縮到 3 張商品卡＋提示卡，大小穩定在 32.5KB 上下，且「已列出筆數＋提示卡『還有 N 樣』＝實際總筆數」在全部案例都正確對上。另外用暫時調低 `ORDER_MANAGE_MAX_FLEX_BYTES` 到 100（驗證完已改回 40000）的方式，刻意逼最終防線（純文字＋按鈕）觸發，確認 4/4 通過、webhook 仍回 200（客人不會完全沒反應）。carousel 張數在所有情境下都沒有超過 LINE 12 張上限。
- 閒置提醒 9/9 通過：2 張暫存+文字/圖片兩種觸發都正確附「傳好了」quickReply、圖片訊息被攔下沒有真的存檔；0 張暫存時正確維持純文字、`order_mode` 正確清空；閒置提醒本身不處理當次指令（既有設計）+ 客人再送一次「傳好了」能正常進確認頁卡片。
- 回歸測試 8/8 通過：「我要下單」仍正常開啟下單模式；查詢訂單 0 筆時仍走純文字 `order_query_empty`（不會誤觸發新卡片邏輯）；「取消訂單」關鍵字組跟「查詢訂單」共用同一套新卡片，正常運作；bind 組停用時「綁定」仍不回應（上一輪的保護邏輯沒有被動到）；`remit_bank` postback 在非 `select_bank` 步驟正確被忽略。
- 端對端匯款流程 6/6 通過：「我要匯款」→ 選「連線」→ 選銀行（確認銀行 Quick Reply 原生格式沒有變）→「我已經完成轉帳」→「金額正確」→輸入末五碼→完成卡片，資料庫確認 `community_livestream_remittances` 正確建立、訂單 `remittance_id`/`payment_status` 正確更新——證明卡片外觀改版沒有連帶影響底層的資料寫入邏輯。
- `npx tsc --noEmit`／`npx eslint src/lib/line/livestream-orders.ts`／`npm run build` 全部乾淨通過。

**還沒驗證到的部分**：真實 LINE App 裡實際看到的按鈕顏色/圓角/排版效果（本機只能解析 Flex JSON 結構，看不到真正的渲染畫面）；沒有真實 LINE 憑證，無法呼叫官方 `POST /v2/bot/message/validate/reply` 驗證 API，改用嚴格的 JSON 結構檢查替代（上面列的 26+14 項）。

**已知限制：殘留測試資料**。跟先前所有輪次一樣，`service_role` 對 `community_line_bot_states` 沒有 DELETE 權限。截至這輪（2026-10-29）累積殘留：`Utest_card_confirm`／`Utest_card_idle_empty`／`Utest_card_remitflow`／`Utest_card_idle`／`Utest_reg_order`／`Utest_remit_e2e`（上一輪）＋ `Utest_smoke_order`（這輪，位元組防護改版後的快速回歸測試觸發「我要下單」留下的）。訂單/身分資料這輪測完都已清乾淨（含位元組防護測試用的 `Utest_size_*` 系列、共用測試照片），零殘留。因為 `Utest_smoke_order` 這筆卡住 FK，這輪新建的測試場次「Utest 卡片大小防護測試場次」目前也刪不掉，另外也把上一輪的殘留測試場次提早結束（原因同上一輪：純粹空出「目前進行中」的場次時段，沒有其他影響）。需要使用者自己在 Supabase SQL Editor 跑（bot_states 清乾淨後，測試場次就能正常刪除）：

```sql
delete from public.community_line_bot_states where line_user_id like 'Utest_card_%' or line_user_id in ('Utest_reg_order', 'Utest_remit_e2e', 'Utest_smoke_order');
delete from public.community_livestream_sessions where name like 'Utest%';
```

### 連線代購 LINE 下單改版 第三版 階段一（2026-10-29）

這輪是使用者一次給的大型需求文字（分兩階段交付），這份記錄的是**階段一**（LOGO／預購按鈕統一／下單前必須先綁定／統一綁定）。**階段二（結算模型／查詢訂單重寫／匯款配合新模型／後台）已完成，見下方「第三版 階段二」小節。**

**`202610290001` 已套用到 Staging（2026-10-29）並完整驗證過**：搬移結果 3/3 成功、0 筆撞名略過、0 筆 pending；新增的 5 支 RPC/SQL 函式（approve/rescan/三個找人函式）用真實記事本資料做了 19 項端對端測試全部通過（撞名→待核准→核准→反查成功、重複核准冪等、admin 代綁直接核准、rescan 正確只影響客人自己綁的且不影響 admin 代綁的）；後台「社群綁定」頁、社群訂單、出貨明細這三個原本會退化的地方都已確認恢復正常（截圖/API 直接呼叫雙重確認）。**下方「審查修正」小節的 `202610290002` 還沒套用**，套用前 rescan 跟兩支「只採用 needs_review=false」的找人函式仍然是有問題的舊版本（見下方說明），但這不影響已經核准過、沒有撞名問題的正常綁定。

**第一節：客人頁面 LOGO 完整顯示**——`src/app/live/layout.tsx` 原本套用跟網站標頭同一組 `logoScale`/`logoPositionX`/`logoPositionY`，但客人頁面沒有裁切框，拿掉 transform 整段、改成固定 `object-contain`、高度 48px、置中——這次是用 Staging 真實資料驗證的（品牌設定裡實際存的是 `scale:1.5, positionY:-30`，套用網站標頭的放大位移邏輯確實會把客人頁面的 LOGO 頂端推出畫面），已用 Playwright 在 390×844、360×740 兩種尺寸 + 綁定頁 + 錯誤畫面截圖確認完整顯示、不再被切。

**第二節：卡片按鈕共用化**——`buildCuteButton`/`buildCuteButtonFooter`/`BUTTON_ICONS` 從 `livestream-orders.ts` 抽到新檔案 `src/lib/line/flex-buttons.ts`，兩邊都改成 import 同一份；`preorder-messaging.ts` 預購清單卡片的「進入」（原本嵌在商品列中間、`flex:3`）跟「開啟全部預購」兩顆按鈕改用同一套粉紅膠囊，action 內容完全不變。已用模擬 webhook 觸發真實的預購清單關鍵字（正式存的是「查看預購新品」，不是程式碼裡的預設值「【查看預購新品】」帶括號，兩者不一樣，測試時發現過一次踩坑）驗證：4 顆按鈕（3 個商品「進入」+ 1 顆「開啟全部預購」）全部正確粉紅膠囊樣式、完全沒有原生 `button` 元件殘留、action 正確。

**第三節：下單前必須先綁定**——`handleOrderTrigger`（`livestream-orders.ts`）在確認有進行中場次之後、開啟下單模式之前，多一層檢查：後台開關「下單前必須先綁定」開啟（預設開啟，`schedule_settings` type `community-livestream-order-requires-bind`，讀取失敗預設開啟——比較安全的預設值）且 `getLineUserBindingLabel(userId)` 是 null，就回一張「先綁定一下社群帳號」卡片（只有一顆【綁定】按鈕，連結帶 `next=order`），**不寫入任何 `order_mode`/暫存狀態**；已綁定或開關關閉時完全不受影響。`/live/bind` 頁面新增 `next` 參數（只接受 `order`，其他一律忽略）：綁定成功後，在 LIFF 內自動 `trySendMessageAndClose(orderKeyword)`（沿用既有 hook，`orderKeyword` 從後台 order 組關鍵字第一個詞取得，不寫死）送出下單關鍵字並關閉視窗；不在 LIFF 內或 sendMessages 失敗，改顯示一般成功畫面＋「請回到 LINE 輸入「我要下單」開始下單」提示，**絕不影響綁定本身的成功**。`/api/live/confirm/submit` 也補上同一個開關控制的伺服器端檢查（回傳 `requires_bind` 錯誤碼，前端對應顯示「請先綁定社群帳號，才能送出訂單。請回到 LINE 輸入「綁定」」），不信任前端已經檢查過。已用模擬 webhook + 直接呼叫 API 驗證：未綁定客人觸發「我要下單」正確擋下、不開啟下單模式（12/12）；已綁定/開關關閉/沒有進行中場次三種情況都正確不受影響；未綁定客人直接呼叫送出 API 被 403 擋下、訂單狀態沒被改動，已綁定客人正常送出成功（4/4）；Playwright 驗證 `next=order` 成功畫面正確顯示「我要下單」提示、沒有 `next` 的對照組不會出現這個提示（5/5）。

**第四節：統一綁定**——完整 migration SQL 附在下方「migration 202610290001」小節。重點設計：
- 資料搬移：把舊表 `community_line_bindings` 裡 `review_status='approved'` 且 `nickname` 有值的列，用 `NOT EXISTS`（排除 line_user_id 已經在新表 / 排除正規化後的值已經被新表用掉）+ `DISTINCT ON`（排除同一批次內部自己撞名）搬進 `community_line_identities`，一筆 SQL CTE 語句內用 `INSERT ... RETURNING` 接著 `INSERT INTO logs`，一次性完成並記錄 `action='migrated'`。`review_status='pending'` 的申請完全不動，migration 檔案最下方附了驗證 SELECT（含列出 pending 清單）給使用者參考，不是 migration 本身會執行的部分。
- 隱私保護：新增 `needs_review`/`reviewed_at`/`last_actor` 三個欄位。`submit_community_line_identity` RPC 拿掉舊表 `community_line_bindings` 的衝突檢查（新表現在是單一事實來源），改成客人自己綁定（`actor='customer'`）時檢查正規化後的值是否撞到 `community_orders.nickname`（記事本既有客人名單）——撞到的話綁定**仍然立即成功**（客人體感不變），但 `needs_review=true`；admin 代綁/migration 搬移進來的一律 `false`。新增 `approve_community_line_identity`（核准）、`rescan_community_line_identities_needs_review`（記事本匯入新資料後重新比對，只影響 `last_actor='customer'` 且目前還沒核准過的綁定，標記後寫 `action='flagged'` 紀錄，已掛進 `/api/backend/community/import` 匯入成功之後、best-effort 呼叫）。
- 三個「用暱稱找人」的地方改讀新表：`community-notifications.ts::getApprovedLineUserId`、`orders/route.ts`、`shipment-requests/route.ts`，都透過 `live-bindings.ts` 新增的共用函式（`findLineUserIdByNickname`/`findLineUserIdsByNicknames` 只採用 `needs_review=false`，給通知/找人用；`findLineIdentitiesByNicknames` 不過濾 `needs_review`，給畫面顯示用，`needsReview=true` 的附加「（待核准）」文字）——底層都是新的 SQL 函式（`find_line_user_id_by_nickname`/`find_line_user_ids_by_nicknames`/`find_line_identities_by_nicknames`），用 `lower(regexp_replace(trim(...), '^@+', ''))` 正規化比對，三邊（RPC 的撞名檢查、這三個找人函式）用的是同一套正規化規則。
- 移除舊用法：`getLineUserBindingLabel` 拿掉舊表 fallback（新表現在是單一事實來源）；後台「社群名單」頁籤、`section-community-members`、相關 modal/JS 函式（`renderCommunityMembers` 等 16 支）、`/api/backend/community/members` 路由整個移除；`/api/backend/community/line-identities/unbound/route.ts` 拿掉舊表的 UNION 查詢。Grep 全 `src/` 確認 `community_line_bindings` 只剩 3 處註解提到這個名字（說明「這裡不碰這張表」），沒有任何實際查詢——`src/lib/line/live-bindings.ts`、`src/lib/line/livestream-orders.ts`（2 處）。
- 後台「社群綁定」頁：「已綁定」清單裡 `needsReview=true` 的客人顯示橘色「待核准」標籤＋記事本對應紀錄（`notebookMatch`，用寬鬆 `ilike` 比對，純粹輔助賣家判斷是不是同一個人，不是授權判斷）＋「核准」按鈕；新增「只顯示待核准」篩選（前端 client-side 篩選，不是另外打 API）與待核准統計；新增「下單前必須先綁定」開關 UI（放在「社群綁定」頁最上方，理由：這個開關直接決定「有沒有綁定」這件事的重要性，放在綁定管理頁最顯眼的地方最直覺）。

**還沒驗證到的部分**：真實 LINE App 裡 LIFF 授權流程本身（`liff.sendMessages` 真正在客人手機上執行的效果）仍然跟先前所有輪次一樣沒辦法在本機驗證；記事本通知（付款/出貨/面交）沒有真的觸發發送過（指示明確要求不能真的推播給真實客人），但底層呼叫的函式已經在 RPC 測試裡驗證過行為正確，程式邏輯本身沒有被改動，只是換了查詢對象。

#### migration 202610290001 完整 SQL（已套用到 Staging，2026-10-29）

完整內容見 `supabase/migrations/202610290001_unify_community_line_identities.sql`（檔案較長，這裡不重複貼出，内容涵蓋：新增 `needs_review`/`reviewed_at`/`last_actor` 三欄位＋回填既有列的 `last_actor`、`community_line_identity_logs` 的 `action` CHECK 多加 `migrated`/`approved`/`flagged`、資料搬移 CTE、`submit_community_line_identity` 重寫、新增 `approve_community_line_identity`/`rescan_community_line_identities_needs_review`/`find_line_user_id_by_nickname`/`find_line_user_ids_by_nicknames`/`find_line_identities_by_nicknames`）。**還沒套用到正式環境。**

### 統一綁定 審查修正（2026-10-29，`202610290001` 套用後使用者審查發現）

使用者審查 `202610290001` 時發現兩個問題，因為那個檔案已經套用到 Staging，**不能再改那個檔案**，改用追加的 `supabase/migrations/202610290002_fix_rescan_and_ambiguous_lookup.sql`（`create or replace function`，三支函式簽名都沒變，不用先 drop）。**這份還沒套用到任何環境。**

**問題 1：`rescan_community_line_identities_needs_review` 會翻案已核准的綁定。** 原本的條件只看 `last_actor='customer' and needs_review=false`，賣家核准一筆之後（`approve_community_line_identity` 只改 `needs_review`/`reviewed_at`，不改 `last_actor`——核准後 `last_actor` 仍然是 `'customer'`，因為這筆綁定本身還是客人填的，賣家只是確認過人沒錯），只要記事本那筆撞名的客人資料還在，下次 rescan（記事本重新匯入）會把這筆核准過的綁定重新標記回待核准。修正：加上 `reviewed_at is null` 條件——核准過的綁定一定有 `reviewed_at`，永遠不會再被 rescan 碰到。**已在 Staging 用目前還沒修的版本實際重現這個 bug**（核准一筆撞名的綁定 → 呼叫 rescan → 確認真的被錯誤標記回待核准），並確認新條件（`reviewed_at is null`）能正確排除這筆（用等價查詢驗證，沒有真的改動已套用的函式本體）。

**問題 2：找人函式遇到歧義會任選一個，不是回傳空。** `find_line_user_id_by_nickname`／`find_line_user_ids_by_nicknames`（只採用 `needs_review=false` 的查找函式，給記事本通知/後台找人用）原本在「同一個正規化後的名字同時對應到不只一個 `line_user_id`」時——這在設計上是允許發生的，因為 `nickname` 跟 `ig` 是分開的命名空間（一位客人的暱稱可以跟另一位客人的 IG 正規化後剛好一樣）——單筆版本用 `limit 1` 任選一筆、批次版本會回傳多列，等於通知/找人送給了一個可能選錯的人。修正：兩邊都改成「這個名字目前符合的 `line_user_id` 是否剛好只有 1 個相異值」，不是的話（0 個或 >1 個都一樣）回傳空／省略該列。`find_line_identities_by_nicknames`（後台顯示用，不過濾 `needs_review`）SQL 本身不用改，繼續回傳全部符合的列——歧義判斷交給 TS 那層（`live-bindings.ts::findLineIdentitiesByNicknames`，依 `input_value` 分組、同一組裡有超過一個相異 `line_user_id` 就標成 `ambiguous:true`），讓顯示畫面能把完整清單丟出來給賣家自己判斷，不是在資料庫層就濾掉。**已在 Staging 用目前還沒修的版本實際重現這個 bug**（刻意讓一位客人的暱稱跟另一位客人的 IG 正規化後一樣，確認單筆版本真的任選了其中一個、批次版本真的回傳了兩列），並用等價查詢驗證新的歧義判斷條件（相異 `line_user_id` 數 = 2）會被正確觸發。

**連帶的 TS/畫面改動**（不需要額外 migration，這輪已經跟 `202610290002` 一起 commit）：
- 社群訂單、出貨明細兩個畫面：`identity.ambiguous === true` 時顯示「對應到多位 LINE 客人，請確認」，不是任選一位的名字顯示——已用真實記事本客人名字（「Lian」）做過一位當暱稱、一位當 IG 的歧義情境，直接呼叫 API 確認回應正確。
- 後台「社群綁定」頁新增「撞名」偵測（`GET /api/backend/community/line-identities` 新增 `buildCollisionMap`，看全部已綁定客人、不受搜尋篩選影響）：兩個不同客人目前的綁定值正規化後一樣的話，彼此都顯示藍紫色「撞名」標籤＋列出撞到誰（含對方的類型跟值），新增「只顯示撞名」篩選與統計——這個偵測純粹是「兩個綁定值撞在一起」這件事本身，跟記事本撞名（`needs_review`）是兩個獨立的概念，可能同時出現在同一位客人身上。已用 Playwright 截圖確認兩個互相撞名的測試客人都正確顯示彼此的資訊、篩選功能正常。

**還沒驗證到的部分**：`202610290002` 套用後的真實函式行為（上面列的驗證目前都是用「重現 bug + 等價查詢驗證新條件」的方式做的，因為不能自己套用已經走過審查但還沒套用的 migration；套用後建議至少重跑一次「核准過的綁定再 rescan 一次確認不再被翻案」跟「歧義情境下通知真的不會送給任何一位」這兩項）。

#### migration 202610290002 完整 SQL

```sql
-- 202610290001 已經套用到 Staging，不要再改那個檔案——這份是追加修正，
-- 用 create or replace function 覆蓋三支函式，三支的參數/回傳型別都沒變，
-- 不需要先 drop。修的是審查後發現的兩個問題：

-- ---------------------------------------------------------------------------
-- 問題 1：rescan_community_line_identities_needs_review 原本只看
-- last_actor='customer' + needs_review=false，沒有排除「已經核准過」的
-- 綁定——賣家核准一筆之後，只要記事本那筆撞名的客人資料還在，下次重新
-- 匯入記事本時會被 rescan 重新標記回待核准，等於賣家核准的決定會被
-- 自動翻案。approve_community_line_identity 只改 needs_review/reviewed_at，
-- 不改 last_actor（核准後 last_actor 仍然是 'customer'，因為這筆綁定本身
-- 還是客人自己填的，只是賣家確認過人沒有錯），所以要新增一個條件
-- `reviewed_at is null`——核准過的綁定一定有 reviewed_at，永遠不會再被
-- rescan 碰到。
-- ---------------------------------------------------------------------------

create or replace function public.rescan_community_line_identities_needs_review()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  with flagged as (
    update public.community_line_identities i
    set needs_review = true
    where i.last_actor = 'customer'
      and i.needs_review = false
      and i.reviewed_at is null
      and exists (
        select 1 from public.community_orders o
        where lower(regexp_replace(trim(o.nickname), '^@+', '')) = lower(regexp_replace(trim(i.binding_value), '^@+', ''))
      )
    returning i.line_user_id, i.line_display_name, i.binding_type, i.binding_value
  ),
  logged as (
    insert into public.community_line_identity_logs (line_user_id, line_display_name, action, new_type, new_value)
    select line_user_id, line_display_name, 'flagged', binding_type, binding_value from flagged
    returning 1
  )
  select count(*) into v_count from flagged;

  return coalesce(v_count, 0);
end;
$$;

-- ---------------------------------------------------------------------------
-- 問題 2：find_line_user_id_by_nickname／find_line_user_ids_by_nicknames
-- （只採用 needs_review=false 的查找函式，給記事本通知/找人用）原本在
-- 「同一個正規化後的名字同時對應到不只一個 line_user_id」（例如一位客人
-- 的暱稱跟另一位客人的 IG 正規化後剛好一樣——binding_type 本來就是分開
-- 的命名空間，這種情況在設計上是允許發生的）時，單筆版本用 limit 1
-- 任選一筆、批次版本會回傳多列（呼叫端等於拿到不確定是誰的結果）。改成
-- 兩邊都判斷「這個名字目前符合的 line_user_id 是否剛好只有 1 個相異值」，
-- 不是的話（0 個或 >1 個都一樣）視為「找不到」，回傳空——歧義的情況
-- 不要任選一個，記事本通知/後台找人都不該送給一個可能選錯的人。
-- find_line_identities_by_nicknames（後台顯示用，不過濾 needs_review）
-- 保持不變，繼續回傳全部符合的列——是否歧義交給呼叫端（TS 那層）判斷
-- 並顯示「對應到多位 LINE 客人，請確認」，不在資料庫這層就濾掉，顯示
-- 畫面需要看到完整清單才能讓賣家自己判斷。
-- ---------------------------------------------------------------------------

create or replace function public.find_line_user_id_by_nickname(p_value text)
returns text
language sql
stable
set search_path = public
as $$
  select case when count(*) = 1 then min(i.line_user_id) else null end
  from public.community_line_identities i
  where i.needs_review = false
    and lower(regexp_replace(trim(i.binding_value), '^@+', '')) = lower(regexp_replace(trim(p_value), '^@+', ''))
$$;

create or replace function public.find_line_user_ids_by_nicknames(p_values text[])
returns table(input_value text, line_user_id text)
language sql
stable
set search_path = public
as $$
  select v.input_value, min(i.line_user_id) as line_user_id
  from unnest(p_values) as v(input_value)
  join public.community_line_identities i
    on i.needs_review = false
   and lower(regexp_replace(trim(i.binding_value), '^@+', '')) = lower(regexp_replace(trim(v.input_value), '^@+', ''))
  group by v.input_value
  having count(distinct i.line_user_id) = 1
$$;
```

### 連線代購 LINE 下單改版 第三版 階段二（2026-10-29）

承接上面「第三版 階段一」，這輪做完整份需求文字的**階段二**：結算模型（第五節）、查詢訂單聊天室（第六節）、查詢／修改網頁（第七節）、我要匯款流程配合新模型（第八節）、後台（第九節）。使用者要求「把能做的都做了，有問題最後再問」，所以這輪是一次把 migration SQL、所有依賴它的程式碼、部署都做完，**不是**像階段一那樣先貼 migration 等套用確認再寫程式碼——這個順序上的差異代表：**`202610290003` 套用前，這輪動到的所有功能都會直接回錯誤**（Supabase 會因為查詢裡的 `paid_amount`/`refunded_at`/`refunded_amount` 欄位不存在而整支 API 500/聊天室回覆失敗），這是已知且預期中的狀態，不是部署出錯；套用 migration 之後應該就會恢復正常，請套用後再驗證。

**結算模型（第五節）**——以每一列（`community_livestream_orders`）為單位：有效單價＝`seller_unit_price ?? customer_unit_price ?? unit_price`（為空＝「價格未定」，不計算補款/退款）；應付數量＝`purchased_quantity ?? quantity`；`shouldPay`＝應付數量×有效單價；`owed`＝`max(0, shouldPay − paid_amount)`；`refundDue`＝`max(0, paid_amount − shouldPay)`。這套公式集中寫在 `src/lib/line/livestream-pricing.ts` 的 `computeLivestreamSettlement`（連同獨立的 `computeLivestreamPurchaseChip` 判斷採買狀態標籤），聊天室／`/live/orders` 網頁／三支後台 API 路由全部呼叫同一支，不再各自土砲一份算法（跟「有效單價/有效數量」公式目前仍在 SQL／TS／後台 inline JS 三處各自維護一份的既有慣例一致，故意不整併成四處）。

- **新欄位**：`community_livestream_orders` 新增 `paid_amount numeric(12,2) not null default 0`、`refunded_at timestamptz`、`refunded_amount numeric(12,2)`。既有資料回填：`remittance_id` 不為空的既有列，`paid_amount` ＝目前應付金額（避免回填後憑空出現補款/退款）。
- **`submit_livestream_remittance` RPC 改寫**（取代階段一以前 `202610280002` 的版本）：鎖定規則從「`remittance_id is null`」改成「鎖定整批 id、重新計算 `owed`」——同一筆訂單現在可以被匯款多次（先付清，賣家事後調高單價，客人再匯一次補差額）。只處理 `owed>0` 的列：`paid_amount` 累加該列的 `owed`、`remittance_id` 只在目前是 `null` 時才設成這筆（保留「曾經匯款」標記，不被補差額覆蓋）、`expected_amount_at_submit`＝這次真正處理掉的 Σowed。全部列 `owed` 都是 0（早就付清或根本沒欠款）→ 回 `already_remitted`，防重複送出。
- **新增兩支 RPC**：`mark_livestream_customer_refunded(p_line_user_id, p_session_id)` / `unmark_livestream_customer_refunded(...)`——針對指定客人、指定場次（`p_session_id` 為 `null` 代表「未分場次」，不是「不篩選」）目前 `refundDue>0` 的項目，標記＝記錄 `refunded_at`/`refunded_amount`（＝當下 `refundDue`）並把 `paid_amount` 設為 `shouldPay`（結清）；取消標記＝`paid_amount` 加回 `refunded_amount`、清空兩個欄位。都是單一 `UPDATE` 陳述式，天生原子、重複呼叫不會重複記錄（where 子句本身保證冪等）。
- **鎖定規則**：客人修改/取消（`/api/live/orders/update`）改成「`purchased_quantity` 為空且 `paid_amount=0`」，取代原本的「`remittance_id is null`」。後台 PATCH 訂單（改單價/買到幾個）新增擋：該筆 `refunded_at` 不為空時拒絕，回「此項目已標記退款，請先取消退款標記再修改。」，避免退款快照跟改動後的 `shouldPay` 對不起來。
- **匯款紀錄「金額不符」比對**：改成客人回報金額 vs 該筆的 `expected_amount_at_submit`（送出當下快照），不再即時重算——新模型下同一批訂單可能有多筆匯款，即時重算出來的是「現在全部還欠多少」，跟「這一筆當時該付多少」是兩個不同的數字，比對會算錯（這是這輪在審查既有程式碼時發現、連著一起修的問題，不是這份需求文字明寫要求的，但不修的話「金額不符」標示會變得沒有意義）。
- **後台手動新增匯款紀錄**（`POST /api/backend/community/livestream-remittances`）這輪改成直接呼叫 `submit_livestream_remittance` RPC，不再自己手刻 insert+update 兩步——跟 LINE 自助流程走同一套鎖定/計算/補差額邏輯，不用維護兩份幾乎一樣的程式碼。
- **刪除匯款紀錄**（`DELETE /api/backend/community/livestream-remittances/[id]`）這輪新增一道保護：如果這筆紀錄涵蓋的訂單裡有任何一筆的 `remittance_id` 不等於這一筆（代表那筆訂單後來又被補過差額，這筆只是其中一次付款），會拒絕刪除並提示「此筆匯款包含補款項目，無法直接刪除，請改用「標記已退款」處理」——因為目前沒有存「這一筆紀錄到底讓每筆訂單的 `paid_amount` 增加了多少」，貿然把 `paid_amount` 歸零會把其他筆匯款累加上去的金額一起清掉。只有「這批訂單的 `remittance_id` 全部都等於這一筆」（還沒被補過差額）才能直接刪除，會把涵蓋訂單的 `paid_amount` 一併歸零。**這是一個刻意選擇的簡化，不是完整方案**——如果使用者實際遇到需要刪除含補差額的匯款紀錄，目前的建議路徑是用「標記已退款」（用 `shouldPay` 重新結算，不是盲目清零）。

**查詢訂單（聊天室，第六節）**——`handleOrderManageTrigger`（`livestream-orders.ts`）整個重寫：每項同時顯示採買狀態（待採買/已買到/買到 X・缺 Y/缺貨）跟付款狀態（未匯款/已匯款/需補款 NT$/預計退款 NT$/已退款 NT$/不需匯款/價格未定）兩個標籤（取代原本「已匯款」會蓋掉採買狀態的單一標籤）；依 `group`（`unpaid`/`paid`，由 `computeLivestreamSettlement` 決定）分成「還沒匯款」「已匯款」兩組卡片，缺貨且從未付款的項目排在「還沒匯款」組最後標「不需匯款」；兩組各自在最後一張 bubble 顯示金額摘要。容量保護從單一「筆數上限+位元組上限」擴充成三層：前 60 筆（兩組合計）帶縮圖，之後改精簡列（不帶縮圖，但兩個狀態標籤仍齊全）；每張 bubble 筆數上限依是否帶縮圖而不同（帶縮圖 8 筆／精簡列 24 筆）；多張 bubble 依實測 JSON 位元組大小切成最多 5 則訊息，超過容量的部分併入最後一張「還有 N 樣」提示卡（附【調整訂單】按鈕，網頁上能看到全部）；任何一則訊息實測仍超過 45KB（容量保護機制本身出狀況，理論上不該發生）就整個退回最精簡的純文字＋按鈕訊息。【調整訂單】（URI 開 `/live/orders`）只在還有「未採買且未付款」的商品時顯示；【我要匯款】（新 postback `action=remit_quickstart`，直接呼叫 `handleRemitStartLive`，不再問「連線／預購」）只在 Σowed>0 時顯示——兩者都是全域判斷，顯示在「還沒匯款」組每一張 bubble 底部，不是逐張各自判斷。

**查詢／修改網頁（`/live/orders`，第七節）**——`page.tsx`／`live-orders-view.tsx` 同步改成兩組（`unpaidItems`/`paidItems`）、每項同時顯示 `purchaseChip`/`paymentChip` 兩個標籤，頁面同時顯示「尚未匯款金額」「已匯款金額」「預計退款」三個摘要區塊。可修改規則同上（`purchased_quantity` 為空且 `paid_amount=0`）。

**我要匯款流程配合新模型（第八節）**——`handleRemitStartLive` 查詢改成不篩 `remittance_id`、改用 `owed>0` 判斷資格（含「以前匯過一次、賣家後來調高單價」的補差額訂單）；清單項目 `owed>0 且 paid_amount>0` 的另外標「補差額 NT$owed」；完成卡片文字依這批是否含補差額切換範本（新 key `remittance_done_topup`：「已記錄您的補款資訊...」，取代原本固定的 `remittance_done`）。選銀行／「我已經完成轉帳」／金額確認／末五碼／金額上限 100 萬這幾步完全沒動。

**後台（第九節）**——「社群連線訂單」卡片新增付款狀態徽章（跟既有「未付款/確認中/已付款」dropdown 是兩個獨立概念，刻意分開顯示避免混淆）；新增「有待補款」「有應退款」兩個快篩（記憶體篩選，跟既有「無法辨識價格」同一套機制）；頁面頂端新增「待補款 N 位・合計」「應退款 N 位・合計」統計列；「依客人統計」手風琴標頭新增「待收」「應退」兩個金額＋「標記已退款」/「取消標記」按鈕（範圍是這個客人在目前畫面選的場次篩選下）。匯款紀錄頁每筆新增一個「⟳」提示（`needsAdjustment`，這筆涵蓋的商品後來改價/缺貨導致現在又欠錢或該退錢），跟既有「⚠」金額不符提示是兩個獨立訊號。

**要動/新增的檔案**：新 migration `supabase/migrations/202610290003_community_livestream_settlement_model.sql`（完整 SQL 見下方小節，**還沒套用到任何環境**）；`src/lib/line/livestream-pricing.ts`（新增 4 支共用函式）；`src/lib/line/livestream-orders.ts`（查詢訂單整個重寫、匯款流程改用 owed 判斷、新增 `remit_quickstart` postback、完成卡片範本切換）；`src/lib/line/livestream-reply-templates.ts`（新增 `remittance_done_topup`）；`src/lib/line/flex-buttons.ts`（新增 `remit_quickstart` icon key）；`src/app/live/orders/page.tsx`／`src/components/live-orders-view.tsx`（兩組＋雙標籤）；`src/app/api/live/orders/update/route.ts`（鎖定條件）；`src/app/api/backend/community/livestream-orders/route.ts`（新欄位/新篩選）、`.../[id]/route.ts`（退款標記擋改價）、新增 `.../mark-refunded/route.ts`／`.../unmark-refunded/route.ts`；`src/app/api/backend/community/livestream-remittances/route.ts`（owed-based 未匯款/金額不符改用快照/POST 改呼叫 RPC）、`.../[id]/route.ts`（DELETE 擋補差額紀錄）；`src/app/api/backend/community/livestream-customer-summary/route.ts`（新增 `owedTotal`/`refundDueTotal`）；後台子模組 `.backend-product-publish/lily-backend.html`（付款狀態徽章、兩個快篩、統計列、標記已退款按鈕、匯款紀錄調整提示）。

**`202610290003` 已套用到 Staging（2026-10-29）並用真實資料完整驗證過**（下方「審查修正」小節發現兩個問題，已修正並再次驗證，這裡記錄的是修正後的最終驗證結果）：
- 結算公式（`computeLivestreamSettlement`）用真實 Staging 資料（直接呼叫 `GET /api/backend/community/livestream-orders`，不是純函式呼叫）驗證了 10 組代表性情境（未匯款、調高/調低單價、缺貨全額應退、部分應退、待採買項目補價、不需匯款、價格未定、結清、再次補款）全部通過；另外用純函式腳本驗證了含「已退款後又改價/改採買結果」在內的 20 項情境（見下方審查修正小節）。
- 查詢訂單容量：對同一位客人建立 70 筆真實訂單（50 筆未匯款＋20 筆已匯款），透過真實 LINE webhook（本機模擬簽章）觸發「查詢訂單」，驗證回覆切成 3 則訊息、每則都在 35KB 以內、內容正確分組。位元組大小切分演算法另外用獨立模擬腳本測了 1/8/9/25/40/60/61/120/121/250/300/1000/5000 筆，確認 5 則訊息上限與 overflow 提示的「還有 N 樣」筆數都正確（300 筆以內都不需要 overflow，超過約 700 筆才會觸發 5 則滿載）。
- 我要匯款補差額：一筆訂單先透過完整 LINE webhook 對話流程匯款一次（選銀行→確認轉帳→確認金額→末五碼），賣家調高單價後再跑一次同樣流程，確認兩筆匯款紀錄都存在、`expected_amount_at_submit` 只算差額、`paid_amount` 正確累加、完成卡片文字正確切換成「已記錄您的補款資訊...」。
- 併發：對同一筆訂單同時送出 10 個末五碼確認請求，確認只產生 1 筆匯款紀錄。
- 回歸：未綁定客人觸發「我要下單」被擋（顯示綁定卡片、不開啟下單模式）；綁定後能正常開啟下單模式；查詢訂單在 0 筆/1 筆訂單時都不出錯。
- 後台真實畫面（Playwright + 系統 Chrome 截圖）：社群連線訂單卡片的「需補款 NT$」「預計退款 NT$」徽章、頁面頂端「待補款 N 位・合計」「應退款 N 位・合計」統計列、依客人統計的「待收」「應退」金額與「標記已退款」按鈕、匯款紀錄的「⟳」調整提示，全部在真實資料上截圖確認正確。
- `npx tsc --noEmit`／`npx eslint`（全部改動檔案）／`npm run build` 全部通過；後台 `lily-backend.html` 的 4 段 inline `<script>` 都用 `node --check` 確認語法正確。

**還沒驗證到的部分**：真實 LINE App 裡的排版/顏色、postback 實際行為（跟先前所有輪次一樣的既有限制，本機只能用模擬 webhook + 本機停用推播驗證邏輯是否正確）。

**已知殘留測試資料**：`Utest_regression_session`（`community_livestream_sessions`）因為 `community_line_bot_states` 沒有 DELETE 權限（FK `community_line_bot_states_order_session_id_fkey` 擋住），這輪驗證留下的場次刪不掉；其餘測試資料（訂單/匯款紀錄/`schedule_settings` 收款帳號設定）都已清乾淨並確認過。使用者可在 Supabase SQL Editor 跑（bot_states 清乾淨後場次就能刪）：

```sql
delete from public.community_line_bot_states where line_user_id like 'Utest_%';
delete from public.community_livestream_sessions where name like 'Utest_%';
```

#### migration 202610290003 完整 SQL（已套用到 Staging，2026-10-29）

完整內容見 `supabase/migrations/202610290003_community_livestream_settlement_model.sql`（檔案較長，這裡不重複貼出，內容涵蓋：新增 `paid_amount`/`refunded_at`/`refunded_amount` 三欄位＋既有資料回填、`submit_livestream_remittance` 改寫、新增 `mark_livestream_customer_refunded`/`unmark_livestream_customer_refunded`，檔案最下方附了回填驗證 SQL 給使用者在套用後核對）。**還沒套用到正式環境。**（`mark_livestream_customer_refunded` 這支函式本體已經被下方「審查修正」小節的 `202610290004` 覆蓋，正式環境要連續套用 `202610290003`、`202610290004` 兩個檔案。）

### 第三版 階段二 審查修正（2026-10-29，`202610290003` 套用後使用者審查發現）

使用者審查時發現兩個問題。**`202610290003` 已經套用到 Staging，不能再改那個檔案**，SQL 修正改用追加的 `supabase/migrations/202610290004_fix_refund_marking.sql`（`create or replace function` 只覆蓋 `mark_livestream_customer_refunded`，參數/回傳型別不變，不需要先 drop）。**這份已套用到 Staging 並驗證過，還沒套用到正式環境。**

**問題 1（程式碼）：已退款後再改價，補款被隱藏。** `computeLivestreamSettlement` 原本在 `refundedAt` 有值時，不管 `shouldPay`/`paid_amount` 當下算出來是多少，直接把 `owed`/`refundDue` 蓋成 0、只顯示「已退款」。情境：客人付 200、缺貨、賣家標記退款（`paid_amount` 被設成 `shouldPay`＝0）；之後賣家發現其實有貨，補採買結果、甚至調高單價，使 `shouldPay`（例如 300）> `paid_amount`（0）——修正前畫面仍然顯示「已退款」，客人「我要匯款」清單看不到這筆，賣家收不到款。修正：`owed`/`refundDue` 永遠先照公式算，不被 `refundedAt` 覆蓋；付款標籤判斷順序改成：`owed>0` → 未匯款／需補款；`refundDue>0` → 預計退款；兩者都是 0（真的結清）時才看 `refundedAt`／有效單價決定顯示「已退款」「價格未定」還是「已匯款」。`group`（還沒匯款／已匯款分組）跟著這個新順序走。連帶修正查詢訂單聊天室 `allPaidRefunded`（已匯款組底部要不要顯示「已退款」）的判斷依據，從「`refunded_at` 是否有值」改成「目前算出來的標籤是否真的是已退款」，避免同一組裡有「已退款後又重新出現欠款」的項目時，整組金額摘要顯示錯誤。已用 Staging 真實資料重現這個 bug（用真實 `mark_livestream_customer_refunded` RPC 標記退款，再透過真實 PATCH 路由調高單價，確認修正前的邏輯會顯示錯誤、修正後正確顯示「需補款 NT$100」）並驗證修正後的 4 個步驟（標記退款→顯示已退款→改價被退款標記擋下→取消標記後改價成功→正確顯示需補款）全部通過。

**問題 2（SQL，`202610290004`）：`mark_livestream_customer_refunded` 沒辦法處理「已經標記過、後來又重新出現應退款」的項目。** 原本的 `where` 子句含 `refunded_at is null`，代表一筆訂單只能被標記退款一次——已經標記過的項目，之後如果又因為賣家調整單價/採買結果而重新出現 `refundDue>0`，點「標記已退款」按鈕沒有任何效果（`where` 子句直接把這筆排除在外，RPC 回傳 `count=0`）。修正：拿掉 `refunded_at is null` 條件，改成「只要 `refundDue>0` 就處理」；`refunded_amount` 改成累加（`coalesce(refunded_amount, 0) + 這次的 refundDue`），`refunded_at` 更新成最近一次標記的時間。標記後 `paid_amount` 會等於當下的 `shouldPay`、`refundDue` 變回 0，重複呼叫（沒有新的應退款）天然不會再次處理到這筆，維持原本「單一 UPDATE、where 子句本身保證冪等」的設計精神。`unmark_livestream_customer_refunded` 不用改——`refunded_amount` 變成累加值之後，取消標記（把累加金額一次加回 `paid_amount`、清空兩個欄位）自然變成「還原到這筆訂單第一次被標記退款之前的狀態」，後台「標記已退款」/「取消標記」的確認視窗文字已經補充這個說明。已用 Staging 真實資料重現這個 bug（用真實 RPC 第一次標記成功、調低單價產生新的 `refundDue`、第二次呼叫真實 RPC 確認 `count=0`，證實問題存在），並用等價的 read-only 查詢驗證 `202610290004` 的新公式（`refunded_amount` 正確累加、`paid_amount` 正確設成新的 `shouldPay`）——沒有真的套用這份還沒套用的 migration，照專案既有的「兩層驗證法」（重現 bug＋等價查詢驗證新邏輯）處理。

**連帶驗證（跟兩個問題一起做的回歸測試，全部用 Staging 真實資料）**：階段二原本的 16 項結算情境（含新增的 4 項「已退款後狀態又改變」情境，共 20 項）全部通過；70 筆查詢訂單容量整合測試、真實補差額匯款流程、10 併發送出只成功一筆、核心流程回歸（未綁定擋下單/查詢訂單 0 筆與 1 筆）全部重跑一次確認沒有退化；後台三張真實截圖（badge／標記已退款按鈕／調整提示）確認無誤。

**`202610290004` 已套用到 Staging（2026-10-29）並用真實資料完整驗證過**：標記退款→立即重複標記是 no-op（`count=0`，冪等）→調低單價重新出現 `refundDue`→再次標記成功（`count>0`，修正前這步會被擋下）→`paid_amount` 正確更新成新的 `shouldPay`、`refunded_amount` 正確累加（兩次 `refundDue` 相加，不是覆蓋）→取消標記一次還原成第一次標記前的 `paid_amount`（累加金額一次加回、兩個欄位清空）——6 項全部通過。

**還沒驗證到的部分**：真實 LINE App 排版/行為（既有限制，跟先前所有輪次一樣）。

#### migration 202610290004 完整 SQL（已套用到 Staging，2026-10-29）

完整內容見 `supabase/migrations/202610290004_fix_refund_marking.sql`（只用 `create or replace function` 覆蓋 `mark_livestream_customer_refunded` 一支函式，檔案最下方附了套用後的驗證 SQL）。**還沒套用到正式環境**（正式環境要連續套用 `202610290003`、`202610290004` 兩個檔案）。

### 連線代購 小調整四項（2026-10-29）

四個小修正，不動 migration/資料表，只改程式碼跟文案，只部署 **Staging**。

**一、「取消這項」按鈕改膠囊樣式**——`src/components/live-orders-view.tsx`（`/live/orders` 客人調整訂單頁）跟 `src/components/member-livestream-orders.tsx`（會員「我的訂單」連線下單分頁）兩處的按鈕統一改成 `rounded-full bg-red-100 px-3 py-1.5 text-xs font-bold text-[#111]`，用 `ml-auto`／既有的 flex 排列讓整顆靠右；`live-orders-view.tsx` 已標記取消的狀態（`item.removed`）底色換成更深一階的 `bg-red-300` 跟一般的 `bg-red-100` 做出區分，文字維持黑色、內容不變（「已標記取消（再按一次還原）」）。

**二、匯款完成訊息補「【以上商品】」**——`src/lib/line/livestream-reply-templates.ts` 的 `remittance_done`／`remittance_done_topup` 兩則預設文字前面加「【以上商品】」。查過 Staging 的 `schedule_settings`（type=`community-livestream-reply-templates`）**完全沒有存過任何自訂內容**（後台從沒被存過這組設定，目前用的就是程式碼預設值），不需要另外在後台手動更新。順便發現並修正一個既有缺口：`.backend-product-publish/lily-backend.html` 的回覆文案設定畫面（`COMMUNITY_LIVESTREAM_REPLY_TEMPLATE_GROUPS`/`_LABELS`/`_VARS`）**原本漏掉 `remittance_done_topup`**——階段二新增這個 key 時忘記同步登記進後台設定畫面，導致賣家在後台「訊息文案設定」完全看不到、也編輯不到這一則（只看得到 `remittance_done`）。這輪一併補上分組/標籤（「匯款申報已收到（這筆是補差額）」）/變數（`{{金額}}`）三處設定，兩則匯款完成文案現在都能在後台編輯。

**三、`/live/confirm` 單價輸入框縮字**——`src/components/live-confirm-form.tsx` 約 204 行，輸入文字跟 placeholder 從 `text-sm` 改成 `text-xs`，框本身尺寸不變。已確認 `/live/orders`（`live-orders-view.tsx`）沒有同樣的單價輸入框（那個頁面單價是唯讀 `<span>`，本來就是 `text-xs`），不是同一個問題，沒有改。

**四、查詢訂單卡片單價與狀態標籤同一行**——`src/lib/line/livestream-orders.ts` 的 `buildQueryItemRow`：原本商品名稱一行、「NT$單價 × 數量」自己一行、兩個狀態標籤再自己一行（三行），改成商品名稱一行＋「價格（左，flex:1，可換行）＋ 兩個狀態標籤（右，flex:0，不換行）」同一行（兩行）。部分採買時數量文字從「買到 X（訂 Y）」縮短成「買到 X」，省空間也配合新版面。有縮圖／精簡列（超過 60 筆之後無縮圖）兩種版型都改了。

**已驗證（Staging 真實資料，含 Playwright 截圖）**：
- 查詢訂單卡片：重跑既有的 70 件商品（50 未匯款＋20 已匯款）容量測試，改版後切成 3 則訊息、最大 31.9KB（舊版本是 32.2KB，新版面因為拿掉「（訂 Y）」文字，實際還略小），都在 35KB 門檻內，訊息數沒有超過 5 則。
- `/live/confirm`：截圖確認單價輸入框文字變小、placeholder「單價（必填）」在 390px 寬度下不貼邊。
- `/live/orders`：截圖確認「取消這項」淺紅膠囊靠右、點擊後正確切換成深紅「已標記取消（再按一次還原）」。
- 會員「我的訂單」連線下單分頁：用 Supabase Admin API 建立測試會員帳號＋綁定測試 LINE 身分，真的登入後截圖，確認「取消這項」跟 `/live/orders` 長得一樣（淺紅底黑字膠囊），測試帳號已刪除。
- `npx tsc --noEmit`／`npx eslint`（全部改動檔案）／`npm run build` 全部通過；後台 4 段 inline script 語法檢查過。

**還沒驗證到的部分**：真實 LINE App 裡查詢訂單卡片的實際排版（跟先前所有輪次一樣的既有限制，本機只能用模擬 webhook 驗證 Flex JSON 結構跟位元組大小，沒辦法看到 LINE 客戶端實際怎麼畫）。

### 連線代購新增商品分類（一般商品／扭蛋）v2（2026-10-29～10-30）

每件連線商品現在分成「一般商品」或「扭蛋」兩種分類，仍然都是連線商品；匯款不分類——客人按「我要匯款」時兩種分類的欠款合併成同一筆。只部署 **Staging**；Production 的 migration 由使用者自己貼，詳見下方。

**一、新 migration（`202610290005`，已套用到 Staging）**：
- `community_livestream_orders` 新增 `product_category text not null default 'general'`＋CHECK 限制 `in ('general','gacha')`。既有訂單全部自動變成 `general`（加欄位時帶常數 DEFAULT，不用額外跑 `UPDATE` 回填）。
- 重寫 `submit_livestream_order`（以 `202610280003` 版為基礎，保留「送出後關閉下單模式」行為）：`p_items` 每項多一個選填 `category`——用 jsonb 的 `?` 既有鍵判斷運算子區分「完全沒帶這個欄位」（維持該列原值）跟「帶了但不是 `general`/`gacha`」（當 `general` 處理，不讓整筆送出失敗）兩種情況。

**二、確認頁（`/live/confirm`）**：每件商品數量/單價旁加「扭蛋」勾選框（`accent-penguin-pink-dark`，預設不勾），送出時一併帶分類給 `/api/live/confirm/submit` → RPC；API 端有自己的 `sanitizeCategory`（只認 `'gacha'`，其餘一律 `'general'`），不信任前端。

**三、調整頁（`/live/orders`）**：可編輯項目（未採買且未付款）可勾選分類；已採買/已付款項目唯讀，只在 `category==='gacha'` 時商品名稱旁顯示「扭蛋」小字，一般商品不顯示任何東西。`/api/live/orders/update` 的 `sanitizeCategory` 這輪修正一個風險：**沒帶 `category` 欄位時不再預設洗成 `general`**，改成完全不更新那欄——避免舊頁面快取送出的請求把客人已經勾好的「扭蛋」蓋回「一般商品」。有帶但不合法的值仍當 `general` 處理。

**四、LINE 匯款流程**：「我要匯款」關鍵字現在跟查詢訂單卡片的【我要匯款】按鈕（`remit_quickstart` postback）一樣，直接呼叫 `handleRemitStartLive`，不再回「連線／預購」兩顆按鈕的選擇卡片。原本建這張選擇卡片的 `handleRemittanceTrigger` 函式已刪除；`handleRemitStartPreorder`、postback `remit_start&kind=preorder`、範本 `remittance_choose_kind` 三者都刻意保留在程式碼裡（只是現在沒有任何畫面會再觸發），之後要重新開放「預購」匯款可以直接接回去。查詢訂單卡片本身（不顯示分類）、其餘匯款步驟（選銀行/確認轉帳/末五碼）完全沒動。

**五、後台「社群連線訂單」**：篩選區新增「一般商品」「扭蛋」快篩（沿用既有的單選快篩機制 `toggleCommunityLivestreamQuickFilter`，跟其他篩選同時成立，AND 條件，點第二次清回「全部」）；訂單列只在 `category==='gacha'` 時顯示小標籤；展開編輯區新增分類下拉，沿用既有的 `patchCommunityLivestreamOrder`。GET/PATCH 兩支 API 都新增 `category`/`productCategory` 的驗證與篩選，不合法值一律忽略（PATCH）或不套用該條件（GET）。後台只有一個「社群連線訂單」清單頁，沒有獨立「採買」頁，這個篩選已經涵蓋採買情境，不用重複做。

**已用 Staging 真實資料驗證過（直接呼叫 RPC/API，非純函式測試）**：
- 勾選「扭蛋」送出 → `product_category='gacha'`；不勾 → `'general'`。
- `p_items` 項目沒帶 `category` 欄位 → 維持該列原值（測過「原本是預設 general」跟「原本已經是 gacha」兩種情況，都正確維持，不會被洗掉）；帶了不合法值（例如 `"weird"`）→ 當 `general`，且不影響同一批其他項目送出成功。
- 調整頁鎖定：已標記採買的項目直接對 `/api/live/orders/update` 的 guarded update 送出分類變更，確認回傳 0 筆、資料庫完全沒被改動；未鎖定項目送出「不帶 `category` 欄位」的請求，確認分類維持原值（驗證了這輪的修正 3 項，不是舊的「沒帶就洗成 general」行為）。
- 後台篩選：`productCategory=gacha`/`general` 分別回傳正確筆數（3/1，跟測試資料建立時的分類一致），跟 `paymentStatus=unpaid` 同時帶上確認 AND 語意正確；PATCH 分類（賣家改分類）確認後立即反映在篩選結果；PATCH 帶不合法分類值＋合法的 `notes` 欄位，確認分類不變、`notes` 正常寫入（不合法值不會讓整次 PATCH 失敗）。
- `npx tsc --noEmit`／`npx eslint`（全部改動檔案）／`npm run build` 全部通過；後台 4 段 inline `<script>` 都用 Node `vm.Script` 確認語法正確。
- 測試資料（`Utest_category_v2_...` 開頭的 4 筆訂單、1 個測試場次）已清乾淨；唯一殘留是 1 筆 `community_line_bot_states`（同一個已知限制——見上方「已知限制：Staging 資料庫殘留的少量測試資料」，`service_role` 對這張表沒有 DELETE 權限），已用 UPDATE 清空內容（`order_mode`/`remit_step` 等欄位全部 null），不影響任何功能，可用上面小節附的 SQL 一起清掉。

**還沒驗證到的部分**：這輪本機環境沒有瀏覽器自動化工具（無 Playwright、無 Claude Browser/Chrome 擴充），**沒有拍手機寬度截圖**，確認頁/調整頁/後台篩選區的實際排版（扭蛋勾選框在 375px 寬度是否換行、後台兩顆新按鈕是否擠爆篩選列）只靠程式碼審視沒有實機/截圖驗證，請使用者實際在手機瀏覽器開一次 `/live/confirm`、`/live/orders`、後台「社群連線訂單」確認。另外，受限於同一個環境限制，「我要匯款」直接進連線流程、70 筆查詢訂單容量沒有退化，這兩項這輪是**用程式碼讀取確認**（文字關鍵字分支跟卡片按鈕 postback 現在呼叫同一支函式 `handleRemitStartLive`；查詢訂單卡片 `handleOrderManageTrigger` 的 select 欄位跟版面這輪完全沒被改到），不是像前幾輪一樣用模擬 webhook 實際跑過一次。

**`202610290005` 後續狀態**：已由使用者在正式 Supabase 套用並驗證（見上方 baseline 第 8 行「Production」），正式環境也已部署這輪的分類功能。

### LINE 匯款／下單體驗調整 ＋ 手機版後台三項（2026-10-30）

只部署 **Staging**；不動 Production Supabase/Apps Script/Vercel env。跟上一輪（一般商品／扭蛋分類 v2）分開 commit，兩輪都動到 `lily-backend.html`／`livestream-orders.ts`，但彼此是獨立的 commit，不是同一次改動。

**一、LINE 客人端（`src/lib/line/livestream-orders.ts`、`livestream-bank-info.ts`）**：
1. 複製帳號按鈕的剪貼文字補上銀行代號（`LIVESTREAM_BANK_ACCOUNT_CODES`：中信 822／富邦 012／國泰 013），格式「代號 空格 帳號」；帳號本來就以代號開頭時不重複加；後台存的帳號文字本身不動，代號只在複製時附加在前面。
2. 「傳好了」原本在 3 處是 Quick Reply（下單歡迎 `order_welcome`、收到第一張照片的 `order_photo_first`、閒置關閉提醒 `order_idle_closed` 且有保留照片時），這輪統一改成跟其他卡片一樣的 Flex 按鈕（新函式 `buildPhotoConfirmBubble`／`photoConfirmButtonSpec`，共用一份），按鈕送出的文字仍然用 `photo_confirm` 關鍵字組第一個詞（不寫死「傳好了」）；連續傳圖只在第一張回覆一次的 `order_burst_replied` 機制完全沒動。
3. 選銀行（`handleRemitStartLive`）原本是文字訊息 + Quick Reply，改成獨立一則 Flex 訊息（說明文字在上、每家銀行一顆按鈕在下，`buildCuteButtonFooter`），跟商品清單那則 bubble 分開——這樣商品清單再長也不會把按鈕擠掉或截斷（已用 70 件商品實測，見下方驗證）。postback 資料 `action=remit_bank&bank=<key>` 與後續流程完全沒動。
4. 匯款商品清單（`buildRemitItemBlock`）每項改成「NT$單價 × 數量 = NT$小計」，不管有沒有採買都用同一種顯示，拿掉「（還沒採買，用訂購數量估算）」文字；單價用 `seller_unit_price ?? customer_unit_price ?? unit_price`、數量用 `purchased_quantity ?? quantity`，跟結算公式一致；沒有任何單價時維持只顯示「數量 N」（目前這個分支在 `handleRemitStartLive` 的呼叫路徑下實際上不會被走到，因為 `owed>0` 的篩選條件本身就要求有效單價不是 null，但程式碼仍保留這個分支以符合規格文字要求，萬一之後有其他呼叫路徑就不用再補)。

**二、手機版後台（`.backend-product-publish/lily-backend.html`）**：
5. 底部導覽「社群」與總覽頁「社群管理」捷徑，原本開 `community-orders`（社群訂單/記事本），改成開 `community-livestream-orders`（社群連線訂單）。高亮邏輯 `mobileNavKeyForSection` 本來就用 `name.startsWith('community-')` 判斷，兩個頁籤都算「社群」群組，不用改。「社群訂單」頁沒有被刪除也沒有新增額外入口，手機版一樣從「更多」進入——`buildMobileModuleSheet` 是動態抓 `.sidebar-menu` 裡全部 `[data-module-item-key]` 項目，兩個頁籤的 `data-module-item-key` 都還在側邊選單 DOM 裡，「更多」清單本來就會列出兩者，不用補。
6. 社群連線訂單頂部工具列（關鍵字設定/文案設定/收款帳號設定/匯入/匯出/重新整理/批次編輯/依客人統計，共 8 顆）：手機版原本套用全站通用的 `.page-header .toolbar { grid-template-columns: repeat(2, minmax(0,1fr)) }`，變成每排 2 顆、4 排；新增更高優先度的 `.page-header .toolbar.community-livestream-toolbar` 覆蓋成 4 欄，變成每排 4 顆、2 排。搜尋輸入框跟搜尋按鈕這輪合併進同一個 `.backend-member-filter-field`（新 class `.community-livestream-search-row`，桌面版單純變成 flex 排列、視覺跟以前一樣；手機版搜尋按鈕另外用 `.community-livestream-search-btn` 改成 `aspect-ratio:1/1` 的方形、跟輸入框同高，不會再被 2 欄 grid 拆到不同格或擠到換行）；清除（橡皮擦）按鈕沒有被動到。
7. 「訊息文案設定」（社群連線訂單頁）跟「LINE 通知文案設定」（社群訂單/記事本頁）兩個彈窗共用同一套 `.community-line-template-row`/`-list` CSS——根因是 grid/flex item 預設 `min-width:auto`，遇到 `white-space:nowrap` 的文案預覽欄位時會被撐到文案的完整不換行寬度，手機窄螢幕下整個 modal 被撐寬，編輯按鈕被推到畫面外要左右拖才看得到。修正：`.community-line-template-row`、新 class `.community-line-template-row-info`（取代原本的 inline `style="min-width:0;"`，兩處渲染函式都已同步改用這個 class）都補上 `min-width:0`；`.modal-body` 在手機版額外補 `overflow-x:hidden` 當保底。因為 CSS class 是共用的，兩個彈窗一次修好，不用各自補。

**已驗證（本機 `npm run dev` + HMAC 模擬 webhook，Staging 真實資料庫，`Utest_` 開頭測試資料，完成後已清除）**：
- 複製帳號：Staging 原本沒有存收款帳號設定，這輪暫時寫入三組測試帳號（中信「1234567890」不含代號、富邦「0123456789」已經以代號開頭、國泰「822999888777」不含自己的代號但剛好以別家代號開頭）驗證兩個分支：選中信收到 `clipboardText:"822 1234567890"`（補上代號）；選富邦收到 `clipboardText:"0123456789"`（已經有代號，沒有重複加）。測完已刪除這筆測試設定，Staging 收款帳號設定還原成「尚未設定」的原狀。
- 「傳好了」：用真實 webhook 分別觸發「我要下單」（`order_welcome`）跟閒置逾時提醒（`order_idle_closed`，手動回填 `order_last_activity_at` 到 20 分鐘前）兩條路徑，兩邊都收到 Flex 按鈕（`action:{type:"message",text:"傳好了"}`），不是 Quick Reply；收到照片那條路徑（`order_photo_first`）因為本機沒有設定 `LINE_CHANNEL_ACCESS_TOKEN`、圖片下載在第一步就會失敗，沒辦法端到端觸發，但它呼叫的是同一支 `buildPhotoConfirmBubble`，前兩條路徑已經證明這支函式本身正確。
- 選銀行：「我要匯款」收到的第二則訊息是獨立 Flex bubble，footer 有 3 顆銀行按鈕（postback 正確）；用 70 筆測試訂單（每筆單價 100~169 遞增）重新觸發，商品清單那則訊息約 24.1KB、選銀行那則約 1.9KB，3 顆按鈕都完整在內，沒有被截斷或擠掉。
- 匯款清單小計：單價 250、數量 3 的測試商品，收到的文字是「NT$250 × 3 = NT$750」。
- 後台 4 段 inline `<script>` 都用 Node `vm.Script` 確認語法正確；`npx tsc --noEmit`／`npx eslint`（全部改動檔案）／`npm run build` 全部通過。

**還沒驗證到的部分**：本機環境沒有瀏覽器自動化工具（無 Playwright、無 Claude Browser/Chrome 擴充），**沒有拍手機 375px/430px 截圖**，第 5～7 項（底部導覽高亮、頂部工具列 4 欄排版、搜尋列方形按鈕、文案設定彈窗長文案區、「更多」選單內的社群訂單）只靠程式碼/CSS 審視，沒有實機畫面驗證，請使用者自己在手機瀏覽器開一次 `/backend` 確認；桌面寬度這輪沒有刻意改動任何桌面版 CSS，理論上不受影響，但同樣沒有截圖佐證。

### 確認訂單頁文案調整（2026-10-30）

只動 `src/components/live-confirm-form.tsx`（`/live/confirm`），純文字/排版，不動 migration、不動後台、只部署 Staging。
- 標題原本固定「確認訂單」，改成顯示場次名稱（`sessionName`，頁面載入當下 `getCurrentSession()` 查到的進行中場次），沒有場次名稱時退回顯示「確認訂單」。
- 副標題原本「場次名稱・預設每個商品 1 個，不是商品的照片請按移除」，改成只顯示「請調整商品數量，扭蛋商品請打勾」，場次名稱不再出現在副標題（已經移到標題）。
- 移除黃色提示框（`#fff9df` 底、「每張都要填單價...」文字），標題/副標題/商品列表之間沿用既有的 `mt-1` 間距，移除後沒有多出空白。
- 單價輸入框提示字、每張的「移除」按鈕、「扭蛋」勾選框、底部列、送出後的完成畫面全部沒有動。

**已驗證**：用自己簽的 `order-confirm` magic-link token（跟 `livestream-magic-link.ts` 同一套 HMAC 演算法）直接打本機 `/live/confirm?token=...`，對一個真實建立、進行中的測試場次（`Utest_場次文案測試`）、一筆測試 staged 照片，確認渲染出來的 HTML：`<h1>` 顯示場次名稱（不是「確認訂單」）、`#fff9df` 字串在頁面 HTML 裡完全找不到（黃色框已移除）、副標題文字是新文案「請調整商品數量，扭蛋商品請打勾」。沒有場次名稱時退回顯示「確認訂單」的分支是單純的 `sessionName || "確認訂單"` 三元運算，型別檢查已過，沒有另外用空場次情境重複驗證（會需要先讓目前唯一能進行中的測試場次失效才能測，為了這個分支額外去干擾剛驗證過的場次設定不值得）。`npx tsc --noEmit`／`npx eslint`／`npm run build` 全部通過。測試資料（場次、staged 照片）已刪除確認乾淨。

**還沒驗證到的部分**：本機環境沒有瀏覽器自動化工具（無 Playwright、無 Claude Browser/Chrome 擴充），**沒有拍手機 375px/430px 截圖**，版面間距（移除黃色框後有沒有多餘空白）只用瀏覽器實際渲染的 HTML/CSS class 推斷，沒有視覺截圖佐證，請使用者自己在手機瀏覽器開一次確認。

### 社群連線訂單卡片改版（2026-10-30）

只動 `.backend-product-publish/lily-backend.html` 的 `buildCommunityLivestreamOrderCardHtml`（卡片 HTML 樣板）跟對應 CSS，不動 migration、不動主專案任何檔案，只部署 Staging。

- **標題列**：商品名稱（扭蛋加小標籤）獨佔最上面一行，編輯／刪除兩顆按鈕移到右上角，改成卡片的直接子元素（`.community-livestream-card-head`），不再包在會被展開/收合切換隱藏的 `.community-livestream-summary` 裡——**這修正了一個舊版就存在的問題**：舊版編輯/刪除按鈕原本跟在 `.community-livestream-summary-status-row` 裡，展開編輯區時整個 `.community-livestream-summary` 會被 `display:none`，等於展開後反而找不到按鈕可以點回去收合（只能靠別的方式離開），改版後編輯/刪除永遠可見，點編輯本身還是同一個 `toggleCommunityLivestreamCard`，可以展開也可以收合回去。
- **內容列**：灰色小字只顯示客人的社群暱稱／IG（沒有綁定退回 LINE 顯示名稱），拿掉綠色「社群暱稱」標籤跟 LINE 名稱那行——新函式 `communityLivestreamWhoText`，跟「依客人統計」「匯款紀錄」共用的 `communityBindingLineHtml`（仍然顯示標籤＋LINE 名稱）刻意分開，不影響那兩處。
- **算式**：「數量 × 單價 = 總價」這行的數量永遠是**下單數量**（一般模式下改成純文字 `<span>`，不可編輯；要改數量要展開編輯區），總價永遠是「下單數量 × 單價」，按 ✓／✗ 或填「買到 N」都不會變。**展開編輯區的「總價」欄位**才繼續顯示「買到幾個（還沒採買用訂購數量）× 單價」的實際應收，是唯一顯示實際應收的地方——跟摘要區算式是兩個分開的數字，公式都沒變，只是 DOM 位置跟更新時機分開了。
- **按鈕列**：✓（全部買到，寫入訂購數量）／✗（沒買到，寫入 0）／「買到 N」自填輸入框（原本在卡片右上角，這輪搬到這裡）三個都呼叫既有的「買到幾個」寫入函式（一般模式 `patchCommunityLivestreamPurchasedQuantity`／批次編輯模式 `stageCommunityLivestreamFieldChange`），沒有新 API。✓／✗ 會依目前「買到幾個」是否剛好等於訂購數量／等於 0 顯示實心高亮，再點一次已經高亮的那顆會送出空字串，重設回「未採買」——新共用函式 `communityLivestreamPurchasedQtyActionJs` 負責組這顆按鈕當下該送的值，初次渲染跟按下後的免刷新局部更新共用同一份邏輯，不會兩邊算出不一樣的值。
- **批次編輯模式**（`communityLivestreamBulkEditEnabled`）：摘要區的數量這輪在一般模式下是文字，但**批次編輯模式會自動換回輸入框**（`summaryQtyField` 依模式二選一），維持原本「摘要區直接改數量、不用展開每張卡片」的既有機制，暫存（`communityLivestreamBulkEditChanges`）跟「保存全部修改」完全沒動。
- **免刷新局部更新**：`patchCommunityLivestreamUnitPrice`／`patchCommunityLivestreamQuantity`／`patchCommunityLivestreamPurchasedQuantity`／`stageCommunityLivestreamFieldChange` 四支都拆成「摘要區總價（永遠下單數量×單價）」跟「展開區總價（實際應收）」兩個分開計算、分開寫回 DOM 的值——改單價/數量時兩者都要更新；改買到幾個時**只動展開區，摘要區完全不碰**（符合「按 ✓✗ 不改變摘要區數量跟總價」的要求）；買到幾個改變時另外重算 ✓／✗ 的高亮 class 跟 `onclick` 屬性（用 `setAttribute` 直接改，不是重繪整張卡片）。

**已驗證**（本機沒有瀏覽器自動化工具，用 Node `vm` 直接把 `lily-backend.html` 裡 `buildCommunityLivestreamOrderCardHtml`／`communityLivestreamWhoText`／`communityLivestreamPurchasedQtyActionJs` 三支函式的原始碼抽出來、餵假的 `escapeHtml`/`quoteJs`/`storefrontMoney` 等依賴函式執行，不是憑空讀程式碼判斷）：
- 5 種合成情境（一般商品未採買／扭蛋全部買到／部分買到／缺貨買到 0／超長暱稱）＋批次編輯模式，逐一確認：扭蛋標籤只在 `category==='gacha'` 時出現在標題；`who` 正確顯示暱稱或退回 LINE 名稱；摘要區數量一般模式是文字 span、批次模式是輸入框；摘要區總價永遠＝下單數量×單價；✓／✗ 的 `active` class 正確對應買到幾個是否等於訂購數量／0；展開區總價正確＝（買到幾個或訂購數量）×單價。
- 真實端到端：在 Staging 建立 1 個測試場次＋2 筆真實訂單（一般商品、扭蛋全買）＋1 筆測試社群暱稱綁定，呼叫真實的 `GET /api/backend/community/livestream-orders` 拿到跟正式環境一模一樣的 JSON 形狀，把這個真實回應物件餵進上面抽出來的函式，確認算出來的 HTML 跟合成測試的結論一致（暱稱正確、✓ 高亮正確、總價正確）。
- 真實 PATCH 回合測試：對一筆訂單呼叫真實 PATCH 設 `purchasedQuantity:3`（等於訂購數量，模擬點 ✓），確認資料庫 `purchasedQuantity=3`、`purchaseStatus='bought'`；再呼叫一次設 `purchasedQuantity:null`（模擬再點一次已高亮的 ✓，取消回未採買），確認正確重設成 `purchasedQuantity=null`、`purchaseStatus='not_bought'`。
- 後台 4 段 inline `<script>` 都用 Node `vm.Script` 確認語法正確。
- 測試資料（2 筆訂單、1 個場次、2 筆社群暱稱綁定）已刪除確認乾淨。

**還沒驗證到的部分**：本機環境沒有瀏覽器自動化工具（無 Playwright、無 Claude Browser/Chrome 擴充），**完全沒有拍手機/桌面截圖**——規格要求的「按鈕列不被擠到換行、暱稱很長時不撐破版面、桌面寬度沒壞」這幾項純粹是 CSS 排版/視覺問題，上面的 Node 驗證只能確認 HTML 結構跟資料正確，無法確認瀏覽器實際渲染出來的樣子，請使用者務必自己在手機（375px/430px）跟桌面寬度各開一次 `/backend` → 社群連線訂單確認實際排版，尤其是超長暱稱跟按鈕列在窄螢幕下的換行狀況。

### 連線代購 LINE 匯款流程按鈕微調（2026-10-30）

只動 `src/lib/line/flex-buttons.ts`、`src/lib/line/livestream-orders.ts`，不動 migration、不動後台子模組，只部署 Staging。

- **選銀行三顆按鈕排同一行**：`buildCuteButtonFooter` 新增選用參數 `perRow`（預設 2，所有既有呼叫端都沒傳、行為完全不變）。選銀行這則改傳 `3`——3 家都有填帳號時三顆同一行、各自 `flex:1` 平分；只有 1～2 家有填帳號時，因為每行最多塞 `perRow` 顆，1 顆或 2 顆的結果跟改之前完全一樣（1 顆滿版、2 顆同行）。`buildCuteButton` 新增選用參數 `fontSize`，只在一行真的湊到 3 顆以上時從預設 `sm` 縮成 `xs`，避免銀行名稱＋代號被截斷或換行；1～2 顆的其他卡片字級不受影響。按鈕文字改成「銀行簡稱 + 代號」（例如「中信 822」「富邦 012」「國泰 013」），代號取自既有的 `LIVESTREAM_BANK_ACCOUNT_CODES`；postback 的 `data`/`displayText` 維持原樣。
- **複製帳號只複製帳號本身**：`clipboardText` 改回只放帳號原始字串，不再補銀行代號——`withBankCode` 這個函式已經整支刪除（第一次加代號前綴是上一輪的改動，這輪確認客人反而要複製出純帳號貼到轉帳頁面，所以撤掉）。複製按鈕的 `label`／`action.label` 改成「複製中信 822 帳號」這種「複製 + 銀行簡稱 + 代號 + 帳號」格式，讓客人在畫面上看得到代號方便核對是哪一家，但點下去複製到剪貼簿的只有帳號。

**已驗證**：這輪是純資料結構調整（回傳的 Flex JSON 長什麼樣），不需要瀏覽器就能驗證，不是「沒工具所以跳過」。寫了一支腳本直接呼叫 `buildCuteButtonFooter(buttons, 3)`，分別餵 3/2/1 顆銀行按鈕，確認輸出的 JSON：
  - 3 顆：一個 `horizontal` row 裡 3 個 box，每個 `flex:1`，文字 `size:"xs"`（例如「中信 822」「富邦 012」「國泰 013」，三個都在同一行、沒有換行到第二行）。
  - 2 顆：一個 row 裡 2 個 box，`flex:1`，文字 `size:"sm"`（跟改之前的輸出一致）。
  - 1 顆：沒有 row 包裝，單顆滿版，文字 `size:"sm"`（跟改之前的輸出一致）。
  `npm run build` 通過。`withBankCode` 刪除後確認專案內沒有任何地方還在呼叫它。

**還沒驗證到的部分**：沒有在真實 LINE 對話裡實際點過這些按鈕（需要真人帳號加好友、本機沒有 LINE 官方帳號可操作的測試環境），上面的 JSON 層驗證無法確認 LINE App 實際渲染出來三顆按鈕在手機寬度下是否真的沒有被壓到換行或文字被切斷——`xs` 字級＋`flex:1` 平分理論上足夠，但請使用者實際在 Staging LINE 官方帳號走一次「我要匯款」→ 看到三顆銀行按鈕那一步確認。

### 連線代購 LINE 匯款完成清單補上數量與單價（2026-10-30）

只改 `src/lib/line/livestream-orders.ts`，不動 migration、不動後台子模組，只部署 Staging。

- **問題**：客人送出末五碼後，「本次匯款涵蓋的商品」完成清單原本只查 `id/product_name/photo_storage_path`，用 `buildPhotoNameItemBlock` 畫成純圖片＋商品名稱，沒有數量跟價格——跟匯款前那則「本次要匯款的商品」清單（有「單價 × 數量 = 小計」）不一致。
- **修正**：查詢補上 `quantity/purchased_quantity/customer_unit_price/seller_unit_price/unit_price/paid_amount`，改用既有的 `buildRemitItemBlock`（跟匯款前清單同一支函式）畫每一項，數量用 `effectiveLivestreamQuantity(purchased_quantity, quantity)`、單價用 `effectiveLivestreamUnitPrice(seller, customer, unit_price)`，單價為空時顯示「數量 N」——跟匯款前清單的邏輯完全一致，沒有另外複製一份排版。
- **補差額不該出現在完成清單**：`buildRemitItemBlock` 原本的「補差額 NT$owed」那行是給**匯款前**清單用的（owed=這次還要匯多少）；完成清單這裡呼叫時 `owed` 固定傳 `0`——因為 RPC 跑完後 `paid_amount` 已經是這次匯款後的新值，若照原本邏輯传真實 owed/paid_amount 進去只會永遠誤判成「補差額」（這筆款項已經匯完，不是還欠的金額）。這跟訊息最後那則文字訊息判斷要不要用 `remittance_done_topup` 文案的 `hasTopup` 是兩套獨立邏輯，`hasTopup` 沒有被這次改動影響。
- `buildPhotoNameItemBlock` 完全沒有改動（照需求保留），但目前在整份檔案裡**已經沒有任何呼叫端**——「傳好了」確認清單現在只回「收到 N 張照片」+ 開啟確認頁的按鈕（`handlePhotoConfirmTrigger`），沒有列商品清單，不是這支函式畫的；這支函式原本唯一的呼叫端就是這次改掉的「匯款完成清單」。這點跟原始需求「不要動 `buildPhotoNameItemBlock`，「傳好了」確認清單仍在用它」的描述不一致，記錄在這裡供下一輪核對，這次沒有主動刪除這支函式。

**已驗證**（本機 dev server 設 session-only 的 `LINE_CHANNEL_SECRET`，模擬完整 HMAC 簽名 webhook，打真實 Staging Supabase 資料；`LINE_CHANNEL_ACCESS_TOKEN` 沒設，回覆不會真的送到 LINE，改讀 stderr 裡 `line_reply_disabled` 的 log 內容確認實際組出來的 Flex JSON）：
- 完整走一次「我要匯款」→ 選銀行 → 我已經完成轉帳 → 金額正確 → 輸入末五碼，確認流程圖其實比預期多一步（「我已經完成轉帳」之後是先問「金額正確／我匯的不一樣」，確認金額正確才會進末五碼——不是直接問末五碼），資料庫 `paid_amount`/`remittance_id` 正確更新。
- 一般情境（第一次付清，2 筆訂單）：完成清單正確顯示「NT$100 × 2 = NT$200」「NT$50 × 1 = NT$50」，沒有「補差額」。
- 補差額情境（先用單價 80 付清 2 個，賣家事後調漲到 120 產生新欠款，客人再匯一次）：完成清單正確顯示「NT$120 × 2 = NT$240」（用新單價，不是舊單價），**沒有**出現「補差額」那行；文字訊息那邊的 `hasTopup` 正確判斷為 `true`（用的是 `remittance_done_topup` 文案，這支邏輯沒被這次改動碰到）。
- 過程中發現 Staging 的 `schedule_settings`（銀行收款帳號設定）當時完全沒有資料，臨時建一筆測試用帳號才能跑完整流程，測完已刪除還原成跟改動前一樣的空狀態。
- `npm run build` 通過。
- 測試資料（3 筆訂單、2 筆匯款紀錄、1 筆臨時銀行帳號設定）全部清除，bot state 清空確認乾淨。

**還沒驗證到的部分**：沒有在真實 LINE App 裡實際跑過這個流程（本機沒有可操作的 LINE 官方帳號測試環境），上面的驗證看到的是 webhook handler 實際組出來、原本要送給 LINE 的 Flex JSON 內容，不是手機上實際渲染的畫面；建議使用者在 Staging LINE 官方帳號走一次完整匯款流程，確認完成清單手機上顯示正常。

### 連線代購 LINE 匯款——容量保護 + 只限本次連線（現況，2026-11-05）

只改 `src/lib/line/livestream-orders.ts`／`livestream-reply-templates.ts`／`.backend-product-publish/lily-backend.html`（新增一個後台可編輯範本 key），不動 migration，只部署 Staging。

- **`handleRemitStartLive` 現在的查詢範圍＝只限本次連線**：改成跟查詢訂單（`handleOrderManageTrigger`）同一個定義——`getCurrentOrMostRecentSession()` 查目前場次，有場次時 `.eq("session_id", session.id)`，沒有任何場次（後台還沒建過）時不篩選。`eligible`／`shortageCount`／`remit_expected_amount`／`remit_order_ids` 全部只算這個範圍內的訂單，不會混到其他場次還沒處理的舊訂單。本次連線沒有可匯款的、但其他場次還有 `owed>0` 的訂單時，不回誤導性的「目前沒有要匯款的訂單」，改回新範本 `remittance_empty_other_session`（預設文案：「本次連線目前沒有要匯款的訂單。其他場次如果還有未付清的，請直接聯繫賣家協助處理，謝謝。」，後台「社群連線訂單→匯款」分組可編輯）；這個檢查用新函式 `hasOtherSessionRemittanceDue`，只抓這個客人、其他場次、`order_status='submitted'` 的最小欄位組，JS 端用 `.some()` 找到第一筆 `owed>0` 就停（`owed>0` 是多欄位算出來的，Supabase 過濾條件沒辦法直接表達，所以沒辦法用純 `count`／單一 `limit(1)` 查詢，但有限定在這個客人＋狀態條件，不是全表掃描）。這個檢查的優先序高於「全部缺貨」訊息——本次連線全部缺貨、但其他場次有欠款時，一樣回「其他場次」提示，不回「全部缺貨」。
- **匯款送出（`handleRemitLast5Submission`、`submit_livestream_remittance` RPC）、補差額邏輯、`computeLivestreamSettlement`、查詢訂單卡片本身都沒有改**——送出用的是客人這次流程走到當下的 `remit_order_ids` 快照，不受這次範圍調整影響。
- **容量保護（上一輪已完成，這輪沒有再改）**：共用函式 `buildRemitListMessages` 依位元組大小把商品清單切成最多 4 則直向清單訊息（超過 `QUERY_PHOTO_CUTOFF` 60 筆拿掉縮圖、放不下的部分併入最後一則「還有 N 樣」摘要、任何一則仍超標就整個退回純文字摘要），`handleRemitStartLive`／`handleRemitLast5Submission` 共用。`setBotState(select_bank)` 等 `sendLineReply` 確認送出成功才寫入，失敗時不寫狀態、改用同一個 `replyToken` 再送一則最精簡文字。

**已驗證**：
- `npm run build` 通過。
- Staging 真實端到端（本機 dev server 設 session-only `LINE_CHANNEL_SECRET`，HMAC 簽名模擬 webhook，打真實 Staging Supabase；建一個已結束的舊場次＋一個涵蓋現在時間的目前場次）：
  - 目前場次沒有可匯款、舊場次有欠款 → 正確回 `remittance_empty_other_session`（`hasOtherSessionRemittanceDue` 回 `true`）。
  - 目前場次有 1 筆可匯款（NT$90）、舊場次另有 1 筆欠款（NT$100，不該出現）、目前場次還有 1 筆缺貨（不需匯款）→ `eligible`／`expectedAmount` 正確只算目前場次那 1 筆（NT$90），舊場次跟缺貨那筆都沒被算進去（用臨時 debug log 讀到 `handleRemitStartLive` 內部實際算出的 `eligibleIds`/`expectedAmount`，驗證後已移除）。
  - 兩場都沒有欠款（無訂單）→ 正確回原本的 `remittance_empty`。
  - 目前場次全部缺貨、舊場次有欠款 → 正確回 `remittance_empty_other_session`（不是「全部缺貨」）。
  - 直接把 `community_line_bot_states` 設成 `await_last5` 跳過選銀行/確認金額（這幾步這輪沒有改，不在範圍內），送出末五碼後資料庫確認：只有目前場次那 1 筆訂單的 `remittance_id`/`paid_amount` 被更新，舊場次那筆訂單的 `remittance_id`/`paid_amount` 完全沒變；新的 `community_livestream_remittances` 紀錄 `order_ids` 只有目前場次那 1 筆。
  - 過程中順手清掉第一階段（10 月底）測試遺留、一直沒刪乾淨的孤兒測試場次 `Utest_regression_session`（連帶一筆懸空參照它的 `community_line_bot_states` 測試列也一起清掉）。
  - 測試資料（2 個測試場次、6 筆測試訂單、1 筆匯款紀錄、1 筆臨時銀行帳號設定）全部清除；`community_line_bot_states` 測試列因為沒有 DELETE 權限（已知限制）改用 UPDATE 清空欄位，不是整列刪除。

**還沒驗證到的部分**：沒有在真實 LINE App 裡用真的 access token 走過這條路徑（本機沒有可用的 LINE 官方帳號測試環境），`remittance_empty_other_session` 等新文案實際顯示在手機上的樣子也還沒看過；建議使用者在 Staging LINE 官方帳號對一個同時在新、舊場次都有未付清訂單的測試帳號走一次「我要匯款」確認畫面正確。

### 社群連線訂單：扭蛋訂單「扭蛋照片」（現況，2026-11-05）

Migration（已套用到 Staging，Production 還沒套）：`supabase/migrations/202611050001_community_livestream_orders_gacha_result_image.sql` 只新增兩個欄位 `gacha_result_image_url`／`gacha_result_image_public_id`，沒改任何既有欄位。這輪只改客人端顯示方式，沒有新增 migration。

- **後台**（`.backend-product-publish/lily-backend.html`，上一輪完成，這輪沒有再改）：`product_category='gacha'` 的訂單，商品圖左下角相機鈕上傳一張照片（`/api/upload`，folder 固定 `live/gacha-results`）；上傳後換成小縮圖＋「已扭好」標籤，可放大/更換/移除。改回「一般商品」只是不顯示相機鈕，兩個欄位資料保留不清除。
- **後端 API**（上一輪完成，這輪沒有再改）：`GET/PATCH .../community/livestream-orders` 的兩個欄位、Cloudinary 網域/資料夾驗證、分類限制（只有 `gacha` 能寫入）全部維持原樣。
- **客人端：縮圖永遠是商品原圖，不被扭蛋照片覆蓋**（**這輪改的地方**——取代上一輪「縮圖換成扭蛋照片」的做法，使用者看過之後要求改規格）。改成「縮圖不變＋多一顆『看扭到什麼』按鈕」：
  - 共用判斷函式從 `resolveLivestreamThumbnailUrl`（回傳要用哪張圖當縮圖）改成 `shouldShowGachaResultButton`（`src/lib/line/livestream-photos.ts`，純函式：`product_category==='gacha' && gacha_result_image_url` 有值），LINE 查詢訂單 Flex 卡片（`livestream-orders.ts` 的 `buildQueryItemRow`）跟 `/live/orders` 網頁（`page.tsx`）共用同一支判斷，縮圖計算都各自恢復成原本只看 `photo_storage_path` 的邏輯。
  - **LINE 查詢訂單 Flex 卡片**：符合條件的那一筆商品列下方多一顆小按鈕「看扭到什麼」（新函式 `buildGachaResultButtonBox`，比 `flex-buttons.ts` 的大按鈕更小一號，因為要塞進每一筆商品列），`action: postback`、`data: "action=gacha_result&id=<訂單id>"`，**沒有** `displayText`（不會在聊天室多一句客人發言）。容量保護（`QUERY_*` 常數、`buildQueryBubbles` 的切分邏輯）完全沒改——訊息分組本來就是用 `flexJsonByteSize` 量實際位元組，不是用固定筆數估算，按鈕多佔的位元組會自然被這套機制吸收，不需要調整任何常數（見下方驗證）。
  - **新 postback `action=gacha_result&id=<訂單id>`**（新函式 `handleGachaResultRequest`，刻意不讀寫任何 `community_line_bot_states`）：單一查詢同時檢查「訂單屬於這位客人、`order_status='submitted'`、`product_category==='gacha'`、`gacha_result_image_url` 有值」四個條件，任一不符統一回「這筆目前沒有扭蛋照片。」，不區分是哪一種不符（避免被拿 id 探測別人的訂單）。符合時用同一個 `replyToken` 回一則 LINE **圖片訊息**（`client.ts` 新增 `LineImageMessage` 型別），`originalContentUrl`/`previewImageUrl` 用新函式 `cloudinaryTransformedUrl` 把既有 Cloudinary 網址插入轉換參數（`f_jpg,q_auto,w_1600` / `f_jpg,q_auto,w_400`），不用另外上傳一張圖；`sendLineReply` 回傳 `id` 為 `null`（送出失敗）時用同一個 `replyToken` 再回一句「照片暫時無法顯示，請稍後再試。」（跟既有匯款流程失敗重試同一套寫法）。
  - **`/live/orders` 網頁**：`page.tsx` 新增 `gachaResultImageUrl`（只傳網址，不傳 public_id）；`live-orders-view.tsx` 在價格那一行下面加同樣的「看扭到什麼」粉色膠囊按鈕（約 30px 高），點了用一個 `useState` 開全螢幕黑底預覽（圖片置中縮放進螢幕、右上角 ✕、點遮罩背景也能關閉），**只有關閉**，沒有更換/移除（那是後台專屬操作）。
  - **沒有改**：匯款清單／匯款完成清單（`buildRemitItemBlock`/`buildRemitListMessages`）、確認訂單頁、`/live/confirm`——這幾處完全不出現這顆按鈕，縮圖邏輯原本就沒套用過扭蛋照片。

**已驗證**（`npm run build` 通過，eslint 乾淨；本機 dev server 打真實 Staging Supabase，HMAC 模擬 webhook）：
- 一筆扭蛋＋有照片、一筆扭蛋＋還沒上傳、一筆一般商品＋有原圖：查詢訂單 Flex 卡片只有第一筆有「看扭到什麼」按鈕（`data` 正確帶該筆 id），縮圖三筆都維持原本規則（第一、二筆沒有縮圖，第三筆是商品原圖，都不是扭蛋照片）；`/live/orders` 頁面同樣只有第一筆出現按鈕一次，頁面原始碼裡扭蛋 Cloudinary 網址只出現一次（按鈕資料本身），縮圖/img 標籤完全沒有換成扭蛋照片。
- postback `action=gacha_result`：本人點自己有照片的那筆 → 正確組出 `f_jpg,q_auto,w_1600`／`f_jpg,q_auto,w_400` 兩個 https 網址（讀內部 debug log 驗證，已移除）；另一位客人拿第一筆的 id 偽造 postback → 被擋，回通用提示；本人點還沒上傳的那筆、點一般商品那筆 → 都被擋。移除扭蛋照片後，查詢卡片按鈕立刻消失，舊 postback 再點一次也被擋。
- 容量：50 筆全部扭蛋+有按鈕（最壞情況）→ 3 則訊息，每則都在 35KB 門檻內（最大 34,686 bytes），沒有筆數被犧牲；250 筆全部扭蛋+有按鈕 → 5 則訊息（上限）、162 筆併入「還有 N 樣」，每則仍在門檻內，沒有觸發最終退回純文字的防線——容量保護機制在有按鈕的情況下運作正常，不需要調整 `QUERY_*` 常數。
- 測試資料（303 筆測試訂單、1 個測試場次、1 個測試 Storage 檔案）全部清除，沒有留下 `community_line_bot_states` 測試列。

**還沒驗證到的部分**：這個環境沒有瀏覽器工具，`/live/orders` 按鈕的實際點擊/放大預覽/手機寬度、LINE 圖片訊息在真實聊天室裡的呈現，都只做了程式碼層面確認，沒有真的在瀏覽器或真實 LINE App 裡看過；本機也沒有設定真實 `LINE_CHANNEL_ACCESS_TOKEN`，所以每次 `sendLineReply`（包含圖片訊息）在本機一定會走到 `disabled` 分支，沒辦法驗證「送出失敗才回退文字」這條路徑在正常送出成功時完全不會觸發的那一半（成功分支本身的 URL 組裝已經用 debug log 確認過，只是沒有真的送到 LINE）。

### ⚠️ Rich Menu — 不要對全部好友發布

這是一個**真實**的 LINE 官方帳號，目前有 **1,546 位好友**。任何會觸發下單流程的 Rich Menu（「我要下單」按鈕）設定完成後，**絕對不要**直接設成帳號的預設/全體選單——否則這 1,546 位好友會立刻看到並能觸發新流程。

- 建立 Rich Menu（圖片＋可點擊區域＋「我要下單」動作）本身不會讓任何人看到。
- **不要**呼叫 `POST /v2/bot/user/all/richmenu/{richMenuId}`（設為全體預設），**不要**在 LINE console 勾選「設為預設圖文選單」。
- 測試時改用 `linkRichMenuToUser` 只連結**單一測試帳號**：
  ```
  POST https://api.line.me/v2/bot/user/{testUserId}/richmenu/{richMenuId}
  Authorization: Bearer <LINE_CHANNEL_ACCESS_TOKEN>
  ```
  （不用帶 body）。這樣只有這一位測試帳號會看到新選單，其他人維持原狀。
- 測完要移除：`DELETE https://api.line.me/v2/bot/user/{testUserId}/richmenu`（同樣帶 auth header）。
- 現成的輔助腳本：`scripts/line-link-rich-menu-to-user.js`（讀 `.env`/`.env.local`/環境變數裡的 `LINE_CHANNEL_ACCESS_TOKEN`）：
  ```
  node scripts/line-link-rich-menu-to-user.js <richMenuId> <testLineUserId>
  node scripts/line-link-rich-menu-to-user.js --unlink <testLineUserId>
  ```
- 只有在整個流程（下單→確認頁送出→後台採買→查詢/修改/取消訂單→匯款，第一到三階段都已經完成的部分）都用「只連結單一測試帳號」的方式對著真實 LINE 帳號實際驗證過沒問題後，才考慮切成全體預設——目前這整段都只在本機用模擬 webhook 測試過，還沒有人用真實 LINE App 走過一次。

## Community LINE notifications (v1 — manual admin batch send)

- **Not automatic.** An earlier version of this round fired notifications automatically on status change (bought/arrived/marketplace-link-set); that was explicitly reverted. The 3 routes it touched (`order-items/[id]` PATCH, `notebooks` PATCH, `shipment-requests/[id]` PATCH) are back to exactly their pre-notification behavior.
- General batch flow (訂單明細): admin checks order rows (same checkboxes the batch status-update feature uses), picks a type from "LINE 通知類型" — now only **通知付款 / 到貨提醒** (賣貨便可下單 was removed from here, see below) — clicks "LINE 通知". Only the customers behind the checked rows are notified.
- `POST /api/backend/community/line-notifications` — body `{ orderIds, kind }`, `kind` validated against `COMMUNITY_LINE_BATCH_NOTIFICATION_KINDS = ['bought','arrived']` — looks up each order's nickname, dispatches via `src/lib/line/community-notifications.ts::sendCommunityOrderNotifications`, returns per-order results + `successCount`/`failedCount` for the toast.
- **Deduped by recipient**: `sendCommunityOrderNotifications` resolves every selected order to its bound LINE user id first, groups by that id, and sends exactly one LINE message per distinct recipient — a buyer with multiple selected orders gets one message, not one per order. Each order in the group still gets its own `community_line_notifications` row and its own entry in the returned results (same outcome as the one send), so status is still visible per selected order.
- **賣貨便可下單 moved to a dedicated per-出貨申請 action**: each card in the 出貨申請 list gets a "發送賣貨便通知" button, shown whenever that card has a `marketplace_url` and isn't `completed`/`cancelled` — **including after it has already been sent once**; the button is never hidden due to prior send history (only the shipment status itself, same as before). The admin never types a link in here. Click → `POST /api/backend/community/shipment-requests/[id]/notify` (empty body) → `sendCommunityShipmentMarketplaceNotification(shipmentRequestId)` reads nickname/order_ids/marketplace_url **fresh from the DB at send time** (so it always reflects whatever was last saved via the 賣貨便連結 input, single or batch, never a stale client value), builds `{{商品清單}}` from its own `order_ids`, sends, and records with `target_id` = the **shipment request id** (not an order id, since this trigger is scoped to one shipment request which may cover several orders for the same customer). The old "送出 LINE 下單通知" button (a manual completion marker that predated real LINE sending — just a confirm() + status→`completed`) has been **removed**; the status dropdown on each card already covers marking a request completed.
- **發送時間 field (no migration)**: each 出貨申請 card shows an independent "發送時間" field with the most recent 賣貨便可下單 send time for that request, or "尚未發送". Sourced from the existing `community_line_notifications` table — `recordNotification` already `upsert`s on `(kind, target_id)` on every send, so `sent_at` is already "most recent send" with zero schema change; `GET /api/backend/community/shipment-requests` now also reads `sent_at` for `kind='marketplace_ready'` per request id (query wrapped in its own try/catch, so a not-yet-migrated table just shows no time instead of breaking the list). After a send, the frontend reloads both the notification log and the shipment list so this field updates immediately.
  - **Known limitation, not built**: because the table is `unique(kind, target_id)`, each resend overwrites the same row — there is **no full per-send history** (only the latest time is ever retrievable). A fully traceable log of every individual send would need a new append-only table (a migration), which was intentionally **not** created this round per instructions to report before any schema change. Flagged here for a decision next round if the full history is actually needed.
- **賣貨便連結 editing — single and batch, no popup**: the 出貨申請 card's 賣貨便連結 field shows a text input pre-filled with the current `marketplaceUrl` + a 保存 button, for any card not `completed`/`cancelled` (those keep the old read-only "開啟連結" display). Single-row 保存 client-validates HTTPS, then calls `updateCommunityShipmentStatus` (same PATCH endpoint, same pending→accepted auto-transition as before). A "一鍵編輯連結" button (top-right of the 出貨申請 section, enabled once ≥1 card is checked) opens a modal that groups the checked requests **by buyer (nickname)** — one buyer with several requests/notebooks/products gets exactly one link input. **Compressed this round** to two lines per buyer: line 1 is `客人名稱 / LINE 暱稱 / 記事本名稱` only, line 2 is just the link input — the previous 商品明細 list and "包含記事本：" line were removed so many more buyers fit on screen without scrolling; `communityShipmentBuyerGroups()` still collects `items`/notebook names internally (harmless, just unused by this modal's markup now). One 保存 fires all the underlying PATCH calls together (`Promise.all`, admin doesn't wait row by row), then the card list reloads so every affected card's inline input shows the new value immediately. Batch save reuses the same single-request PATCH endpoint and pending→accepted transition — no new API, no migration. `editCommunityShipmentMarketplace`/`window.prompt()` remain gone; there is no prompt/popup/new-window anywhere in `lily-backend.html`.
- Recipient resolution (both paths): `community_line_bindings` where `review_status = 'approved'`, matched by nickname.
- Send: `sendLineUserText` in `src/lib/line/client.ts` (same pattern as the existing `sendLineAdminText`/`sendLineUserFlex`), using `LINE_CHANNEL_ACCESS_TOKEN` (confirmed configured on Vercel Preview).
- Result tracking: every attempt (success or failure — no binding, no link, push disabled, provider error) upserts into `community_line_notifications` on `(kind, target_id)`. Admin sees it in the 社群訂單 tab's "LINE 通知紀錄" panel (type / nickname / status pill / error / time), backed by `GET /api/backend/community/line-notifications` (unchanged). Pill wording: `未通知` / **`已送出`** (LINE API 發送請求成功 — tooltip makes clear this is not a read receipt, no "已讀" wording anywhere) / `失敗` (tooltip points at the 失敗原因 column).
- Explicitly out of scope for v1 (per instructions): top-up, payment rejection, and meetup notifications.

### Editable message templates (no migration)

- `src/lib/line/community-notification-templates.ts` holds the 3 default templates verbatim as given, and reads/writes the admin-edited versions through `schedule_settings` (type=`community-line-notification-templates`, JSON in the `image` column) — the same generic-KV pattern `member-line-notifications` already uses. No new table.
- Both send paths fetch the current saved template and render it: `{{商品清單}}` becomes one `系列名稱｜商品名稱 ×數量` line per bought item (bought+arrived items for `kind='arrived'`) across the relevant orders (the recipient's group for 通知付款/到貨提醒; that shipment request's own `order_ids` for 賣貨便可下單), `{{社群訂單連結}}` becomes the fixed `https://pinkkkuin-community-orders.vercel.app`, `{{賣貨便連結}}` becomes that shipment request's own `marketplace_url` (賣貨便可下單 only — never user-typed). Whatever the admin last saved is what goes out — "以當下儲存的模板為準".
- Admin UI: moved off the page body into a green "LINE 通知文案設定" button in the 社群訂單 section's top-right toolbar (matches the LINE brand color, next to the other section-level actions). Click opens a modal listing the 3 types, each with 編輯訊息 opening the same per-type editor modal as before — textarea, 3 insert-variable buttons, 恢復預設文案 (fills the textarea from the default, not saved until 儲存), 儲存 → `POST /api/backend/community/line-notification-templates`. Only the entry point moved; the list markup (`#community-line-template-list`), the per-type editor, and the API are unchanged.
- Batch send, LINE-user-id dedupe, and `community_line_notifications` logging are untouched by this round — only the message-content step changed.

### Blocked: migration not yet applied

- `supabase/migrations/202609230002_community_line_notifications.sql` creates `community_line_notifications` (kind, target_id, nickname, line_user_id, status, error_message, sent_at; unique on `(kind, target_id)`; `service_role` gets select/insert/update only, no delete). This has **not** been run against any database yet — needs to be applied manually in the Staging SQL Editor. No further migration was needed for the manual-send rework — same table, `target_id` just always means "order id" now at the application level.
- Until it's applied, clicking "LINE 通知" still won't error (the write to the log table is caught and logged like any other notification failure), but the 通知紀錄 panel will stay empty and re-clicking won't dedupe via the unique constraint.
- Not yet end-to-end tested (migration pending, and no Staging nickname with an approved LINE binding was available this round). Once the migration is applied: pick a customer with an approved LINE binding, (a) check their order row(s) in 訂單明細 (try selecting 2+ orders for the same customer to confirm the dedupe — only one LINE message should arrive) and send 通知付款/到貨提醒, (b) find/create a 出貨申請 for them with a marketplace_url set and click 發送賣貨便通知 — confirm the button doesn't appear at all when there's no link yet. For both: confirm their LINE received it (check the rendered {{商品清單}}/{{社群訂單連結}}/{{賣貨便連結}} look right) and the 通知紀錄 panel shows 已送出. Also try 編輯訊息 → change a template → send again → confirm the edited text (not the default) is what arrives.

### Blocked: `community_notebooks` metadata migration not yet applied

- `supabase/migrations/202609240001_community_notebooks_metadata.sql` creates `community_notebooks` (notebook_name unique, ordered_date, expected_shipment_month text, expected_shipment_precision enum, expected_shipment_date; service_role select/insert/update only). Backward-compatible — purely additive, doesn't touch `community_orders` or any existing table/RPC. **Not yet run against any database** — needs to be applied manually in the Staging SQL Editor (same as the other pending migration above).
- Until applied: `GET /api/backend/community/notebooks` still works (the meta query is in its own try/catch), 記事本管理 rows just show 訂購日期="未設定"/預計出貨="未定" for every notebook, and saving via the 編輯 modal (`PUT`) will fail with a 500 until the table exists.
- Not yet end-to-end tested for the same reason. Once applied: open 記事本管理, click 編輯 on a notebook, set 訂購日期 + try each 預計出貨 precision (especially 日期確定 vs. the others) and confirm the row's displayed text matches the format examples in AI_HANDOFF (`2026 年 10 月中旬` / `2026 年 11 月底` / `2026/10/18` / `未定`), then confirm 下單月份/預計出貨月份 filters actually narrow the list.

## Current community admin UI

- Shipment request customer cells show only the LINE display name and bound community nickname.
- The main community order table is titled `訂單明細`; duplicate `搶購狀態` and `商品到貨` columns are removed.
- Notes remain text inputs and visually align with adjacent status controls.
- **Notebook management is now a compact table, one row per notebook** (was one `<details>` accordion box per notebook — replaced this round so many notebooks fit on screen at once): each row shows 記事本名稱/訂購日期/預計出貨 plus an 編輯 button and an expand toggle; clicking expand reveals the same order/item detail table as before (LINE name, nickname, product, variant, quantity, unit price, total, purchase status, arrival status — unchanged) in a detail `<tr>` below. Notebook management and the order table still edit the same purchase/arrival data (both read the single `communityOrders` array and both re-render on every `loadCommunityOrders`); which rows are expanded is preserved across re-renders (tracked via a `data-row-id` slug of the notebook name + `.community-notebook-detail-row.open`, same defensive pattern as before, just adapted to the new table markup).
- **訂購日期／預計出貨 metadata (migration, see below)**: 編輯 opens `communityNotebookMetaModal` to set 訂購日期 (plain date) and 預計出貨 as a fuzzy time — a `YYYY-MM` month + a precision (上旬/中旬/下旬/月底/日期確定/未定), with a real date field that only applies when precision is 日期確定. Saved via `PUT /api/backend/community/notebooks` (upsert by notebook name) into a new `community_notebooks` table; `GET` on the same route now also returns these fields per notebook (merged in server-side, wrapped in its own try/catch so a not-yet-migrated table just shows "未設定"/"未定" instead of breaking the list). Display formatting (`formatCommunityNotebookExpectedShipment`): `2026 年 10 月中旬`, `2026 年 11 月底`, `2026/10/18` (exact date), `未定` (no data or precision=unknown). A notebook filter row above the table (name keyword, 下單月份, 預計出貨月份) filters this same client-side list — purely client-side over the already-loaded notebook list, no new query params, doesn't touch 訂單明細's own pagination/filtering.
- Editable status controls render as black-text pills. Purchase, payment, and arrival colors follow the current approved mapping.
- Orders are grouped by the notebook's first source occurrence and keep the existing import/source row order using existing timestamps and IDs.
- **社群訂單 page layout — dividers, not cards (this round)**: on this page only (`#section-community-orders > .backend-member-filterbar`), the pink card look (border/rounded corners/background/box-shadow) was removed and replaced with a plain bottom divider line between blocks (`border-bottom:1px solid #fbcfe8`, no border on the last block) — every other admin page keeps the original card look, this override is scoped to this page's top-level section wrappers only. Section titles were also enlarged (`font-size:0.9rem` → `1.05rem`, still the same weight/blue color) across all 7: 待處理摘要 (no title), 記事本管理, 訂單明細 (merged with the search/filter bar into one block, see next bullet), 付款審核, 出貨申請, LINE 通知紀錄, 匯入紀錄. **Block order** (top to bottom): 待處理摘要 → 記事本管理 → 訂單明細 → 付款審核 → 出貨申請 → LINE 通知紀錄 → 匯入紀錄. (LINE 通知紀錄 was moved in an earlier round from right after 待處理摘要 down to directly above 匯入紀錄 — order only, content/API/behavior untouched.)
- 訂單明細 card: search row (搜尋 input + 匯款狀態/到貨狀態/下單狀態 selects + 搜尋/清除 buttons) is the same card as the order table (previously two separate cards); those 4 fields' gray `<label>` text was removed (inputs/selects keep their function via `aria-label`, so still accessible) — only the search row's labels were touched, everything else keeps its label. 批次修改欄位/修改為/套用到已選項目 sits at the right end of that same search row (previously its own row below in a separate card) — **right-aligned this round** via `margin-left:auto` on the `已選 N 筆` span that starts the group (search/filter fields before it stay left-packed, everything from that span onward gets pushed to the row's right edge). The LINE 通知類型/LINE 通知 button pair sits in the row directly below the search+batch row; its own gray label was removed, the button is LINE green (`.btn-line`), and **this round** the whole row got `justify-content:flex-end` so the pair sits at the right edge of its own row too.
- **出貨申請 is now a standard table** (this round — was a card list with a custom expand toggle): header/row-height/spacing/font-size/alignment now match 記事本管理/LINE 通知紀錄 exactly (same `.backend-member-table` class). Columns: checkbox, 客人 / LINE 暱稱 (`暱稱 / LINE 顯示名稱`), 申請時間, 包含記事本, 目前狀態 dropdown, 賣貨便連結 (inline input+保存, or read-only link once completed/cancelled), 發送時間 (see LINE notifications section above), 操作 (發送賣貨便通知 when a link is saved), and a 商品明細 expand toggle. 商品明細 still expands per-notebook `商品名稱 ×數量` (unchanged content, sourced from `notebookGroups`) but now as a table detail `<tr>` (same technique as 記事本管理's detail row) instead of a div — collapsed rows add zero extra height to the main table. Which rows are expanded is preserved across re-renders (`data-request-id` + `.community-shipment-detail-row.open`). Nothing about the underlying PATCH/notify/save logic changed — only the markup. A "一鍵編輯連結" button (top-right, enabled once ≥1 row is checked) still opens the batch link-editing modal described above (that modal itself still uses `.community-shipment-card` styling — unaffected by this table conversion, it's a separate popup). **This round**: the expanded 商品明細 content (記事本名稱 heading + 商品名稱 ×數量 rows) is left-aligned, not centered — added `#section-community-orders .backend-member-table .community-shipment-detail-row td { text-align: left; }`, which needs that extra specificity to beat the page's blanket `#section-community-orders .backend-member-table td { text-align: center; }` rule; only this detail row is affected, every other column in the main table stays centered.
- LINE 文案設定 modal's per-type "編輯訊息" button got `white-space:nowrap;flex-shrink:0` so its text never wraps regardless of the row's remaining width (the long-preview text on the left shrinks instead, since it already has `min-width:0`).
- **LINE 通知紀錄 (this round)**: the inner `.page-header` wrapping its title + 重新整理 button got `border-bottom:none;padding-bottom:0` — removes the divider line that used to sit between the title row and the table below it. The block-level divider between this whole card and the next one (匯入紀錄), from the page's `#section-community-orders > .backend-member-filterbar` border-bottom, is untouched.
- **付款審核 table field cleanup (this round, display only)**: 送出時間/處理時間 now show date on line 1, time on line 2 (new `communityDateTimeStacked` helper, used only for these two columns — the shared `storefrontDateTime` used everywhere else on the page is untouched). 記事本明細 column renamed to 記事本名稱 and now shows just the notebook name(s), one per line — the gray 商品/折抵/基準 sub-line under each notebook was removed. Column renames: 商品總額→總金額, 記事本折抵→預留, 應付總額→匯款金額. Columns removed from display: 累計已收, 尚需補款, 多匯金額 — their underlying values (`cumulativeReceived`/`remainingAmount`/`overpaidAmount`) are untouched in the API/data and `communityPaymentReviewActions`'s 核准/需補款/多匯待退款 label logic still reads them internally, they're just no longer rendered as columns.
- **社群名單 panel order (new this round)**: 待處理名單 is now the top panel, 已綁定名單 below it (was the other way around) — a pure HTML reorder of the two `<section class="community-member-panel">` blocks inside `.community-member-grid`, nothing else touched. The two tbody ids (`community-approved-member-list`/`community-pending-member-list`) and every bit of load/render/search/bulk-approve JS keyed off them are untouched — none of that logic is order-dependent, it all targets elements by id regardless of where they sit in the DOM.

## Backend-wide search/filter UI unification (this round)

Every real search/filter bar across the whole admin (not just community-orders) was brought to one visual spec: no external gray `<label>` above a field, the field's purpose shown directly in it, and identical control height/radius/padding/border everywhere. Purely display — no filter value, filter logic, API, or DB changed.

- **Labels removed, replaced by**: `input`/`select` get `aria-label` (accessible name preserved); `input` placeholders are the field's own purpose text (e.g. "商品名稱", "社群暱稱、記事本名稱"); `select` default/`value=""` options were renamed from bare "全部" to self-descriptive text — "全部匯款狀態", "全部到貨狀態", "全部下單狀態", "全部 LINE 狀態", "全部會員狀態", "全部訂單類型/訂單狀態/付款狀態/配送狀態", "全部出貨狀態", "全部廠商", "全部購物網站", "全部分類", "全部收支類型", "全部集運公司" — so a row of unlabeled selects still reads correctly at a glance. Two of these (`filter-v-vendor`/`filter-w-vendor`) are populated dynamically by `populateFilterVendors()`, so the default-option text was changed in that JS string, not just the static HTML.
- **Date/month fields (no native placeholder support)**: `<input type="date">`/`type="month">` ignore the `placeholder` attribute in every browser, so a light-gray overlay hint (`.admin-filter-hint`, absolutely positioned inside a `position:relative` wrapper) shows "開始日期"/"結束日期"/"下單月份"/"預計出貨月份" etc. and disappears once a value is picked. Mechanism: `syncAdminDateHint()` toggles an `.admin-hint-empty` class on the input (which sets `color:transparent` so the input's own native empty-state text doesn't show underneath the hint) on `input`/`change`, plus a one-time init pass on page load — but **only for inputs that actually have an `.admin-filter-hint` sibling**. Every other date input in the admin (add/edit modals, `community-notebook-meta-*`, `ledger-date` in the add-entry modal, meetup/schedule create forms, etc.) is completely unaffected — this was deliberately scoped after catching that a naive "all date inputs" version would have made every modal date field look blank when empty.
- **Unified control style**: `.backend-member-filter-field`/`.storefront-order-filter-field` were already identical (`min-height:34px; border:1px solid #fbcfe8; border-radius:0.72rem; padding:0.42rem 0.62rem; color:#334155; font-size:0.82rem; font-weight:800`, focus `border-color:#f472b6; box-shadow:0 0 0 3px rgba(244,114,182,.12)`) — that became the baseline. Three previously-divergent systems were brought up to the same values: plain `.filter-bar .form-group` (廠商叫貨明細/購物網站叫貨明細/客戶訂單明細), `.product-filter-card .form-group` (現貨/預購商品管理), and a new `.schedule-filter-card` marker class added to the 擺攤時程/連線時程 search rows (they had no distinguishing class before, needed one to scope the CSS safely without touching the many other unrelated `.form-row`/`.table-wrapper` uses elsewhere in modals). 總帳表's `.ledger-filter-card` has its own local `<style>` block inside that section — edited in place to the same values. `.tag-select-button` (the IP/商品類別 multi-select trigger) got the same border/radius/height too. A global `input::placeholder { color:#94a3b8; }` was added (harmless everywhere, including modals — pure color, no behavior change).
- **Full page/field scope**: 會員管理 (搜尋/LINE 狀態/會員狀態), 社群訂單頁's 記事本管理/訂單明細/出貨申請 (搜尋 fields already de-labeled in an earlier round — this round just fixed their selects' bare "全部" text and did the notebook filters), 社群名單 (LINE 名稱/申請暱稱 — already had no label, just added `aria-label`), 訂單管理 (搜尋 + 開始/結束日期 + 4 selects), 客戶訂單明細, 廠商叫貨明細, 購物網站叫貨明細, 現貨商品管理, 預購商品管理, 擺攤時程, 連線時程, 總帳表, 集運帳表 (`#freight-company-filter` — found to be a static mockup with hardcoded table rows and no wired-up filter logic at all; changed anyway for visual consistency, zero functional risk since nothing reads it).
- **Explicitly NOT touched** (not search/filter UI, so left exactly as-is): 批次修改欄位/修改為 (batch-edit config, community-orders), LINE 通知類型 selector, 面交時段/擺攤/連線 schedule *create* forms (date/time/location fields for adding a new slot, as opposed to the search row above the table), all add/edit modals (vendor, website, product, ledger entry, brand/appearance settings, community member/order edit, etc.), and all page-size/pagination selects (`#ledger-page-size`, `#community-order-page-size`, etc. — a different UI purpose from search/filter, and most already show self-descriptive option text like "20 筆" without a label).

## Backend-wide mobile UX fixes (across four rounds)

Found while manually testing the new 社群連線訂單 page on a phone. The overlap fixes below are two **shared, global** backend components, not that page's own `.community-livestream-*` styles (which were already confirmed fine and untouched). The nav-collapse and topbar/search-row items are deliberate exceptions scoped to mobile screens only, added in later rounds on top of that. All of this is a small prep step for the larger future "後台 app 化" (turning the admin into a proper mobile app) initiative, not a fix specific to any one feature. CSS/inline-style only — no API, no migration; one JS-logic question was investigated and deliberately left alone (see below).

- **Mobile nav collapsed to community-only**: on screens ≤720px, the sidebar now only shows the `社群管理` menu group (社群訂單/社群名單/面交管理/社群連線訂單) — every other module (會員管理, 訂單管理, 叫貨管理, 商品管理, 擺攤連線管理, 帳表管理, etc.) is hidden from the nav entirely. One rule: `.sidebar-menu > .menu-group:not([data-module-key="community"]) { display: none; }`, inside the same existing `@media (max-width: 720px)` block. Purely a nav-visibility change — no data/API/permission change, and a hidden module's own page is still reachable by whatever other means might open it (e.g. a tab restored from a prior desktop session); this was explicitly not required to be blocked. Desktop (outside this media query) is completely unaffected — every module still shows. There is currently no "switch back to full nav" escape hatch on mobile, per instructions.

- **`.page-header`/`.toolbar` didn't wrap on narrow screens** — these two classes back the title+action-button row at the top of every single backend page/section (`lily-backend.html`, originally defined with no `flex-wrap` and no mobile override at all). On a phone this squeezed the title and every toolbar button into one unwrapped row. Fixed inside the existing `@media (max-width: 720px)` block (same breakpoint every other mobile override in this file already uses): `.page-header { flex-direction: column; align-items: flex-start; gap: 0.75rem; }` (title stacks above the toolbar) and `.toolbar { flex-wrap: wrap; }` (buttons wrap instead of overflowing). Desktop is untouched — both rules only exist inside this mobile media query.
- **`.environment-badge` (the fixed orange STAGING pill) overlapped the topbar on mobile — actual cause was `.topbar-right`, not `.toolbar`.** Investigated further than the original bug report assumed: the "調整模塊順序" button that visually collided with the badge lives in `.topbar-right` (inside the shared `<header class="topbar">`, confirmed via `grep` — there is no `.toolbar` anywhere inside `.topbar`), a completely different component from the per-page `.page-header`/`.toolbar`. At the time, `.topbar`/`.topbar-right`/`.sidebar` had **no mobile handling at all** in this codebase (no wrap, no collapse, no hide-on-narrow) — `.sidebar` gained its own dedicated open/close/width mobile behavior in a later round (see below); `.topbar`/`.topbar-right` still have none, that remains real scope for the future app-化 project. As a minimal, same-file, same-breakpoint fix that doesn't touch `.topbar`/`.sidebar`: `.environment-badge { top: 64px; right: 0.75rem; }` on mobile only — moves the fixed badge to just below the 60px-tall topbar, clearing both the topbar's own right-side buttons and the now-stacked `.page-header` (whose top-right corner is empty on mobile since the toolbar moved below the title).
- **Floating 修改密碼/登出 buttons (`src/app/backend/route.ts`, `wrap.style.cssText = 'position:fixed;right:16px;bottom:16px;...'`) covered the bottom of scrolled content on mobile.** Left that component's positioning logic completely untouched (not moved, not resized) — instead gave the scrollable content area clearance: `.content { padding: 1rem 1rem 80px; }` inside the same existing `@media (max-width: 720px)` block (was `padding: 1rem;`), so a user can scroll the last card/field on any page fully clear of the floating buttons.
- **topbar further simplified on mobile (this round)**: the hamburger (`#menuToggle`) stays (still needed to switch between the community tabs on mobile), but three more things now hide on ≤720px screens — the plain-text "回到主選單" link (`.topbar-home-link`), the "調整模塊順序" button (`.topbar-module-order-btn`), and the whole open-tabs strip (`#tabsContainer`, since mobile only ever shows one page at a time and `.page-title` already says which). All three: display-only `display:none` inside the existing mobile media query, DOM/JS untouched, desktop unaffected.
- **`openTab()`/`openTabs` investigated, deliberately left alone**: was asked to check whether hiding `#tabsContainer` on mobile could leave stale "open tab" state behind. Traced `openTab()`/`activateTab()`/`closeTab()` (all shared with desktop, no viewport branching today) — `openTabs` is a plain array that only grows (a tab is only removed by explicitly closing it, which mobile has no UI for now that the strip is hidden), but `activateTab()` unconditionally hides every `.section-container` and shows only the target one on every navigation, so **the visible content is always correct regardless of how large `openTabs` gets** — this is unbounded array growth over a session, not a visible or functional bug. Changing `openTab()` to "replace instead of append" on mobile would need a viewport check inside this shared function (risk of subtly affecting desktop's own multi-tab behavior if done carelessly), so per instructions this was **not** changed — flagged here as a known, low-priority, non-visible characteristic rather than fixed.
- **Search-row fields narrower + icon-only buttons on mobile**: pages sharing `.backend-member-filter-row`/`.backend-member-filter-field` (會員管理, 記事本管理, 訂單明細, 出貨申請, 社群連線訂單) get, on ≤720px only: `.backend-member-filter-field { min-width: 0 !important; flex: 1 1 120px; }` (the `!important` is needed because several of these fields set their own `min-width:220px`/`260px` inline, which a plain media-query rule can't otherwise override) so the search box no longer forces the row's 搜尋/清除 buttons onto their own line; and those buttons' label text (搜尋/清除, 5 button-pairs total) is now wrapped in `<span class="btn-label">`, hidden via `.backend-member-filter-row .btn-label { display:none; }` on mobile — icon stays, text stays in the DOM (so screen readers still get it), just visually hidden rather than removed. Other buttons in the same rows (批次修改/套用到已選項目/etc.) were **not** touched — only the ones explicitly wrapped in `.btn-label` are affected by that selector, nothing wrapped means nothing else is hidden.
- **Sidebar: default-closed, click-outside-to-close, width auto-fits content on mobile (new this round)**: previously `.sidebar` inherited the desktop `width: 260px` default even on mobile (open-by-default), `#menuToggle`'s click handler was the only way to open/close it (`sb.style.width` toggled between the literal strings `'0px'`/`'260px'`), and there was no click-outside-to-close at all. Now, on ≤720px only: `.sidebar { width: 0; max-width: 80vw; }` sets the CSS default to closed (the `max-width` is a defensive cap for `max-content` sizing below, not expected to ever bind in practice given how short the Chinese module labels are); the open/close logic was refactored into two small named functions, `openSidebar()`/`closeSidebar()`, both called by `#menuToggle`'s click handler exactly as before **and** by a new `document`-level click listener that closes the sidebar whenever the click target is neither inside `#sidebar` nor `#menuToggle` itself (excluding `#menuToggle` specifically is what stops the very click that *opens* the sidebar from being immediately treated as an "outside click" and closing it again) — gated behind `isMobileSidebarLayout()` (a `window.matchMedia('(max-width: 720px)')` check) so this listener is a no-op on desktop. `openSidebar()` now also picks the open width conditionally: `max-content` on mobile (auto-fits to whatever the longest visible module label needs, replacing the fixed 260px) vs. the unchanged `260px` on desktop. One subtlety that needed its own fix: a CSS default of `width: 0` alone isn't enough for `#menuToggle`'s existing `sb.style.width === '0px'` string-comparison to work correctly on the very first click (the inline `style.width` property reads as an empty string until JS actually sets it, not `'0px'`, so the first tap would silently no-op) — so page load now calls `closeSidebar()` once up front when `isMobileSidebarLayout()` is true, which primes the inline style to the literal `'0px'` the toggle logic expects. Desktop is completely unaffected by any of this — `isMobileSidebarLayout()` false means the original 260px-fixed, no-outside-click behavior continues unchanged.
- **Verification done**: `npm run build` PASS every round; inline `<script>` syntax check (`new Function()` over every block) — `ALL OK` every round; redeployed and re-aliased to `pinkkkuin-staging.vercel.app` after each round, confirmed both `/backend` (login gate) and the community route still return `200`.
- **Not verified**: an actual rendered mobile screenshot at ~375px, for any round's changes (header/floating-button overlap, nav collapse, topbar/search-row simplification, or this round's sidebar open/close/width behavior). This environment has no browser/screenshot tool (checked — no Playwright/Puppeteer installed, no browser automation tool available), and the admin page itself is login-gated so an unauthenticated `curl` only ever sees the login form, never the real dashboard HTML. The fixes above are based on precise reading of the actual CSS/DOM structure (confirmed via `grep`/`Read`, not guessed) and manual reasoning about the `style.width` string comparisons and event-bubbling order (button click fires and updates `sb.style.width` before the same click event bubbles up to the new `document` listener), not a rendered screenshot. **Please do a real on-device check** (社群連線訂單 title vs. STAGING badge, list-bottom note field vs. the floating account buttons, the nav showing only 社群管理 on mobile, topbar showing only the hamburger, search rows fitting search/clear icons on one line without the field forcing a wrap, the sidebar starting closed on page load, opening to a width that fits the longest label without wrapping, tapping a menu item working normally, and tapping outside the sidebar closing it, and at least one other existing page at the same width) before considering this closed.

## Backend PWA — Phase 1 (installable only, no offline caching)

First step of a multi-phase plan to make the backend feel more like a standalone app on mobile ("加到手機主畫面" — no browser chrome, its own home-screen icon). This phase is **install-capability only** — no layout changes (a bigger visual redesign is a separate future phase, explicitly not done here) and no offline support (deliberately — this is a management tool, every screen must show live data, so the service worker does nothing but exist). Scoped entirely to `/backend`; nothing under the storefront/member/shop was touched.

- **New static files (main repo, not the submodule)**: `public/backend/manifest.json` (`name`/`short_name` = "Pinkkkuin 後台管理"/"Pinkkkuin 後台", `start_url` and `scope` both `/backend` — so the installed app's navigation never escapes the backend, `display: "standalone"` — no address bar/browser chrome when launched from the home screen, `theme_color`/`background_color` matching the existing brand pink `#ec4899`/`#fdf2f8`), `public/backend/sw.js` (**only** `install`/`activate` listeners, `skipWaiting()`/`clients.claim()` so a redeploy's new SW takes over promptly — no `fetch` listener, no Cache Storage use anywhere, by design), and `public/backend/icons/` (`icon-192.png`, `icon-512.png`, `apple-touch-icon-180.png` — solid `#ec4899` background with a plain white "P", generated with Python/Pillow since no other image tool was available in this environment; these are explicitly **placeholder** art, filenames/location chosen so swapping in real logo files later is a drop-in replacement, not a code change).
- **`lily-backend.html`'s `<head>` — the only change to that file this round**: added `<link rel="manifest" href="/backend/manifest.json">`, `<meta name="theme-color" content="#ec4899">`, `<link rel="apple-touch-icon" href="/backend/icons/apple-touch-icon-180.png">`, `<meta name="apple-mobile-web-app-capable" content="yes">`, and one small inline script that calls `navigator.serviceWorker.register('/backend/sw.js')` guarded by `location.pathname === '/backend'` (belt-and-suspenders — this HTML is in practice only ever served at exactly that path, but the check costs nothing and makes the "only register under /backend" intent explicit in the code itself). **One small addition beyond the literal ask**: also added `apple-mobile-web-app-title` (not explicitly requested) so the iOS home-screen icon is labeled "Pinkkkuin 後台" instead of falling back to the page's full `<title>` ("麗麗後台 | Portal") — omitting it would have made the newly-added icon look unfinished. No other tag, no CSS, no existing JS logic touched.
- **Known gap, not fixed this round: the login page doesn't carry these tags.** `src/app/backend/route.ts::renderBackendLoginPage()` is a **separate, inline HTML template** (not part of `lily-backend.html`) shown whenever the visitor isn't authenticated yet — confirmed live on Staging that unauthenticated `curl https://pinkkkuin-staging.vercel.app/backend` returns that login page with none of the new PWA tags. Practical effect: the "add to home screen" affordance only becomes available once the admin is actually logged in and viewing the real dashboard (`lily-backend.html`), not from the login screen itself. This was a deliberate scope decision — the task named `lily-backend.html`'s `<head>` specifically and asked for nothing else — but since it changes whether "add to home screen" is available at every possible entry point, it's flagged here rather than silently left for the user to discover. Revisit if the login page also needs the manifest/meta tags (it would NOT need its own service-worker registration call — one registration from the dashboard page is enough once logged in).
- **Verification**: `manifest.json` validated as parseable JSON; the 3 icon PNGs verified as valid images at their exact target dimensions (192×192, 512×512, 180×180); backend HTML inline `<script>` syntax check went from 3 → 4 blocks (`ALL OK`) after adding the registration script; full `npm run build` PASS. Locally started a production server (`npm run start`) and confirmed `GET /backend/manifest.json` → `200 application/json`, `GET /backend/sw.js` → `200 application/javascript`, `GET /backend/icons/icon-192.png` → `200 image/png`, and that `GET /` (storefront) contains **no** reference to the backend manifest — confirmed the front page truly isn't affected. `GET /backend` itself 500'd locally with `STAGING_BACKEND_API_URL is not configured` — a **pre-existing** local-only condition (this route needs staging backend config that isn't present in this sandboxed environment), unrelated to this change; not something this round introduced. Re-verified all of the above against the actual Staging deployment after redeploying (`dpl_8QeStxxAp6BgxExKeG28AqjLba6x`) — `/backend`, `/backend/manifest.json`, `/backend/sw.js`, and all 3 icon URLs all return `200` live.
- **Not verified**: the actual "加入主畫面" browser prompt appearing, and the installed icon launching in standalone/no-chrome mode — both require a real phone browser, which this environment can't drive (no browser/screenshot tool). Please do the on-device check described in the task once logged into Staging on a phone.

## Current community frontend UI

- **Single outer card for the whole order-content area (this round)**: everything below the flow-guide pill (未付款/已付款/出貨・面交) now lives inside ONE shared card (`rounded-3xl border-2 border-penguin-peach bg-white shadow-sm`) — not a separate big card each for 未付款 and 已付款. Desktop (`lg:` and up) keeps its 2-column layout (now `lg:divide-x-2 lg:divide-dashed` between the two columns instead of each column having its own border), mobile/tablet (below `lg`) keeps its stacked layout (a `border-t-2 border-dashed` divider between 未付款/已付款 instead of two separate cards) — both breakpoints are internal sections of the same outer card, switched via Tailwind `hidden`/`lg:hidden`. Series within each section (`DesktopOrderCard` on desktop, `OrderCard` on mobile) are separated by a dashed `divide-y-2` list, no longer individually bordered/rounded. General order cards are white without decorative borders; status pills remain unchanged.
- **Payment moved into a "我要匯款" modal (this round)**: the always-visible payment submission form is gone from the page. A "我要匯款" button sits next to the 未付款 title on both breakpoints; clicking it with nothing checked shows "請先勾選要一起付款的商品" inline (clears as soon as a box is ticked), with a selection it opens `CombinedPaymentModal` — a new "本次勾選品項明細" breakdown (每個勾選系列 → 已買到的商品／數量／小計) followed by the **unmodified** `DesktopCombinedPaymentPanel` (same batch/multi-notebook selection rules, same NT$20-per-notebook discount calc, same existing-batch/top-up handling, same `POST /api/community/remittances` call — only where it renders changed, not its logic). Mobile's unpaid-item checkboxes now bind to the same `desktopUnpaidSelected`/`toggleDesktopUnpaidGroup` state desktop already used (so mobile gains the same multi-notebook batch-payment capability, instead of the old one-form-per-card flow); mobile's 已付款 checkboxes are untouched (still the original `selected` set feeding 7-11 出貨/面交). `NotebookPaymentPanel` (still shown inline per unpaid card on mobile) lost its embedded bank/last5/submit form but keeps the informational parts: 應付總額/累計已收 summary, pending/approved/topup_required/rejected/overpaid/refund_completed status messages (topup/rejected messages now point at 未付款→我要匯款), and per-notebook 付款紀錄 history. Desktop's own 已付款 column, shipment/meetup flow, and 歷史訂單/匯款紀錄 modals are completely untouched.
- Shipment and meetup pending labels appear before the corresponding notebook title.
- Payment amount is locked to the calculated total (customer only picks a bank and enters the last 5 digits); the amount is shown as a large standalone block, not an editable input.
- A reminder ("請確認匯款完成後再送出...") sits above each payment submit button.
- Status wording simplified to drop backend-review language ("待審核"→"確認中", "審核退回"→"請重新送出").
- 7-11 (`ShipmentRequestModal`) and 面交 (`MeetupRequestModal`) both show a clear success confirmation on submit instead of closing silently.
- A short "確認有買到→匯款→等待到貨→申請出貨／面交" process guide sits above the order list.

## 購物網站會員系統改版 第一段：登入方式擴充 + 會員中心側邊欄 + 連線下單紀錄 (new feature, this round — Staging only, branch `member-auth-revamp`, commit `ee8e846`)

這是全新的功能領域，跟這份文件其他段落記錄的 LINE bot/後台/社群前台工作完全無關，只動到購物網站本身的 `src/app/{login,signup,member,auth}` 與 `src/components/member-*`、`src/lib/{auth,member,line/login.ts}`。沒有新 migration——`community_livestream_orders`／`member_line_accounts`／`orders.order_type` 都是既有的表。

- **登入／註冊頁**（`src/components/auth-form.tsx`，四個頁面共用）：密碼／確認密碼欄位改用共用的 `PasswordInput`（`src/components/password-input.tsx`，`lucide-react` 的 `Eye`/`EyeOff` 切換明文）；底部連結文字簡化成「會員登入」／「會員註冊」。登入頁、註冊頁都加「使用 Google 繼續」按鈕（整頁導向 `GET /api/auth/google/start`）；只有登入頁加「使用 LINE 登入」按鈕（導向 `GET /api/auth/line/start`），並附一行說明只有已綁定帳號能用。`/login` 頁新增讀取 `?oauth=`／`?line=` query 顯示對應中文提示（`src/lib/auth/messages.ts`）。
- **Google 登入**：`GET /api/auth/google/start` 用路由 Supabase client 呼叫 `signInWithOAuth({provider:"google", options:{redirectTo:...}})`（**沒有**帶 `skipBrowserRedirect`——帶了會讓 GoTrue 回 JSON 而不是真的 302，整個流程就會卡住，這是 node_modules 型別+原始碼實測驗證過的）。`src/app/auth/callback/route.ts`（既有的 code 交換落地點）在 `exchangeCodeForSession` 之後加了一段新帳號把關：只在「幾十秒內剛建立、且沒有 `email` provider identity」的帳號才觸發——一般登入與既有登入狀態下的 `linkIdentity` 流程都不會進這段。`signup` 這個網站功能開關（見下方「網站功能開關」小節）停用時直接 `admin.deleteUser(id, true)`（soft delete）+ `signOut()` + 導回 `/login?oauth=signup-disabled`；偵測到同 email 已有其他帳號時（`admin.listUsers` 分頁掃，上限 10 頁 × 200，因為這個 `@supabase/auth-js` 版本沒有 email 篩選參數）同樣刪掉剛建立的空帳號，導回 `/login?oauth=email-exists`，文案明確要求客人「先用密碼登入再自行連結 Google」。**保留 Supabase 預設的自動合併**（已驗證 email 的既有帳號用同 email 登入 Google 會直接併入同一個 `user.id`，不會觸發上面的把關）——這是老闆明確選的策略，不是我們自己刻的合併邏輯。
- **LINE 登入（僅限已綁定帳號）**：`src/lib/line/login.ts` 整個參數化成 `purpose: "link" | "signin"`（`createLineLoginState`/`verifyLineLoginState`/`getLineLoginConfig`/`buildLineAuthorizeUrl`/`exchangeLineCode` 都多一個 purpose 參數），兩條 state cookie 分開（既有綁定流程維持 `pinkkkuin_line_login_state`，新登入流程用 `pinkkkuin_line_signin_state`），`verifyLineLoginState` 先比對 purpose 不符就直接拒絕——綁定用的 state 絕對換不到登入 session，反之也一樣。新增 `GET /api/auth/line/{start,callback}`，跟既有 `GET /api/member/line/{start,callback}`（已登入狀態下的綁定流程，這輪改成導向 `/member/account` 而不是舊的 `/member`）是兩條完全分開的 route，不共用 callback。新流程：驗證 code/state（`purpose:"signin"`，不要求登入）→ `fetchLineProfile` 拿到 `line_user_id`（**全程唯一可信來源**）→ service client 查 `member_line_accounts` 拿 `user_id`（**全程唯一可信來源，不接受任何 query/body 傳入的 id**）→ 查不到導回 `/login?line=not-bound`（文案要求先用 email 或 Google 登入再去綁定）→ 查到就用 `admin.getUserById` 拿 email → `admin.generateLink({type:"magiclink", email})` → 路由 client 呼叫 `supabase.auth.verifyOtp({type:"magiclink", token_hash})`（**型別一定要是 `"magiclink"` 不是 `"email"`**——這是唯一能幫一個已存在、沒有密碼的使用者發 session 的方式，`@supabase/auth-js` 沒有 `admin.createSession` 這種 API，已讀 node_modules 型別定義確認）。整段發 session 的邏輯只存在這一個檔案（`src/app/api/auth/line/callback/route.ts`）裡。
- **會員中心拆成巢狀路由**：`src/app/member/page.tsx` 只剩 `redirect("/member/orders")`；新增 `src/app/member/layout.tsx`（`getUser()` 把關 + 撈 `member_profiles.display_name` 給側邊欄頭像/名稱用）+ `src/components/member-sidebar.tsx`（桌機 `md:` 以上固定左側欄，手機橫向可滑動標籤列，斷點用 Tailwind `md`=768px 對應需求的「約 760px 以下」，項目：基本資料/我的訂單/登入與安全 + 登出）。三個子頁各自獨立撈資料，不再是進單頁就一次 `Promise.all` 撈四份：`src/app/member/profile/page.tsx`（member_profiles + member_addresses，渲染既有 `MemberProfileManager`，拿掉它自帶的 `mt-8` 讓頁面控制間距）、`src/app/member/orders/page.tsx`（只撈 orders，渲染新的 `MemberOrdersTabs`）、`src/app/member/account/page.tsx`（撈 `getUser().identities` + `member_line_accounts.linked_at`，渲染新的 `MemberSecurityPanel`）。原本獨立的 `MemberLineBinding`/`MemberLogoutButton` 兩個元件已刪除（職責併入 sidebar 跟 security panel，刪前確認過 repo 內沒有其他引用）。
- **登入與安全頁**（`src/components/member-security-panel.tsx`）：新增密碼修改（`POST /api/member/password`，欄位只有新密碼+確認密碼，沒有「目前密碼」欄，不做 `signOut()`——跟既有的忘記密碼流程 `reset-password` 不同，這裡是已登入狀態改密碼）。Google 綁定列用 `getUserIdentities()`/`unlinkIdentity()`（**注意 unlinkIdentity 的 runtime 實際只讀 `identity_id` 欄位，不是 `id`——一定要把 `getUserIdentities()` 拿到的物件原封不動傳回去**，這也是已讀 node_modules 原始碼確認的）+ 新的 `GET /api/member/google/start`（`linkIdentity`）跟 `DELETE /api/member/google`；LINE 綁定列沿用既有 `/api/member/line` API，只是把 UI 從舊的獨立卡片搬進這一頁。
- **我的訂單拆兩個子分頁**（`src/components/member-orders-tabs.tsx`）：網購訂單（`src/components/member-order-list.tsx` 改版）加全部/現貨/預購篩選鈕（純前端過濾 `order.productType`，值是 `stock`/`preorder`，**不是中文也不是 `in_stock`**）；列表改成分隔線（`border-b`）取代逐筆卡片，預設收合、箭頭旋轉展開，展開後商品用虛線分隔（`border-dashed`）不是逐個卡片；順手把 `orderStatusLabel` 補上原本缺的 `new`/`paid`/`shipped` 三個 DB enum 值（改之前這三個狀態會直接顯示英文）。連線下單是全新功能（`src/components/member-livestream-orders.tsx` + `GET/DELETE /api/member/livestream-orders[/[id]]`）：GET 用 session 的 `user.id` 查 `member_line_accounts` 拿 `line_user_id`（**唯一可信來源**），再用 service client 查 `community_livestream_orders`（這張表 authenticated 角色被 revoke 掉，一定要 service client），圖片用既有 `createSignedUrl` + 新 export 出來的 `PHOTO_BUCKET`（`src/lib/line/livestream-orders.ts`，原本是檔案內部沒 export 的常數，這輪補 export，沒改邏輯）；沒綁定 LINE 時回 `{ok:true, linked:false, orders:[]}`，前端顯示引導去綁定的提示，不是空白或報錯。DELETE 的 ownership／可取消判斷逐字比照既有 `handleCancelOrder`（`src/lib/line/livestream-orders.ts:568` 附近）：先用 `.eq("line_user_id", <綁定值>)` 把查詢範圍限死，查到才檢查 `purchase_status==='not_bought'` 且 `payment_status==='unpaid'`，不符合就回既有的 `cancel_blocked_bought`/`cancel_blocked_paying` 模板文字（`getLivestreamReplyTemplates()`，跟 LINE 對話裡的文案是同一份，後台改了兩邊一起變），通過才呼叫既有的 `deleteLivestreamOrder`。不做匯款回報表單——維持只能在 LINE 對話裡進行。
- **前置設定，未完成（老闆端）**：Supabase 後台 Authentication → Providers → Google 還沒填 Client ID/Secret、URL Configuration 的 Redirect URLs 還沒加 Staging 網址、Allow manual linking 開關還沒確認；LINE Developers Console 的 Callback URL 清單還沒加 `/api/auth/line/callback`；Vercel Staging 環境變數還沒確認 `NEXT_PUBLIC_SITE_URL`（**必要**，否則 `getSiteOrigin()` 會 fallback 到每次部署都變的 `VERCEL_URL`，跟後台登記的 redirect_uri 白名單對不上）。這些都不是程式碼任務，但 Google/LINE 登入在這些設定完成前無法真正跑通。`MEMBER_SIGNUP_ENABLED` 這個環境變數已經在後續的「網站功能開關」round 整個廢除，不用再設。
- **本機驗證範圍**：`npx tsc --noEmit`/`npx eslint`（已改動檔案全過，`member-profile-manager.tsx` 原有一條跟這次改動無關的 pre-existing `react-hooks/set-state-in-effect` 警告，不是這輪引入的）/`npm run build` 三項皆過，新路由全部出現在路由清單裡。本機 `.env.local` 連的是真正的 Staging Supabase 專案，沒有本機測試帳號，所以只做了「不需要真實登入」的驗證：`npm run dev` 起本機伺服器，實際 `curl`/`Invoke-WebRequest` 確認——`/login`／`/signup` 頁面渲染出眼睛圖示、簡化連結文字、Google/LINE 按鈕；`/member`、`/member/orders`、`/member/profile`、`/member/account` 未登入都正確 307 導回 `/login`；`/api/member/password`、`/api/member/livestream-orders` 未登入都正確回 401 JSON；`/api/auth/google/start` 正確 302 到真正的 Supabase authorize URL（帶正確的 PKCE code_challenge 跟 redirect_to）；`/api/auth/line/start` 因為本機沒設 LINE 登入的 channel 環境變數正確回 `not-configured`；`/auth/callback` 的三種情境（無 code／provider `error=`／假 code）都正確導向預期位置，沒有拋例外。**沒有測到、需要在 Staging 用真帳號測的部分**：三種登入方式是否真的進到同一個 `user.id`；Google 撞號的兩種分支（已驗證 email 自動合併 vs. 未驗證 email 觸發攔截)；LINE 登入在已綁定帳號上是否真的能發出可用的 session；密碼修改/Google 綁定解除重新綁定/LINE 綁定解除重新綁定；連線下單的 ownership（別人的 id 打 DELETE 應 404）跟可取消狀態判斷（已購買/已付款應 409）。

## 網站功能開關

後台「網站功能開關」頁籤，讓老闆自己能切換各前台功能的啟用/停用（含排程），不用再改 Vercel 環境變數、重新部署。取代了原本的 `MEMBER_SIGNUP_ENABLED` 環境變數（已整個移除，`src/lib/member/signup.ts` 已刪除）。

- **資料**：`src/lib/site-feature-flags.ts`，比照 `livestream-keywords.ts` 的 `schedule_settings` KV 模式（type=`site-feature-flags`，不開新表）。`SiteFeatureFlag` 目前有 6 個值：`signup`/`login`/`products`/`stock`/`preorder`/`live_order`（後四個刻意跟 `appearance-settings.ts` 的 `DEFAULT_SITE_NAVIGATION` 用同一套 key 命名，方便對照）。每個 flag 存 `{enabled, message, maintenanceStart, maintenanceEnd}`（後兩個是 ISO 字串，留空代表沒有排程）；讀取失敗/還沒設定過一律 fallback 回「全部啟用＋預設文字」，不會因為設定讀取失敗就意外把前台擋掉。`isEffectivelyEnabled(state, now?)` 是實際生效判斷：手動 `enabled:false`一定擋；`enabled:true` 但兩個維護時間都有填且現在落在區間內也會自動擋（重用 `appearance-settings.ts` 已 export 的 `isWithinSchedule` 做區間比對，但額外處理「兩個欄位都留空」的情況——`isWithinSchedule(undefined,undefined)` 本身會回 `true`（給 banner/公告排程用，語義是「沒設時間=永遠顯示」），直接套用在維護時間上語義會相反（沒設時間=永遠在維護），所以在套用前先判斷「有沒有實際設定任何一個時間欄位」，沒設就直接跳過區間檢查）。`formatMaintenanceWindow(state)`/`getDisabledMessage(state)` 自動在管理員文字後面附加「（維護時間：MM/DD HH:mm - MM/DD HH:mm）」（台灣時間）。全部 6 個 flag（包含 signup/login）的檢查都已經統一改用 `isEffectivelyEnabled`/`getDisabledMessage`，不是只有新增的 4 個才有排程效果。
- **後台**：`GET/POST /api/backend/site-feature-flags`，guard 沿用既有 backend-auth/rate-limit/same-origin 寫法。畫面在運營管理分類底下、`site-feature-flags` 這個獨立 tab（跟品牌管理平級）。列表是資料驅動的（`SITE_FEATURE_FLAG_DEFS` 陣列產生 DOM，不是 6 份手刻重複 HTML），版面是橫向表格感的一列一列（`.site-feature-flag-table-row`，CSS Grid 三欄：左開關/名稱/狀態、中提示文字、右維護時間），列與列之間用分隔線區隔，不是直向堆疊的卡片，窄螢幕（`<=860px`）用 media query 自動改回直向堆疊。左邊是唯一的主開關（iOS 風格滑動開關，純 CSS 做的 checkbox，`.site-feature-flag-switch`），旁邊的「啟用中/已停用」文字膠囊（`.site-feature-flag-status`）是純顯示，不能單獨點擊——兩者狀態同步但只有開關能互動；原本整行的說明文字改成名稱下面的小字輔助說明（同時有 `title` 屬性可以 hover 看完整文字）。右欄兩個 `datetime-local` 欄位給維護開始/結束時間；這兩個欄位顯示/輸入都是台灣時間，跟後端存檔用的 UTC ISO 字串之間用寫死的 `+8小時`/`-8小時`手動換算（`taipeiLocalInputValueToIso`/`isoToTaipeiLocalInputValue`）——這個環境沒有時區函式庫，跟專案其他地方的時間處理一致，不是忘了處理時區。
- **前台（登入/註冊）**：`src/app/signup/page.tsx`、`src/app/login/page.tsx` 讀對應 flag，停用時整頁換成 `src/components/feature-disabled-notice.tsx`（原本叫 `auth-disabled-notice.tsx`，這輪改名成通用元件，`eyebrow` 可自訂文字，auth 頁面傳 `"Pinkkkuin Member"` 保留原樣）。後端同步檢查：`POST /api/auth/signup` 檢查 `signup`；`POST /api/auth/login`、`GET /api/auth/google/start`、`GET /api/auth/line/start` 檢查 `login`（這三個是「登入」實際會打到的進入點，停用時 Google/LINE 的 start route 直接 302 回 `/login`，不會真的打到 Supabase/LINE）。`src/app/auth/callback/route.ts` 擋新 OAuth 帳號那段讀 `signup`。**刻意不擋**：`/api/member/google/start`、`/api/member/line/start`（已登入會員自己管理身分綁定，不是「登入」這個動作）。
- **前台（商品瀏覽，this round 新增）**：`src/app/products/page.tsx` 讀 `products` flag，停用時整頁換 `FeatureDisabledNotice`。`src/app/category/[slug]/page.tsx` 用一個 `slug → flag` 對照表（`preorder→preorder`、`in_stock→stock`、`live_order→live_order`）在最前面擋，其他 slug（分類/狀態頁）不受影響；`live_order` 的檢查放在原本就有的「`live_order` 特例早期 return（渲染 `LiveMarketInfo` 排程資訊，不是商品列表）」之前。`src/app/products/[id]/page.tsx` 新增 `getBlockingFeatureFlag(product)`：先查全站 `products`（最上層全域開關，擋下任何商品詳情頁），沒擋到再依 `product.category`（"預購商品"/"現貨商品"，既有欄位，沒有另外去查 `product_type`）查對應的 `preorder`/`stock`。**`live_order` 刻意不套用在商品詳情頁**——探索確認這個 repo 裡 `product_type` 只有 `stock`/`preorder` 兩種值，`/category/live_order` 本身根本不是商品列表（是獨立的擺攤/連線排程資訊頁，資料來自 `storefront-schedules.ts`，跟 `products`/`categories`/`product_categories` 完全無關），沒有任何商品被歸類成「代購/市集」，問過使用者後明確定案：`live_order` 這個 flag 只管 `/category/live_order` 這一個頁面，商品詳情頁的判斷不受它影響。
- **本機驗證**：`npx tsc`/`npx eslint`/`npm run build` 三項皆過，後台 inline `<script>` 語法檢查（4 個 block）全過。用臨時測試腳本（跑完即刪）對本機 dev server 跑過：登入/註冊兩個 flag 的既有行為（停用/API 擋/恢復）重跑一次確認沒有被這輪的 `isEffectivelyEnabled` 重構破壞；停用 `products` 時 `/products` 跟任何商品詳情頁（用 `/category/in_stock`、`/category/preorder` 頁面上真實存在的連結抓到的商品 id 測試——Supabase 服務角色直接查到的某幾個測試用舊資料 id 用 `/products/{id}` 會 404，那是既有資料問題跟這次改動無關，換成從分類頁連結抓到的 id 就正常）都正確擋下，`/category/live_order` 不受影響；只停用 `stock` 時 `/category/in_stock` 跟現貨商品詳情頁被擋，預購商品詳情頁跟 `/products` 本身都不受影響；設定一個「現在時間」落在區間內的維護時間，確認即使手動開關是啟用中，頁面依然自動顯示維護提示（文字正確附加格式化的台灣時間區間，跟系統 UTC 時間手動核對過 +8 小時換算正確）；維護時間已過期時自動恢復正常；維護時間兩個欄位都留空時行為跟單純手動開關一致，不受影響。後台新 UI（唯一主開關＋純顯示文字膠囊）透過 `curl /backend` 確認舊的可點擊膠囊 class/JS function 已經完全消失、新的容器/switch markup 存在，但畫面實際視覺效果沒有瀏覽器沒驗證。

## 現貨/預購商品管理改走 Supabase（app 端最新 commit `a286937`，後台子模組最新 commit `dc1605d`）

範圍限定在「現貨商品管理」「預購商品管理」兩個頁籤的商品存檔/刪除（對應原本 `saveStockProduct`/`deleteStockProduct`/`savePreorderProduct`/`deletePreorderProduct` 這四個 Apps Script action）。商品標籤管理/叫貨管理/帳表管理、以及會員中心的商品列表讀取（doGet 的整包資料載入），這輪**完全沒動**，還是走原本的 Apps Script。

- **遷移前的資料核對（使用者明確要求，流程見下）**：Apps Script 的 `safeSupabaseMirror`（`.backend-product-publish/lily-backend-Code.gs`）每次存檔/刪除都會把資料同步寫一份到 Supabase，但這個機制在 commit `5143a62` 之後改成失敗不擋住 Sheet 儲存、也不給前端任何回饋，所以理論上 Sheet 跟 Supabase 有可能悄悄不同步。遷移前請使用者手動把 Staging 的 `StockProducts`/`PreorderProducts` 兩個分頁匯出成 CSV（透過聊天貼上文字會在傳輸過程中遺失 UTF-8 續位元組——位元組落在 `0x80-0x9F` 這個範圍的全部消失，中文字因此變亂碼；這輪踩到兩次，最後都靠比對 Supabase 裡的真實資料把文字救回來，之後如果再需要人工搬資料這種大量中文字的檔案，建議直接搬「檔案」本身，不要貼文字內容），寫了一支臨時比對腳本（legacy_id 為 key）跟 Supabase `products` 表核對。結果：Staging 這份 Sheet 本來幾乎全是測試資料，6 筆 Apps Script 鏡像過的商品裡 5 筆完全一致，1 筆（「維尼」）發現 Sheet 的 id（`1787728685685`）跟 Supabase 的 `legacy_id`（`1787728685685.3914`）對不上——根本原因是 `Date.now() + Math.random()` 產生的浮點數 id，13 位數的整數部分已經快把 float64 的有效位數用完，小數點後的隨機尾數存進 Google Sheets 數字欄位時被精度誤差吃掉；Supabase 那邊因為 `legacy_id` 是 text 欄位，完整保留原始值。使用者確認這是測試資料不用處理，但這個 root cause 直接驅動了下面「新商品 id 改用字串」的修正，不是憑空加的。
- **`syncProductCatalog`/`saveOrder` 整包目錄機制，確認沒有任何地方依賴後已移除**：這不是 Apps Script 裡的函式，是前端 `lily-backend.html` 自己把整個商品陣列包成一筆假訂單（`vendorId` 寫死 `2026062001`/`2026062002`，`orderNo` 寫死 `STOCK-PRODUCT-CATALOG`/`PREORDER-PRODUCT-CATALOG`），透過既有的 `saveOrder` action 存進 `Orders`/Supabase `backend_orders`。全 repo 搜尋只有 `hydrateProductCatalogsFromOrders()`（也在 `lily-backend.html` 裡）會讀回來，當 `initProductManagement()` 的一個 fallback——但主要的資料來源是 `doGet` → `applyBackendData()` 直接讀 `data.stockProducts`/`data.preorderProducts`（已經優先讀 Supabase），這個 fallback 從頭到尾是多餘的。storefront（`src/`）完全沒碰過這份資料。已確認移除：`hydrateProductCatalogsFromOrders`/`catalogItemToProduct`/`productToCatalogItem`/`syncProductCatalog`/`STOCK_PRODUCT_SOURCE_ID`/`PREORDER_PRODUCT_SOURCE_ID` 全部刪除，`initProductManagement()` 不再呼叫它，8 個原本呼叫 `await syncProductCatalog(type)` 的地方（`saveProductVariants`/`saveProductRow`/`setProductActive`/`deleteProduct`/`batchDeleteProducts`/`batchSetProductActive`/`batchEditProducts`/`saveProductBatchRows`）全部拿掉，這也是「存檔要等兩次」的主因之一，拿掉後只打一次請求。
- **新 API**：`src/lib/backend/product-sync.ts` 把 `.gs` 裡 `syncSupabaseProduct`/`deleteSupabaseProduct`/`getProductVariantsForSupabase`/`supabaseStatus` 的邏輯幾乎原樣搬過來（欄位對應、刪除後整組重建 `product_categories`/`product_variants`/`product_images` 的模式都保持一致，降低遷移風險），只是從 Apps Script 手刻的 REST request 換成 `@supabase/supabase-js` service role client 直接呼叫。新增 `POST /api/backend/products/{stock,preorder}`、`DELETE .../{stock,preorder}/[id]`，guard 沿用既有 backend-auth/rate-limit/same-origin 寫法。**刻意沒加 GET 列表路由**——確認過現有頁面載入（`doGet` → `readData()`）已經在供應這份資料，不用重做。這次順手修了兩個在舊版裡發現的真實問題：(1) `deleteSupabaseProduct(id)` 原本沒有 `product_type` 篩選，只靠 `legacy_id` 比對，新版加上 `.eq("product_type", type)`，已用測試確認用錯誤的類型呼叫 DELETE 時商品不會被誤刪；(2) 找不到對應分類時新版直接略過，不會像 Apps Script 那樣退回去讀 Google Sheet 補建（這次沒有 Sheet 可讀，商品標籤管理仍走 Apps Script，Supabase 的 `categories` 表本來就會持續被那條路徑同步）。`source` 欄位改寫成 `"backend_admin"`（原本是 `"apps_script_backend"`），如實反映新的寫入路徑，不會跟真正還在走 Apps Script 的紀錄混在一起。
- **前端改接**：`saveProductToBackend`/`deleteProductFromBackend` 改成直接 `fetch` 新路由（不再共用 `fetchAPI`，因為 `fetchAPI` 跟 Apps Script 的 `{action,payload,id}` 格式綁死），`showLoading`/`hideLoading` 當時原樣保留 try/finally 包在這兩個函式外層（**這層遮罩後來在「拿掉處理中遮罩、改樂觀更新」round 被整個拿掉**，見下方該輪說明）。三處原本檢查 `result.status !== 'success'` 的地方改成檢查 `!result`（新路由回傳 `{ok:true,...}` 或 `null`，呼叫端原本 `if (!result)` 的寫法不用改）。`saveProductBatchRows` 新增商品時的 id 產生方式從 `Date.now() + Math.random()`（浮點數，正是上面資料核對抓到的真實 bug 根因）改成 `` `${Date.now()}-${Math.random().toString(36).slice(2,8)}` ``（字串），其餘地方（`sameId`/`quoteJs`/模板字串內嵌）本來就是字串安全的比較/輸出，不用改。**`ensureTagsByNames` 裡商品標籤的 id 還是用同一套浮點數寫法**——商品標籤管理這輪不在範圍內，刻意沒有一起修，留著當已知問題。
- **驗證**：`npx tsc`/`npx eslint`/`npm run build` 三項皆過，後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`。對本機 dev server 用真實 Staging Supabase 跑過完整流程（用明顯標記、測完即刪的測試商品）：未登入打新 API 直接寫入 Supabase 這點因為本機 `shouldRequireBackendAuth()` 的既有限制沒能驗證到（跟前幾輪 `site-feature-flags` 遇到的限制一樣，guard 程式碼跟那幾支已經驗證過的路由完全同一套寫法，不是這輪重新發明的）；空商品名稱擋 400；新增現貨商品（含 2 規格、2 張圖片、2 個分類標籤）存檔後 Supabase 的 `products`/`product_variants`/`product_images`/`product_categories` 欄位全部正確；用同一個 `legacy_id` 再存一次（規格/圖片/分類都換成更少的數量），確認是真正整組替換（delete-then-reinsert）不是疊加，且 upsert 沒有產生重複的 `products` 列；新增預購商品，`quota`/`deadline` 正確、`stock_quantity` 強制為 0、空規格時正確生出「預設款」預設規格；**用錯誤的商品類型打 DELETE 確認不會誤刪**（這次新補的安全檢查）；用正確類型刪除後，商品列、規格、圖片都正確清除（規格靠既有的外鍵 `on delete cascade`）；刪除後比對確認沒有任何測試資料殘留；另外比對了遷移前核對到的 4 筆真實 Apps Script 商品的 `updated_at`，確認整個測試過程完全沒有動到它們。已合併進 `official-next`（commit `eba1802`）並部署到 `pinkkkuin-staging.vercel.app`（`dpl_DJxz5daSHdxdFHg2ocnESNpnxcxt`，第一次 `vercel deploy --yes` 遇到已知的一次性 `"Not authorized"` 瞬斷，立即重試成功，不是新問題）。部署後對真正的 Staging 網址重跑一次 create/delete 流程（一樣是明顯標記、測完即刪的測試商品）：這次未登入打新 API 正確回 401、沒有寫入 Supabase——本機測不到的那條防護，在真正部署的環境確認有效。`/backend`、`/products` 都 200，`/api/line/webhook` 仍是 401 不是 500。**只部署到 Staging，沒有碰正式環境**——正式環境維持原本走 Apps Script，之後要切換時需要先對正式環境的 Sheet 重跑一次一樣的資料核對流程。
- **效能優化（單筆平行化 + 批次 API，this round）**：`saveBackendProduct()` 裡原本依序 `await` 的「分類/規格/圖片」三個同步步驟改成 `Promise.all`——三者都只依賴 `savedId`、彼此不互相依賴，各自內部「先刪除、再查詢/新增」的順序沒有動。新增 `saveBackendProductsBatch`/`deleteBackendProductsBatch`（`src/lib/backend/product-sync.ts`），用一個簡單的併發池（`mapWithConcurrency`，上限寫死 5，是自己挑的保守值，使用者沒有指定確切數字）處理整批商品，單筆失敗互不影響、各自回報。新增 `POST/DELETE /api/backend/products/{stock,preorder}/batch`（單次最多 200 筆），guard 只在請求最開頭驗證一次，不是每筆各自驗證；回傳一定是 `{ok:true, results:[{legacyId, ok, error?}]}`，不會因為某一筆資料有問題就讓整批回 500。前端 `syncProductsToBackend()`/新增的 `deleteProductsBatchFromBackend()` 改成一次送出整批（`batchSetProductActive`/`batchEditProducts`/`batchDeleteProducts`/`saveProductBatchRows` 這 4 個呼叫端都受益，不用個別改）；新增 `reportBatchResults`/`revertFailedProducts` 共用小工具，部分失敗時只把失敗的那幾筆本機狀態復原、toast 列出是哪幾筆（不是整批靜默成功或整批復原）——`saveProductBatchRows`（批次新增新商品）例外維持原本「任一筆失敗就整批復原＋清理已上傳圖片」的保守行為，因為牽涉到已經上傳到 Cloudinary 的新圖片，部分復原的邊界情況比較複雜，這次沒有特別處理，但失敗訊息會列出是哪幾筆。單筆的 `POST`/`DELETE`/`saveProductToBackend`/`deleteProductFromBackend` 完全沒動。驗證：本機 dev server 對真實 Staging Supabase 測試——單筆存檔在平行化後結果仍正確（1 分類/1 規格/1 圖片都對）；3 筆商品批次存檔（刻意讓其中 1 筆商品名稱空白）回 200 不是 500，`results` 正確標記 2 筆成功 1 筆失敗並附錯誤訊息，Supabase 裡確認只有 2 筆真的被寫入；批次刪除同樣正確回報逐筆結果、只刪掉有勾選的；額外測了 12 筆商品的批次存檔+批次刪除，全部成功，確認併發池在稍大的批次下仍正常運作。測試資料測完全部清除確認乾淨。**沒有在瀏覽器實際開發者工具網路面板裡確認平行請求數量/請求次數減少**（這個環境沒有瀏覽器工具）——這條是使用者驗證清單裡明確要求用瀏覽器看的項目，只能等實際操作後台時人工確認。**還沒部署**，這輪只做到本機驗證。
- **拿掉處理中遮罩、改樂觀更新（this round）**：`saveProductToBackend`/`deleteProductFromBackend`/`syncProductsToBackend`/`deleteProductsBatchFromBackend` 這 4 支函式（已用 grep 確認只有現貨/預購商品管理在用，共 10 個呼叫點，不是跨模組共用，所以直接原地改、沒有另外拆一份）全部拿掉 `showLoading()`/`hideLoading()`——本地陣列本來就已經在打 API 前先樂觀更新並重新渲染，遮罩只是多擋一層。單筆進入點裡，`saveProductRow` 原本就有完整的「存檔前拍 snapshot、失敗時復原陣列+`editingProductRows`+已上傳圖片清理」邏輯，這輪沒有改它。另外三個單筆進入點原本的樂觀更新**沒有配對的失敗復原**，這輪補上：`setProductActive`（存檔前拍 `previousProducts`，`saveProductToBackend` 回 `null` 時復原陣列、重新渲染、跳錯誤 toast——原本失敗時是靜默 `return`，畫面會卡在樂觀更新後的錯誤狀態不會跳任何提示）、`deleteProduct`（刪除前記住被移除的那筆 `removedProduct`，失敗時重新插回陣列、重新渲染，原本失敗只跳 toast 不會把商品復原）、`saveProductVariants`（存檔前拍整個陣列，失敗時復原、重新渲染，原本失敗只跳 toast）。批次的 4 個進入點（`batchSetProductActive`/`batchEditProducts`/`batchDeleteProducts`/`saveProductBatchRows`）本身就沒有直接呼叫遮罩，只透過上面兩支批次 wrapper 間接受影響，拿掉 wrapper 裡的遮罩後這 4 個不用再改；它們上一輪就有的「只復原失敗那幾筆、`saveProductBatchRows` 任一筆失敗仍整批復原」邏輯原封不動。驗證：後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`、`npx tsc --noEmit`/`npm run build` 全過（這輪沒有改任何 TS 檔，純粹是 `lily-backend.html` 的前端 diff）；額外寫了一支 Node `vm` 隔離測試腳本，直接從 `lily-backend.html` 原始檔用平衡括號解析抓出 `setProductActive`/`deleteProduct`/`saveProductVariants`/`batchSetProductActive` 等函式的**實際原始碼**（不是重新打一份模擬邏輯），餵進有 mock `fetch`/`showToast`/`persistProductManagement` 等依賴的沙盒執行，驗證了：成功時畫面維持新狀態並跳成功 toast；失敗時正確復原成呼叫前的狀態並跳錯誤 toast（`setProductActive`/`deleteProduct` 都測了 stock 跟 preorder 兩種 type）；批次部分失敗時只有失敗的那一筆復原、成功的那幾筆維持新狀態、toast 只列出失敗商品的名字；批次整個請求失敗時全部復原；確認 4 支拿掉遮罩的函式原始碼裡已經完全沒有 `showLoading`/`hideLoading` 字樣。**沒有在真實瀏覽器裡確認遮罩真的不會再閃現、以及復原發生的視覺時機**（這個環境沒有瀏覽器工具）——這是使用者驗證清單明確要求用瀏覽器確認的項目，只能等實際操作後台時人工確認。只改了 `.backend-product-publish/lily-backend.html`，沒有碰任何 API route/migration。**還沒部署**，這輪只做到本機/隔離測試驗證，在 `product-save-performance` 分支上疊加前一輪的效能優化改動，一併等使用者核可後再合併部署。

## 後台頂部：STAGING 標示併入標題 + 修改密碼/登出移到頂部列 (this round)

範圍只改 `.backend-product-publish/lily-backend.html`（側邊欄標題/環境徽章）跟 `src/app/backend/route.ts`（動態插入的修改密碼/登出按鈕），沒有碰任何 API/資料/migration。

- **STAGING 徽章拿掉，併入側邊欄標題文字**：原本畫面右上角浮一個獨立的橘色 `.environment-badge`（`position:fixed`），跟側邊欄標題「麗麗後台」是兩個分開的元素，手機窄螢幕下還需要額外的 CSS 把徽章往下移避免跟 topbar 重疊。這次把 `.environment-badge` 的 CSS/DOM（含手機版那條 `top:64px` 避讓規則）整個拿掉，改成側邊欄標題 `<span id="sidebarBrandTitle">` 直接依既有的 `IS_STAGING_BACKEND` 判斷式（沒有新增判斷邏輯，沿用原本就用來控制徽章顯示/隱藏的那個既有變數）切換文字：Staging 顯示「麗麗後台-測試」，正式環境維持「麗麗後台」。原本的 `renderEnvironmentBadge()` 改名成 `renderSidebarBrandTitle()`，呼叫點不變（頁面載入時執行一次）。
- **修改密碼／登出移到頂部列**：原本這兩顆按鈕是 `src/app/backend/route.ts` 的 `renderAuthToolsScript()` 動態建立、用 `position:fixed;right:16px;bottom:16px` 釘在畫面右下角，跟 `lily-backend.html` 本身的 DOM 結構無關。這次改成插入 `lily-backend.html` 原本就有的 `.topbar-right` 容器裡，位置在「調整模塊順序」按鈕跟鈴鐺圖示之間（用 `topbarRight.querySelector('.topbar-icon')` 找到鈴鐺圖示當基準，`insertBefore` 兩次），拿掉所有 `position:fixed` 相關樣式，改用跟「調整模塊順序」一致的 `btn btn-secondary btn-sm` 樣式（外加自訂的 `topbar-account-btn` class 供手機版 CSS 鎖定）。按鈕本身的點擊行為（開修改密碼彈窗、呼叫登出 API）完全沒動，只是改變插入位置跟外觀。因為 `.topbar-right` 是 `lily-backend.html` 原本就有的靜態 HTML，`DOMContentLoaded` 時理論上已經存在，但這段注入腳本的執行時機終究是由 `route.ts` 決定、不是 `lily-backend.html` 自己的程式碼，所以額外包了一層 `insertAccountControlsWithRetry()`（最多重試 10 次、每次間隔 200ms），找不到容器時用 `setTimeout` 重試，重試完還是找不到才 `console.error` 放棄——不會插入失敗又完全沒有任何紀錄。
- **手機版版面**：這兩顆按鈕窄螢幕下不能像「調整模塊順序」整顆隱藏（登出功能不能在手機上消失），所以沿用既有的「圖示常駐、文字用 `.btn-label` 包起來在窄螢幕隱藏」這套既有慣例（跟搜尋/清除按鈕、社群連線訂單工具列同一套做法），新增 `.topbar-account-btn .btn-label { display: none; }` 一條規則。原本專門為了避開這兩顆浮動按鈕而加的 `.content` 手機版額外 80px 底部留白，也隨著按鈕不再浮動一併拿掉（改回單純的 `padding: 1rem`）。
- **驗證**：後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`（另外也單獨把 `route.ts` 注入的那段 JS 字串抽出來用 Node `vm.Script` 驗證過語法，因為它不在 `lily-backend.html` 裡、不會被原本那段檢查掃到）；`npx tsc --noEmit`、`npx eslint src/app/backend/route.ts`、`npm run build` 全過。寫了兩支 Node `vm`/手刻假 DOM 的隔離測試：(1) 直接從 `lily-backend.html` 抓出 `renderSidebarBrandTitle()` 實際原始碼執行，確認 `IS_STAGING_BACKEND=true` 時標題變成「麗麗後台-測試」、`=false` 時維持「麗麗後台」——**兩種環境都測了，不是只測 Staging**；(2) 用一個簡化版的假 DOM（支援 `appendChild`/`insertBefore`/`querySelector`/`addEventListener`）執行 `route.ts` 注入的實際腳本字串，確認：容器一開始就存在時按鈕正確插入在「調整模塊順序」跟鈴鐺圖示之間、順序是修改密碼在前登出在後；容器第一次查不到、要重試才找到時一樣能正確插入；容器完全找不到時會 `console.error` 而不是靜默失敗；點擊登出按鈕會打正確的 `/api/backend/auth/logout`。**沒有在真實瀏覽器裡視覺確認**（這個環境沒有瀏覽器工具）——側邊欄標題文字換行/寬度、頂部列按鈕在手機窄螢幕下是否真的不會擠壓換行、修改密碼彈窗的實際外觀，都只能等實際操作後台時人工確認。這輪的改動是直接在本機的 `official-next` 分支上做的，**這次對話過程中沒有執行任何 `vercel deploy`**；`official-next` 分支上還疊著哪幾輪尚未部署的改動、目前 Staging 實際跑的是哪個版本，請以使用者/下一輪實際檢查 Staging 的結果為準，不要直接沿用這份文件裡其他段落寫的部署狀態（本機分支歷史跟 Vercel 實際部署的版本不一定同步——這次確認過 Staging 別名指向的部署是 2 小時前建立的，但這個環境查不到那次部署對應的是哪個 git commit，無法由此反推之前幾輪是否已經部署，這點如實記錄、沒有猜測性斷言）。

## 遷移 第一階段：商品列表讀取 + 商品標籤管理 + 擺攤/連線時程 + 品牌管理設定改走 Supabase

範圍：這四塊各自獨立，共同原則是「先確認 storefront 前台實際讀的是哪裡、Apps Script 的 Supabase 鏡像邏輯長什麼樣，原樣移植、不重新發明」。四塊動手前先用 4 個平行的 Explore 研究 agent 把 `.backend-product-publish/lily-backend-Code.gs`、`lily-backend.html`、`supabase/migrations/*.sql`、`src/lib/storefront-*.ts` 四邊的現況一次摸清楚，再動手寫——確認到一個重要前提：GAS 的 `readData()`/`doGet()` 其實早就會優先讀 Supabase（`isSupabaseConfigured()` 為真時整包都走 `readSupabaseData()`，Sheets 只是找不到 Supabase 設定時的 fallback），所以這四塊的「資料」本來就已經活在 Supabase，這輪純粹是把「後台存檔」跟「後台列表載入」這兩個動作從 Apps Script 改接到 Next.js 直連，不是搬資料。

- **一、商品列表讀取**：上一輪商品存檔/刪除遷移時刻意沒做這塊，後台列表當時還是靠 Apps Script 的 `doGet()`/`readData()` 供應。新增 `src/lib/backend/product-sync.ts` 裡的 `listBackendProducts(productType)`，select 字串、`product_variants`/`product_images`/`product_categories` 的欄位對應、`applyProductImages`/`normalizeProductImages`/`normalizePrimaryProductImages`/`normalizeProductImageEntry`/`normalizeProductImageUrl` 這一串圖片正規化邏輯，全部逐函式比照 `.gs` 的 `readSupabaseProducts()`/`applyProductImages()` 原樣移植成 TypeScript（包含「重新決定唯一一張 isPrimary、找不到任何一張被標記時退回第一張」這個細節），確保回傳形狀跟後台前端 `applyBackendData()`/`normalizeProduct()` 原本預期的 `stockProducts`/`preorderProducts` 元素完全一致。`GET /api/backend/products/stock`、`GET /api/backend/products/preorder` 直接加在既有的 route.ts 裡（跟原本的 `POST` 共用同一個檔案），guard/rate-limit 寫法跟既有 POST 一字不差（`isSameOriginMutation` 本來就對 GET 直接放行，不用另外處理）。
- **二、商品標籤管理**：確認 `categories`/`product_categories` 表就是 storefront 分類篩選/IP 篩選已經在用的那張既有表（`src/lib/storefront-products.ts`、`src/lib/backend/product-sync.ts` 的 `resolveCategoryIds` 都已經在讀），而且 Apps Script 的 `saveProductTag`/`deleteProductTag` 這兩個 action 本來就已經透過 `safeSupabaseMirror` 持續把 `ProductTags` 分頁鏡像進這張表（`syncSupabaseCategory`/`deleteSupabaseCategory`）。新增 `src/lib/backend/category-sync.ts`：`listBackendCategories()`、`saveBackendCategory()`（原樣移植 `syncSupabaseCategory` 的「legacy_id 或 slug 任一個對上既有列就當更新，兩個都對不上才新增」邏輯跟 `slugify()`）、`deleteBackendCategory()`。新增 `GET/POST /api/backend/product-tags`、`DELETE /api/backend/product-tags/[id]`。前端 `saveProductTagsSettings()`（商品標籤管理頁籤的「儲存標籤設定」按鈕，本來就是「整份列表逐筆送出」的既有行為，這輪沒有改成批次 API，只換底層呼叫的對象）裡的 `fetchAPI('saveProductTag'/'deleteProductTag', ...)` 改呼叫新增的 `saveProductTagToBackend()`/`deleteProductTagFromBackend()`。
- **三、擺攤時程/連線時程**：確認 `src/lib/storefront-schedules.ts` 的 `getPublicSchedules()` 早就直接用原生 `fetch` 讀 `stall_schedules`/`connection_schedules` 這兩張表的 Supabase REST 端點，完全不依賴 Apps Script；只有後台的存檔/刪除還沒搬。新增 `src/lib/backend/schedule-sync.ts`：`listBackendStallSchedules()`/`listBackendConnectionSchedules()`/`saveBackendStallSchedule()`/`saveBackendConnectionSchedule()`/`deleteBackendStallSchedule()`/`deleteBackendConnectionSchedule()`，欄位對應原樣比照 `.gs` 的 `syncSupabaseStallSchedule`/`syncSupabaseConnectionSchedule`/`readSupabaseStallSchedules`/`readSupabaseConnectionSchedules`（`legacy_id` 當 upsert key，跟商品/標籤同一套慣例）。新增 `GET/POST /api/backend/schedules/{stall,connection}`、`DELETE /api/backend/schedules/{stall,connection}/[id]`。前端 `saveSchedule()`/`deleteSchedule(type,id)` 裡的 `fetchAPI('saveStallSchedule'/'saveConnectionSchedule'/'deleteStallSchedule'/'deleteConnectionSchedule', ...)` 改呼叫新增的 `saveScheduleToBackend(type, schedule)`/`deleteScheduleFromBackend(type, id)`。**已知、沒有動的既有缺口（研究時發現，不在這輪範圍內）**：`stall_schedules`/`connection_schedules` 這兩張表只有 `enable row level security`，從頭到尾沒有任何一條 `create policy` 加過公開讀取權限（對照 `schedule_settings` 有專門一條 migration `202607010001_public_schedule_settings_read.sql` 補了 public select policy）——`getPublicSchedules()` 目前只是因為它 fetch 時偏好用 `SUPABASE_SERVICE_ROLE_KEY`（繞過 RLS）才正常運作，如果哪天那段程式碼改成偏好 `SUPABASE_ANON_KEY`，這兩張表的公開讀取會被 RLS 悄悄擋掉、觸發不了任何錯誤（`try/catch` 吞掉直接回空陣列）。這次只是如實記錄這個既有風險，沒有動它。
- **四、品牌管理整包設定**：研究階段確認品牌名稱/Logo/Logo 庫/浮水印/文字圖、網站資訊、首頁內容（公告/輪播/首頁區塊/導覽列）、側邊欄模組順序、商品預設佔位圖，這些看起來分屬後台「品牌管理」頁籤下不同分頁的設定，Apps Script 端其實全部都是透過同一支 `syncSupabaseScheduleSetting(setting)` 寫進同一張 `schedule_settings` 表、用 `type` 欄位當 key 的通用 KV 機制——跟最近幾輪 `livestream-keywords`/`livestream-bank-info`/`site-feature-flags` 用的是同一套模式，不是分開各自一套邏輯。新增 `src/lib/backend/schedule-settings-sync.ts`：`listBackendScheduleSettings(types?)`（不傳 types 就整包回傳，這張表資料量小，不用另外維護一份「後台到底用了哪些 type」的清單）、`saveBackendScheduleSetting(type, image)`（`upsert(..., {onConflict:'type'})`，並且原樣移植了 `.gs` doPost 裡唯一一個 type 特例：`type === 'product-default'` 時要先把 `image` 正規化成本地 `/images/xxx` 相對路徑或完整 http(s) 網址，不合法格式一律清空）。新增**單一一支通用路由** `GET/POST /api/backend/schedule-settings`（`?types=a,b,c` 可以只拿需要的幾個 type；POST body 是 `{type, image}`）——刻意沒有照 5 個 UI 分頁各開一支路由，因為 GAS 端本來就是同一支函式處理所有 type，拆開反而是重新發明一套。前端把全部 16 個 `fetchAPI('saveScheduleSetting', {id, type, image}, null, true)` 呼叫點（品牌/Logo 庫/浮水印/文字圖/網站資訊/公告/輪播/首頁區塊/導覽列/側邊欄模組順序/擺攤連線預設圖/商品預設圖/商品預設圖縮放，散落在 `saveModuleOrder`/`saveBrandLogoLibrary`/`saveSiteInfoSettings`/首頁批次儲存/`saveBrandSetting`/擺攤連線預設圖儲存等十幾個函式裡）全部改成呼叫新增的 `saveScheduleSettingToBackend(type, image)`（`id` 參數本來就跟 `type` 同值，新路由直接用 `type` 當 key，不需要 `id`）。
- **前端載入流程**：`loadData()` 原本單純 `GET` Apps Script 的 `API_URL`。這輪新增 `fetchJson(url)`（小工具，失敗回 `null` 不拋例外）跟 `loadMigratedBackendData()`（平行打上面 6 支新路由：`products/stock`、`products/preorder`、`product-tags`、`schedules/stall`、`schedules/connection`、`schedule-settings`，每一支各自判斷 `ok` 才寫進回傳物件，失敗的那個欄位直接不放進去），`loadData()` 改成同時打舊的 `API_URL`（當時 vendors/orders/websites 還沒搬，靠它供應；**這三個欄位已經在下面的「遷移 第二階段」round 搬完了，這裡只是保留歷史脈絡**）跟 `loadMigratedBackendData()`，兩份結果用 `{...legacyResult, ...migratedData}` 合併（migrated 的欄位蓋過 legacy 的，確保這四塊畫面實際顯示的資料不再依賴 Apps Script），`applyBackendData(result)` 這支函式本身完全沒有改——它「陣列非空才覆蓋」的既有判斷式剛好讓單一來源失敗時畫面自然維持原狀，不會因為一支新路由掛掉就整頁白屏。就算 Apps Script 的 `API_URL` 完全打不通，這四塊的資料依然正常載入（legacy fetch 失敗時 `legacyResult` 降級成 `{}`，不會讓整個 `loadData()` 丟例外）。
- **驗證**：後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`、`npx tsc --noEmit` 全專案乾淨、`npx eslint` 對所有新增/改動的 TS 檔案跑過乾淨、`npm run build` 通過且 9 條新路由（`/api/backend/product-tags`、`.../[id]`、`/api/backend/schedule-settings`、`/api/backend/schedules/{connection,stall}`、`.../[id]` 各兩個、原本 `products/{stock,preorder}` 新增的 `GET`）全部出現在路由清單裡。**這輪額外做了比「只讀程式碼」更進一步的真實驗證**：本機 dev server 原本透過 Bash 工具背景啟動一直失敗（`'node' 不是內部或外部命令`，像是這個環境 Bash 工具背景執行時 npm 產生的 shim 腳本解析 PATH 有問題，跟程式碼本身無關），後來發現這台機器上**已經有一個使用者自己開著的 `next dev`（port 3000）**在跑同一個專案目錄，直接借用那個現有的 dev server（沒有另外啟動或關閉任何進程），Next.js 的檔案監看自動撿到了這輪所有新增/修改的檔案：
  - 6 支新 `GET` 路由全部對真實 Staging Supabase 跑過，回傳的都是真實既有資料並人工核對過欄位形狀正確（例如商品列表正確帶出 `tagIds`/`variants`/`images`、標籤列表正確分成 `ip`/`category` 兩種、時程列表正確帶出 `days`/`stallFee` 等）。
  - 標籤/擺攤時程/連線時程的 `POST`+`DELETE` 都用明顯標記、測完即刪的測試資料跑過完整的新增→更新（同一個 id 第二次送出確認是真正更新、不是變成兩筆重複列）→刪除→確認真的刪乾淨的全流程，且是直接打真實 HTTP 路由（不是只測底層 Supabase 查詢）。中間踩到一個烏龍：第一次用 `curl -d "...中文..."` 直接在 shell 指令行內嵌中文字串，回傳的名稱亂碼——後來確認是 Bash 工具這層 shell 參數編碼的問題（跟先前 Staging CSV 核對踩到的「聊天貼文字遺失 UTF-8 續位元組」是同一類陷阱，只是這次是我自己在這個環境下嵌入中文造成的，不是使用者操作），改成把 payload 寫成檔案、用 Node `fetch` 直接讀檔送出後完全正常、首尾一致，不是 API 程式碼本身的問題。
  - `schedule-settings` 的 `POST` 也測了：新建一個明顯標記的臨時 `type`（測完直接在 Supabase 端刪除，因為這張表的設計本來就沒有、也不需要針對單一 type 的 DELETE 路由）；另外特別測了 `product-default` 這個唯一有特殊正規化邏輯的 type——送一個不合法的字串確認會被清空成 `''`，**測完立刻把它還原回原本的真實值**，沒有影響到正式在用的商品預設圖設定。
  - `loadMigratedBackendData()`/`fetchJson()` 額外寫了 Node `vm` 隔離測試，直接抓實際原始碼執行：6 支都成功時正確合併；其中 1 支網路失敗或回傳非 2xx 時，那個欄位被正確省略（不會寫入垃圾值），其餘 5 支依然正常合併進結果——驗證了「單一來源掛掉不拖垮整頁」這個設計目標。
  - 順手確認了這輪沒碰到的東西沒有被波及：storefront 的 `/`、`/products`、`/category/in_stock`、`/category/preorder`、`/guide` 全部還是 200；`/backend` 本身也還是 200。
  - **沒有在真實瀏覽器裡視覺確認**（這個環境沒有瀏覽器工具）——商品標籤管理/擺攤連線時程/品牌管理四個頁籤實際點擊新增/編輯/刪除按鈕時畫面是否正確即時反映、loading 狀態/toast 訊息的實際呈現，都只能等實際操作後台時人工確認。
- **範圍確認**：這四塊都不再呼叫 Apps Script 對應的那幾個 action（`saveProductTag`/`deleteProductTag`/`saveStallSchedule`/`deleteStallSchedule`/`saveConnectionSchedule`/`deleteConnectionSchedule`/`saveScheduleSetting`，已用 grep 確認 `lily-backend.html` 裡完全找不到這些字串的 `fetchAPI(...)` 呼叫了）；當時叫貨處管理跟三個叫貨/訂單明細頁籤（原本規劃留到下一階段）完全沒有被這輪改動觸及——**這部分已經在下面的「遷移 第二階段」round 接著做完了，這裡保留歷史脈絡，當時說的「下一階段」就是指那個 round**。
- 這輪（第一階段）是直接在本機的 `official-next` 分支上做的；部署狀態請直接去 Staging 上確認，不要只看本機分支歷史判斷（跟下面第二階段 round 合併在同一個分支上一起等核可部署）。

## 遷移 第二階段：叫貨處管理 + 廠商/購物網站/客戶訂單明細改走 Supabase

牽涉真實進貨/財務資料，動手前先停下來做了一次「讀取路徑現況確認」並回報給使用者核對，使用者確認方向後才繼續（跟第一階段同樣的 `readData()` 優先讀 Supabase 的狀況——vendors/orders/websites 這三張表早就跟其他已遷移的表一樣，`readSupabaseVendors()`/`readSupabaseWebsites()`/`readSupabaseBackendOrders()` 在 `isSupabaseConfigured()` 為真時整包一起被 `readSupabaseData()` 回傳，寫入側 `saveVendor`/`deleteVendor`/`saveWebsite`/`deleteWebsite`/`saveOrder`/`deleteOrder` 這 6 個 action 也都已經透過 `safeSupabaseMirror` 鏡像進 Supabase，schema 的 `legacy_id unique` 當 upsert key 也對得上——確認後**沒有做 CSV 逐筆核對**，直接進行遷移）。

- **叫貨處管理（廠商/購物網站）**：新增 `src/lib/backend/vendor-sync.ts`（`vendors`/`websites` 兩張表欄位幾乎一樣，放同一個檔案），`listBackendVendors()`/`saveBackendVendor()`/`deleteBackendVendor()`/`listBackendWebsites()`/`saveBackendWebsite()`/`deleteBackendWebsite()` 原樣比照 `.gs` 的 `syncSupabaseVendor`/`syncSupabaseWebsite`/`readSupabaseVendors`/`readSupabaseWebsites`。新增 `GET/POST /api/backend/vendors`、`DELETE /api/backend/vendors/[id]`，`GET/POST /api/backend/websites`、`DELETE /api/backend/websites/[id]`。
- **廠商/購物網站/客戶訂單明細**：確認 `backend_orders` 是單一一張表，**沒有 type 欄位**區分三種訂單——三個頁籤本來就是同一個 `orders` 陣列，純粹靠前端 `vendorId` 落在哪個 id 空間分流篩選（真實廠商 id / 真實網站 id / 固定的 `CUSTOMER_ORDER_SOURCE_ID = 2026061002` 特殊值），這次沒有另外重做一套，共用同一支 `order-sync.ts`。新增 `src/lib/backend/order-sync.ts`：`listBackendOrders()`/`saveBackendOrder()`/`deleteBackendOrder()`。新增 `GET/POST /api/backend/vendor-orders`、`DELETE /api/backend/vendor-orders/[id]`（刻意不叫 `/api/backend/orders`——這個路徑已經是另一個完全不同的功能在用，`src/app/api/backend/orders/route.ts` 管的是 storefront 客人訂單，不是這裡講的叫貨明細，確認過才避開撞名）。
- **一個容易忽略、原樣保留的既有怪異行為**：舊的 `fetchAPI('saveOrder', ...)` 在送出前會把 `{isMeta:true, orderNo, trackingNo, shipped, shippedDate}` 這個 meta 物件 unshift 進 `order.items` 陣列最前面再送出，前端的 `processAPIData()` 讀取時會把 `items[0].isMeta` 這個標記物件 shift 出來、拿它覆蓋 order 層級的 `orderNo`/`trackingNo`/`shipped`/`shippedDate`（`processAPIData` 一律先把這幾個欄位清空，只有 `items[0].isMeta` 存在才會從裡面復原），剩下的才是真正的商品明細——代表這幾個欄位在 Supabase 裡其實雙重存放：一份在 `backend_orders` 自己的欄位，一份包在 `items[0]` 這個 meta 項目裡。看起來是舊 Sheets 時代遺留下來的設計，不是這輪要修的範圍；`processAPIData()` 完全沒有改，為了不讓任何一筆訂單（不管是舊資料還是新存的）的讀取行為跑掉，`saveBackendOrder()` 存檔時原樣重建這個 meta 項目再寫進 `items`，`listBackendOrders()` 讀取時原樣把 `items` 整包（含 meta 項目）傳回去，兩邊都沒有擅自「修正」這個設計。
- **前端**：新增 `saveVendorToBackend()`/`deleteVendorFromBackend()`/`saveWebsiteToBackend()`/`deleteWebsiteFromBackend()`/`saveOrderToBackend()`/`deleteOrderFromBackend()` 這 6 支直接 fetch 新路由的 helper，另外新增一支 `callBackendApi(action, payload, id, skipRender)` 取代這 6 個 action 原本呼叫的 `fetchAPI(...)`——呼叫介面（參數順序、回傳值、`skipRender` 行為）完全比照 `fetchAPI`，降低呼叫端要改的東西；**刻意保留** `showLoading()`/`hideLoading()` 跟成功後 `renderBackendData()`+toast 這整套既有行為，沒有比照「現貨/預購商品管理拿掉處理中遮罩、改樂觀更新」那輪的做法——這輪的指示是「換存檔管道」，不是「改 UX 模式」，没有被要求做那個改動就不去動它。`callBackendApi` 對 `saveOrder` 這個 action 特別處理：呼叫 `applyLocalBackendMutation(action, payload, id)` 之前，原樣重建上面提到的那個 meta 項目塞進一份 payload 複本的 `items` 裡再傳進去（不是傳原始 payload），因為 `applyLocalBackendMutation` 的 `saveOrder` 分支一樣是靠 `processAPIData()` 讀 `items[0].isMeta` 把欄位復原回來，少了這個 meta 項目，存檔成功後本地畫面上的這筆訂單會被誤判成清空 `orderNo`/`trackingNo`/`shipped`。11 個 `fetchAPI('save...'/'delete...', ...)` 呼叫點（`toggleOrderStatus`/`toggleItemShipped`/`saveVendor`/`deleteVendor`/`saveWebsite`/`deleteWebsite`/`deleteOrder`/`saveBatchOrder`/`batchDeleteItems`/`saveBatchEdit`/`saveEditOrderMain`）全部改呼叫 `callBackendApi(...)`，參數原封不動只換函式名稱。`loadMigratedBackendData()` 加進 `vendors`/`websites`/`vendor-orders` 這 3 支新路由的平行請求。**跟 commit 說明裡要注意的一點**：`applyBackendData()` 對 `vendors`/`orders`/`websites` 這三個欄位是**無條件覆蓋**（`vendors = data.vendors || []`），不像 `stockProducts` 等 6 個欄位那樣有「陣列非空才覆蓋」的保護，這次**沒有去改 `applyBackendData()` 本身**，單一來源失敗時的保護改成靠 `loadData()` 仍然保留的舊版 Apps Script `fetch(API_URL)` 當 fallback——這三個欄位的新路由失敗時直接不放進 `loadMigratedBackendData()` 的回傳物件，讓合併邏輯自然落回 `legacyResult` 裡同樣來自 Supabase 的那份資料，不是被覆蓋成空陣列（這點跟使用者原本預期「沿用既有 applyBackendData() 的陣列非空才覆蓋保護」的字面描述不完全一樣，這裡用保留 legacy fetch 當 fallback 的方式達到同樣的「單一來源失敗不拖累其他欄位」效果，如實記錄這個落差）。全文搜尋確認 `fetchAPI(...)` 現在只剩函式定義本身跟兩行註解，**整份 `lily-backend.html` 裡已經沒有任何地方在呼叫它了**——沒有刪掉這支函式本身（這輪沒有被要求做這件事，留著當作之後要不要清掉的決定）。
- **已知、沒有動的既有狀態（不是缺口）**：`vendors`/`websites`/`backend_orders` 三張表都有 RLS 但**沒有任何 public select policy**，跟擺攤/連線時程那兩張表不一樣——那邊是前台需要公開讀卻忘了補 policy，這裡沒有 policy 才是正確設計（財務/進貨資料本來就不該公開讀），這次確認過沒有動它。
- **驗證**：後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`、`npx tsc --noEmit` 全專案乾淨、`npx eslint` 對所有新增/改動的 TS 檔案跑過乾淨、`npm run build` 通過且 6 條新路由（`/api/backend/vendors`、`.../[id]`、`/api/backend/websites`、`.../[id]`、`/api/backend/vendor-orders`、`.../[id]`）全部出現在路由清單裡，確認跟既有的 `/api/backend/orders`（storefront 客人訂單，不同功能）沒有撞名。繼續沿用上一輪借用現成 dev server（port 3000）的做法，對真實 Staging Supabase 跑了完整測試：3 支新 `GET` 路由都打過，`vendors`/`websites` 目前在 Staging 上都是 0 筆（真實現況，不是錯誤）、`orders` 回傳 2 筆真實既有資料，其中一筆是早期「整包目錄機制」留下的舊訂單（`vendorId` 是當時的 `PREORDER_PRODUCT_SOURCE_ID`），`items[0]` 確實已經是 `isMeta` 包裝物件，證實了上面那個「雙重存放」設計推論是對的，不是憑空猜的；廠商/購物網站都用明顯標記的測試資料跑過新增→更新（確認同一個 id 第二次送出是真正更新、不是變成兩筆重複列）→刪除→確認真的刪乾淨；訂單額外多測了一層——**實際跑了一份複製貼上、逐字一致的 `processAPIData()` 邏輯**去處理新 API 存回來的訂單物件，確認 `orderNo`/`trackingNo`/`items` 數量在模擬「前端讀回來」之後完全正確，不是只靠肉眼看 JSON 猜對不對；客戶訂單的分流篩選邏輯（`Number(o.vendorId) === CUSTOMER_ORDER_SOURCE_ID`）直接對真實的 2 筆訂單資料跑過，確認新路由完全沒有做任何伺服器端篩選（`customerOrders.length + nonCustomerOrders.length === orders.length` 驗證沒有漏算也沒有重複算）。另外額外寫了 Node `vm` 隔離測試，直接抓 `callBackendApi` 跟 6 支新 helper 的實際原始碼執行，驗證：`saveOrder` 成功時傳給 `applyLocalBackendMutation` 的 payload 確實帶著 meta 項目；`skipRender=true` 時不會呼叫 `applyLocalBackendMutation`/不會跳通用 toast；網路失敗跟 HTTP 非 2xx 都正確回傳 `null`、跳錯誤 toast、不會拋例外；刪除時組出的 URL 帶對 id；未知 action 不會讓整個函式炸掉。順手確認這輪沒碰到的東西沒被波及：storefront 的 `/`、`/products`、`/category/in_stock`、`/backend` 全部還是 200。**沒有在真實瀏覽器裡視覺確認**（這個環境沒有瀏覽器工具）——叫貨處管理/廠商叫貨明細/購物網站叫貨明細/客戶訂單明細實際點擊新增/編輯/刪除/出貨狀態切換按鈕時畫面是否正確即時反映，只能等實際操作後台時人工確認。
- **還沒部署**——這輪是直接在本機的 `official-next` 分支上做的，這次對話過程中沒有執行任何 `vercel deploy`。部署狀態請直接去 Staging 上確認，不要只看本機分支歷史判斷。

## 商品詳情頁/卡片整體優化（規格圖片、特價、文案、排版）(this round)

範圍橫跨 DB migration、後台商品編輯表單、前台商品卡片/詳情頁共 8 個項目。**部署前必看**：這輪新增了一個 migration（`supabase/migrations/202610140001_product_variant_images_and_original_price.sql`，`products.original_price`＋`product_images.variant_id` 兩個新欄位），而且跟以往「新功能、沒套用 migration 前就是用不了」不一樣——這次如果沒套用就直接部署，**會連帶讓商品管理既有的「商品列表讀取」「商品存檔」兩個已經在正常運作的功能也一起壞掉**（細節見下方「一」）。已經在程式碼裡加了 fallback 補救，但沒套用 migration 之前，特價/規格專屬圖片這兩個新功能本身還是用不了。

- **一、規格專屬圖片 + 卡片手動滑動 + 詳情頁規格切圖**：
  - Migration：`product_images` 新增 `variant_id uuid references product_variants(id) on delete set null`（留空＝商品共用圖片，既有資料不用處理）+ 索引。
  - 後台（`src/lib/backend/product-sync.ts`）：`syncProductVariants()` 這次不再只是刪除重建就結束，改成回傳一份「規格 legacy id → 這次新插入的 Supabase variant uuid」對照表——`product_variants` 每次存檔都整組砍掉重建（不是 upsert），uuid 每次都換新的，圖片的 `variant_id` 外鍵一定要等規格真的寫進去、拿到新 uuid 才能解析，所以這次把原本「分類/規格/圖片三個完全平行」的 `Promise.all` 拆成「分類」跟「規格→圖片」兩條，規格跟圖片不能再平行。`BackendProductPayload.images[]` 新增 `variantId`（前端規格編輯器用的字串 id，不是 uuid），`getImagesForSupabase()`/`syncProductImages()` 原樣傳遞，解析不到（規格已刪除、或本來就是商品共用圖）就存 `null`，不會讓整筆存檔失敗。
  - **這裡踩到一個真的會造成嚴重後果的坑，過程記錄下來**：一開始只是單純把 `original_price`/`product_images.variant_id` 加進既有的 `PRODUCT_LIST_SELECT`/存檔 payload，心想「migration 還沒套用就是這兩個新功能不能用而已」——實際拿本機 dev server 對（還沒套用這次 migration 的）真實 Staging 測試後才發現：Postgres 對 SELECT 查詢缺欄位回的是 `42703`，但 PostgREST 對 INSERT/UPSERT 缺欄位回的是完全不同的 `PGRST204`（"Could not find the column ... in the schema cache"）——沒有同時認得這兩種錯誤碼的話，不只新功能不能用，**整個商品列表讀取跟商品存檔這兩個上一輪就已經正常運作的既有功能都會一起壞掉**，因為它們現在跟新欄位共用同一次 select/upsert。修法比照 `src/lib/storefront-products.ts` 已經在用的同一招：`listBackendProducts()`/`saveBackendProduct()`/`syncProductImages()` 現在查到 `42703` 或 `PGRST204` 都會自動退回一份沒有新欄位的 select/payload 再試一次，讓既有功能在 migration 套用前照常可用，只是新欄位那兩格暫時存不進去、讀不出來。這整個問題跟修法都是靠實際對 Staging 寫測試資料才抓到的，不是只看程式碼猜的。
  - 前台圖片池（`src/components/product-art.tsx` 整個重寫）：改成接受 `images: string[]`（商品共用圖片＋各規格專屬圖片當同一組圖池，不分誰屬於誰），完全手動切換不自動播放——手機原生觸控滑動、桌機滑鼠移上去才出現左右箭頭（`hidden sm:group-hover:grid`，平常不佔畫面）、下方小圓點指示張數，只有一張圖時不顯示箭頭/圓點。這個元件外層包著 `<Link>`（商品卡片點圖要能進詳情頁），滑動手勢用 `onClickCapture` 攔截「滑完放開瞬間瀏覽器自己補的 click 事件」，避免滑一下變成誤點進詳情頁；單純點擊（沒有橫向拖曳）維持原本「點圖片進詳情頁」。`src/components/product-catalog.tsx` 的快速預覽彈窗也在用 `ProductArt`，介面改了連帶一起改了呼叫點（不然會編譯不過），不是額外加的功能。
  - `src/lib/storefront-products.ts` 的 `getStorefrontProducts()` 以前只選 `image_url`（單張圖），這次補上 `product_images(secure_url,sort_order,is_primary)` join，组成完整圖池給卡片用；詳情頁的 `src/lib/product-detail.ts` 補上 `variant_id` 到圖片 select + `ProductGalleryImage.variantId`。
  - 詳情頁規格切圖：`ProductGallery`（`src/components/product-gallery.tsx`）新增 `activeVariantId` prop，useEffect 監聽到變化時，如果圖池裡有符合這個規格的專屬圖片就切過去，沒有就維持原樣不跳動、不報錯。規格選擇的 state 原本整個鎖在 `AddToCartButton` 內部、跟 `ProductGallery`是完全不相干的兩個 client component，這次新增 `src/components/product-detail-interactive.tsx` 把兩者包在同一層共享這個 state（`AddToCartButton` 新增 `onVariantChange` callback prop），`src/app/products/[id]/page.tsx`（還是 Server Component）把標題卡片／複製連結／LINE詢問／描述／購買提醒這些不需要互動狀態的內容當 `titleCard`/`children` 傳進去，不用整段搬進 client component。
  - 順手修了一個過程中測出來的真實小 bug：規格下拉選單「通用」那個 `<option>` 原本沒有顯式的 `selected` 屬性，單靠瀏覽器「沒人標記 selected 就選第一個」的預設行為顯示成選中——視覺上沒差，但這是意外依賴隱性行為，不是刻意設計，已經改成明確標記。

- **二、特價功能（原價/特價劃線顯示）**：`Product.original_price` 這個型別早就存在但完全沒人用——這次 migration 幫 `products` 表補上 `original_price numeric` 欄位（沒有 check constraint 卡「一定要大於 base_price」，交給前台顯示邏輯自己判斷要不要顯示劃線價，欄位本身允許過渡狀態）。後台商品編輯卡片在成本價/定價旁邊加一個「原價（可留空）」輸入框，存檔時原樣送到 `product-sync.ts`（用 `product.originalPrice !== undefined` 判斷「這次有沒有帶這個欄位」，避免「沒填」被誤判成「清空」）。前台 `product-card.tsx`/`add-to-cart-button.tsx` 都加了「有填原價且原價 > 目前顯示價格才顯示劃線價＋特價」的邏輯（多規格商品比較的是目前選中規格實際顯示的價格，不是固定比 base_price）。

- **三、規格按鈕字重問題——找到真正的根因，不是使用者猜的 `-webkit-font-smoothing`**：`src/app/globals.css` 裡原本有一條 `button, input, select, textarea { font: inherit; }`，寫在 `@import "tailwindcss";` 之後、沒有包進任何 `@layer`。拿 Next dev server 實際編譯出來的 CSS 核對後確認：Tailwind v4（`node_modules/tailwindcss` 4.2.4）自己的 Preflight 在 `@layer base` 裡**已經有一模一樣的規則**（`button,input,select,optgroup,textarea{font:inherit;...}`），這條自訂規則完全是重複的——但因為它沒分層、是「未分層」規則，依照 CSS Cascade Layers 的規定，未分層樣式一律贏過任何分層樣式（不管選擇器優先度高低），結果就是這條重複規則把 `@layer utilities` 裡的 `.font-black`（`font-weight:900`）蓋掉，讓所有 `<button>`/`<input>`/`<select>`/`<textarea>`（不只是規格按鈕，全站所有用了字重 class 的表單元素都中標）的字重 class 失效、實際退回繼承值。拿掉這條重複規則（只留 `button { cursor: pointer; }`），交給 Tailwind 自己正確分層的 Preflight 處理。這個結論不是用瀏覽器開發者工具看出來的（這個環境沒有瀏覽器工具）——是直接下載 Next dev server 實際吐出來的編譯後 CSS、對照 `@layer` 的實際開合位置跟 byte offset 確認規則的先後順序，拿真正會送到瀏覽器的最終 CSS 驗證過的，不是憑空推理。

- **四、複製商品資訊 → 複製商品連結**：`src/components/copy-product-button.tsx` 拿掉原本複製「商品名稱+價格+狀態」文字的邏輯，改成複製 `{origin}/products/{id}`。網域這塊**沒有用** `getSiteOrigin()`（那支讀的是 server 端 env var，這個按鈕是 client component，瀏覽器端拿不到 `VERCEL_URL` 這種沒有 `NEXT_PUBLIC_` 前綴的變數，直接用會部分失效）——改用 `window.location.origin`，一樣是「不寫死、動態取得目前網域」的既有慣例，只是挑了對 client component 來說更正確的既有作法。按鈕圖示從複製圖示（`Copy`）換成連結圖示（`Link2`），文案改成「複製商品連結」/「已複製連結」。

- **五、LINE/IG 聯絡連結改成後台可編輯——其實九成都已經做好了，不是全新功能**：研究後發現 `src/lib/appearance-settings.ts` 的 `getAppearanceSettings().siteInfo`（讀 `schedule_settings` 的 `site-info` type）早就有 `instagramUrl`/`lineUrl` 兩個欄位，後台「品牌管理 → 網站資訊」分頁也早就有對應的輸入框在存這兩個值了（`遷移 第一階段` 那輪的品牌管理設定路由本來就涵蓋這個 type），`src/components/site-footer.tsx` 也已經在用 `siteInfo.instagramUrl || contactLinks.instagram` 這個「優先讀後台設定、沒設定才退回寫死的 `contactLinks`」的模式——真正缺的只是另外 3 個還在直接用寫死的 `contactLinks` 的地方沒有跟上：`src/app/contact/page.tsx`、`src/app/products/[id]/page.tsx`、`src/components/community-orders-client.tsx`，這次把這 3 處改成跟 `site-footer.tsx` 同一套模式。`community-orders-client.tsx` 是 client component 拿不到 server 端的 `getAppearanceSettings()`，改成 `src/app/community-orders/page.tsx`（Server Component）先讀好 `lineUrl` 當 prop 傳進去。拿真實 Staging 資料驗證過：`/contact` 頁面抓回來的連結是後台實際設定的 `https://www.instagram.com/pinkkkuin/`、`https://lin.ee/tsOeAu3`，不是 `src/lib/site.ts` 裡寫死的舊網址，證實真的有接到後台設定，不是接錯還顯示巧合一樣的值。

- **六、商品圖片改正方形**：`src/components/product-gallery.tsx` 主圖容器跟「尚無圖片」預設灰框，`aspect-[4/3]` 都改成 `aspect-square`。做法是把原本「`w-full` 撐滿欄寬、靠 `max-h`/`min-h` 夾住高度」的寫法，改成「直接給一組明確的 `h-[Xpx] sm:h-[Ypx] lg:h-[Zpx]`（數值沿用原本 min/max 區間：280/360/480，拿掉 `w-full`），讓寬度透過 `aspect-square` 自動跟著高度走」——高度數值基本沿用原本的區間，不是憑空挑的。圖片欄變窄之後，`src/app/products/[id]/page.tsx` 的 grid 欄位比例也跟著從 `0.6fr/0.4fr` 調整成 `0.46fr/0.54fr`，讓價格/規格資訊卡片變寬填滿騰出來的空間（這組比例是依據新舊比例換算出的合理值，不是在瀏覽器裡量出來的精確數字——這個環境沒有瀏覽器工具，實際視覺比例需要人工確認）。

- **七、標題縮小不特別粗體、價格顏色加深**：`products/[id]/page.tsx` 標題從 `text-3xl sm:text-4xl font-black` 改成 `text-xl sm:text-2xl font-bold`，兩個尺寸都確保比價格小一級。`add-to-cart-button.tsx` 價格文字從 `text-penguin-pink-dark`（`#ff94b8`，偏淺）改成 `#ec4899`——這不是新顏色，是 `src/components/product-catalog.tsx` 裡價格滑桿跟標籤預設色本來就已經在用的既有深粉色，符合「沿用已經在用的其他較深粉色系顏色」的要求，用 `text-[#ec4899]` 這種 arbitrary value 寫法（因為它目前在這個專案裡不是一個具名的 Tailwind token）。**刻意沒有連帶改商品卡片（`product-card.tsx`）的價格顏色**——這次要求明確只點名 `add-to-cart-button.tsx`，卡片本身的標題/價格字級差距沒有使用者描述的那種易讀性問題，不屬於這次範圍，避免多改。

- **八、商品描述欄位使用建議——文件說明，但發現使用者描述的前提有落差**：`description` 是真的有在用、後台也真的能編輯的既有欄位，已經在它的輸入框下面加了一行小提示文字（「一句話賣點＋基本資訊」）。但 `notice`／`preorder_note` 這兩個——**在目前走 Supabase 的商品資料流程裡，根本不是後台可編輯的真實欄位**：`preorder_note` 是前台讀取時用 `deadline` 自動組出來的字串（`` `預購截止：${deadline}` ``），不是獨立存的值；`notice` 完全沒有出現在 `product-sync.ts`/`product-detail.ts`/`storefront-products.ts` 任何一處欄位對應裡，只存在於 `Product` 這個 TS 型別定義和最早的靜態 fallback 範例資料裡，從來沒有被接進 Supabase 流程過。這輪沒有自己加欄位/新增輸入框（使用者明確說這輪「純規劃說明，不用改程式碼」），所以只能先提示這個情況、不擅自把這兩個變成新的可編輯欄位。如果之後真的要讓它們變成後台可編輯，會需要一輪獨立的欄位新增（migration + product-sync.ts + 後台表單），這次先如實記錄這個落差。

- **驗證**：後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`、`npx tsc --noEmit` 全專案乾淨、`npx eslint` 對所有新增/改動的檔案跑過乾淨（過程中順手修掉 2 個既有的 `react-hooks/set-state-in-effect` 違規——`product-gallery.tsx` 原本「`galleryImages` 變了就重設 `selectedIndex`」那條改成在 `ProductDetailInteractive` 給 `<ProductGallery key={product.id}>` 加 `key`，換商品直接整個重新掛載，比原本只重設一個 state 更完整，順便也修掉「換商品 lightbox 可能卡著沒關」這個原本就存在的小毛病；`add-to-cart-button.tsx` 原本拿 `useEffect` 把 `quantity` clamp 回 `maxQuantity` 範圍內的寫法，改成 render 時直接算 `effectiveQuantity` 這個 derived value，不用多一輪重新渲染；這次新加的 `activeVariantId` effect 因為是真的要訂閱「旁邊另一個 client component 的使用者互動」這個外部事件、不是能用單一 render-time 算式表示的值，保留 `eslint-disable-next-line` 並寫清楚原因，沒有為了消掉這個 lint 規則硬把邏輯寫得更複雜難懂），`npm run build` 全部通過。

  本機 dev server（延續前兩輪借用現成那個、port 3000）對真實 Staging 測試：9 條既有後台路由（商品列表×2/標籤/時程×2/設定/廠商/網站/叫貨訂單）全部重新測過一次確認沒有被這輪改動波及；商品存檔在 migration 還沒套用的真實環境下，完整跑過「帶 originalPrice/variantId 存檔 → 成功 → 讀回來確認新欄位正確被忽略、其餘欄位正常 → 刪除清理」全流程，證實上面提到的 fallback 真的有效，不是紙上談兵；`/`、`/products`、`/category/in_stock`、`/category/preorder`、`/contact`、`/community-orders`、一個真實商品的 `/products/[id]` 全部確認 200 且內容正確渲染（`/contact` 額外核對了連結值確實來自後台設定，不是巧合一樣的寫死值）。後台規格圖片下拉選單的邏輯（單規格不顯示/多規格顯示正確選項/選中狀態正確/切換後正確寫回 store）額外寫了 Node `vm` 隔離測試，直接抓實際原始碼執行驗證，過程中這樣抓到了上面提到的「通用」選項沒有顯式 `selected` 的小 bug 並修正。

  **沒有在真實瀏覽器裡視覺確認**（這個環境沒有瀏覽器工具，這是這輪目前為止影響範圍最廣的一次限制）：商品卡片的手動滑動/桌機懸停箭頭/圓點指示器、詳情頁點規格大圖是否真的平順切換、特價劃線價的實際排版、標題縮小後跟價格的視覺主次關係、圖片變正方形後兩欄寬度比例調整得順不順眼（`0.46fr/0.54fr` 這組數字是算出來的，不是量出來的）、規格按鈕字重修好之後視覺上是否真的跟價格/標題一致粗——這些全部都只能等實際在瀏覽器裡操作過才能確認，特價/規格圖片兩個新功能更是要等 migration 套用後才有真實資料可以點。

- **還沒部署**——這輪是直接在本機的 `official-next` 分支上做的，這次對話過程中沒有執行任何 `vercel deploy`。**這次的 migration 比以往更需要優先處理**：部署前一定要先套用 `202610140001_product_variant_images_and_original_price.sql`，雖然程式碼已經有 fallback 讓既有功能不會被拖垮，但特價/規格圖片這兩個這輪的核心功能在套用前完全無法使用。

## 商品編輯表單整個重排版 + 規格承接庫存/價格 + 一次保存 (this round)

成本價/定價（這次改名「特價」）/原價/庫存從商品層級全部搬到規格層級，後台商品編輯表單照 Artifact 草圖整個重排版，一次保存同時處理商品基本資料＋整個規格陣列。

- **動手前先調查、回報、等確認才繼續**（使用者明確要求）：全 repo 搜尋讀取 product.price/cost_price/stock_quantity/original_price 的地方，分成「已經是 variant 優先、product 層級只是 fallback」（`cart-provider.tsx` 的 `variantPrice`/`variantStock`、`add-to-cart-button.tsx` 的 `variantDisplayPrice`/`maxPurchasableQuantity`、正式結帳權威來源 `create_storefront_order()` RPC——這支已經做得最乾淨，有 variant_id 就扣 `product_variants.stock_quantity`、沒有才扣 `products` 表，這輪完全沒動）跟「真的只讀 product 層級、沒考慮 variant」（`product-card.tsx` 多規格分支、`product-catalog.tsx` 的篩選/排序/QuickView、`add-to-cart-button.tsx` 的特價比較對象）兩類，回報後拿到兩個決定：(1) migration 要不要把既有 `products.cost_price/original_price` 回填進現有 `product_variants` 列（避免舊商品打開新表單時成本價/原價看起來被清空、一存檔就真的蓋掉）——**使用者選了要回填**；(2) 實作到一半又發現草圖的規格表格沒有「商品連結」（`product_url`）欄位，但這個欄位真的有被訂單通知信/LINE 訊息引用——回報後**使用者選了把這欄補回表格**（原價後面、刪除前面）。
- **一、DB**：新 migration `202610150001_product_variant_cost_and_sale_price.sql`，`product_variants` 補 `cost_price numeric not null default 0`、`original_price numeric`（nullable），並且照上面的決定 (1) 做了回填 UPDATE（只在規格目前還是預設值 0/NULL 時才回填，不覆蓋已經手動填過的值）。**尚未套用**，部署前務必先套用——沒套用的話新欄位會透過下面的 fallback 安靜失效（存不進去），不會壞掉既有功能，但特價/成本價這兩個新功能在套用前完全無法用；已經用真實 Staging 資料庫在這個「尚未套用」的狀態下實測過完整的存檔→讀回→刪除流程，確認 fallback 真的有效（見下方「驗證」）。
- **二、資料模型調整**：
  - `src/lib/products.ts` 的 `ProductVariant` 型別加 `originalPrice`；新增 `pickDisplayVariant(variants)`——多規格商品要挑一個規格代表整個商品顯示價格時用的共用邏輯：優先選「上架中且有庫存」裡最便宜的，沒有就選「上架中」裡最便宜的，再沒有就選全部規格裡最便宜的。
  - `storefront-products.ts`/`product-detail.ts`：商品層級的 `price`/`original_price` 這兩個欄位，改成用 `pickDisplayVariant` 從**即時讀到的** variants 現場算出來，不再是存檔當下寫進 `products.base_price`/`original_price` 的舊快照——規格庫存會被結帳 RPC 直接扣減、不會連帶更新 `products` 表，用即時資料才不會顯示過期的價格/庫存狀態。兩個檔案的 select 都補成三層 fallback（完整／沒有 variant 原價／完全舊版），confirm 這輪跟上一輪新增的欄位都不會讓既有的商品列表/詳情頁讀取失敗，只是新欄位暫時拿不到。`product-detail.ts` 額外補上了它原本就缺的 select fallback（上一輪的 `original_price`/`variant_id` 新欄位當時沒補這層防護，這次順手補齊）。
  - `src/lib/backend/product-sync.ts`（這輪改動最大的 TS 檔案）：`getVariantsForSupabase` 現在回傳每個規格的 `cost_price`/`original_price`；新增 `summarizeVariantsForProduct`——商品層級的 `base_price`/`cost_price`/`original_price`/`stock_quantity` 這幾個「保留但不再是主要資料」的欄位（migration 說明裡講過不刪除），這次改成依規格算出來的代表值寫入（`stock_quantity` 是所有規格庫存**加總**，其他是代表規格——跟 `pickDisplayVariant` 同一套邏輯——的那個值），不是繼續吃前端送上來的商品層級輸入（那幾個欄位只在「完全沒送 variants」的舊呼叫端才會被用到，例如批次新增工具，見下面的已知缺口）。商品「售完」自動判定也改成看**所有規格庫存加總**，不是單一數字。`syncProductVariants` 補上跟 `products.original_price`/`product_images.variant_id` 同一套的 missing-column fallback。
  - **存檔部分失敗要讓使用者知道是哪裡失敗**（使用者明確要求）：新增 `BackendProductSaveError` 類別，商品基本資料（`products` upsert）成功後，規格/圖片那一步跟分類那一步改用 `Promise.allSettled`（原本是 `Promise.all`），哪一邊失敗就在錯誤訊息裡講清楚「商品基本資料已儲存，但規格或圖片：...儲存失敗」，不是整個吞掉、也不是讓使用者以為完全沒存到任何東西。`src/app/api/backend/products/{stock,preorder}/route.ts` 的 POST 改成只在 `BackendProductSaveError` 時把訊息原封不動回給前端，其他未預期錯誤維持通用訊息（不洩漏 Supabase 內部細節）。前台 `lily-backend.html` 的 `saveProductToBackend` 原本任何失敗都回 `null`、把後端給的具體原因整個丟掉——加了一個模組層級變數 `lastProductSaveErrorMessage` 接住這個原因（沒有改回傳型態，因為好幾個地方都用 `if (!result)` 判斷失敗，改成回物件會讓那些判斷全部失效），`saveProductRow` 存檔失敗時優先顯示這個具體原因。**沒有做到的部分**：這不是資料庫 transaction（跟現有架構一樣，分類/規格/圖片是分開的 Supabase 呼叫），規格/圖片那步真的失敗時商品基本資料已經寫進去、不會自動回滾——錯誤訊息裡提示使用者「請重新整理後確認並再試一次」，這是目前選擇的緩解方式，沒有做自動重新讀取。
- **三、後台表單重排版**（照 Artifact 草圖 `415bbecf-498f-420d-ba65-027b5881bebd`）：`lily-backend.html` 的 `productEditRow` 整個重寫——由上到下：商品名稱＋描述同一行（字樣當 placeholder）＋右側單一顆上架/下架切換按鈕；IP／商品類別同一行（新 `tagCheckboxesInlineHtml`，沿用跟舊版 `tagCheckboxesHtml` 完全一樣的 `data-product-type`/`data-product-id` 屬性，只是外層改成 inline 排版，`getCheckedRowTagIds` 不用改）；商品圖片整排橫向、每張圖只有圖片本身＋右上角疊一顆垃圾桶刪除鈕（拿掉「主圖」「指定規格」「↑/↓ 排序」這些功能，主圖改成自動取第一張——沒有任何一張標 `isPrimary` 時 `normalizePrimaryProductImages` 本來就會退回第一張，不用改既有邏輯）；規格表格是真正的 `<table>`，表頭只出現一次：小縮圖｜規格名稱｜庫存｜成本價｜特價｜原價｜連結｜刪除；底部取消／保存。
  - **規格小縮圖挑選**：點擊打開一個小面板（沿用既有的 `.tag-select-menu`/`closeTagFilterMenus()` 這套「同時只開一個、點別處關掉」慣例，新的對應物是 `.variant-thumb-picker`/`closeVariantThumbPickers()`），列出目前已上傳＋待上傳的所有圖片縮圖，點一張就把那張圖片的 `variantId` 設成這個規格的 id（沿用既有的 `setProductImageVariant`，資料模型完全沒變，只是觸發點從「每張圖片下面一個下拉選單」換成「規格列的小縮圖」）；已指定的規格會多一個「清除」選項。這是這輪一個重要的架構轉彎——原本圖片的「指定規格」下拉選單讀的是商品**已經保存**的規格清單（上一輪特地寫的 code comment 解釋是為了跟獨立的「編輯規格」存檔流程互不干擾），這次兩者合併成一次保存，舊的這層隔離假設不再成立，所以把舊版獨立的「編輯規格／保存規格」入口（`setProductVariantEditMode`/`addProductVariantRow`/`collectProductVariants`/`saveProductVariants`/`productVariantRowsHtml`）整個移除，規格明細子列（點 chevron 展開的那個）改成純唯讀摘要，編輯規格只能透過整合進主表單的這張新表格。
- **四、一次保存**：`saveProductRow` 改成用新的 `collectProductEditVariants(type, id)` 從規格表格 DOM 一次收集所有規格（id/規格名稱/庫存/成本價/特價/原價/連結），連同名稱/描述/標籤/狀態/圖片一起在同一次 `saveProductToBackend` 呼叫裡送出——API 本來就是單一 POST 處理整包（`saveBackendProduct` 一直都是這樣設計的），這次只是前端收集的資料變多、商品層級不再有獨立的成本/定價/庫存輸入框。本機（樂觀更新用）的商品層級代表值用新的 `pickCheapestVariant`（跟後端 `pickRepresentativeVariant` 同一套邏輯）算，真正權威的值等後端存檔回應/下次讀取才算數。
- **五、前台同步**：`product-card.tsx` 多規格分支改用 `pickDisplayVariant` 算代表規格，顯示「NT$最低價 起」，特價比較看代表規格的 `originalPrice`（不是商品層級的）；`product-catalog.tsx` 的 `QuickViewModal` 補上同一套代表規格/特價/「起」邏輯（原本完全沒有 variant 概念，連單規格商品都不顯示特價）；篩選/排序/價格區間滑桿**沒有改**——因為 `product.price` 現在本身就是即時算好的代表值（見上面「二」），這些既有邏輯直接讀 `product.price` 就是對的，不用跟著重寫；`add-to-cart-button.tsx` 的 `hasSalePrice` 改成看「使用者目前選中的規格」的 `originalPrice`，不是商品層級的。詳情頁「選規格→顯示該規格價格」的既有邏輯（`variantDisplayPrice`）完全沒動，本來就是對的。購物車/結帳：`cart-provider.tsx` 的 `variantPrice`/`variantStock` 本來就是 variant 優先，加入購物車當下就會抓到正確的規格層級數字並原樣存進購物車項目，這輪沒有需要改的地方；正式結帳的權威來源（`create_storefront_order()` RPC）本來就只讀 `product_variants`/`products` 的即時資料，不受這次前端改動影響。
- **已知、刻意沒處理的缺口**：
  - 批次新增/批次編輯工具（`batchEditProducts` 的「批量更新定價/成本價」prompt）還是改商品層級的 `listPrice`/`costPrice`，但現在幾乎所有商品的規格都已經有真正的 `price` 值，`normalizeProductVariants` 的 `variant.price ?? product.listPrice` 這條 fallback 不會再被觸發——這個批次工具事實上變成無效（不是用錯資料、是完全改不動任何東西），這輪沒有被要求處理，沒有動它。
  - 「批量新增商品」目前只有商品層級的成本價/定價/庫存輸入，沒有多規格編輯——新增的商品會先合成一個「預設款」規格（走 `getVariantsForSupabase`/`normalizeProductVariants` 既有的 fallback 分支），之後要設定多規格/規格層級特價要再用這次重做的編輯表單補。這輪只要求重排版「編輯」表單，批次新增維持原樣。
- **驗證**：`npx tsc --noEmit` 全專案乾淨、`npx eslint` 對所有新增/改動的 TS/TSX 檔案跑過乾淨、`npm run build` PASS（所有既有路由都在清單裡）、後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`。寫了一套 Node `vm` 隔離測試（直接從 `lily-backend.html` 抓實際原始碼執行，不是重寫邏輯去測），涵蓋 `normalizeProductVariants` 的 cost/original price 傳遞（含有明確送 variants 跟完全沒送靠 fallback 合成兩種情況）、`pickCheapestVariant` 的「有庫存裡最便宜」vs「全部裡最便宜」兩種分支、`findAssignedVariantImageUrl`/`variantThumbPickerHtml`/`variantThumbPickerPanelOptionsHtml`（規格小縮圖挑選面板的顯示/清除按鈕邏輯）、`productEditVariantRowHtml`/`productEditVariantTableHtml`（規格列渲染出的每個欄位值是否正確、表頭欄位順序、含特殊字元的規格名稱不會弄壞 HTML），共 38 項全過。另外用借用的本機 dev server（port 3000，連到真實 Staging 資料庫，這次確認過 migration 202610140001 已套用、202610150001 還沒）跑了一次完整的真實 HTTP 存檔流程：送出 2 個規格（各帶 cost/price/original/quantity）→ 存檔成功（`ok:true`，即使 `product_variants.cost_price/original_price` 這兩個欄位當下還不存在）→ 讀回來確認規格數量/名稱/價格/庫存都對、cost/original 因為欄位還不存在正確退回 0/undefined（不是假裝存成功卻靜默遺失）、商品層級的 `listPrice`/`quantity` 正確反映「代表規格的價格」跟「全部規格庫存加總」→ 刪除清理，11 項斷言全過；另外確認 `/products`、`/products/[id]`（一個真實的雙規格商品）、`/category/in_stock` 三個頁面在這個「部分欄位還缺」的真實狀態下都是 200，详情頁大圖價格正確顯示 NT$60（兩個規格裡較便宜、有庫存的那個，不是商品層級的舊值）。
  **沒有在真實瀏覽器裡視覺確認**（這個環境沒有瀏覽器工具）：整個重排版後的編輯表單（名稱/描述同一行、IP/類別同一行、圖片橫向排列＋垃圾桶圖示、規格表格視覺排版、規格小縮圖點擊彈出面板的實際互動）全部都還沒有人眼看過渲染結果，只驗證了程式邏輯跟實際存檔的資料正確性；`collectProductEditVariants` 這個讀 DOM 收集規格資料的函式因為這個環境沒有 jsdom（沒有加這個新依賴，避免為了測試臨時改動專案相依性），用程式碼比對（渲染端/收集端用的 class 名稱、`data-variant-row-id` 屬性完全一致）驗證過邏輯正確，但沒有實際跑過真的 DOM。
- **還沒部署**——這輪是直接在本機的 `official-next` 分支上做的，這次對話過程中沒有執行任何 `vercel deploy`。**部署前務必先套用 `202610150001_product_variant_cost_and_sale_price.sql`**（連同確認 `202610140001` 也已經套用）——沒套用的話規格層級的成本價/原價會安靜存不進去（上面驗證過不會壞掉其他東西），回填既有商品成本價/原價到規格列這個動作也要等套用後才會真正發生。

## 預購獨立流程：LINE 綁定門禁 + 記事本連結 + 獨立預購清單 (new feature, in progress)

現貨/預購要拆成兩套完全獨立的購物流程，預購只對完成 LINE 綁定的人開放，入口收斂成「私訊 LINE 官方帳號」。這是橫跨資料庫/LINE 機器人/後台/前台的大需求，先做了一輪完整的跨領域調查＋風險評估（含實際對 Staging 做 `admin.createUser` 的可行性實測），拿到使用者確認後分成四期：**第一期（地基）→ 第二期（LINE 機器人）→ 第三期（前台門禁）→ 第四期（前台購物體驗）**。第一、二期已完成；第二期做完之後使用者又追加一輪「系列管理取代標籤批次機制 + 前台 `/category/preorder` 整頁改版」需求，把第二期的批次識別機制換成一張真正的表，並把原本規劃在第三/四期的部分前台工作提前、依照一份視覺範例 artifact 做掉（見下方「系列管理 + 前台改版」小節）。**目前狀態：地基/LINE 機器人/系列管理/`/category/preorder` 改版/第三期前台門禁/第四期（規格圖片 + 預購清單頁面 + 移除 `/products`）都已完成程式碼（見下方「第四期」小節）。第四期的預購清單 GET API 有一個新發現的 migration 待套用才能真正動起來，詳見該小節。**

- **調查階段的關鍵發現**（決定了後面怎麼設計，不是憑空假設）：
  1. 這個系統從來沒有「純用 LINE 身份、完全不需要 email/密碼就能生出全新會員帳號」的機制——`/api/member/line/callback` 本身要求使用者已經用 email/Google 登入才能綁定。對 Staging 實測確認：`admin.createUser({})` 完全不給 email/phone 會被 GoTrue 擋（`validation_failed`），但給合成 placeholder email（`line-${lineUserId}@line.placeholder.invalid`）+ `email_confirm:true` 會成功，且後續 `generateLink({type:"magiclink"})` 一樣能正常拿到 `hashed_token`，跟現有 OAuth callback 的 session-minting 做法完全相容。這就是第二期 webhook「直接完成綁定」要用的手法。
  2. `create_storefront_order()` RPC 在應用層（不是資料表本身）硬擋沒填顧客姓名/手機/Email/收件人/配送方式——資料表這些欄位其實全部可留空，擋的是函式自己的 `raise exception`。確認需要另開一支簡化版 RPC，不能沿用。
  3. `orders` 表有既有的 `set_storefront_order_user_id` trigger，insert 時自動用 `auth.uid()` 填 `user_id`——新的簡化版 RPC 完全不用自己處理歸屬，跟現有結帳共用同一套機制。
  4. **最關鍵的架構問題**：首頁「預購新品」區塊／`/category/preorder`／商品詳情頁，目前都是把完整商品物件（含預購商品名稱/圖片/價格）當 props 傳給 client component（`ProductCard`/`ProductCatalog`）——這些資料會被序列化進頁面的 HTML/RSC payload，不管前端判斷要不要顯示，只要頁面渲染了資料就已經送到瀏覽器。單純加一個 client-side 顯示判斷並不會真的保密，必須在伺服器端判斷完資格之後才決定要不要把預購商品資料放進任何 props——這是第三期的核心工作，已確認首頁預購區塊這次也要一併處理，不能只動分類頁跟詳情頁。
  5. `handleTextMessage()`（`src/lib/line/livestream-orders.ts`，社群連線訂單既有功能）用的是同一支 webhook、同一個 LINE 官方帳號，用子字串 `.includes()` 比對關鍵字，而且既有 `order` 關鍵字組裡**就包含「綁定」這個詞**——這代表新功能的訊息解析必須用「精確格式優先、解析成功就直接處理完 return，完全不落入既有關鍵字比對」的設計（既有程式碼裡 `awaiting_remittance_last5` 那段已經有同類問題的解法可以照抄），不能簡單插在現有判斷鏈的某個中間點。這是第二期要特別小心的地方。
  6. 會員中心「我的訂單」的列表/明細兩層程式碼，目前根本沒有 select 收件資訊欄位，顯示邏輯對所有狀態值都有 `|| 原始值` 的 fallback——確認預購登記訂單（無收件/付款資訊）在現有畫面上不會顯示空白或噴錯，這塊幾乎不需要改動。
  7. 移除 `/products` 的完整引用清單已經用子任務徹底搜過確認（9 處要改，詳見下面第一期檔案清單；確認 `appearance-settings.ts` 的導覽列 merge 邏輯 href 永遠吃預設值、不會讀已存資料，改預設值就夠、不會有舊資料殘留問題）。
- **第一期（地基）實際完成的東西**：
  - 新 migration `202610170001_preorder_registration.sql`：新表 `preorder_list_items`（user_id/product_id/variant_id/quantity/created_at，RLS 比照 `member_addresses` 的四條分開 policy 慣例；unique index 用 `coalesce(variant_id, nil-uuid)` 處理 NULL 不被當相等的問題，供第四期「加入清單」API 做 upsert 用）+ 新 RPC `create_preorder_registration()`（不吃任何參數，只從呼叫者自己的 `auth.uid()` 查 `preorder_list_items`，比照 `create_storefront_order` 的商品/規格查詢、名額檢查、扣庫存邏輯，但不要求收件/付款資訊；成功後清空已送出的清單項目，等於消耗這份清單）。**尚未套用。**
  - `src/lib/line/member-binding.ts`（新檔案）：把 `/api/member/line/callback` 原本寫在 route handler 裡的綁定邏輯抽成 `linkLineAccountToExistingUser()`，該 route 已經改成呼叫這支（純提取，行為不變，包括原本 `already-linked` vs `linked` 兩種不同狀態的區分）。另外新增 `findOrCreateMemberForLineUser()`——第二期 webhook 直接綁定要用的「查不到就用合成 email 建新帳號」邏輯，這次先寫好、放著，webhook 還沒接線呼叫它。
  - `src/lib/line/preorder-magic-link.ts`（新檔案）：驗證碼連結機制，HMAC 簽章（沿用 `src/lib/line/login.ts` 的 state secret 環境變數 fallback 鏈）+ 10 分鐘到期（**只做時間到期，不做資料庫一次性 token——已經跟使用者確認過，這個連結是私訊給本人的，不需要為了這個多一張表**）+ open-redirect 防護（`returnTo` 必須是 `/` 開頭且不是 `//`）。`src/app/api/line/preorder-magic-link/route.ts`（新路由）接這個 token，驗證通過後用跟 `/api/auth/line/callback` 完全同一套 `generateLink+verifyOtp` 機制生 session——`user_id` 永遠重新查 `member_line_accounts` 的最新綁定狀態（不是從 token 裡讀），這樣綁定被解除後舊連結會自動失效，不需要額外維護黑名單。
  - `src/lib/line/preorder-link-settings.ts`（新檔案）：比照 `livestream-reply-templates.ts` 的 `schedule_settings` KV 模式，新增 `returningKeyword`（回頭客關鍵字，預設「【查看預購新品】」）、`oaMessagePrefix`（oaMessage 預填文案，預設「請在此輸入(ig/社群)暱稱後送出：」）兩個設定——**這次只做 get/save 函式，後台實際編輯這兩個值的輸入框畫面留給第二期**（跟「產生預購連結」工具同一批做）。
  - `src/lib/auth/messages.ts`/`src/app/login/page.tsx`：新增 `?preorder=` 這組獨立的訊息 query param（expired/not-bound/disabled/failed），跟既有的 `?oauth=`/`?line=` 分開，避免驗證碼連結失效時的提示跟一般 LINE 登入失敗的提示混在一起。
- **驗證**：`npx tsc --noEmit` 全專案乾淨、`npx eslint` 對所有新增/改動檔案乾淨、`npm run build` PASS（`/api/line/preorder-magic-link` 在路由清單裡）。用真實 Staging Supabase 專案做了兩組 live 測試（測完都清乾淨並確認零殘留）：(1) `findOrCreateMemberForLineUser` 完整跑過「第一次呼叫建新帳號／第二次呼叫找到同一個 userId 不會重複建立／該帳號能正常走 generateLink 拿到 hashed_token」，9 項斷言全過；(2) 驗證碼連結的 HMAC 簽章/過期/篡改/open-redirect 防護邏輯寫了 11 項獨立測試（篡改 payload 後用舊簽章必須被拒絕、剛好 10 分鐘內有效/超過 10 分鐘失效的邊界、`https://` 跟 `//` 開頭的 returnTo 都會被導正成安全的預設值），全過。`linkLineAccountToExistingUser` 是純提取既有已測試過的邏輯（上一輪「會員系統改版」已經對 Staging 真帳號測過這整段），這次只確認程式碼邏輯逐字一致＋型別檢查通過，沒有重新跑一次 live 測試。

**migration 套用後的補測（獨立一輪，使用者確認套用完才進行）**：對真實 Staging 專案建了一個測試會員（走 `generateLink+verifyOtp` 拿到真實 session，不是用 service role 繞過權限——這點很重要：這張表跟 `create_preorder_registration()` 都只 grant 給 `authenticated` 角色，**`service_role` 對 `preorder_list_items` 完全沒有任何 grant**，連 SELECT 都沒有，這不是遺漏，是跟這個專案一路以來「`service_role` 只給明確需要的表/函式明確 grant，不給預設全權限」的既定慣例一致（`202609080001_staging_grants_parity_cleanup.sql` 等多個既有 migration 都是同一個模式）——用 service role 直接查這張表會得到 `permission denied`，必須用真實使用者的 access token 走 `authenticated` 角色才行，這個這一期的程式碼設計本來就是對的，只是我自己第一次寫驗證腳本時沒注意到，繞了一下才找到正確測法）。建了一個測試預購商品＋規格，完整跑過：用該會員自己的 session 把規格加入清單→呼叫 RPC→確認訂單 `order_type='preorder'`、`user_id` 被既有 trigger 正確自動帶入、`customer_name` 正確 fallback 成「預購會員」（沒有 `member_profiles` 列時）、`source='line_preorder_registration'`、收件/付款欄位全部是 null、金額正確（150×2=300）、`order_items` 正確、規格庫存正確從 5 扣到 3、清單正確被清空；另外補了三個邊界情況：清單是空的時候呼叫要失敗（不是靜默成功或產生空訂單）、超過剩餘庫存的登記要失敗且**庫存不會被部分扣減**（確認 PL/pgSQL 的整個函式是一個 transaction，中途 raise exception 會完整回滾，不會留下半套狀態）、失敗後清單項目還在（沒有被誤刪）。共 27 項斷言全過。也用 RLS 實測過「幫別人的 `user_id` insert 清單項目」會被 `with check` 正確擋下來（401/403），不是只看程式碼猜測 policy 有效。**清理時發現一個值得記住的專案限制**：`orders` 表這個專案裡**沒有任何角色（含 `service_role`）有 delete 權限**（同樣是 `202609080001` 那份 migration 明確 revoke 掉的），3 筆測試訂單無法真的刪除，改用專案既有的 `cancel_storefront_order()` RPC 標記成 `cancelled`（`cancel_reason` 清楚標記是測試清理），會留在 `orders` 表裡但狀態是已取消、不是真實有效訂單——這不是這次測試留下的殘留瑕疵，是這個專案設計上訂單本來就不能真的被刪除、只能取消，之後任何人在這個專案裡建測試訂單都會遇到同樣情況，順手記錄起來。測試商品/規格/會員帳號三者都有真正刪除權限，已確認零殘留。
- **第二期（LINE 機器人）實際完成、現在仍然維持的部分**：
  - `src/lib/line/preorder-messaging.ts`：webhook 的預購訊息處理，刻意完全獨立於既有的 `src/lib/line/livestream-orders.ts`（社群連線訂單功能），不混在同一支 `handleTextMessage` 裡——真正保證兩邊不互相干擾的是 `src/app/api/line/webhook/route.ts` 的分派順序：`handlePreorderLineEvent()` 先判斷，回 `true` 代表這則訊息精確符合預購觸發格式、已經處理完畢，不會再交給舊的 `handleLineEvent`；回 `false` 就原封不動交給既有邏輯，對任何非預購訊息零影響。判斷用兩種高特定性條件取代既有的子字串比對（調查階段已確認既有 `order` 關鍵字組含「綁定」一詞，子字串比對會撞詞）：(1) 整則訊息**完全等於**後台設定的回頭客關鍵字；(2) 訊息含全形「｜」且能切成兩段，前半段（批次名稱）還要真的能在 `product_series.name` 查到對應系列才算數（見下方「系列管理」小節——這部分查詢機制這次改過），查不到就當作沒有系列、退回全部預購清單，不是解析失敗。暱稱欄位在建立全新帳號時順手存進 `member_profiles.display_name`；走回頭客關鍵字那條路沒有暱稱可用時，改用 `getLineUserProfile()` 拿 LINE 顯示名稱當 fallback。清單用 Flex Message（單一 bubble，直向列出最多 12 件商品，各自一顆「進入」按鈕），**同一個 replyToken 只能用一次**——文字提示跟 Flex 卡合併成同一次 `sendLineReply()` 呼叫送出兩則訊息。
  - `src/app/api/backend/preorder-link-settings/route.ts`：回頭客關鍵字/oaMessage 預填文案的 get/save API，接在後台「商品標籤管理」頁的「預購連結文案設定」modal 上，這次沒有再改動。
  - `.backend-product-publish/lily-backend.html`：商品標籤管理頁的 `page-header` 工具列有「預購連結文案設定」跟「產生預購連結」兩顆按鈕（後者這次改過，見下方）。

### 系列管理取代標籤批次機制 + 前台 `/category/preorder` 整頁改版 (this round)

第二期做完後使用者指出：原本「批次顯示名稱」是管理員自己打的自由文字、透過一張 `preorder-link-batches.ts`（`schedule_settings` KV）對應到某個既有標籤——這個間接層可以用一張真正的「預購系列」表取代，系列名稱本身就是唯一且直接的批次識別依據，少一層對應。同一輪也把原本規劃在第三/四期的 `/category/preorder` 整頁改版提前做掉，依照使用者提供的視覺範例 artifact（系列 banner + IP 篩選 + 倒數徽章 + 固定欄數商品格，原始範例是四欄，後來一輪改成五欄，見下方「系列圖跟商品格改成一排 5 個」小節）照做，不是自由發揮。

- **新 migration `202610180001_preorder_series.sql`（尚未套用）**：
  - 新表 `product_series`（id/name 唯一/cover_image_url/sort_order/created_at），RLS 比照 `categories` 的「Public can read」慣例（`using (true)`），`anon`/`authenticated`/`service_role` 三個角色的 grant 都明確寫出來（這個專案已經確認過新表不能依賴任何預設權限）。
  - `products` 新增 `series_id`（references `product_series(id)`，nullable，`on delete restrict`——後台刪除系列前會先檔應用層檢查底下有沒有商品，這個 FK constraint 是最後一道防線，不是取代應用層檢查）跟 `estimated_arrival_date`（date，nullable，前台排序要用）。
  - 新 RPC `add_to_preorder_list(p_product_id, p_variant_id, p_quantity)`：「加入預購清單」按鈕要用的 upsert。`preorder_list_items` 的唯一性是運算式 index（`coalesce(variant_id, nil-uuid)`），PostgREST 的 `.upsert()` on_conflict 參數沒辦法對應運算式索引，所以寫成 RPC 自己做「查有沒有既有列 → 有就把 `quantity` 累加、沒有就新增」，不是靠 supabase-js 的 upsert。用預設 `security invoker`（不是 `security definer`）——`authenticated` 角色本來就有這張表的 select/insert/update 權限、RLS 也已經限制只能動自己的列，這支函式不需要繞過 RLS。
  - `preorder-link-batches.ts`（KV 對應表）跟它的後台路由 `preorder-link-batches/route.ts` 整個刪除，不是棄用保留。
- **後台**：
  - 新增「預購系列管理」畫面（側邊欄「商品管理」底下，`preorder-products` 跟 `product-tags` 之間）：列表（主圖縮圖/名稱/底下商品數/排序/操作）、新增編輯 modal（名稱 + 主圖上傳，沿用擺攤連線時程圖片那套 `PRODUCT_UPLOAD_API_URL` Cloudinary 上傳流程 + 排序 + 對應 IP，視窗版面/IP 鈕樣式這輪改過，見下方「新增系列視窗重排版 + 批量新增系列」小節），刪除有保護——`src/lib/backend/product-series-sync.ts` 的 `deleteBackendSeries()` 會先查 `products.series_id` 還有沒有商品掛著，有就丟 409 跟中文錯誤訊息（含商品數量），不會直接撞到資料庫的 `on delete restrict` 才發現刪不掉。新 API：`GET/POST /api/backend/preorder-series`、`DELETE /api/backend/preorder-series/[id]`。
  - 預購商品編輯表單（單筆編輯＋批次新增兩處都補了）新增「所屬系列」下拉（**必填，後台表單層級驗證**——`saveBackendProduct()` 在 `productType === "preorder"` 時沒有 `seriesId` 直接丟錯，不是資料庫 constraint 擋；資料庫層級故意沒有 not null，因為現貨商品不用填）+「預計到貨日期」日期輸入。`src/lib/backend/product-sync.ts` 的 `BackendProductPayload`/`saveBackendProduct`/`listBackendProducts` 三處都補了 `seriesId`/`estimatedArrivalDate`，select 欄位比照既有的「三層 fallback」慣例多加一層（新欄位還沒套用 migration 時自動退回舊的欄位組合，不會讓既有的商品存檔/列表功能被拖垮）。
  - 「產生預購連結」modal 改成選系列（下拉選單讀 `preorderSeriesList`，不用另外打 API）＋拿掉原本「輸入顯示名稱」那個自由文字欄位——系列的 `name` 本身就是批次識別文字。新路由 `POST /api/backend/preorder-link`（取代 `preorder-link-batches`）：收 `seriesId`，查 `product_series.name`，組出 `{系列名稱}｜{oaMessage 預填文案}` 這段訊息並 percent-encode 成完整 LINE 連結。
- **LINE webhook**：`fetchPreorderProducts()` 改成 `products.series_id = eq.<seriesId>` 直接查（一對一外鍵），拿掉原本「先查 `product_categories` 拿 `product_id` 清單、再用 `.in()` 查 `products`」那兩步。批次名稱解析出來後用新的 `findSeriesIdByName()` 查 `product_series.name`（取代 `findCategoryIdByBatchName`）。
- **前台 `/category/preorder` 整頁改版**：
  - `src/lib/storefront-preorder.ts`（新檔案）：專用的資料讀取，只查 `product_type=preorder` 且 `status=active` 的商品 + 全部系列，跟共用的 `storefront-products.ts`/`Product` 型別完全分開（那個型別沒有 `seriesId`/`estimatedArrivalDate`/`deadline` 這些欄位，硬塞只會污染其他頁面）。回傳的 `PreorderProduct` 同時帶 `id`（`legacy_id || id`，給連結用，跟全站慣例一致）跟 `supabaseId`（真正的 uuid，「加入預購清單」API 要用），避免呼叫端還要自己再解析一次。系列的倒數徽章取底下商品裡最早的截止時間；IP 分組直接查 `series_categories`（見下方「IP 標籤改掛在系列身上」小節，這是後來一輪才加的關聯表，不是從商品反推）。沿用 `storefront-products.ts` 的「raw REST + service role key + 欄位不存在時退一層」慣例。
  - `src/components/preorder-catalog.tsx`（新檔案，client component）：系列篩選 IP 鈕列 + 搜尋框、系列正方形圖 banner（白色卡殼跟商品卡用同一組 `border-penguin-peach`/`rounded-2xl`/`p-1` class，手動循環翻頁、箭頭絕對定位浮在圖片邊緣、頁數橫條指示器）、分隔線、全部預購商品篩選 IP 鈕列（只在上面系列篩選選「全部」時出現，選了特定 IP 時隱藏但排序下拉維持顯示）+ 排序下拉（7 個選項，新增到貨日期兩個方向）、固定五欄商品格（手機兩欄；系列 banner 一次顯示 5 個，跟商品格同步，這兩個數字故意保持一致讓格子寬度對齊，見下方「系列圖跟商品格改成一排 5 個」小節）、倒數徽章（三態：一般灰底/剩不到 24 小時紅底/已截止淺灰，頁面渲染當下算一次，不是即時跳動）、數量 stepper + 「加入」按鈕（這顆按鈕跟價格顯示這輪改過，見下方「商品卡比照現貨統一規格」小節，現在跟 `ProductCard` 的樣式完全一致，不是當初這個獨立元件自己設計的寬版文字按鈕/min~max 價格範圍）。多規格商品的「加入」沿用既有 `ProductCard` 的慣例：導去商品詳情頁選規格，不在卡片上做規格選擇 UI（範例頁面也沒有這個 UI）。
  - `src/app/api/member/preorder-list/route.ts`（新路由）：「加入」按鈕呼叫的 API，`getUser()` 驗證登入 + `isMemberDisabled` 檢查後直接呼叫 `add_to_preorder_list` RPC，不信任前端傳的任何商品資料（商品/規格存不存在、是不是上架中的預購商品，全部由 RPC 重新驗證）。未登入回 401，前端目前只顯示文字提示（「請先登入會員才能加入預購清單」），**沒有導去登入頁再導回來**——這塊體驗可以留給第四期一起做。
  - `src/app/category/[slug]/page.tsx`：`decodedSlug === "preorder"` 這個分支改成呼叫 `getPreorderCatalogData()` + 渲染 `PreorderCatalog`，不是走 `ProductCatalog` 的 `denseCategoryLayout` 分支——這個分類的版面/互動（系列 banner、IP 篩選、倒數徽章）跟其他分類頁完全不一樣，硬塞共用元件只會讓那個元件長滿只有這個分類會用到的條件分支。既有的分類頁 feature-flag 檢查（`site-feature-flags` 的 `preorder` flag）還是在這個新分支之前執行，行為不變。
- **驗證**：`npx tsc --noEmit`/`npm run build` 全專案乾淨（新路由都出現在路由清單：`/api/backend/preorder-series`、`/api/backend/preorder-series/[id]`、`/api/backend/preorder-link`、`/api/member/preorder-list`）、`npx eslint` 對所有新增/改動檔案乾淨（只有兩個 `<img>` 換 `next/image` 的效能建議警告，不是錯誤，跟既有 `ProductCard` 等元件的慣例一致）、後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`。**migration 套用到 Staging 後**對真實 Staging 專案做了兩輪 live 測試（測完都清乾淨確認零殘留）：**第一輪**(1) 系列刪除保護——建一個掛著一件測試預購商品的系列，直接呼叫真實的 `DELETE /api/backend/preorder-series/[id]`，正確回 409 跟含商品數量的中文錯誤訊息，刪除被擋下後系列確認仍然存在；(2) webhook 改接 `product_series`——用系列名稱正確查到 `seriesId`、`products.series_id = eq.<id>` 直接查詢正確只回傳這個系列底下的商品（另外建一個不相關的系列確認查不到，篩選是真的有效不是碰巧回全部）；(3) `add_to_preorder_list` 累加語意——**這一輪發現一個真的 bug**：這支函式沒有明確指定 `security definer`，Postgres 預設 `security invoker`，用測試會員真實 access token 呼叫時得到 `permission denied for table products`——`authenticated` 角色對 `products`/`product_variants` 這兩張表完全沒有 schema grant（只有 RLS policy，沒有 grant 的話 RLS 根本不會被評估、直接在權限檢查這關被擋下來），原始 migration 裡「authenticated 本來就有權限」這個假設是錯的，寫了修正 migration `202610180002_add_to_preorder_list_security_definer.sql`（改成 `security definer`，跟專案裡 `create_storefront_order`/`create_preorder_registration` 同一個模式，函式內部一樣用 `auth.uid()` 做範圍限制，不是放寬了誰能呼叫這支函式）。**第二輪**（這份修正 migration 套用後補測）：同一個會員對同一個商品/規格連續呼叫兩次 `add_to_preorder_list`（quantity 2 → 再呼叫 quantity 3），確認第二次回傳的是累加後的 `5`（不是重新變成 `3`），`preorder_list_items` 裡這個 user/product/variant 組合只有一列，PASS；另外補測了「預購系列管理」的完整 CRUD round-trip（直接呼叫真實的 `GET`/`POST`/`DELETE /api/backend/preorder-series` route，不是只讀程式碼）：新增兩個系列、列表正確依 `sortOrder` 排序、`productCount` 正確反映底下實際商品數（額外測了掛 2 件商品的情況，回傳正確是 `2`）、編輯是用 `id` 更新而不是新增一筆（讀回列表確認只有一筆、名稱/主圖/排序都正確更新、排序異動後列表順序立刻反映）、沒有商品掛著的系列能正常刪除成功（上一輪只測過「有商品擋下來」這一半，這次補測「真的能刪」這一半），共 18 項斷言全過。**沒測到的**：主圖上傳本身（`/api/upload` 的 Cloudinary 上傳）——本機 `.env.local` 沒有設定 `CLOUDINARY_CLOUD_NAME`/`CLOUDINARY_API_KEY`/`CLOUDINARY_API_SECRET`，這幾個環境變數只有在真正部署的環境才有，所以用純字串網址當 `coverImageUrl` 測完 CRUD 存取邏輯本身（這支邏輯本來就不自己呼叫 Cloudinary，只是原樣存使用者給的網址字串），但沒辦法在這個環境實際測「選檔案上傳」這個動作本身會不會成功。**對照使用者提供的視覺範例 artifact 的實際畫面比對仍待使用者部署到 Staging 後自行確認**（這個環境沒有瀏覽器截圖工具）。
- **還沒部署**，這次對話沒有執行任何 `vercel deploy`。**migration `202610170001_preorder_registration.sql`/`202610180001_preorder_series.sql`/`202610180002_add_to_preorder_list_security_definer.sql`/`202610190001_series_categories.sql` 都已經套用到 Staging**，資料庫層的部分已經全部補測完畢。部署前除了 migration，還需要 Vercel 設定環境變數 `LINE_OA_BASIC_ID`（沿用第二期就有的需求）。

### IP 標籤改掛在系列身上 (this round)

原本預購商品自己選 IP 標籤（跟商品類別標籤同一套 `product_categories` 關聯表），使用者這輪要求改成 IP 掛在「系列」身上（一個系列可以對應多個 IP），商品不用自己選了，選了系列就自動帶入那個系列設定的 IP。商品類別標籤維持原樣掛在商品上，不受影響。

- **新 migration `202610190001_series_categories.sql`（已套用到 Staging）**：新表 `series_categories`（`series_id`/`category_id` 的多對多 join table，結構比照既有 `product_categories`，複合主鍵），RLS 比照「Public can read」慣例，三個角色明確 grant。只拿來存 `type='ip'` 的關聯——資料庫層級故意沒加 `categories.type='ip'` 的 check constraint（條件式約束要用 trigger，這個專案目前所有既有標籤關聯表都沒有這種寫法），交給應用層（`product-series-sync.ts` 的 `resolveIpCategoryIds` 查詢時帶 `eq('type','ip')`）保證不會混進商品類別標籤。
- **後台**：
  - 「預購系列管理」新增編輯 modal 補上「對應 IP（可多選）」checkbox 區塊（`src/lib/backend/product-series-sync.ts` 的 `BackendSeriesPayload.ipTagIds`/`BackendSeries.ipTagIds`，id 是 `categories.legacy_id`，跟商品標籤 checkbox 同一套慣例）。`saveBackendSeries()` 存完系列基本資料後接著同步 `series_categories`（整組刪除重建，不是 diff），`listBackendSeries()` 的 select 多帶一層 `series_categories(categories(id,legacy_id))` embed 算回 `ipTagIds`。
  - 預購商品編輯表單（單筆編輯 + 批次新增兩處）**拿掉 IP 標籤選擇欄位**：`tagCheckboxesInlineHtml(type, id, selectedIds)` 改成 `type === 'preorder'` 時不渲染 IP 群組（商品類別群組不受影響），批次新增 modal 的 `addProductBatchRow()` 同樣條件式跳過 `productBatchTagCheckboxes(rowId, 'ip')`。**現貨商品完全沒有改**，兩個 IP/商品類別 checkbox 群組都還在。因為 `getCheckedRowTagIds`/`.pb-ip-tag`/`.pb-category-tag` 這些收集邏輯本身是用 DOM 查詢、不是寫死欄位，IP checkbox 不渲染之後這些收集函式自然只會收到商品類別 id，不需要額外改動——下次預購商品存檔時 `syncProductCategories()` 的「整組刪除重建」行為會自動把這個商品舊有的 IP 關聯（如果有）一併清掉，不需要另外寫清理腳本。
- **前台資料層（調查結果 + 調整）**：原始需求要我先調查 `PRODUCT_SELECT_WITH_SERIES`/`PRODUCT_SELECT_LEGACY` 裡的 `product_categories(categories(name,type))` join 跟 `PreorderProduct.ipNames` 欄位還有沒有其他地方依賴，不要憑猜測就刪。全 repo 搜尋 `ipNames` 的結果：只有 `storefront-preorder.ts`（定義/計算欄位的地方）跟 `preorder-catalog.tsx` 兩處用到，沒有任何其他檔案依賴這個欄位——確認可以安全拿掉。`preorder-catalog.tsx` 裡原本用 `product.ipNames.includes(effectiveIp)` 做「點選上面 IP 篩選鈕時彙整該 IP 底下所有系列商品」這個篩選（`resultProducts` 的 `effectiveIp !== ALL_IP` 分支），改成「先找出帶這個 IP 的系列 id 集合（`series.ipNames`），再用 `product.seriesId` 比對」——功能完全等價（預購商品現在必填系列，`product.seriesId` 一定有值），但不再需要商品自己帶 IP 資料。實際拿掉的東西：`PreorderProduct.ipNames` 欄位、`ipNamesFromRow()` 函式、兩個 select 字串裡的 `product_categories(categories(name,type))` join；`PreorderSeries.ipNames` 改成新寫的 `fetchSeriesCategoryRows()`/`seriesIpNamesMap()` 直接查 `series_categories`（只取 `type==='ip' && enabled!==false`，停用中的 IP 標籤不會出現在前台）；最上面那排 IP 篩選鈕的清單（`ips`）改成從 `series.flatMap(s => s.ipNames)` 算，不是從 `products.flatMap(p => p.ipNames)`。
  - `listBackendSeries()`/`saveBackendSeries()` 都補上 `series_categories` embed 查詢失敗時的 fallback（本機測試時已經遇到：`series_categories` 還沒套用 migration，PostgREST 回 `PGRST200`「找不到關聯」，整個查詢直接失敗，不是回空陣列）——退回沒有這個 embed 的版本，`ipTagIds` 暫時是空陣列，但「預購系列管理」列表/存檔這兩個既有功能不會被這次新增的 IP 關聯拖垮。`syncSeriesCategories()` 也包了同樣的容錯，table 還不存在時只記 log、不丟錯，系列基本資料（名稱/主圖/排序）照常存成功。
- **驗證**：`npx tsc --noEmit`/`npm run build` 全專案乾淨，`npx eslint` 乾淨（同樣只有既有的兩個 `<img>` 效能警告），後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`。本機 `npm run dev` 對著真實 Staging 資料庫跑過（**這次新 migration 還沒套用**）：加上 fallback 之前先確認過會真的整個查詢失敗（`listBackendSeries failed: PGRST200`），加上 fallback 之後重新測，`/api/backend/preorder-series` 正確回 200 並讀到使用者自己先前已經在 Staging 建立的 3 筆真實系列資料（`ipTagIds` 都是 `[]`，符合預期）、`/category/preorder` 也維持 200 正常顯示商品。另外寫了一組 Node `vm` 隔離測試，用「抓函式原始碼本體再執行」（不是重寫邏輯）的方式驗證 `tagCheckboxesInlineHtml`/`seriesIpTagCheckboxesHtml` 兩支函式：預購商品的標籤勾選區確認不含 IP 群組、仍含商品類別群組；現貨商品兩個群組都還在（這輪沒改現貨）；系列 IP picker 只列 IP 類型標籤（混進去的商品類別標籤不會出現）、停用中但「目前已經被選中」的 IP 標籤仍然會顯示（否則編輯已經選過停用標籤的系列時會看不到原本的選擇），11 項斷言全過。**`202610190001_series_categories.sql` 套用到 Staging 後**對真實 Staging 專案補跑了完整 round-trip（直接呼叫真實的 `GET`/`POST`/`DELETE /api/backend/preorder-series` route，不是只讀程式碼；用兩個清楚標記的測試 IP 標籤，測完清乾淨確認零殘留，共 11 項斷言全過）：新增系列時選兩個 IP 存檔，`series_categories` 表裡直接查確認真的寫進去兩列（不是只看 API 回傳信任它）；`GET` 列表讀回選中狀態正確；編輯系列只留一個 IP 後，確認存檔是「整組刪除重建」不是只累加——`series_categories` 表裡編輯後真的只剩一列，重新 `GET` 列表選中狀態也正確只剩那一個；刪除沒有商品掛著的系列成功後，`series_categories` 的關聯確認連帶被 `on delete cascade` 清掉，系列本身也真的消失。

### 前台門禁 第三期 (this round)

這一期要做的是真正的伺服器端存取限制，不是前端顯示判斷——沒有完成 LINE 會員綁定的人，預購商品資料從一開始就不能進到任何會傳給 client component 的 props 裡。範圍：首頁預購區塊、`/category/preorder`、商品詳情頁，加上新增一個不放進導覽選單的獨立搜尋結果頁。

- **新函式 `src/lib/member/preorder-access.ts` 的 `getPreorderAccess()`**：回傳 `{ hasAccess, isLoggedIn }`。資格判斷是「有登入 + `member_line_accounts` 有這個 `user_id` 的綁定列」，跟單純登入是兩件事（只用 email/Google 登入、沒綁定 LINE 的會員一樣沒資格）；停用中的會員（`member_profiles.status === 'disabled'`）一律沒資格，跟其他會員限定功能的既有慣例一致。`isLoggedIn` 是為了讓門禁提示的 CTA 能分流：沒登入導去 `/login`，已登入但沒綁定導去 `/member/account`。
- **新元件 `src/components/preorder-access-gate.tsx` 的 `PreorderAccessGate`**：純伺服器 component，只吃 `access`（上面那個函式的回傳值）跟可選的 `returnTo`，不吃任何商品資料——這是刻意的：門禁提示畫面本身絕對不能是「先拿到商品資料，再決定要不要顯示」這種寫法，因為只要商品資料進了這支元件的呼叫鏈，就已經有洩漏風險，門禁畫面只能知道「有沒有資格」這一個布林值。
- **三個既有頁面的改法，都是同一個原則：資格判斷放在最前面，沒資格就直接 return 門禁畫面，連真正的資料讀取都不呼叫**：
  - `src/app/category/[slug]/page.tsx`：`decodedSlug === 'preorder'` 分支裡，`getPreorderAccess()` 擋在 `getPreorderCatalogData()` 之前——沒資格的話後者根本不會被呼叫，系列/商品資料完全不會進到這支 server component 的記憶體裡。
  - `src/app/products/[id]/page.tsx`：商品類型是預購（`product.productType === 'preorder'`）才需要這層檢查，現貨商品完全不受影響；沒資格就回門禁畫面，不建構 `ProductDetailInteractive`（client component）。
  - `src/app/page.tsx`：首頁比較特別——`getStorefrontProducts()` 本來就是一次撈全部商品（現貨+預購）給三個區塊（最新上架/現貨商品/預購新品）共用，所以改成「先用 `getPreorderAccess()` 過濾一次，三個區塊共用同一份已過濾清單」，不是只改預購區塊自己的分支。**這裡順手抓到一個原本就存在、比這次要求範圍更大的洩漏**：「最新上架」區塊原本完全不分現貨/預購，直接顯示最新一批商品——如果剛好有預購商品排進最新上架，沒有這層過濾的話，即使「預購新品」區塊自己做了門禁，「最新上架」區塊還是會把同一個預購商品的資料洩漏出去。現在三個區塊共用同一份已經依資格過濾好的 `products`，不會有任何區塊漏接這道門禁。
  - **新增 `src/app/search/page.tsx`**：獨立的搜尋結果頁，故意沒有放進任何導覽清單，只有 `site-header-client.tsx` 的搜尋表單會導過去（原本導去 `/products`，這次改掉）。同樣是「先過濾、再傳給 `ProductCatalog`」的寫法。**`/products` 這個全商品頁本身這次沒有動**——它目前還是不分現貨/預購把全部商品傳給 `ProductCatalog`，一樣會洩漏，但移除/改造 `/products` 是原規劃第四期的範圍，這次只是把新的搜尋入口改指到有門禁的新頁面，沒有連帶處理 `/products` 本身，這是已知、刻意留著不動的缺口，需要使用者之後明確要求才會動。
- **意外發現並修正的更底層問題**：原本判斷「這個商品是不是預購商品」全部用 `product.status === 'preorder' || product.category === '預購商品'` 這種組合式判斷（`status` 會因為賣完變成 `sold_out`、`category` 在商品有分類標籤時會被標籤名稱蓋掉，不再是字面上的「預購商品」）——這兩個條件疊加起來仍然有漏判的組合（賣完 **且** 有分類標籤的預購商品，兩個條件都不成立）。新增 `Product.productType: "stock" | "preorder"` 欄位，直接對應資料庫的 `product_type`，不受庫存狀態或分類標籤影響，`storefront-products.ts`/`product-detail.ts` 的兩個 mapping 函式都改成直接帶這個欄位；順手把 `product-card.tsx`（預購/現貨徽章）、`cart-provider.tsx`（結帳時判斷訂單類型）兩處原本的脆弱判斷也換成讀這個新欄位（這兩處不是這次門禁要求的範圍，但是同一個脆弱判斷模式的另外兩個使用點，一起修正而不是留著不同步的兩套邏輯）。這個欄位是新增、必填的，`src/lib/products.ts` 的 8 筆 fallback 樣本資料也都補上了對應值。
- **驗證（這一期最重要的部分——不是只看畫面上看不到，而是直接驗證真的沒有被送到前端）**：`npx tsc --noEmit`/`npm run build` 全專案乾淨，`npx eslint` 乾淨（唯一的錯誤是 `cart-provider.tsx` 裡一段跟這次改動完全無關的既有程式碼被新版 `eslint-plugin-react-hooks` 規則擋下來，確認用 `git diff` 比對過我這次只改了同一個檔案裡完全不同的一行，不是我造成的，沒有動它）。**真正的驗證方法**：先用 service-role 查出 Staging 上目前真實存在的 3 件 active 預購商品的名稱（吉伊卡哇食玩/維尼/萬聖節迪士尼），寫一支 Node 腳本直接 `fetch()` 這幾個頁面拿到「跟瀏覽器收到的完全一樣的原始 HTTP 回應內容」（等同手動 view-source，不是看渲染後的畫面），對這份原始內容逐一搜尋這三個真實商品名稱有沒有出現，分三輪測：完全沒登入／已登入但沒綁定 LINE／已登入且已綁定 LINE。**用 `npm run dev` 先測了一次，發現一個會讓人誤判成真實漏洞的陷阱**：商品詳情頁的原始回應裡真的找得到「吉伊卡哇食玩」這幾個字，但往上下文一查，那段其實是 Next.js **dev 模式**專屬的 fetch 除錯資訊（序列化了 `supabaseFetch()` 底層呼叫 Supabase REST API 的原始 `Response` 物件，給開發工具面板用的，跟 React 的 props/RSC 序列化完全是兩回事）——改用 `npm run build` + `npm run start` 跑**正式 production build** 重新測，這段除錯資訊消失，確認只有 dev 模式才有，不是真的 production 漏洞。**這是這次驗證學到最重要的一點：驗證「資料有沒有洩漏」必須對著 production build 測，`next dev` 本身會因為除錯用途而在原始回應裡夾帶額外資料，拿 dev 模式的結果來判斷會有假陽性（看起來像洩漏，其實不是）、也可能有假陰性風險，兩種環境的輸出不能互相替代。** 對著 production build 重新跑三輪測試：未登入訪客的首頁/`/category/preorder`/商品詳情頁/`/search?q=吉伊卡哇` 四個頁面的原始回應，確認完全沒有任何一個真實預購商品名稱獨立出現（唯一一次字串比對「符合」的情況，是「維尼」這個預購商品名稱恰好是另一個真實現貨商品「維尼楓葉」名稱的子字串，現貨商品本身不受這次門禁影響、合法會出現——追查後確認是測試腳本字串比對過寬的誤判，不是真的洩漏，修正比對邏輯排除這個已知的合法子字串重疊後重測，乾淨）；已登入但沒綁定的會員同樣完全看不到，且門禁提示正確顯示「前往會員中心綁定 LINE」而不是「前往登入」（確認沒有把「有沒有登入」跟「有沒有資格」混為一談）；已登入且已綁定的會員，`/category/preorder` 跟商品詳情頁都正確顯示真實商品內容（確認沒有矯枉過正把所有人都擋住）。全部用清楚標記的測試會員帳號，測完確認 `auth.users` 零殘留。

### 預購商品卡比照現貨商品卡統一顯示規格 (this round)

`/category/preorder` 的商品卡（`preorder-catalog.tsx` 的 `ProductTile`）當初是獨立設計的，跟現貨商品卡（`product-card.tsx`）長得不一致——這幾輪陸續統一掉差異點，卡片邊框/圖片比例/倒數徽章這次都沒動。

- **加入按鈕**：原本是貼滿整張卡寬度的「🛒 加入」文字按鈕，改成跟 `ProductCard` 完全一樣的小圖示按鈕——class 字串直接比照（`grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-penguin-pink text-penguin-gray ... sm:h-8 sm:w-8`），圖示用同一個 `ShoppingCart`（lucide-react），功能文字（「加入預購清單」/「已加入 ×N」）保留在 `aria-label`/`title`，畫面上不顯示文字。「已加入」的回饋這次改成圖示換成 `Check`（不是文字變化），螢幕閱讀器仍然能從 `aria-label` 的變化知道已經加入成功。
- **價格顯示**：原本是 `priceMin ~ priceMax` 範圍格式，改成跟 `ProductCard` 一樣的單一代表價格＋「起」字（多規格時）、有特價才顯示劃線原價。`src/lib/storefront-preorder.ts` 的 `PreorderProduct` 新增 `displayPrice`/`displayOriginalPrice` 兩個欄位，直接重用既有的 `pickDisplayVariant()`（`@/lib/products.ts`，跟現貨商品卡同一套「優先選上架中且有庫存的最便宜款」演算法）算出來，不是另外寫一套挑選邏輯——這樣兩邊挑出來的代表規格才真的會一致，不是碰巧長得像。`priceMin`/`priceMax` 保留下來（排序「價格低到高/高到低」還在用），跟卡片顯示的代表價格是兩件事：`priceMin` 單純取所有規格裡最低的價格（即使那個規格已經沒貨），`displayPrice` 會避開沒貨的規格。
- **排版容器**：價格、數量 stepper、加入按鈕原本是兩個分開的區塊（價格自己獨立一行，stepper+按鈕另一個容器），改成跟 `ProductCard` 完全一樣的單一 flex 容器結構——外層 `mt-auto flex min-w-0 flex-wrap items-center justify-between gap-1 sm:flex-nowrap sm:justify-start sm:gap-1.5`，價格包一層 `min-w-0 basis-full sm:flex-1 sm:basis-auto`，三個子元素（價格 wrapper/數量 stepper/加入按鈕）都是這個容器的直接子元素、順序也跟 `ProductCard` 一致。響應式行為（窄螢幕 `flex-wrap`+價格 `basis-full` 自己佔滿一行、寬螢幕 `flex-nowrap`+價格 `basis-auto` 跟其他元素同一行）跟現貨卡完全一致，因為用的是逐字元相同的 class。
- **驗證**：`npx tsc --noEmit`/`npm run build`/`npx eslint` 全部乾淨。對著 production build（`npm run build && npm run start`，比照前一輪學到的教訓，不是只在 `npm run dev` 底下看）用一個綁定 LINE 的測試會員登入，直接抓 `/category/preorder` 跟首頁的真實 HTML 原始碼比對：兩邊「加入」按鈕的完整 class 字串逐字元相同、按鈕內的 `<svg>`（`lucide-shopping-cart`，含 width/height/viewBox/stroke 屬性）完全一致、按鈕上畫面沒有任何文字；預購卡價格顯示確認是單一值（例如 `NT$90`），沒有 `~` 字元；外層排版容器/價格 wrapper/數量 stepper 容器三組 class 字串都逐字元相同（class 相同就代表 Tailwind 編譯出來的 CSS 規則相同，不同螢幕寬度下的響應式行為必然一致，不需要另外截圖每個斷點）。測試會員測完清乾淨。

### 系列圖跟商品格改成一排 5 個 (this round)

`SERIES_PAGE_SIZE`（系列 banner 一頁顯示幾個）跟商品格的欄數（桌機 `grid-cols-4`／`md:grid-cols-4`，手機維持 `grid-cols-2` 不動）原本都是 4，這輪一起改成 5——兩者故意保持同一個數字，系列圖格子跟商品格才會寬度對齊，只改其中一兩個會對不齊。改了三處：`SERIES_PAGE_SIZE` 常數、系列 banner 的 `grid grid-cols-4` → `grid-cols-5`、商品格的 `md:grid-cols-4` → `md:grid-cols-5`。手機版的 `grid-cols-2` 沒有被動到。純 class/常數調整，沒有改任何資料邏輯。

### 後台「新增系列」視窗重排版 + 批量新增系列功能 (this round)

依照使用者提供的視覺範例 artifact 照做。

- **單筆新增/編輯視窗重排版**：`seriesModal` 的 modal-body 改成左右排列——左邊固定 140×140 的主圖上傳區（新 class `.series-image-box`，取代原本沿用 `.schedule-image-preview` 的 240px 尺寸），右邊 `.series-fields-col` 直向排列「系列名稱」「對應 IP」「排序」三個 `.form-group`，不是原本的上下堆疊。「系列名稱」「對應 IP」兩個欄位標籤後面的括號說明文字（LINE 批次連結識別文字的提醒／前台 IP 鈕分組來源的說明）直接從畫面上拿掉，不是留著隱藏。
- **IP 選擇鈕重新設計**：`seriesIpTagCheckboxesHtml(selectedIds, rowId)` 改成新的扁平 chip 樣式（`.series-ip-chip`）——沒選中是淡灰色外框（`#e2e8f0`）、選中後邊框/文字變 `var(--primary-color)` 粉色（`#ec4899`，跟後台既有配色同一個變數）＋前面出現 `fa-solid fa-check` 勾勾圖示，不是原本 `.product-tag-check-chip` 那種依標籤顏色上色的大顆色塊。勾勾圖示永遠在 DOM 裡、靠 CSS（`.series-ip-chip i { display:none }` / `.selected i { display:inline }`）控制顯示，點擊 chip 的 `onchange` 直接 `classList.toggle('selected', this.checked)`，不需要重新渲染整個清單就能即時反映選中狀態。「已停用但已選中的標籤仍要顯示」這個邏輯完全沒動，只是視覺重新設計。函式新增第二個參數 `rowId`（預設空字串）：單筆新增視窗不帶，批量新增那邊每一列各自帶自己的 `rowId`，讓 `getCheckedSeriesIpTagIds(rowId)` 能用 `data-row-id` 屬性分辨是哪一列的勾選，不會互相干擾。
- **新增：批量新增系列**（「預購系列管理」頁面新按鈕）：仿照既有「批量新增商品」(`productBatchModal`) 同一套多列表單模式——`seriesBatchModal` 裡每一列（`.series-batch-row`，新 CSS class，欄位比商品單純：縮圖/名稱/IP/排序/刪除五欄，不是商品那種因為欄位太多而改用卡片式 `.product-batch-row`）各自有獨立的主圖上傳狀態（`seriesBatchImageState`，用 `rowId` 分開，跟單筆新增視窗的 `seriesImageEditState` 是兩套不互相干擾的狀態）。**調查結果**：現有「批量新增商品」送出時走的是真正的批次 API（`POST /api/backend/products/${type}/batch`，`saveBackendProductsBatch` 做並行 concurrency pool）；考量系列筆數預期不多，這次評估後**沿用既有的單筆建立端點 `POST /api/backend/preorder-series` 迴圈呼叫**，沒有另外做批次 API。**存檔流程**：`saveSeriesBatchRows()` 依序（不是平行）逐列送出，每一列各自 try/catch：成功的列直接把該筆存進 `preorderSeriesList` 並把這一列從畫面上 `row.remove()`（不會留著重複送出，也不會因為別的列失敗而連帶消失或重新整批送出）；失敗的列保留輸入內容，在該列下方插入 `.series-batch-row-error`，顯示具體錯誤原因（例如系列名稱重複的「這個系列名稱已經存在，請換一個名稱。」）；完全空白的列直接跳過，不算失敗。全部送出後用 toast 總結「N 列已成功儲存，M 列失敗，請修正後重新送出」，只有全部成功才關閉視窗。
- **驗證**：後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`，`npx tsc --noEmit` 全專案乾淨（這輪沒有碰任何 TS 檔案）。用 Node `vm` 抓 `seriesIpTagCheckboxesHtml()` 原始碼本體執行，驗證：未選中/選中/帶 `rowId` 時 `data-row-id` 屬性/已停用但已選中仍顯示，9 項斷言全過。對著本機 dev server 的真實 Staging 資料庫模擬 `saveSeriesBatchRows()` 實際會驅動的 API 呼叫序列（這個環境沒有 jsdom，沒辦法真的模擬 DOM 互動，改驗證底層 API 行為是否符合這套前端邏輯所依賴的假設）：第一列成功、第二列故意用重複名稱觸發失敗（確認錯誤訊息清楚是「這個系列名稱已經存在」）、第三列（在前一列失敗之後）確認不受影響照常成功，最後直接查資料庫確認剛好是兩筆（沒有因為中間失敗而少建或重複建），5 項斷言全過，測試資料清乾淨。另外 `curl` 確認 `/backend` served 頁面裡新的 class/id（`series-form-row`/`series-image-box`/`series-fields-col`/`seriesBatchModal`/`series-batch-container`/`series-ip-chip-row`）都有出現、拿掉的括號說明文字確認不在頁面裡。**沒有在真實瀏覽器裡視覺確認**（這個環境沒有瀏覽器工具）：左圖右欄位的實際排版、IP chip 的實際顏色/勾勾視覺效果、批量新增視窗的實際互動（新增/刪除列、上傳縮圖），都還沒有人眼看過。**還沒部署**，這次對話沒有執行任何 `vercel deploy`。

### 後台輸入框/按鈕/膠囊按鈕形狀統一 (this round)

標準樣板＝「新增系列」視窗（`openSeriesModal`）目前實際用的樣子：輸入框 `.form-group input`（border 1px `#cbd5e1`、radius 0.375rem、padding 0.625rem、focus 粉色外框+陰影）、膠囊選擇鈕 `.series-ip-chip`（radius 999px、border 1.5px、padding 0.4rem 0.85rem、選中變粉色）、長方形按鈕 `.btn`/`.btn-primary`/`.btn-secondary`/`.btn-danger`（radius 0.375rem、padding 0.5rem 1rem）。**只統一形狀，顏色不動**——誰原本是什麼顏色套新形狀後還是那個顏色。範圍限定「系列管理」+「商品管理（含批量新增商品）」兩個區塊。

- **調查結果（不一致清單）**：
  1. `.series-batch-row`（批量新增系列，上一輪新加的）：`.sb-name`/`.sb-sort` 完全沒有任何輸入框樣式，純瀏覽器預設——這是上一輪被抱怨「醜」的直接原因。
  2. `.product-batch-row`（批量新增商品，既有功能）：`.pb-name`/`.pb-cost`/`.pb-list`/`.pb-qty`/`.pb-description`/`.pb-deadline`/`.pb-series`/`.pb-arrival` 這些輸入框其實不是完全沒樣式，是透過 `row.className` 同時帶的 `dynamic-row` class 繼承到 `.dynamic-row input, .dynamic-row select` 的樣式（padding 0.5rem、radius 0.25rem）——跟標準樣板（0.625rem/0.375rem）有落差，但沒有①那麼嚴重。**這個底層 class 同時被叫貨/客戶訂單那邊的批次列（`batch-new-row`/`batch-edit-row`）共用，不能直接改**，否則會動到範圍外的畫面。
  3. `.product-row-actions .btn`（商品列表 + 系列列表每一列的編輯/刪除小圖示按鈕）：border-radius 0.45rem，跟 `.btn` 標準（0.375rem）不一致。**這個 class 同時被排程管理/會員管理共用，不能直接改**。
  4. `.product-variant-remove-btn`（商品編輯表單規格列的刪除按鈕）：自己一套樣式，border-radius 0.4rem，沒有用 `.btn` 系列 class，只用在這一處。
  5. `.product-variant-add-btn`（新增規格按鈕）：border-radius 0.5rem，同樣沒有用 `.btn` 系列 class，只用在這一處。
  6. `.product-tag-check-chip`（商品編輯表單 + 批量新增商品的 IP/商品類別標籤勾選）：跟 `.series-ip-chip` 同一種「可勾選的膠囊標籤」用途，但 border 1px（標準 1.5px）、padding 0.24rem 0.5rem（標準 0.4rem 0.85rem）——而且這組是依每個標籤自己的顏色上色（`--tag-bg`/`--tag-fg`），不是扁平灰/粉配色，顏色這次不動，只調形狀。只用在這兩處，沒有其他畫面共用。
  - **調查過、確認不屬於這次「膠囊按鈕」範圍、沒有套用的**：`.status-pill`（商品列表每列的上架/下架切換鈕）是「實心純色切換按鈕」，跟「外框+選中變色」的膠囊選擇鈕是不同的 UI 概念，這次沒有動；而且這個 class 名稱被定義了兩次（549 行跟 971 行，後面蓋掉前面），是另一個技術債，跟形狀不統一無關，列在下面建議清單。
  - **調查過、確認是另一套已經內部統一過的既有設計系統、沒有套用的**：商品列表最上面的搜尋/篩選列（`.product-filter-card`/`.filter-bar`/`.tag-select-button`）是之前「後台搜尋/篩選 UI 統一」那輪刻意統一成自己的一套規格（border-radius 0.72rem、邊框 `#fbcfe8`、min-height 34px），跟這次的 modal 表單標準是兩個不同情境、各自已經一致的設計，混在一起套用反而會破壞那輪的成果——如果要連這個也統一，需要另外明確決定。
  - **商品編輯表單名稱/描述/結單時間/所屬系列/到貨日期等輸入框（`.product-edit-field`）** padding 是 0.55rem 0.65rem，跟標準 0.625rem 差距非常小（視覺上幾乎看不出來），這個 class 用途很廣（整個商品編輯表單＋規格表格都在用），評估後**沒有套用**——改了風險/測試面比效益大，列出來但不建議動。
- **實際套用**：
  - 新增 scoped CSS（不碰共用的底層 class 本身）：`.product-batch-row input[type=text/number/date/datetime-local]`、`.product-batch-row select`、`.series-batch-row input[type=text/number]` 統一成標準輸入框樣式（含 focus 狀態）——修掉①②，`.dynamic-row` 本身在叫貨/客戶訂單那邊的樣子完全沒變。
  - `#stock-products-tbody .product-row-actions .btn`、`#preorder-products-tbody .product-row-actions .btn`、`#preorder-series-tbody .product-row-actions .btn` 這三個 scoped 選擇器把 border-radius 蓋成 0.375rem——修掉③，排程管理/會員管理的 `.product-row-actions .btn`（基底規則）完全沒變。
  - `.product-variant-remove-btn`/`.product-variant-add-btn` 直接改 border-radius 成 0.375rem（顏色/border 樣式/padding 不動）——修掉④⑤。
  - `.product-tag-check-chip` 的 border 改成 1.5px、padding 改成 0.4rem 0.85rem，`--tag-bg`/`--tag-fg` 兩個顏色變數完全沒動——修掉⑥。
- **驗證**：後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`，`<style>` 區塊開合括號數量配對（808/808）。本機 `curl` 服務的 `/backend` 頁面逐一確認：新的 scoped 規則都有出現在實際回應的 CSS 裡；同時確認 `.dynamic-row input, .dynamic-row select`（叫貨/客戶訂單批次列用）跟 `.product-row-actions .btn`（排程管理/會員管理用）這兩條共用的底層規則，字串完全沒變——這兩行是這次「確認沒有動到範圍外畫面」最直接的證據。**沒有在真實瀏覽器裡視覺確認**（這個環境沒有瀏覽器工具）：改完之後的實際顏色/間距視覺效果都還沒有人眼看過，只確認了 CSS 數值本身正確、且共用規則沒有被意外波及。**還沒部署**，這次對話沒有執行任何 `vercel deploy`。
- **建議之後優先處理的其他區塊**（這次沒有動，調查過程中發現）：
  1. `.status-pill` 的重複定義（549 行、971 行）——同一個 class 名字被定義兩次，後面蓋掉前面，技術債，建議找時間合併成一條規則。
  2. `.dynamic-row input, .dynamic-row select`（叫貨/客戶訂單批次列）：跟這次修掉的 `.product-batch-row`/`.series-batch-row` 是同一種「批次多列表單」情境，現在反而變成唯一還停留在舊規格（0.25rem/0.5rem）的那一個，之後如果要讓所有批次表單都統一，這裡會是下一個目標。
  3. 搜尋/篩選列系統（`.product-filter-card`/`.filter-bar`/`.tag-select-button`，0.72rem/`#fbcfe8`）：如果要連這套也拉齊到 modal 標準，是範圍更大的決定，建議另外開一輪討論。
  4. 商品標籤管理頁面本身（`.product-tag-status` 開關鈕、`.product-tag-preview-pill` 預覽徽章）：這次的範圍說明裡沒有明確點名，所以沒有調查/套用，如果要納入下一輪可以一起看。

### 第四期：預購清單頁面 + 規格圖片顯示（含現貨購物車）+ 移除 /products (this round)

- **`ProductVariant.imageUrl`**（`src/lib/products.ts`）：規格專屬圖片（`product_images.variant_id` 對得上才有值），沒有專屬圖就是 `undefined`——刻意不在資料層自己退回商品主圖，退回邏輯交給呼叫端決定（呼叫端可能有自己的主圖來源）。三個各自獨立組 variant 清單的資料層都補上：`storefront-products.ts`（新增一層 `SELECT_WITH_VARIANT_ORIGINAL_PRICE_AND_IMAGE_VARIANT`，疊在既有的 `original_price` fallback 之上，`product_images.variant_id` 這個欄位獨立於 `original_price` migration，不假設兩者一定同時套用）、`product-detail.ts`（重用已經撈好的 `galleryImages`，不另外查一次）、`storefront-preorder.ts`（同樣新增一層 `PRODUCT_SELECT_WITH_SERIES_AND_IMAGE_VARIANT`，`PreorderProduct` 新增 `singleVariantImageUrl`）。
- **現貨購物車**：`cart-provider.tsx` 的 `addProduct()` 改成 `variant?.imageUrl || product.images[0]`，選規格時購物車縮圖會跟著變。
- **新增「預購清單」頁面**（`/preorder-list`）+ 右上角入口按鈕（`site-header-client.tsx`，桌機/手機各一顆，`ClipboardList` icon；這輪一開始沒有數量徽章，下一輪補上了，見下方「社群訂單按鈕換成預購清單按鈕」小節）。版面比照購物車（圖片/名稱/數量 stepper/移除），多一欄系列名稱，圖片用「規格有專屬圖用那張、沒有退回商品主圖」。
  - `GET /api/member/preorder-list`（route.ts 新增 GET，POST 維持既有的 `add_to_preorder_list` RPC 呼叫不變）：用 service client join `products`/`product_variants`/`product_series`/`product_images`（這四張表 `authenticated` 角色沒有 schema grant）。
  - `PATCH`/`DELETE /api/member/preorder-list/[id]`（新路由）：只動 `preorder_list_items` 本身，用 route client（`authenticated` 角色本來就有 grant + RLS）。
  - `POST /api/member/preorder-list/submit`（新路由）：呼叫第一期已經做好的 `create_preorder_registration()` RPC，不重做 RPC 本身邏輯，失敗訊息原樣轉給前端。
  - **這輪發現並修正的 bug**：`202610170001_preorder_registration.sql` 建立 `preorder_list_items` 時只 `grant ... to authenticated`，沒有 `grant ... to service_role`——這個專案已經確認過新表不會有任何預設權限（跟 `product_series`/`series_categories` 當時的教訓一樣），這張表當時漏了。新 GET 用 service client 查這張表會直接被 `403 permission denied for table preorder_list_items` 擋下來（已經對 Staging 實測重現這個錯誤，不是理論推測）。寫了修正 migration `202610190002_preorder_list_items_service_role_grants.sql`（`grant select, insert, update, delete on preorder_list_items to service_role`，對齊同類表的權限範圍）。**尚未套用到 Staging**——套用前 `/preorder-list` 頁面的清單會讀取失敗（`PATCH`/`DELETE`/送出登記三個動作不受影響，它們用的是 route client，不碰這個缺口）。
- **移除 `/products` 全部商品頁**：刪除 `src/app/products/page.tsx`（`src/app/products/[id]/page.tsx` 詳情頁保留)。全部改導去 `/category/in_stock`：`cart-confirmation-client.tsx`（2 處）、`checkout-client.tsx`、`order-success/page.tsx`、`products/[id]/page.tsx` 的返回連結、`appearance-settings.ts`/`site-header-client.tsx` 的導覽預設值、`site.ts` 的死碼 `navItems`、首頁「最新上架」區塊連結。移除前重新搜過一次確認清單沒過時，額外發現使用者提供的清單沒涵蓋到的後台子模組 `lily-backend.html` 自己重複維護的兩處 nav 預設陣列（`siteNavigation` 全域變數 + `defaultSiteNavigation()`）跟一處 `SITE_FEATURE_FLAG_DEFS` 的 `products` 開關中文說明文字，一併修正。
  - **已知但刻意留下、需要揭露的副作用**：導覽預設值現在有兩個項目（`key:"products"` 標籤「全部商品」跟 `key:"stock"` 標籤「現貨」）同時指向完全一樣的 `/category/in_stock`——這是照使用者字面指示「全部改導去 /category/in_stock」做的，沒有事先確認這個 UX 問題，之後要不要合併/拿掉其中一個要使用者決定。
- **會員中心「我的訂單」**：查了 Staging 真實資料，目前只有 3 筆 `source='line_preorder_registration'` 的訂單，全部是先前測試留下、狀態已經是 `cancelled`、`user_id` 是 `null`（不會出現在任何會員自己的 `/member/orders`），沒有符合「找一筆真實登記訂單來看畫面」條件的資料——這一項留待套用上面那個 migration、且有人實際跑過一次送出預購清單流程產生一筆真實訂單後再確認，這次沒有勉強造一筆假資料充數。

### 社群訂單按鈕換成預購清單按鈕 (歷史記錄——按鈕/徽章機制已在下一輪整個換掉)

標頭原本在登入/登出按鈕後面有一顆連去 `/community-orders` 的「社群訂單」按鈕（只有桌機版，`Users` icon），這輪拿掉，換成「預購清單」按鈕（桌機/手機都有，比照購物車按鈕的樣式/結構，`ClipboardList` icon 跟購物車的 `ShoppingBasket` 不同，避免混淆）。`/community-orders` 頁面本身沒有刪除，確認過這是唯一連去那個頁面的入口，拿掉按鈕後頁面仍可透過直接網址訪問，不會變成孤兒頁面——`npm run build` 的路由清單確認 `/community-orders` 還在。原本就存在的「預購清單」入口（上一輪加的，沒有徽章）整個拿掉，合併成這一顆在舊「社群訂單」位置、有徽章的版本，不是兩顆並存。

**這一段的數量徽章機制（`SiteHeaderClient` 自己 `fetch` + 依 `pathname` 重新抓）在下一輪「標頭預購清單改成淺黃色 + 預購清單/購物車合併成分頁抽屜」整個換成共用的 `PreorderListProvider`，不再是這裡描述的樣子，見下方新小節。**

### 標頭預購清單改成淺黃色 + 預購清單/購物車合併成分頁抽屜 + 移除「全部商品」導覽 (this round)

- **移除「全部商品」導覽項目**：`DEFAULT_SITE_NAVIGATION`（`appearance-settings.ts`）/`FALLBACK_NAVIGATION_ITEMS`（`site-header-client.tsx`）/後台 `lily-backend.html` 兩處重複陣列（`siteNavigation` 全域變數、`defaultSiteNavigation()`）各拿掉 `key:"products"` 那筆，其餘項目 `sortOrder` 補齊成連續數字。`"products"` 網站功能開關保留不動（搜尋頁還在用）。**合併邏輯安全性有實測驗證**：`normalizeNavigationItems()`/後台的 `normalizeSiteNavigation()` 都是「先用 `DEFAULT_SITE_NAVIGATION`/`defaultSiteNavigation()` 的 key 建一個 Map 當基準，資料庫存的舊設定裡任何 key 在這個 Map 裡找不到就直接 `return`（整筆跳過）」——拿掉預設值之後，資料庫裡即使還留著舊的 `key:"products"` 項目也會被這個「找不到 fallback 就跳過」的邏輯自動濾掉，不會又冒出來。因為前台那支是 TypeScript（含泛型/型別斷言，沒辦法直接丟進 `new Function` 執行），改抓後台 `lily-backend.html` 的 `normalizeSiteNavigation()`/`defaultSiteNavigation()`（純 JS，邏輯跟前台那支逐行對應）本體丟進 Node `vm` 執行，餵一組「混了 `products` 項目＋`stock.enabled:false`」的假資料驗證：結果裡沒有 `products`、且 `stock.enabled:false` 這個非預設值正確被保留——證明「未知 key 被跳過」跟「已知 key 的既存設定被保留」兩件事同時成立，不是只有理論推演。
- **新增 `src/components/preorder-list-provider.tsx`**：`PreorderListProvider`/`usePreorderList()`，掛在 `layout.tsx` 最上層（包住 `CartProvider`，因為 `CartProvider` 的抽屜要能讀到這份 state），整個 session 只建立一次，不是每頁各自掛一份——所以清單的 `items`/`count` 是真正共用的 React state，在抽屜裡加減/刪除/送出，或是在預購商品頁按「加入」後呼叫 `refresh()`，標頭徽章跟抽屜看到的是同一份資料，立刻一起重新渲染，不需要 polling 或依賴頁面切換。`accessState`（`"loading"|"unauthenticated"|"not_linked"|"ok"|"error"`）完全由呼叫 `GET /api/member/preorder-list` 的回應狀態碼/內容自己推出來，不需要額外從外面傳 `isMemberLoggedIn`。
- **`GET /api/member/preorder-list` 補上 LINE 綁定檢查**：比照 `livestream-orders/route.ts` 的 `linked` 慣例——用 route client 查 `member_line_accounts`，沒綁定回 `200 + { ok:true, linked:false, items:[] }`（不是錯誤，不會噴 403/500），抽屜據此顯示「請先完成 LINE 綁定」提示而不是報錯；有綁定才繼續走原本的 service client join，回 `linked:true`。
- **購物車抽屜（`cart-provider.tsx`）改成分頁式**：最上面兩個分頁切換鈕「預購清單 (N)」「購物車 (N)」，下面的標題列（icon + 名稱 + 關閉鈕）跟抽屜外層的左邊框顏色都依目前分頁換色——購物車維持現有的 `penguin-pink` 整套（`border-penguin-pink`/`bg-penguin-pink-light`/`text-penguin-pink-dark`），預購清單比照標頭「日本選物」徽章用 `border-yellow-400`/`bg-penguin-yellow`/`text-penguin-gray`。`openCart()`（不變，仍設分頁為 cart）跟新的 `openPreorderList()`（設分頁為 preorder）都是先切分頁再開抽屜，`addProduct()` 成功後一樣會強制切回 cart 分頁再開抽屜（避免在預購分頁時加了現貨商品卻沒看到）。
  - **預購清單分頁的項目列**：外層容器/圖片/文字/刪除鈕/數量 stepper 的 class 字串直接比照購物車項目列（`cart-provider.tsx` 原本 311-363 行那段）逐項照抄，差異只有：拿掉現貨那顆「現貨/預購」色塊徽章（這個分頁裡的項目本來就都是預購，不需要再標一次）；原本顯示「規格：xxx」的那個 `h-4` 小字行改成同時塞「系列：X ・ 規格：Y」（兩者用 `・` 串起來，缺一個就只顯示另一個），刻意塞進同一個既有的高度插槽，不新增高度、不破壞 92px 固定對齊；圖片/系列名稱/規格/單價都直接吃 `GET /api/member/preorder-list` 已經算好的 `image`/`seriesName`/`variantSpec`/`unitPrice`，前端不用自己再判斷一次規格圖片邏輯。
  - **空清單**：「預購清單目前是空的」+ 引導文字，跟購物車空狀態同一種版面（置中大寫 P + 兩行文字），純文字內容不同。
  - **底部按鈕**：`accessState !== "ok"` 時整個底部隱藏（沒有東西好送出）；`"ok"` 且還沒送出時顯示「預購總額」+ 黃色「送出預購清單」按鈕（`disabled` 在 `submitting` 或清單是空的時候），按下去呼叫 provider 的 `submit()`（內部打 `POST /api/member/preorder-list/submit`，也就是既有的 `create_preorder_registration()` RPC，RPC 本身邏輯這輪完全沒碰）；送出成功後按鈕位置換成「查看我的預購」連去 `/member/orders`，點擊會關閉抽屜；`submit()` 失敗時錯誤訊息（RPC 的中文例外訊息原樣轉傳）顯示在按鈕上方。`refresh()`（外部加入新項目時呼叫）會順手清掉舊的送出結果，避免新一輪清單還顯示著上一次的「登記成功」畫面。
  - **沒登入/沒綁 LINE**：分頁內容區分別顯示「請先登入會員才能使用預購清單」/「請先完成 LINE 綁定才能使用預購清單」+ 對應連結（`/login`、`/member/account`），不噴錯誤；真的讀取失敗（`error` 狀態）顯示「讀取失敗，請稍後再試」+ 重新讀取按鈕。
- **標頭按鈕**：預購清單的手機/桌機兩顆按鈕從 `<Link href="/preorder-list">` 改成 `<button onClick={cart.openPreorderList}>`，顏色換成 `border-yellow-400 bg-penguin-yellow text-penguin-gray hover:bg-yellow-200`（桌機 hover 沿用 `helpButtonVariant` 拿掉前就用過的 `yellow-200`），結構/badge class 其他部分不變。**這顆標頭按鈕本身沒有再變過；但下面這個小節提到的「抽屜裡的分頁切換列」在下一輪「抽屜分頁改成資料夾標籤版設計」整個換掉（桌機改直立標籤、配色也從這裡的 `penguin-yellow` 換成設計稿定案的柔和淡黃），見下方新小節。**
- **預購商品頁即時更新徽章**：`preorder-catalog.tsx` 的 `ProductTile.handleAdd()` 成功後呼叫 `usePreorderList().refresh()`，不用換頁標頭徽章就會更新——這是目前唯一一個「加入預購清單」的呼叫點（已確認過，商品詳情頁目前沒有自己的加入預購清單按鈕，多規格商品是直接導去詳情頁選規格，不在這次範圍）。
- **`/preorder-list` 頁面整個移除**：`src/app/preorder-list/page.tsx`、`src/components/preorder-list-client.tsx` 都刪除，grep 全 `src/` 確認除了這兩個檔案自己之外沒有任何地方連過去（上一輪加的標頭按鈕已經改成開抽屜，不是連結）。
- **驗證**：`npx tsc --noEmit` 乾淨，`npx eslint` 對所有新增/改動檔案乾淨（新檔案 `preorder-list-provider.tsx` 零警告零錯誤；僅有的錯誤是 `cart-provider.tsx` 裡一段跟這次改動完全無關的既有 localStorage-讀取 effect，被新版 `eslint-disable-next-line react-hooks/set-state-in-effect` 規則擋下來，用 `git diff` 比對過這次沒有動到那一行，是前幾輪就存在的既有問題），`npm run build` PASS（`/preorder-list` 從路由清單消失，其餘路由不變）。後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`。額外對 Staging 直接查詢確認：上一輪發現、當時尚未套用的 `202610190002_preorder_list_items_service_role_grants.sql` 這次已經套用成功（`service_role` 現在能正常 select `preorder_list_items`），GET API 的 service client join 不會再被擋。**沒有在真實瀏覽器裡驗證的部分（這個環境沒有瀏覽器工具）**：分頁切換的實際視覺效果、兩個標頭按鈕各自預設停在哪個分頁、抽屜裡加減數量/刪除/送出後標頭徽章是否真的立刻更新、沒登入/沒綁定時的提示畫面、送出成功後「查看我的預購」的實際顯示——這些都只透過程式碼邏輯確認过（state 更新路徑、class 字串比對、API 回應形狀），沒有人眼看過實際畫面，也沒有用真實會員帳號走過一次完整的「加入→開抽屜→調整→送出」流程。**還沒部署**，這次對話沒有執行任何 `vercel deploy`。

### 抽屜分頁改成資料夾標籤版設計 (this round)

使用者分享一份設計稿 artifact（側邊抽屜資料夾分頁，含桌機版直立標籤 + 手機版橫向分頁兩種版面，另外提供 5 組配色方案可切換預覽：A 粉紅/B 柔和淡黃/C 綠/D 藍/E 紫），要求照做。配色是設計稿裡唯一真正開放選擇的部分，直接問過使用者，**定案選配色B（柔和淡黃）**。

- **桌機版（`md:` 以上）**：抽屜最上面那排橫向分頁列（上一輪做的）在桌機整個換成從抽屜左緣長出來的直立資料夾標籤（`writing-mode: vertical-rl`）——選中的標籤比沒選中的寬（46px vs 42px）、背景色跟抽屜內容區同色、邊框色跟抽屜外框一致，視覺上線條直接接上抽屜的左邊框，沒有凸起的接縫；標題列右上角的關閉 X 在桌機拿掉（`md:hidden`），桌機關閉抽屜改成只能點擊背景遮罩。
- **手機版（`md:` 以下）**：維持上一輪做的橫向分頁列 + 標題列右上角 X，不變——這兩套版面用 Tailwind 的 `md:hidden`/`hidden md:flex` 切換顯示，不是同一組 DOM 加減樣式。
- **配色（定案：柔和淡黃）**：預購清單分頁用 `#fff9df`（標題列底色/分頁內容區底色/按鈕底色）/`#f0dc8f`（抽屜外框/直立標籤邊框）/`#e8cc5c`（底部主要按鈕邊框——刻意比標籤邊框更深，提高按鈕本身的對比度，這是設計稿裡的既定差異不是改錯）三個色碼，**都是這組設計稿專用、不在既有 `penguin-*` design token 裡**，直接用 Tailwind 任意值（`bg-[#fff9df]` 之類）寫死，沒有新增全域 CSS 變數。購物車分頁沿用既有 `penguin-pink-dark`/`penguin-pink-light` token，只有抽屜左邊框從上一輪誤用的 `penguin-pink`（較淺）修正成跟設計稿一致的 `penguin-pink-dark`。
- **文字顏色統一**：抽屜裡標題/分頁字/小計數字統一黑色 `#111`；商品名稱/小計金額/數量字改成黑灰 `#3a4150`；系列＋規格那行小字改成中灰 `#565e6d`——**購物車跟預購清單兩個分頁的項目列都套用**，不是只改預購清單那邊（設計稿的文字顏色規則是對兩個分頁通用的，購物車項目列原本用的 `text-penguin-gray` 偏淺，這次一起改深）。現貨/預購色塊徽章文字、「已達可購買數量上限」提示、關閉鈕圖示顏色這幾個設計稿沒有對應元素的既有樣式沒有動。
- **底部主要按鈕改成外框風格**：「確認購物車」「送出預購清單」「查看我的預購」「前往登入」「前往綁定」全部從實心色塊按鈕（例如 `bg-penguin-pink-dark text-white`）改成白底/淺色底 + 2px 彩框 + 黑字（`bg-[該分頁的淺色底] border-2 border-[該分頁的按鈕邊框色] text-[#111]`），停用狀態維持原本的灰底灰字（設計稿沒有特別定義停用樣式，沿用既有慣例）。「重新讀取」（讀取失敗時的按鈕）跟「帶著購物車私訊小企鵝」（LINE 連結）這兩個不在設計稿範圍內，沒有動。
- **實作過程中遇到的環境問題（跟設計無關，記錄給之後參考）**：`cart-provider.tsx` 在這輪編輯中發現整個檔案其實是 CRLF 換行（`file` 指令確認），導致 Edit 工具大段多行的 `old_string` 精確比對一直失敗（小段單行比對不受影響）——改用 Node 腳本把整個檔案正規化成 LF 之後，恢復用小段 Edit 逐段修改，全部改完 `git diff --stat` 確認只有真正改到的行數（94+/37-），不是整檔案因為換行符號被標成改動，git 也只在 commit 時提示會轉回 CRLF（這個專案既有慣例）。
- **驗證**：`npx tsc --noEmit` 乾淨，`npx eslint` 乾淨（唯一的錯誤是 `cart-provider.tsx` 裡那段跟這次改動無關、前幾輪就存在的 localStorage effect，`git diff` 確認沒有動到那一行），`npm run build` PASS。**沒有在真實瀏覽器裡驗證**（這個環境沒有瀏覽器工具）：直立資料夾標籤的實際視覺效果（寬度差異/邊框接縫是否真的看起來無縫）、柔和淡黃配色的實際呈現、文字顏色深淺的實際對比度、桌機點擊遮罩關閉抽屜、外框風格按鈕的實際視覺——這些都只確認了 class/色碼字串跟設計稿 CSS 逐項比對一致，沒有人眼看過實際渲染畫面。**還沒部署**，這次對話沒有執行任何 `vercel deploy`。

### 標頭預購清單按鈕改柔和淡黃 + 手機分頁順序 + 我的訂單拆三分頁 + 訂單明細 bug 修正 (this round)

上一輪抽屜改版的桌機版已經驗證過沒問題（購物車在上、標籤靠上、按鈕底色同標題列），這輪補做同一份需求裡剩下的四項。

- **標頭「預購清單」按鈕顏色**：手機/桌機兩顆都改成柔和淡黃（`border-[#f0dc8f] bg-[#fff9df] text-[#111]`，桌機 hover `#fff2c4`），跟抽屜分頁同一套色碼，不是重用 `penguin-yellow`。數量徽章維持原本的紅底白字。
- **手機版抽屜上方橫向分頁順序**：改成購物車在左、預購清單在右（上一輪做完時順序是反的，這輪對調）。
- **「我的訂單」拆成三個分頁**：`member-orders-tabs.tsx` 從「網購訂單（內含全部/現貨/預購篩選膠囊）+ 連線下單」兩個分頁，改成「現貨」「預購」「連線下單」三個獨立分頁，預設停在現貨，拿掉篩選膠囊（`member-order-list.tsx` 整個移除 `TypeFilter`/`typeFilters`/篩選 UI，改成直接吃已經依類型篩好的 `orders` prop）。三個分頁各自配色：現貨沿用既有 `penguin-pink` 整套；預購跟抽屜「預購清單」分頁同一組柔和淡黃（`#fff9df`/`#f0dc8f`）；連線下單用柔和綠（`#e9f8ef`/`#8fd3ae`，取自設計稿裡「配色C：綠」那組色碼，這次拿來用在這裡）。狀態膠囊（訂單狀態/付款狀態/出貨狀態）跟類型徽章（現貨/預購標籤）統一改成「黑字＋該分頁底色」，不再依狀態語意上色（原本的 emerald/sky/rose/fuchsia 那套拿掉）——`member-livestream-orders.tsx` 的「已購買/確認中/未購買」狀態膠囊也同步改成吃傳入的 `theme.badgeBg`。
- **修正「展開訂單明細顯示找不到訂單」的真正根因（不是權限/RLS 問題）**：`src/app/api/member/orders/[id]/route.ts` 的 `isUuid()` 正規表達式 `/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i` 少一個 dash——UUID 第四段跟第五段被寫成黏在一起的 `[89ab][0-9a-f]{12}`（1+12=13 字元、沒有分隔），任何真實 UUID 都比對不過，`orderId` 永遠被誤判成「不是 UUID」而落到 `.eq("order_no", orderId)` 分支去查，用 UUID 字串去比對 `order_no`（格式是 `PKP2026...`）當然永遠查不到，回「找不到訂單。」——**用真實會員 session 直接重現過**：先用 service role 查出一個真實的 `user_id`/`order_id` 組合，用 `admin.generate_link` + `/auth/v1/verify` 拿到這個真實會員的 access/refresh token，透過 `@supabase/ssr` 的 `createServerClient`（跟 app 本身用的是同一支）產生真正的 session cookie，對本機 `npm run build && npm run start` 跑起來的正式 production server 直接打這支 API——修正前回 404「找不到訂單。」，修正後回 200 並正確帶出訂單明細，三筆真實訂單（1 筆預購 + 2 筆現貨）都重新測過一次，全部正常。**同一段複製貼上的壞掉正規式還出現在另外兩個檔案，一起修正**：`src/app/api/orders/route.ts`（面交結帳時驗證商品類型用的 `fetchProductTypes()`——所有真實 UUID 商品 id 都被誤判成「legacy id」去查 `legacy_id` 欄位，沒有設過 `legacy_id` 的商品會查不到、觸發「商品資料驗證失敗」擋掉面交結帳；這個影響面是「任何面交訂單只要有一個沒有 legacy_id 的商品就會被擋」，不是邊緣案例）；`src/lib/product-detail.ts`（商品詳情頁的 `getSupabaseProductById()`——沒有 `legacy_id` 的商品會整個跳過 `id=eq.<uuid>` 查詢直接查 `legacy_id`，查不到就變成「找不到商品」）。兩處都用真實資料重新驗證過：面交那支直接用修正後的 regex 單獨測試通過；商品詳情頁找了一個 Staging 上真實存在、`legacy_id` 是 `null` 的現貨商品（`TEST LINE FLEX IMAGE STOCK`），對正式 build 直接打 `/products/<uuid>`，修正前後對照確認畫面從「找不到商品」變成正確顯示商品名稱。
- **驗證**：`npx tsc --noEmit`/`npx eslint`（新增跟改動的檔案全部乾淨，唯一錯誤是 `cart-provider.tsx` 裡跟這次改動無關、前幾輪就存在的 localStorage effect）/`npm run build` 全部 PASS。我的訂單三分頁改版額外對著正式 build 用上面同一個真實會員 session 直接打 `GET /member/orders`，確認：預設顯示現貨分頁（2 筆現貨訂單在渲染出來的 DOM 裡，預購訂單只出現在 hydration 用的序列化 payload、不在可見 DOM，分頁切換邏輯沒有把資料錯誤提前渲染出來）；8 個徽章（2 筆訂單 × 4 種徽章）都正確套用 `bg-penguin-pink-light text-[#111]`；分頁底部的 active 樣式正確套用粉色系。**沒有在真實瀏覽器裡視覺確認**（這個環境沒有瀏覽器工具）：三個分頁實際點擊切換的畫面效果、柔和綠配色的實際呈現、標頭按鈕柔和淡黃的實際顏色效果——這些都只驗證了 HTML 裡的 class 字串跟預期一致，沒有人眼看過渲染結果。測試用的 session cookie／背景 server 用完都已經清乾淨，沒有殘留任何 scratch 檔案。**還沒部署**，這次對話沒有執行任何 `vercel deploy`。

### 標頭文字顏色統一 + 抽屜改版（去卡片化、標籤拉長、底部資訊、數量即時更新） (this round)

- **標頭文字顏色**：平台文字顏色預設統一改成 `text-penguin-gray`（#4a5568，購物車按鈕原本的顏色），這次修正了「預購清單」按鈕（手機/桌機，原本是 `text-[#111]` 純黑）跟「登出」按鈕（原本是 `text-gray-500`，邊框/底色/hover 不動）；「會員」「登入」「購物車」本來就是這個顏色沒有動；「註冊」按鈕的粉色文字（`text-penguin-pink-dark`）這輪刻意先不動——**下一輪使用者確認要改，已經統一成 `text-penguin-gray`，邊框/底色/hover 不變**；確認過沒有對應的手機版註冊按鈕/連結需要一併處理（`/signup` 在手機導覽清單裡本來就被 `visibleNavigationItems` 過濾掉，詳見 `site-header-client.tsx` 第85行）。**全站掃描（不含後台 `lily-backend.html`）找出來的其他偏離 `text-penguin-gray` 的地方只列清單，這輪沒有改**——清單在這輪對話的回報裡，數量不少（order-success/首頁/商品詳情頁/購物車頁/結帳頁/會員中心好幾個元件/商品卡/商品列表頁/圖片輪播/頁尾都有），之後要不要統一需要使用者逐一決定，不要自己假設全部都要改成 `penguin-gray`。
- **抽屜商品列去卡片化**：購物車跟預購清單兩個分頁的項目都拿掉卡片外框/圓角/peach 底色，改成項目間用一條淺色分隔線（購物車 `#fbcfe0`、預購 `#f6e9ab`——刻意沿用這兩個分頁「未選中資料夾標籤」本來就在用的邊框色碼，不是另外挑新顏色），最後一項不畫線，圖片/名稱/規格/小計/數量鈕的版型對齊維持原樣。
- **桌機資料夾標籤拉長**：固定 `h-[150px]`（選中/未選中同高，不像之前靠文字撐出高度），文字改灰黑 `#3a4150`（原本 `#111`），數量從標籤內的白色小膠囊改成跟標頭按鈕一樣的紅底白字圓形徽章、定位在標籤外側左上角、數量 0 不顯示；寬度（選中46px/未選中42px）不變。兩個標籤疊加高度 308px（150+8+150），加上 `top-3.5` 起始位置，離抽屜底部還有相當空間，一般桌機/筆電視窗高度都足夠，沒有另外做高度裁切邏輯。
- **抽屜底部資訊改版**：拿掉「已選 X 件商品」跟「請至少選擇一件要結帳的商品」紅字提示，改成「總共 N 件商品」（N 是這個分頁全部品項的數量加總，不是選取子集）。**小計跟結帳按鈕邏輯**：抽屜小計改成顯示 `total`（全部品項小計，不是原本的 `selectedTotal`），「確認購物車」連去 `/cart` 的停用條件改成「`items.length === 0`」（購物車是空的），不再看有沒有勾選。`/cart` 頁面（`cart-confirmation-client.tsx`）跟 `checkout-client.tsx` 的勾選機制（`selectedItems`/`selectedTotal`/`selectedLineCount`/`toggleItemSelected` 等）完全沒有動，這些值還留在 context 裡繼續給那兩個檔案用，只是抽屜自己不再消費它們——**抽屜現在是「整個購物車」的預覽，不是「這次要結帳的子集」的預覽**，勾選動作維持只在 `/cart` 頁面進行。這意味著如果使用者在 `/cart` 頁面取消勾選某些商品，抽屜顯示的小計會比真正送進結帳的金額高——這是這次改動刻意接受的行為（抽屜不再追蹤選取狀態），不是算錯，但使用者如果不能接受這個落差需要再提出來。預購清單分頁的底部也補上「總共 N 件商品」這行（原本沒有這行）。
- **數量即時更新**：標頭徽章、抽屜側邊標籤徽章、底部「總共 N 件商品」、小計全部都是直接從同一份 `items`（購物車）／`preorderList.items`（預購清單，掛在共用的 `PreorderListProvider`）即時算出來的衍生值，沒有另外存一份數字快取——這個架構從上一輪就是這樣，這次只是確認沒有違反它。額外修正 `preorder-list-provider.tsx` 的 `removeItem`/`updateQuantity`：原本失敗時用 `const previous = items`（呼叫當下 closure 捕捉到的舊陣列）整份覆蓋回去還原，連續快速操作兩筆不同項目、其中一筆後來失敗時，會把另一筆已經成功的變動也一起復原掉（用過期快照蓋掉當下陣列）；改成都用 functional `setItems`，`updateQuantity` 失敗只把這個 id 的 `quantity` 改回原值，`removeItem` 失敗只把這個 id 對應的項目插回原來的位置，不管同時間陣列裡其他項目變成什麼樣都不動它們。
- **驗證**：`npx tsc --noEmit`/`npx eslint`（唯一的錯誤跟警告都是跟這次改動無關、前幾輪就存在的 `cart-provider.tsx` 問題）/`npm run build` 全部 PASS。對本機 production build 直接 `curl` 首頁原始 HTML，確認：`h-[150px]` 這個 class 在兩個資料夾標籤上都出現；舊的卡片 class（`rounded-2xl border-2 border-penguin-peach bg-penguin-peach-light p-3`）完全從頁面消失（確認去卡片化不是漏改）；標頭「預購清單」按鈕的 class 字串確認是 `text-penguin-gray` 不是 `text-[#111]`。**沒有在真實瀏覽器裡視覺確認**（這個環境沒有瀏覽器工具）：150px 標籤實際渲染後文字置中/上下留白是否真的舒服好看（用字數×行高估算過理論上滿足 30px+ 留白要求，但沒有人眼看過）、去卡片化後分隔線的實際視覺效果、紅底徽章疊在標籤左上角的實際位置是否剛好「部分壓在標籤邊緣」、預購清單分頁的去卡片化/分隔線（這個分頁預設不是 mount 時的 activeTab，純 curl 抓不到它渲染出來的 DOM，只能確認程式碼邏輯跟購物車分頁完全對稱）。**還沒部署**，這次對話沒有執行任何 `vercel deploy`。

### 我的訂單：切換分頁沒更新的 bug 修正 (this round)

使用者直接指出根因並建議修法，這輪照做並實際驗證。**根因**：`member-orders-tabs.tsx` 的三元運算式裡，現貨/預購兩個分頁在同一個位置渲染同一個 `<MemberOrderList>`（只是 props 不同），沒有 `key` 的話 React 的 reconciliation 會直接重用上一個分頁的元件實例；`member-order-list.tsx` 內部 `useState(initialOrders)` 只在第一次掛載時複製一次 `orders`，之後切分頁只是換了 props、不會觸發重新初始化，畫面就卡在舊分頁的訂單（反過來也一樣）。

- **修法**：兩個 `<MemberOrderList>` 各給不同的 `key`（`"stock"`/`"preorder"`），強制 React 切分頁時整個卸載舊實例、重新掛載新實例——`orders`/`openIds`/`loadingId`/`error` 這些內部 state 全部跟著重置初始值，不會殘留到另一個分頁，展開明細後切分頁再切回來也會回到收合狀態。`<MemberLivestreamOrders>` 補上 `key="live"` 是防禦性一致寫法，確認過它跟另外兩個分頁本來就是不同元件類型，類型不同時 React 本身就會整個卸載重新掛載，現在就已經沒有這個問題，不是這輪才修的。
- **驗證（這是一個純前端 React state 的互動行為 bug，不是資料層問題，所以這次沒有走真實會員 session 那套，改用更適合這種 bug 的方法）**：這個環境沒有瀏覽器，改用臨時安裝 `jsdom`（`npm install jsdom --no-save`，用完 `npm uninstall jsdom --no-save` 移除，過程中用 `md5sum`/`git status` 確認 `package.json`/`package-lock.json` 完全沒有被動到）+ `react-dom/client` 的 `createRoot`/`act`，直接 import 真實的 `member-orders-tabs.tsx`（不是重寫邏輯），render 一份現貨+預購各一筆的假資料，模擬點擊分頁按鈕跟訂單列按鈕，斷言渲染出來的文字內容。**關鍵的一步是負對照實驗**：先把 `key` 拿掉重跑一次測試，確認真的會在「切到預購分頁」那一步失敗（跟使用者回報的現象一致），證明這支測試真的抓得到這個 bug，不是測了等於沒測；復原 `key` 之後重跑，9 項斷言全過（含「展開明細後切分頁再切回來，明細正確收合」這個使用者特別要求的情境）。`npx tsc --noEmit`/`npx eslint`/`npm run build` 全部乾淨。**沒有在真實瀏覽器裡驗證**：jsdom 模擬的點擊/渲染跟真實瀏覽器的視覺呈現終究不是同一回事（例如實際畫面上的分頁切換過場、點擊回饋等視覺細節），但這次 jsdom 測試驗證的是「分頁切換後顯示的資料是否正確、互動邏輯是否正確」這個核心問題本身，跟視覺呈現是兩件事——核心邏輯問題已經有實測證據，不是只憑程式碼推理。

### 預購商品不可加入購物車：所有「加入」入口改走預購清單 (this round)

**根因**：預購獨立時只改了 `/category/preorder`（`preorder-catalog.tsx` 的 `ProductTile`）的「加入」按鈕走 `POST /api/member/preorder-list`，其他呼叫 `cart.addProduct`/`useCart().addProduct` 的入口完全不分現貨/預購，都直接把商品塞進購物車。多規格預購商品在分類頁/商品卡/快速預覽會導去詳情頁選規格，詳情頁的按鈕是購物車按鈕，所以必經這個漏洞；單規格預購商品在首頁「預購新品」區塊、`/search` 結果頁、商品分類頁的快速預覽，都能被直接加進購物車。

- **全站 `addProduct` 呼叫點清單（用兩種獨立 grep 策略交叉確認過，含使用者已知的 3 處）跟各自改法**：
  1. `src/components/add-to-cart-button.tsx`（商品詳情頁）：原本完全沒有判斷 `productType`。改成 `product.productType === "preorder"` 時，按鈕文字/樣式換成「加入預購清單」＋柔和淡黃配色（`border-[#e8cc5c]` 外框、`bg-[#fff9df]` 底色、`text-penguin-gray` 文字、`ClipboardList` 圖示，不是粉色實心購物車按鈕），點擊改呼叫共用 hook；原本的「請先選擇規格」（`needsVariant`）/「這個規格已售完」（`selectedUnavailable`）/「暫時無法購買」判斷邏輯完全不動，兩種商品類型共用同一套可購買性判斷。
  2. `src/components/product-card.tsx` 的 `handleCartClick`（首頁「預購新品」區塊、`/search` 搜尋結果頁共用這張卡）：這個元件本來就已經算出 `isPreorder` 變數（原本只用來畫「預購」/「現貨」徽章，沒有用來分流實際動作——這就是漏洞本身），改成單規格預購商品呼叫共用 hook，圖示換成 `ClipboardList`＋淡黃外框，按鈕 `cartLabel` 多一個分支變成「加入預購清單」；多規格商品維持原本「導去詳情頁選規格」不變（這個分支本來就不分現貨/預購，不用改)。
  3. `src/components/product-catalog.tsx` 的 `QuickViewModal`「加入購物車」（兩個幾乎相同的渲染分支都有各自一份 `onAddToCart`）：抽成元件層級共用的 `handleQuickViewAddToCart()`，單規格預購商品呼叫共用 hook（按鈕樣式/文字跟著 `isPreorder`/`hasMultipleVariants` 換成淡黃配色/「加入預購清單」/「選擇規格」），多規格商品維持導去詳情頁；新增 `message` prop 把共用 hook 回傳的失敗訊息顯示在 modal 裡（原本這顆按鈕完全沒有任何失敗回饋）。
  4. `src/components/preorder-catalog.tsx` 的 `ProductTile`（`/category/preorder`，原本就是對的那一份）：原本自己重複一份 `fetch("/api/member/preorder-list")` 邏輯，改成呼叫共用 hook，少了一份重複程式碼。**行為上多了一個副作用，老實揭露**：共用 hook 成功後一律呼叫 `cart.openPreorderList()` 打開抽屜停在預購清單分頁，這個入口原本只有 `preorderList.refresh()`、不會自動開抽屜——這是刻意讓所有入口體驗一致（使用者需求裡明確要求新入口要開抽屜），但代表這個既有入口的行為也跟著變了，不是純粹的重構無副作用。
- **共用 hook**：`src/components/use-add-to-preorder-list.tsx`（新檔案，`useAddToPreorderList()`）。這個專案沒有 `src/hooks/` 目錄慣例，hook 都掛在相關 provider 檔案旁邊匯出（`useCart`/`usePreorderList`），但這支 hook 同時要用到 `useCart()`（拿 `openPreorderList`）跟 `usePreorderList()`（拿 `refresh`），不屬於任何一個既有 provider，所以另開一個獨立檔案。回傳 `{ addToPreorderList, submitting }`，`addToPreorderList({productId, variantId, quantity})` 內部呼叫既有的 `POST /api/member/preorder-list`，401 回「請先登入會員才能加入預購清單。」、其他失敗回伺服器訊息或「加入失敗，請稍後再試。」，不丟例外也不噴錯誤畫面，成功才 `refresh()` + `openPreorderList()`。**所有呼叫端一律傳 `product.supabaseId`（真正的資料庫 uuid），不是 `product.id`**——`Product.id` 現有慣例是 `legacy_id || id`，常常不是合法 uuid，而 `add_to_preorder_list(uuid, uuid, integer)` RPC 嚴格要求 uuid 參數，兩者不能混用；`Product` 型別這次新增 `supabaseId: string` 欄位，在 `storefront-products.ts`/`product-detail.ts` 兩個真實資料層的 mapping 函式跟 `products.ts` 的 8 筆 fallback 樣本（沿用自己的假 `id` 當 placeholder，這些樣本本來就不是真實資料庫商品，有人真的去加入會乾淨地失敗顯示「加入失敗，請稍後再試。」，不會當機）都補齊了。
- **防呆（使用者要求 C）**：`cart-provider.tsx` 的 `addProduct()` 最前面加一行 `if (product.productType === "preorder") return false;`——保險用，避免之後又有入口漏改而漏判，不是這次唯一的防線。
- **舊預購購物車項目搬移（使用者要求 D）**：`normalizeSavedItems()` 正規化 localStorage 讀回的購物車資料時，直接濾掉 `productTypeKey === "preorder"` 的項目（回傳值從單純陣列改成 `{items, hadPreorder}`），`CartProvider` 掛載時如果真的濾掉了東西，顯示一次性提示「預購商品已移到預購清單，請重新加入」（固定在畫面上方 4 秒自動消失）；用 localStorage 旗標 `pinkkkuin_cart_preorder_migration_notice_shown` 記錄已經顯示過，重新整理/下次造訪不會再跳出來。
- **驗證**：
  - `npx tsc --noEmit`/`npx eslint`（改動到的所有檔案）/`npm run build` 全部乾淨——順手修掉一個這次重寫 `normalizeSavedItems` 呼叫端時發現的既有 `react-hooks/set-state-in-effect` lint 錯誤（購物車掛載時從 localStorage 讀回資料寫進 state，這段 effect 本來就在，不是這次改動造成，之前就會在 `npx eslint` 報錯，只是沒人注意到；這次改寫同一段 effect 時用跟 `product-gallery.tsx` 既有慣例一致的 `eslint-disable-next-line` 處理掉，不是引入新的 lint 債）。
  - **真實 Staging 資料庫 + 真實會員 session 實測**（建一個測試會員帳號，直接用 service role 寫一列 `member_line_accounts` 綁定模擬「已綁定 LINE」，不是走真實 LINE OAuth——跟專案既有慣例一致：這個綁定表沒有驗證 `line_user_id` 是不是真的對應一個真實 LINE 帳號，`POST /api/member/preorder-list` 本身也只檢查有沒有登入、不檢查有沒有綁定；LINE 綁定只影響「讀清單」會不會顯示 `not_linked`，測完確認兩種情況都正確）：用 `admin.generate_link`+`verifyOtp` 幫這個帳號生真實 session cookie，對本機 production build（`npm run build && npm run start`）直接 `curl`：單規格預購商品（「維尼」）跟多規格預購商品選一個規格（「吉伊卡哇食玩」的「吉伊」規格）各呼叫一次 `POST /api/member/preorder-list`，都成功，`GET` 讀回確認兩筆都在清單裡、金額/規格正確；額外補測拿一個現貨商品的真實 uuid 打同一支 API，確認 RPC 本身也會擋下來（回「這個商品目前無法加入預購清單。」）——這是資料庫層的最後一道防線，跟前端的 `productType` 判斷是兩層獨立防呆。測完清掉測試會員/綁定/清單項目，確認零殘留。
  - **元件層級驗證**（這個環境沒有瀏覽器，無法真的在畫面上點擊按鈕；比照「我的訂單切換分頁」那輪的方法，臨時安裝 `jsdom`+`tsx`，用完 `npm uninstall --no-save` 移除，`Get-FileHash package-lock.json` 前後比對確認完全沒被動到）：寫了一支測試腳本直接 import 真實的 `add-to-cart-button.tsx`/`product-card.tsx`/`cart-provider.tsx`（不是重寫邏輯），用 Node 的 `Module._load` 攔截把 `next/navigation`/`next/image` 換成假元件（這兩個套件在純 Node 環境外渲染會直接丟錯，不是這次改動造成的限制），render 真實元件＋真實 `CartProvider`/`PreorderListProvider`，模擬點擊，斷言 fetch 呼叫/`localStorage` 寫入/`router.push`。8 個情境、26 項斷言全過：詳情頁單規格預購商品點擊後呼叫 `POST /api/member/preorder-list`（body 帶 `supabaseId` 不是 `legacy id`）且購物車沒被寫入；詳情頁多規格預購商品沒選規格時顯示「請先選擇規格」、完全沒打任何 API；詳情頁單規格現貨商品行為不變（進購物車、不打預購清單 API）；商品卡單規格預購商品一樣進預購清單不進購物車；商品卡多規格預購商品導去詳情頁、不打任何 API；商品卡單規格現貨商品行為不變；`cart-provider.addProduct` 直接傳預購商品回傳 `false`；購物車正規化濾掉舊預購項目＋一次性提示只出現一次。**負對照**：把 `cart-provider.tsx` 的防呆那一行暫時拿掉重跑，確認對應的兩項斷言真的會失敗（`addProduct` 回傳 `true` 且購物車被寫入），證明測試真的抓得到這個防呆失效的情況，不是測了等於沒測；復原後重跑確認全過。
  - **沒有驗證的部分**：`QuickViewModal`（商品分類頁快速預覽）跟 `preorder-catalog.tsx` 的 `ProductTile`（`/category/preorder`）這兩處只做了程式碼邏輯檢查＋`tsc`/`eslint`/`build`，沒有另外寫 jsdom 測試或 live API 測試覆蓋（前者是因為快速預覽的開啟/關閉邏輯跟其他已測過的入口共用同一支 `handleQuickViewAddToCart`，後者是既有、原本就正確的程式碼，這次只是把內部實作換成共用 hook，呼叫的 API/參數沒有變，風險相對低）；新按鈕的淡黃配色、「加入預購清單」文案在真實瀏覽器裡的視覺呈現（字體大小/對齊/hover 效果）完全沒有人眼看過。
- **還沒部署**，這次對話沒有執行任何 `vercel deploy`。

### 購物車/預購清單面板改成不擋畫面的懸浮面板（電腦版）(this round)

使用者提供 DEMO 選了「B 懸浮面板」方案，範圍明確限定只改 `cart-provider.tsx` 這個面板本身的展開/收合機制，不碰任何頁面版面，也**不要**做 DEMO 裡寬螢幕「內容往左讓出空間」那個行為——所有電腦寬度一律是面板浮在頁面上面，不推開/不壓縮頁面內容。手機版（`md` 以下）完全不變。

- **拿掉暗色遮罩/不攔截點擊（電腦版）**：原本外層 `fixed inset-0` 容器用 `opacity-0`/`opacity-100` 控制整個子樹（含 aside 跟桌機資料夾標籤）要不要顯示——這跟「收合時標籤仍要固定顯示在畫面右緣」互相衝突，因為 `opacity-0` 會連帶把子元素一起變不可見。改成這層容器不再用 `opacity` 控制，只用 `bg-penguin-gray/25`/`bg-transparent` 切換暗色底色，手機版 (`isOpen` 時) 有底色＋`pointer-events-auto`（點外面關閉，行為不變），電腦版一律 `md:bg-transparent`＋`md:pointer-events-none`（永遠透明、永遠不攔截點擊，頁面照常可點擊/捲動）。`aside` 本身補上 `pointer-events-auto`，確保電腦版面板/標籤仍然可以被點到（即使外層容器對電腦版是 `pointer-events-none`）。面板真正的顯示/隱藏完全交給 `aside` 自己的 `translate-x-0`/`translate-x-full`（原本就有的機制，沒有改）。
- **收合狀態下標籤固定顯示在右緣**：桌機資料夾標籤本來就是用 `absolute right-full`（相對 `aside`自己的座標）定位在 `aside` 左緣外側，`aside` 收合時整個 `translate-x-full`（滑出去自己的寬度），連帶把標籤也滑到剛好貼著畫面右緣的位置——這個定位技巧本來就存在於程式碼裡，只是先前被外層的 `opacity-0` 蓋住看不到；拿掉 `opacity-0` 之後這個效果就自然生效，不需要另外重新設計定位。
- **面板往下讓出標頭空間**：`aside` 電腦版多了 `md:top-24 md:bottom-4 md:h-auto`（手機版維持原本 `top-0 h-full`），讓面板跟桌機標籤不會蓋住 `sticky top-0 z-40` 的標頭（約 80px 高）；底部留一點呼吸空間，不會貼死螢幕下緣。
- **面板整圈包邊（電腦版）**：`aside` 電腦版加 `md:border-t-4 md:border-b-4`（跟既有 `border-l-4` 同樣粗、同一個 `drawerTheme.border` 色碼，三邊一起包起來）＋`md:rounded-l-[14px]`（跟桌機資料夾標籤的 `rounded-l-[14px]` 用同一個角度）；右邊刻意不加邊框/圓角，貼齊螢幕邊緣。陰影（`shadow-2xl`）是瀏覽器原生跟著 `border-radius` 走的，不用額外加 class 處理圓角陰影。手機版沒有這些 `md:` class，維持原本只有左邊框、沒有圓角的滿版抽屜。`aside` 本身刻意不加 `overflow-hidden`——桌機資料夾標籤要留在 `aside` 的直接子層用 `absolute right-full` 定位，套 `overflow-hidden` 會把超出 `aside` 本體寬度的標籤整個裁掉、標籤會消失，不是只裁掉視覺溢出。
- **資料夾標籤 wrapper 的 `top-9`**：標籤外層 `<div className="absolute right-full top-9 ...">` 是 `aside` 的子元素，CSS `position:absolute` 的子元素是相對父層的 **padding box**（不含邊框）定位——`aside` 加了 `md:border-t-4` 之後，標籤的實際視覺起點是 `4(邊框寬度) + top` 這個距離。`top-9`（視覺距離 `4+36=40px`）讓面板圓角弧線（只佔最頂 14px）結束之後先有一段夠長的筆直左邊框，標籤才從那段筆直邊框長出來，變成乾淨的單一直角階梯（像真的資料夾標籤凸出來的樣子）；**不要**只靠數值推算這個距離跟圓角對不對得上——`top` 太小（曾經試過剛好等於圓角半徑的值）在真實瀏覽器裡會因為 padding box 的邊框落差，在圓角跟標籤之間多出一段詭異的雙重階梯缺口，必須開瀏覽器實際截圖確認銜接處才算數。底部（標籤堆疊結束到面板左下圓角之間還有數百 px 筆直邊框，離圓角很遠）跟未選中標籤（間隔開、不貼齊面板，刻意設計成「縮進去」的樣子）都已經視覺確認過沒有同樣的問題。
- **邊框內側圓角：標題列/底部區塊各自補角**：`aside` 外緣圓角 14px、邊框 4px，邊框「內側」弧線半徑只有 10px（14−4）；但 `aside` 沒有 `overflow-hidden`（見上），裡面的子區塊背景本身是方形的，方形角會超出內側圓弧、把邊框內側的底色蓋掉一塊，變成缺口。凡是貼齊 `aside` 左緣、自己有底色、會碰到左上或左下角的子區塊，都要自己補 `md:rounded-tl-[10px]`/`md:rounded-bl-[10px]`：標題列（`flex items-center justify-between border-b p-4 ...`，購物車/預購清單共用同一個 DOM 元素，底色靠 `drawerTheme.headerBg` 切換，補一次兩個分頁都有效）補 `md:rounded-tl-[10px]`；購物車底部（`border-t bg-white p-4`）跟預購清單底部（`accessState === "ok"` 才渲染的那個 `border-t bg-white p-4`）都補 `md:rounded-bl-[10px]`。預購清單在 `loading`/`unauthenticated`/`not_linked`/`error` 這幾種沒有底部區塊的狀態，上面的捲動內容區（`flex-1 overflow-y-auto p-4`）本身沒有底色、裡面的提示文字/按鈕都是置中的小尺寸元素不會碰到左下角，不需要補。中間的捲動內容區在所有狀態下都沒有底色，不會有這個問題。
- **展開/收合/切換三態互動（電腦版）**：新函式 `toggleTab(tab)`——收合時點標籤 → 展開並切到該分頁；已展開且就停在該分頁時點同一個標籤 → 收合；已展開但點另一個分頁 → 單純切換（不收合）。桌機資料夾標籤、新的圓形收合按鈕、標頭的桌機「購物車」「預購清單」按鈕（新 context 方法 `toggleCart`/`togglePreorderList`）全部共用這套語意。**手機版刻意不套用**：手機橫向分頁列跟標頭的手機版按鈕維持原本的 `setActiveTab`/`openCart`/`openPreorderList`（只會展開、不會因為點同一分頁而收合），符合「手機版完全不變」的要求。
- **新增電腦版收合按鈕**：面板標題列右側新增一顆 `ChevronRight`（不是 `X`）的小圓形按鈕，只在 `md:` 以上顯示，點擊收合（`setIsOpen(false)`）；手機版原本的 `X` 關閉按鈕完全不動（`md:hidden`，兩顆按鈕互斥顯示）。
- **Esc 鍵**：沿用既有的 `keydown` 監聽，行為不變，兩種裝置都適用。
- **加入商品自動展開**：確認 `addProduct()` 成功時本來就會 `setActiveTab("cart")`+`setIsOpen(true)`（這次沒有改這段邏輯），跟預購清單那邊（上一輪 `useAddToPreorderList` 成功後呼叫 `openPreorderList()`）已經一致，失敗都不會展開——這次只是確認，不是新增。
- **body 捲動鎖定只在手機版生效**：原本 `isOpen` 時一律 `document.body.style.overflow = "hidden"`，電腦版面板現在是浮動、不該鎖住背景捲動。改成用 `window.matchMedia("(min-width: 768px)")` 判斷，電腦版維持原本的 `overflow` 值（不鎖），手機版才鎖成 `hidden`；額外掛 `matchMedia` 的 `change` 監聽，視窗寬度在面板開著的情況下跨過 768px 門檻時會立刻反應（不是只看掛載當下量到的寬度）。
- **重新整理一律收合（追加一輪，取代了上一輪的 localStorage 記憶狀態）**：上一輪加過「展開/收合＋目前分頁寫進 localStorage（`pinkkkuin_cart_panel_state`），電腦版重新整理後還原」，這一輪使用者改主意要求拿掉——**重新整理或重新進站，面板一律收合、分頁一律回到購物車**，不再讀取/寫入那個 localStorage key，相關的兩個 effect（讀取還原、寫入記錄）跟常數整個刪除，沒有留著沒用的死碼（`grep` 全專案確認 `pinkkkuin_cart_panel_state` 這個字串已經不存在）。`isOpen`/`activeTab` 的 `useState` 初始值本來就是收合/購物車分頁，拿掉這兩個 effect 之後，重新整理＝整個元件重新 mount＝自然回到這個初始值，不需要另外寫程式碼強制收合。**站內換頁（client navigation）維持目前開關狀態**——這是既有架構本來就有的特性（`CartProvider` 掛在 layout 最上層、整個 session 只建立一次，換頁不會讓它重新 mount），這次沒有新增或刪除任何東西來維持它，純粹確認沒有被這次刪除 localStorage 的改動波及。
- **z-index**：面板所在的外層容器維持原本的 `z-50`（高於標頭的 `z-40`），`aside` 的 `md:top-24` 位移已經避開跟標頭的視覺重疊，不需要調整 z-index 本身；左下角「LINE 小企鵝」固定按鈕（`z-40`，定位在左側）跟面板（右側）沒有交集，沒有受影響，也沒有改到那段程式碼。
- **真實瀏覽器截圖驗證方法（視覺類問題都比照這個方法，不要只靠數值推算）**：這台電腦已安裝 Chrome，用 `playwright-core`（`npm install playwright-core --no-save`，用完 `npm uninstall --no-save`，`Get-FileHash package.json/package-lock.json` 前後比對確認沒被動到）+ `chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" })` 直接驅動系統已安裝的 Chrome，不下載新瀏覽器。對本機 `npm run build && npm run start` 的 production build 開啟首頁，用 `button[style*="vertical-rl"]` 這個屬性選擇器鎖定桌機資料夾標籤（**踩過一個坑**：單純用文字比對 `button` 選「購物車」會選到標頭桌機版那顆同樣顯示「購物車」的按鈕，不是左側資料夾標籤本身——兩顆按鈕背後呼叫的 `toggleCart`/`toggleTab("cart")` 邏輯一樣，點了都能正常開關面板，不影響「面板有沒有打開」，但量測/截圖標籤本身的位置、大小時一定要用這個更精確的選擇器，否則量到的是標頭按鈕的座標），點開面板後用 `aside.boundingBox()` 量出面板實際座標，再用 `page.screenshot({ clip })` 裁切放大截圖（`deviceScaleFactor` 開到 8 讓細節更清楚）。**要模擬「已登入有資料」這種需要真實 session 的狀態時**，用 `context.addCookies()` 把既有的 `generate_link`+`verifyOtp` session cookie 技巧生出來的 cookie 設進 Playwright context，不要用 `page.reload()` 配合 `page.evaluate()` 寫 localStorage 再等重新整理——這個組合在這台機器上穩定會卡住（懷疑是 reload 當下 React 重新 hydrate、標籤按鈕的 DOM 節點被換掉，click 鎖定到舊節點），改成用 `context.addInitScript()` 在導覽之前就把 localStorage 寫好、每個情境各開一個獨立 context 直接 `goto` 一次，不要重複用同一個 page 加 reload。**每一步都要包逾時**（例如 15 秒），卡住就記錄「這一張沒截到」並跳過，不要整支腳本卡死；腳本結束後務必確認沒有殘留的 headless Chrome 處理序（`Get-CimInstance Win32_Process -Filter "name='chrome.exe'" | Where-Object { $_.CommandLine -like "*--headless*" }`，正常應該是空的——每一輪沒清乾淨都會讓下一輪跑起來更容易卡住，是這幾輪踩過的實際教訓）。
- **驗證**：
  - `npx tsc --noEmit`/`npx eslint`（`cart-provider.tsx`）/`npm run build` 全部乾淨（僅一個跟這些改動無關的既有警告：`useMemo` 缺依賴）。
  - `git diff --stat` 確認只改了 `src/components/cart-provider.tsx` 一個檔案——沒有動到任何頁面/版面檔案。
  - **元件層級互動測試**（這個環境沒有瀏覽器，用臨時安裝 `jsdom`+`tsx` 的方法，測完 `npm uninstall --no-save`，`Get-FileHash package-lock.json` 前後比對確認沒被動到）：直接 import 真實的 `cart-provider.tsx`，涵蓋面板整圈包邊的 class 組合、拿掉 localStorage 記憶狀態後「重新整理一律收合、站內換頁維持狀態」兩種情境，共 12 項斷言全過，含負對照（暫時加回讀取 localStorage 的 effect，確認「重新整理應該收合」這項斷言真的會失敗；復原後重跑全過）。
  - **真實瀏覽器截圖驗證**（用上面那個方法）：購物車分頁選中／預購清單分頁選中的左上角，視窗高度 700／1000 各截一次（4 張）；左下角涵蓋購物車有商品／空狀態、預購清單已登入有商品（真實 session + 真的呼叫 `POST /api/member/preorder-list` 加一筆，不是硬塞假資料）／未登入，同樣視窗高度 700／1000 各一次（8 張），共 12 張全部確認：面板外緣邊框一整圈連續、邊框內側的圓弧沒有被標題列/底部區塊的方形底色蓋掉缺口、選中標籤的上緣平順接上面板左邊框、沒有色差或斷線。預購清單未登入狀態（沒有底部區塊）視覺確認内容區透出 `aside` 自己的 `bg-white`+圓角，同樣乾淨。測完用 service role 刪掉測試會員帳號/LINE 綁定/預購清單項目，確認零殘留。
- **還沒部署**，這次對話沒有執行任何 `vercel deploy`。

## 網站流暢度優化 第一階段（伺服器端）(this round)

背景：Staging 每一頁 TTFB 實測約 1.3 秒，連 `/guide` 這種幾乎沒有頁面專屬查詢的頁面也一樣；`X-Vercel-Id` 回應標頭顯示函式跑在 `iad1`（美國東岸），資料庫 Staging 在新加坡（`ap-southeast-1`）、Production 在東京（`ap-northeast-1`），每次查詢都要橫跨太平洋。目標：一般頁面 TTFB 降到 0.5 秒以內。**這輪的部署一律只到 Staging（`pinkkkuin-staging.vercel.app`），沒有碰 Production。**

### 基準測量工具
`scratch/ttfb-bench.mjs`（沒有 commit 進專案，之後要重測可以用同一支邏輯重寫）：對 5 個端點（首頁、`/category/in_stock`、`/category/preorder`、`/guide`、未登入打 `/api/member/preorder-list` 預期 401）各打 5 次，用 `fetch()` promise resolve 的時間點當 TTFB，記錄平均/中位數。

**基準（改動前，iad1）**：首頁 avg 1283ms/med 1311ms；`/category/in_stock` avg 1507ms/med 1484ms；`/category/preorder` avg 1161ms/med 1246ms；`/guide` avg 872ms/med 754ms；未登入 API avg 545ms/med 525ms。

### 一、函式區域（已決定並套用：hnd1）
`vercel.json` 設 `regions`，用 `vercel deploy`（不是 `--prod`，單純 preview，沒有 alias 到 staging 網址）分別測 `hnd1`/`sin1`/`icn1`：

| 區域 | 首頁 avg/med | in_stock avg/med | preorder avg/med | guide avg/med | API avg/med |
|---|---|---|---|---|---|
| iad1（現狀，美國東岸） | 1283/1311ms | 1507/1484ms | 1161/1246ms | 872/754ms | 545/525ms |
| **hnd1（東京，Production 資料庫所在地）** | 633/507ms | 616/611ms | 325/326ms | 319/323ms | 217/188ms |
| sin1（新加坡，Staging 資料庫所在地） | 576/304ms | 355/291ms | 217/205ms | 261/226ms | 241/150ms |
| icn1（首爾，參考） | 710/436ms | 480/499ms | 541/529ms | 276/250ms | 239/185ms |

**使用者確認套用 `hnd1`**。三個區域都遠勝現狀的 iad1（通常快 2-4 倍），`sin1` 單看 Staging 自己的資料庫位置會更快一點，但 `vercel.json` 的 `regions` 是整個專案共用（Staging/Production 同一份設定）——Production 資料庫在東京，`hnd1` 是兩個環境都能接受、對 Production 更有利的折衷；Staging 用 `hnd1` 連新加坡的資料庫，數字依然遠遠優於現在的 iad1（633ms vs 現在的 1283ms），不會因為選了東京而讓 Staging 變慢到不能接受。這三個 preview 都還留著（沒有特別清除，Vercel preview 不會持續佔資源/不會被外部存取到正式網址）。**函式區域固定為 `hnd1`，理由：Production 資料庫在東京；Staging 資料庫在新加坡，用 `hnd1` 仍明顯優於原本的 `iad1`。** 根目錄 `vercel.json`（`{"regions":["hnd1"]}`）已經 commit 並部署到 Staging——部署後的 `X-Vercel-Id` 驗證結果、套用後的 TTFB 前後對照，見下方 Verification log 這一輪的條目。沒有碰 Production——Production 要不要跟著套用同一份 `vercel.json` 是之後單獨的部署決定，這輪完全沒有執行任何 Production 部署。

### 二、同一個請求內的重複查詢去重（已套用並驗證）
`src/lib/supabase/server.ts` 新增 `getCachedAuthUser()`（包住 `supabase.auth.getUser()`，連 `createSupabaseServerClient()` 本身也用 React `cache()` 包起來），取代原本 `layout.tsx`/`site-header.tsx`/會員 layout/會員三個頁面（`orders`/`profile`/`account`）/`getPreorderAccess()` 各自獨立呼叫 `supabase.auth.getUser()` 的寫法。`getBrandSettings()` 也補上跟既有 `getAppearanceSettings()` 一樣的 React `cache()`。**用真實 production build 加 log 探針實測**：一個會員頁面的請求（原本理論上會重複呼叫 3 次 `auth.getUser()`：header + 會員 layout + 頁面本身）現在確認只剩 1 次；`appearance`/`brand` settings 同一個請求（首頁：layout metadata + header + footer + 頁面本身）原本理論上呼叫 `appearance` 4 次、`brand` 1 次，現在都確認只剩 1 次。

### 三、設定資料的跨請求快取（已套用並驗證）
`appearance-settings.ts`/`brand-settings.ts`/`site-feature-flags.ts` 三支都疊了兩層快取：外層 React `cache()`（同一個請求內去重，順便防 cache stampede——如果只有 `unstable_cache` 沒有外層 `cache()`，同一個請求裡好幾個地方剛好在快取過期那一刻「同時」呼叫，會一起打進資料庫各查一次）、內層 `unstable_cache`（跨請求，**45 秒**，`revalidate`+`tags`）：

| 資料 | tag | 秒數 |
|---|---|---|
| 網站外觀設定（公告/輪播/首頁區塊/導覽列/網站資訊） | `appearance-settings` | 45 |
| 品牌設定（品牌/Logo 素材/Logo 圖庫） | `brand-settings` | 45 |
| 網站功能開關 | `site-feature-flags` | 45 |

失效機制：`/api/backend/schedule-settings` 的 POST（依存檔的 `type` 落在 appearance 或 brand 的 type 清單就對應 revalidate）跟 `/api/backend/site-feature-flags` 的 POST，存檔成功後呼叫 `revalidateTag(tag, "max")`（這個 Next.js 版本 `revalidateTag` 沒帶第二個參數只會印 deprecation warning、不會真的失效，必須帶 `"max"` 才是立即完全失效）。**已驗證**：本機 production build 用 log 探針直接量過，存檔前兩個分開的請求都只在第一次真的查資料庫；存檔後緊接著的下一個請求立刻又真的查了一次（不是等 45 秒）；再下一個請求又回到快取命中。真實 Staging 上也實際用後台密碼登入後呼叫過一次 `POST /api/backend/schedule-settings`，回應正常（沒有因為 `revalidateTag` 在 Vercel 的 serverless 環境裡出錯）——Vercel 的 Data Cache 本來就是設計成跨 function invocation 持久（不是單一 process 記憶體內快取），這部分的跨請求持久性是建立在 Vercel 平台自己的保證上，沒有另外用自訂探針在 Vercel 上重現「跨請求真的共用同一份快取」這件事本身（本機已經證明這件事本身的邏輯是對的）。**登入相關、會員專屬、庫存、價格、訂單、預購清單、預購門禁判斷完全沒有被這輪動到，一律維持即時查詢。**

### 四、middleware 的登入驗證（已套用並驗證）
`src/lib/supabase/middleware.ts` 的 `updateSupabaseSession()` 新增 `hasSupabaseAuthCookie()` 檢查——沒有帶 Supabase auth cookie（cookie 名稱前綴用跟 `supabase-js` 預設 `storageKey`算法一致的方式反推：`sb-<project ref>-auth-token`，這個專案全部地方都沒有自訂 `cookieOptions.name`，吃的是同一個預設值）的請求直接 `return response`，不建立 client、不呼叫 `supabase.auth.getUser()`；有帶 cookie（不管過不過期）維持原本完整驗證/刷新流程，**跟修改前完全一樣**。**已驗證**：本機 production build 加 log 探針，匿名請求（無 cookie）打 `/guide` 顯示「SKIPPED」、用真實會員 session cookie 打 `/member/orders` 顯示「FULL CHECK」且正確回 200（不是被誤判成匿名擋掉）。

### 五、不必要的請求：PreorderListProvider（已套用並驗證）
`layout.tsx` 改成 `async function`，用 `cache()` 包過的 `getPreorderAccess()`（這支函式本身這輪也補上 `cache()`，因為現在同時被 layout.tsx 跟首頁/分類頁/商品詳情頁各自呼叫，不應該同一個請求查兩次 `member_line_accounts`）算出「有沒有資格」當 `initialAccess` props 傳給 `PreorderListProvider`。沒有資格（未登入或沒綁 LINE）的訪客直接用這個伺服器算好的狀態顯示對應提示，完全不發送 `GET /api/member/preorder-list`；有資格的訪客行為不變（掛載時照常 fetch 一次），`refresh()`（預購商品頁按「加入」之後的流程）也不受影響。**已驗證**：用臨時安裝的 `jsdom`（裝卸都 `--no-save`，確認 `package.json`/`package-lock.json` 完全沒變）+ `react-dom/client` 直接 render 真實的 `preorder-list-provider.tsx`，四種情境（未登入零 fetch、已登入未綁定零 fetch、有資格 fetch 一次拿到真實資料、有資格後呼叫 `refresh()` 再 fetch 一次）全部斷言通過。真實 Staging 上也確認匿名訪客看 `/category/preorder` 正確顯示門禁畫面（200，不是噴錯）、已登入已綁定的真實會員看同一頁正確顯示真實商品（沒有看到門禁文字）。

### 整體 TTFB 前後對照

**階段一：只套用程式碼優化（二～五項），區域仍是 iad1**

| 頁面 | 改動前 avg/med | 階段一後 avg/med |
|---|---|---|
| 首頁 | 1283/1311ms | 1332/1285ms（幾乎沒變——首頁主要成本是商品列表查詢，本來就不快取） |
| `/category/in_stock` | 1507/1484ms | 1071/1270ms（小幅改善） |
| `/category/preorder` | 1161/1246ms | 482/485ms（大幅改善，約 58%） |
| `/guide` | 872/754ms | 483/486ms（大幅改善，約 45%/36%） |
| 未登入 API | 545/525ms | 493/496ms（小幅改善） |

**階段二：函式區域套用 hnd1 之後（下一輪，見上方「一、函式區域」）——全部端點都進入 0.5 秒以內的目標**

| 頁面 | 階段一 avg/med（iad1） | 階段二 avg/med（hnd1） |
|---|---|---|
| 首頁 | 1332/1285ms | 371-465/341-483ms |
| `/category/in_stock` | 1071/1270ms | 344-443/327-498ms |
| `/category/preorder` | 482/485ms | 186-194/188-193ms |
| `/guide` | 483/486ms | 185-188/177-186ms |
| 未登入 API | 493/496ms | 189-191/175-178ms |

（區間是對 Staging 連續跑了兩次基準測試的範圍，兩次都穩定在這個區間內，沒有明顯飄動。）

**結論：單靠「二～五項」程式碼優化沒辦法讓商品查詢頁（首頁/`/category/in_stock`）進入 0.5 秒以內，因為這兩頁的主要成本是商品列表查詢本身（price/stock 依指示不能快取）；真正解決這個問題的是函式區域——套用 `hnd1` 之後，連本來改善有限的首頁/`in_stock` 都壓到 500ms 以內，全部 5 個端點都達標。**

### 驗證
`npx tsc --noEmit`/`npx eslint`/`npm run build` 全部乾淨（詳見下方 Verification log）。已部署到 `pinkkkuin-staging.vercel.app`（程式碼優化 + 函式區域 `hnd1` 都已套用）。`X-Vercel-Id` 回應標頭確認多個端點（首頁/`in_stock`/`preorder`/API）都真的跑在 `hnd1`。登入/登出/會員三個頁面/預購門禁三種狀態（匿名/已登入未綁定/已登入已綁定，未綁定狀態用臨時建立、測完刪除的測試帳號驗證）/後台存檔後前台立即更新（實際改過又復原一次首頁 `<meta name="description">`，存檔後下一個請求立刻看到新內容，不是等 45 秒）/LINE webhook 簽章驗證（無簽章 POST 回 401）都用真實請求對 Staging 測過，行為正常。購物車邏輯完全是前端 localStorage，這輪沒有動任何相關程式碼，不受影響。測試用的 session/後台 cookie、臨時測試帳號、scratch 腳本用完都已清除/刪除，零殘留。

## 金流＋物流整合 階段 3 第 1 項：下單只能走伺服器（2026-11-12，Staging 已驗收；Production 尚未套用）

- `/api/orders` 改用 `SUPABASE_SERVICE_ROLE_KEY` 呼叫 `create_storefront_order`，建單後由伺服器補寫 `orders.user_id`
  （trigger 在 service_role 下抓不到 auth.uid()）。commit 366898a。
- `supabase/manual-fixes/202611120001_checkout_server_only.sql`：收回 anon/authenticated 執行權，只留 service_role。
  **已套用 Staging 並驗證**（anon=false, authenticated=false, service_role=true）；Production 未套用，
  要跟 202611110001（已同步改成 service_role only）一起、先部署程式再貼 SQL。
- 7-11 選店修正：驗證 cookie 改 `SameSite=None; Secure`（綠界跨站 POST 導回，Lax 會讀不到）commit 24be42c；
  選店前把表單暫存 sessionStorage、導回後還原（疑似卡號欄位不存）commit 5f7ac62。
- Staging 驗收單 PKS2026111200001 已用 202611120002 清除（remaining_rows=0，庫存已還原）。
- Production：2026-11-12 只上了聯絡頁「社群按鈕不顯示 @帳號」（基準 84c9beb + 該檔案），階段 1/2/3 都不在 Production。
- 下一步：綠界付款串接（AioCheckOut、付款通知、ATM 逾期取消），只做 Staging。

## 金流＋物流整合 階段 1+2：運費/移除宅配 + 7-11 超商取貨（已部署 Staging，待使用者驗收）

整體計畫分 6 階段，每階段只部署 Staging、使用者驗收後才進下一階段。
階段 1（含補修 A/B/C/D）已驗收通過，詳見下方第一段；階段 2（7-11 選店
+ 開放超商取貨給現貨訂單）這輪完成，詳見「階段 2」小節。

整體計畫分 6 階段（運費/移除宅配 → 超商選店 → 綠界付款 → 後台物流單 → 退款/黑名單 → 全流程測試），每階段只部署
Staging、使用者驗收後才進下一階段。這輪只做階段 1，範圍限定在前台購物網站「現貨」訂單；社群訂單、預購、
LINE 面交流程（面交勾選確認等）完全沒有動其他邏輯，只有下面 A 這條「誰能選面交」的條件被翻轉。

### 基礎部分

- **後台新增「運費設定」頁**（運營管理 > 運費設定）：運費金額／免運門檻／啟用免運開關三個欄位，沿用
  `schedule_settings` 既有的 type-as-key 模式（`type='storefront-shipping'`），不是走 Apps Script，是比照
  `site-feature-flags`/`schedule-settings` 既有的「前台 Next.js API 直接讀寫 Supabase」模式，新增
  `src/lib/shipping-settings.ts`（讀寫+驗證）、`src/app/api/backend/shipping-settings/route.ts`（GET/POST，
  沿用既有 backend-auth/rate-limit 機制）。驗證：不可為負數/不可為空/需為整數，後台 UI 跟 API 兩層都擋，失敗
  會顯示錯誤 toast，不會假裝成功。
- **伺服器端運費計算**：改寫 Supabase RPC `create_storefront_order`（SQL 檔案見下方「待套用」），依
  `schedule_settings type='storefront-shipping'` 的設定，用「現貨那一張單自己的商品小計」判斷免運門檻；
  預購訂單運費維持現狀固定 0，不受這個設定影響。前端送出的任何運費/金額欄位本來就不會被 API 路由
  (`src/app/api/orders/route.ts`) 轉送進 RPC payload（`normalizePayload` 本來就沒有讀 `amounts` 欄位），
  所以「不信任前端金額」這條在架構上一直是真的，這輪只是讓 RPC 自己算出非 0 的正確值。讀不到/格式不對的
  設定會 `raise warning`（寫進 Postgres log）並退回預設值（運費 60、不免運），不會讓結帳失敗。
- **移除宅配**：結帳頁（`checkout-client.tsx`）拿掉「宅配」選項按鈕跟對應的地址/郵遞區號輸入區塊；
  `src/app/api/orders/route.ts` 跟 RPC 兩層都會直接拒絕 `shipping.method === 'home_delivery'` 的新訂單。
  **這層路由級的檔已經可以在 Staging 上直接驗證通過**（不需要等 SQL 套用），已用真實 curl 請求確認：帶
  `home_delivery` 的新訂單會被 `/api/orders` 直接擋下並回「宅配目前暫不提供，請選擇其他配送方式。」，不會
  碰到資料庫。既有舊訂單的 `home_delivery` 資料與各處顯示（會員訂單、後台訂單、Email、LINE 通知）完全沒有
  改動任何相關程式碼，只是「新建訂單」那一刻的驗證變嚴格。
- **結帳頁運費預覽**：小計下方顯示運費，未達免運門檻時顯示「再買 NT$X 即可免運」；這個數字只是用
  `src/lib/shipping-fee.ts` 的 `computeShippingFee()` 算的前端預覽（跟伺服器端用同一套公式，但只是給使用者
  看的，不是送出時真正採用的金額）。

### 補修 A：面交規則翻轉（使用者看完階段 1 報告後確認）

基礎部分交出時發現面交的開放條件跟使用者要的「面交只給預購，現貨沒有面交選項」字面相反（原本是「沒有
預購才能選」），使用者確認後翻轉：

- `checkout-client.tsx`：`meetupAvailable` 改成「購物車裡沒有任何現貨商品」才可選；現貨購物車的面交選項
  改成停用，文字改成「現貨商品不提供面交。」。
- 現貨購物車：配送方式只剩 7-11 超商取貨（階段 2 才開放，這階段維持停用）——**現貨訂單這階段確定送不出
  單，這是使用者已確認的預期行為**，不是 bug。
- `/api/orders/route.ts`：原本的 `validateMeetupItems()` 擴充改名成 `validateItemComposition()`，
  `shipping.method === 'meetup'` 且購物車含現貨商品時拒絕，回「現貨商品不提供面交。」。
- SQL 檔案（`202611110001_storefront_shipping_fee_and_remove_home_delivery.sql`）同步加上
  `shipping->>'method' = 'meetup' and has_stock` 的 `raise exception`，沿用 `has_stock`/`has_preorder`
  這兩個既有變數（在商品驗證迴圈裡已經算好），不用重新掃一次 items。
- 面交其他流程（LINE 面交確認勾選、`meetupConfirmed`）完全沒有改動。

### 補修 B：現貨與預購不能混買（使用者確認）

- `checkout-client.tsx`：結帳頁加紅字提示「現貨與預購請分開結帳，請回購物車只選取其中一種。」並停用送出鈕
  （`disabled={submitting || hasMixedCart}`）。
- `cart-confirmation-client.tsx`（購物車頁）：加同一行提示，沒有重做版面，也沒有擋「前往結帳」連結
  本身——到結帳頁會再擋一次並停用送出鈕。
- `/api/orders/route.ts`：`validateItemComposition()` 偵測到同一次請求同時有 `stock` 與 `preorder`，拒絕並
  回「現貨與預購請分開結帳。」。
- SQL 檔案同步加上 `has_stock and has_preorder` 的 `raise exception`。現有的「依類型拆單」`foreach` 迴圈
  保留不動——加了這條擋之後實際上永遠只會有一種類型非空，但拆單邏輯本身沒問題，之後若政策改回允許混買
  也不用重寫。

### SQL 檔案現況（⚠️ 都還沒套用到 Staging Supabase，需要使用者手動貼）

1. `supabase/manual-fixes/202611110001_storefront_shipping_fee_and_remove_home_delivery.sql`——
   運費計算 + 拒絕 home_delivery + 補修 A/B 的兩條新驗證，**全部在同一支檔案裡，使用者只需要貼一次**。
   維持原本的 `security definer`/`search_path`/`grants` 不變。
2. `supabase/manual-fixes/202611110002_cleanup_test_order_PKS2026111100001.sql`——清掉階段 1 測試時留下
   的 `PKS2026111100001`（見下方「這輪／之前測試產生的訂單」）。**這支跟第 1 支沒有依賴關係，先貼哪個
   都可以**；但因為它只刪一筆指定 `order_no` 的資料，建議在第 1 支套用、進入下一輪實際下單測試之前先貼
   掉，保持 Staging `orders` 表乾淨，比較好分辨之後新測出來的訂單。
3. **`202611110002_security_definer_grants_draft.sql`（不是這輪產生的，不要跟上面兩支搞混）**：這份檔案
   在這輪做到一半時出現在 `supabase/manual-fixes/` 目錄裡，內容是另一個「SECURITY DEFINER 函式權限收斂」
   盤點任務的草稿（看起來是另一個並行工作留下的），跟這輪金流物流階段 1 完全無關，這輪沒有讀取、修改或
   依賴這支檔案的任何內容，維持 untracked 原樣沒有加進任何 commit。單純因為檔名開頭數字跟這輪的清理
   SQL（`202611110002_cleanup_...`）剛好同一天撞號，才在這裡提醒一下避免搞混，兩支檔案實際內容完全獨立。

**套用前（目前 Staging 的實際狀態）**：`create_storefront_order` 還是沒有這些檢查的舊版本——運費恆為 0、
`home_delivery` 不會在 RPC 層被擋、混合購物車跟「面交+現貨」也不會被 RPC 擋（但 `/api/orders` 這層的路由
級檔案已經先擋住 home_delivery/混合購物車/面交+現貨 這三種情況了，所以實際結果一樣是訂單建不成，只是擋
的位置在 API 路由而不是 RPC）。套用後 RPC 本身也會擋，形成兩層防護。

### 驗收測試對照（Staging，用 TEST 資料；套用 SQL 前無法驗證的項目已明確標註，不是假裝測過）

1. ~~運費 60、門檻 1000：999→60、1000→0~~ **套用 SQL 前無法驗證**。而且就算套用後，也**沒有任何方式能
   用真正「送出訂單」的流程測這一條**：現貨訂單這階段的三種配送方式（宅配/超商取貨/面交）全部都會被擋
   （宅配永久關閉、超商取貨階段 2 才開放、面交補修 A 之後現貨不能選），不管呼叫方是前台 UI 還是直接呼叫
   RPC 都一樣會先被配送方式那一關擋下來，連不到運費計算那段邏輯。能驗證的只有「讀 schedule_settings 設定
   值→用同一套公式手動推算 60/0」這種邏輯層面的驗證，不是一筆真正建立成功、`shipping_fee` 欄位是
   60/0 的訂單——這點已經跟上面「補修 A」段的說明一起列成風險，需要使用者決定要不要在階段 2（超商取貨
   開放）之後才真正補測這一條，或是用其他方式（例如一支只給開發測試用、不接 UI 的獨立驗證 RPC）另外處理。
2. ~~關閉免運開關：任何金額都收 60~~ 同上，**套用 SQL 前無法驗證**，套用後也受限於同一個「現貨送不出單」
   的結構性限制。
3. 預購商品 + 面交：可建單，運費 0——**邏輯層面成立**（預購運費這輪完全沒有改動，維持固定 0；補修 A
   之後預購購物車的 `meetupAvailable` 會是 true），但因為 SQL 還沒套用，這輪沒有重新跑一次實際建單
   （階段 1 原始報告已經用舊規則跑過一次「預購/面交」組合，行為是對的；補修 A 之後的新規則邏輯推導一致，
   沒有另外重複建一筆新訂單去測，避免又產生不必要的 TEST 資料）。
4. 現貨商品 + 面交：被拒絕——**已驗證**。用真實現貨商品 id 對 `/api/orders` 發送 `shipping.method:
   "meetup"` 的請求，回「現貨商品不提供面交。」，沒有碰到資料庫（這條在 API 路由層就擋下來了，不需要
   等 SQL 套用）。
5. 現貨＋預購同一請求：被拒絕——**已驗證**。這條同樣在 `/api/orders` 路由層的 `validateItemComposition()`
   就會擋下，回「現貨與預購請分開結帳。」，不需要等 SQL 套用。
6. home_delivery：被拒絕——**已驗證**（階段 1 原始報告測過，這輪沒有改動這部分邏輯，維持有效）。
7. 運費設定讀取失敗退回預設值 60，結帳不壞——**沒有實際模擬**（SQL 還沒套用，RPC 根本還沒走到讀取運費
   設定那段邏輯；這條要等 SQL 套用後才能真正測，而且受限於第 1 條說的「現貨送不出單」限制，可能只能測
   「讀取失敗時 warning log 有沒有正確寫出來」，測不到「結帳不壞」這個完整流程）。
8. 結帳頁混買提示與購物車提示顯示正確——**程式碼層面已確認**（JSX 條件渲染/`disabled` 綁定都檢查過邏輯
   正確），但沒有啟動瀏覽器實際操作畫面截圖驗證，純粹是程式碼審閱，不是畫面層面的驗證。
9. `npm run build` 通過：**已驗證**。

**JS class/顏色字串改動清單**：這輪（含補修）都是功能開發不是外觀改版，沒有「只改 class/顏色字串」這類
項目——全部改動都是邏輯分支、JSX 區塊、SQL 驗證條件，不是純外觀代換。

### 這輪／之前測試產生的訂單（含 order_no，供使用者對照清理 SQL）

- `PKS2026111100001`：階段 1 原始報告測試時建立（customer 姓名欄位因字元編碼問題變成亂碼，見下方風險），
  商品 `TEST LINE FLEX IMAGE STOCK` 用面交下單，`stock_quantity` 已手動復原成原值 2，訂單本身還留著。
  清理 SQL：`supabase/manual-fixes/202611110002_cleanup_test_order_PKS2026111100001.sql`。
- 補修 A/B 這輪**沒有再建立新的測試訂單**（4、5、6 三條驗收項目都在 API 路由層被擋下，請求沒有碰到
  資料庫，不會產生任何訂單列；3 項沒有重新建單，見上方說明），所以目前只有這一張需要清理。

### 其他這輪發現、沒有解決的風險/疑問（留給使用者決定）

- **現貨訂單這階段無法用任何方式完整測試運費計算**（見上方驗收測試第 1 條）：宅配永久關閉、超商取貨要等
  階段 2、面交補修 A 之後現貨不能選——三種配送方式都會在到達運費計算邏輯之前先被擋下來。這不是 bug，是
  目前已確認規則疊加後的結構性結果，但代表「現貨運費算得對不對」這件事，要等階段 2 開放超商取貨之後才能
  用真正的下單流程驗證，階段 1/1 補修只能驗證到「邏輯對照設定值手動算過一致」這個程度。
- **測試用的 `customer_name` 欄位發現資料損壞**：階段 1 原始報告建立 `PKS2026111100001` 時，透過 Bash
  heredoc 送出的中文字「TEST使用者」實際寫進資料庫的是亂碼（含 U+FFFD 替代字元），不是乾淨的中文字串。
  這不是這支應用程式的 bug（既有的 `/api/orders` 本身用 UTF-8 處理請求 body 沒有問題），單純是這輪用
  curl 搭配 bash heredoc 送中文測試資料時的編碼疏失，之後如果還要用 curl/bash 送中文測試資料，建議改用
  檔案（`curl -d @payload.json`，檔案本身存成 UTF-8）取代直接內嵌在命令列字串裡，避免同樣的編碼問題再發生。
  清理 SQL 的安全鎖因此改用 `customer_name LIKE 'TEST%'` + phone + email 三個條件鎖定，不是比對這個已經
  不準的中文字串本身。
- `supabase/manual-fixes/` 目錄本身原本是 untracked（其他既存的 00~04/`v2_*` 系列 SQL 檔案維持 untracked
  沒有被這輪動到），這輪新增並 `git add` 了兩個檔案（見上方檔名），其餘既存檔案（含上面提到跟這輪無關的
  `202611110002_security_definer_grants_draft.sql`）沒有被加進任何 commit。

**commit**：
- 後台子模組：`3c1814d` → `03cb271`（已 push 到 `backend-staging`，新增運費設定頁；補修 A/B/C/D 完全沒有
  改動後台，子模組這輪沒有再動）。
- 主專案（依時間序）：
  `de68466`（子模組指標）、`e7486d7`（結帳頁/API/新 lib 檔案）、`7fe6451`（階段 1 原始 SQL 檔案）、
  `e3b826f`（AI_HANDOFF.md，階段 1 原始報告）、
  `52e52b6`（補修 A+B：面交翻轉 + 混合購物車擋下，前端 + API）、
  `17f111b`（補修 C：SQL 檔案加入 A/B 的伺服器端驗證，尚未套用）、
  `dd7cf43`（新增清理 `PKS2026111100001` 的 SQL，尚未套用）、
  加上這份 `AI_HANDOFF.md` 更新本身的 commit。

**Staging 網址**：`https://pinkkkuin-staging.vercel.app`，`/`、`/checkout`、`/backend` 皆 200；`/checkout`
頁面已確認不再出現「宅配」文字；已用真實 curl 請求驗證 home_delivery/面交+現貨/現貨+預購混合 三種情況都
在 `/api/orders` 被正確擋下。

依使用者指示，階段 1（含這次補修）做完就停在這裡，等使用者套用上面兩支 SQL 並驗收之後才會開始階段 2。

### 階段 2：7-11 選店（綠界電子地圖）+ 開放超商取貨給現貨訂單（this round）

範圍：只做「電子地圖」選店 API（純選門市，不建立物流訂單、不產生物流單號——
那是階段 4 的事），讓現貨訂單終於可以選 7-11 超商取貨並建單成功；現貨結帳頁
依使用者這輪的規格整個改版（取貨方式/付款方式/購物須知）。

- **新增** `src/lib/ecpay/logistics-config.ts`：讀
  `ECPAY_LOGISTICS_MERCHANT_ID`/`HASH_KEY`/`HASH_IV`/`ENV` 四個環境變數名稱
  （只讀名稱，值由使用者在 Vercel 自己設定，agent 沒有也不會設值）。電子
  地圖 API 本身請求/回應都沒有 CheckMacValue 欄位，`HASH_KEY`/`HASH_IV`
  這階段讀出來但沒有用到，保留給階段 4「建立物流訂單」用。
- **新增** `src/lib/checkout-convenience-store.ts`：7-11 選店結果用簽章
  httpOnly cookie 保存（HMAC-SHA256，跟 `backend-auth.ts` 的
  `BACKEND_SESSION_COOKIE` 同一套模式），不是開暫存表——理由：電子地圖本來
  就是「使用者的瀏覽器」被導去 ECPay 選店、再導回我們網站，整個流程天生
  就要靠瀏覽器 cookie 搭橋，開表也省不掉這個 cookie；且不用額外清理過期
  暫存列，cookie 的 `Max-Age` 到就自動失效。`cartHash`（現貨商品
  id+數量排序後的 sha256）用來偵測「購物車換過了」，換購物車/登出/逾時
  三種情況都會讓選店結果失效（分別靠：cartHash 比對不符、
  `/api/auth/logout` 主動清 cookie、cookie 本身的 `Max-Age`）。
  **檔頭詳細寫了一個風險**：綠界電子地圖的 `ServerReplyURL` 回傳完全沒有
  `CheckMacValue` 或任何官方簽章可以驗證「這真的是 ECPay 送回來的」，能做
  的驗證只有比對我們自己發的一次性 nonce（`ExtraData` 原樣回傳）+
  `LogisticsSubType` 是 `UNIMARTC2C` + `CVSStoreID` 有值，不是密碼學等級
  的來源驗證——這點需要使用者知道並決定要不要接受。
- **新增** `src/app/api/checkout/convenience-store/{start,callback,selection}/route.ts`：
  `start`（使用者按「選擇門市」時打，回一個自動送出表單導去 ECPay 電子
  地圖的 HTML 頁，同時設 pending cookie）、`callback`（電子地圖的
  `ServerReplyURL`，驗證上面那幾項後把門市存進簽章 cookie，302 導回
  `/checkout`）、`selection`（GET 給結帳頁顯示目前選了哪個門市，帶
  `cartHash` 比對購物車有沒有換過；DELETE 給「更換門市」按鈕用）。
- **`src/app/api/orders/route.ts`**：移除「超商取貨尚未開放」的擋下；新增
  `resolveConvenienceStore()`——完全只看伺服器端那個簽章 cookie 取得門市
  資料，**完全不採用前端送來的任何門市欄位**（前端 UI 本身也沒有門市輸入
  欄位，不會送這些資料），cookie 不存在/過期/`cartHash` 不符都會擋下並要求
  重選；`validateMeetupItems()` 擴充成 `validateItemComposition()`，新增
  convenience_store+預購的對稱擋下（跟補修 A 的「面交+現貨」同一套邏輯，
  一支函式一次查完商品類型）；新增付款方式（現貨訂單必須是 `credit_card`
  或 `atm`）、購物須知勾選（現貨訂單必須 `shoppingNoticeAgreed=true`）、
  收件人姓名/手機綠界規則三項伺服器端驗證。
- **`src/app/api/auth/logout/route.ts`**：登出同時清掉 pending／selected
  兩個選店 cookie，避免共用裝置下一個人接著用到舊門市。
- **`src/components/checkout-client.tsx`**：依購物車種類分兩條完全獨立的
  路徑——現貨購物車走新改版（聯絡資料→收件資料→取貨方式→付款方式→備註→
  購物須知，欄位順序照使用者規格）；取貨方式區塊顯示「尚未選擇/已選擇」
  門市＋選店/更換門市按鈕；付款方式是信用卡/ATM 兩個選項卡＋對應說明文字
  （這階段兩者都只先建待付款訂單，不會真的跳去付款，使用者已確認是預期
  行為）；購物須知必勾選才能送出；頁面最上方加了「此訂單無法成立」提示的
  UI 佔位（`blockedMessage`，這階段永遠是空字串，不會觸發，純粹是規格要求
  先留位置）。**預購購物車完全沒有改動**，維持階段 1 補修 A/B 之後的原樣
  （只有面交，配送方式/付款方式區塊的 JSX 逐行比對過跟改版前一致）。
- **`src/lib/checkout.ts`**：新增 `validateEcpayReceiverName`/
  `validateEcpayReceiverPhone`（綠界 C2C 物流收件人姓名/手機規則，姓名
  4~10 字元、中文 2~5/英文 4~10、不可含數字/空白/特殊符號，手機 09 開頭
  10 碼——跟原本 `isTaiwanMobile` 規則剛好一樣）、`computeStockCartHashClient`
  （瀏覽器端用 Web Crypto 算現貨購物車 hash，演算法跟伺服器端
  `computeStockCartHash` 完全一致）、`PaymentMethod` 新增
  `credit_card`/`atm`、`CheckoutForm` 新增 `shoppingNoticeAgreed`。
- **`src/app/(site)/order-success/page.tsx`**：新增運費與取貨門市顯示
  （`storeName`/`storeId`/`storeAddress` 由結帳頁送出成功後透過網址參數
  帶過去，不是重新查資料庫）；付款狀態文字一律顯示實際狀態（`pending`→
  「待付款」），沒有任何地方會顯示「已付款」除非 `paymentStatus` 真的是
  `paid`（這階段建立的訂單一律是 `pending`，不會誤導使用者）。

**SQL 檔案現況（⚠️ 還沒套用到 Staging Supabase，需要使用者手動貼）**：
`supabase/manual-fixes/202611110001_storefront_shipping_fee_and_remove_home_delivery.sql`
這支檔案是**累積版**——階段1、階段1補修A/B、這次階段2的改動全部疊在同一支
檔案裡，不是三份要分開貼的檔案。不管之前有沒有貼過舊版，現在只需要把這支
檔案的「完整內容」整段貼到 Staging 的 SQL Editor 執行一次（`create or
replace function` 會整個覆蓋掉舊版本），就會是涵蓋全部規則的最新狀態。
這次新增的部分：移除「超商取貨尚未開放」的整段拒絕；新增
convenience_store+預購的對稱擋下；grants 補上 `service_role` 可執行
（`anon`/`authenticated` 可執行、`public` 不可執行維持不變——這跟另一條
並行工作 `202611110003_lock_down_function_grants.sql` 訂的最終狀態是同一個
結果，兩支檔案不管哪個先貼、貼幾次都不會互相打架，收斂到的 grants 一樣）。

**環境變數（只列名稱，不涉及值，需要使用者自己在 Vercel 設定）**：
`ECPAY_LOGISTICS_MERCHANT_ID`、`ECPAY_LOGISTICS_HASH_KEY`、
`ECPAY_LOGISTICS_HASH_IV`、`ECPAY_LOGISTICS_ENV`（Staging 填 `staging`）。
目前 Staging 還沒設定這幾個變數，`/api/checkout/convenience-store/start`
會回「超商選店功能尚未設定完成」（已驗證這個優雅降級行為正常，不會讓
結帳頁整頁掛掉）。設定後，根據官方文件「測試環境(stage)為固定門市，不會
跳出電子地圖」，流程會自動回傳一個固定的測試門市，不需要真的有人去點
地圖畫面，Staging 上就能測完整個選店到建單的流程。

**物流金鑰是否與金流共用**：查無明確、現行的官方文件直接說兩者一定共用
或一定分開；舊的第三方資料（約7年前）顯示測試環境的範例特店用同一組
HashKey/HashIV 服務信用卡/ATM/物流，但那不是官方文件、也是舊資料。另一個
並行進行的 ECPay 研究任務（`docs/ecpay-integration-notes.md`，純文件調查，
沒有碰程式碼）針對同一個問題獨立得出一致的結論：「文件未明確，需向綠界
客服確認」。這點會影響階段3/4要不要讓 `ECPAY_LOGISTICS_*` 跟階段3的
`ECPAY_*`（金流）環境變數合併，目前先假設兩者可能不同、各自一組，上線前
請使用者跟綠界客服或商家後台核對一次。

**綠界C2C物流收件人姓名/手機驗證規則（查到的具體內容）**：姓名規則來自
綠界「建立物流訂單」/「開啟物流選擇頁」API 文件：4~10 字元，純英文(半形)
需 4~10 個字、含中文/全形字元需 2~5 個字，不可包含數字、特殊符號或空白。
手機規則：只允許數字、10 碼、必須以 09 開頭（跟原本結帳頁就有的手機格式
規則一樣，沒有變嚴）。**查不到的部分，明確列出需要使用者確認**：(1)
「4~10字」是以字元數還是 byte 數計算，官方文件沒有寫清楚；(2) 完整的禁用
特殊符號清單，官方文件部分版本只用圖片列出、沒有文字版可引用，目前
`validateEcpayReceiverName` 用的是常見半形符號的保守猜測（`ECPAY_NAME_
FORBIDDEN_SYMBOLS` 這個正規表示式），不是對照官方完整清單；(3) 另一個並行
的 ECPay 研究任務還額外發現「`ReceiverName` 請求欄位標示 String(10)，但
同一頁的回應欄位卻標示 String(60)」這個文件內部長度不一致的地方，這點
也需要使用者之後確認。

**選店結果保存機制：為什麼選簽章 cookie 不是伺服器端暫存表**：見上面
`checkout-convenience-store.ts` 那一條的說明——核心理由是電子地圖流程本來
就需要瀏覽器 cookie 搭橋（ECPay 選完店是導回使用者瀏覽器、不是伺服器對
伺服器呼叫我們），開一張暫存表並不會省掉這個 cookie，只是多一個要清理
過期列的地方；用跟後台 session 同一套簽章 cookie 機制風險可控、不是新發明
的做法。

**付款完成後出貨天數：原本選的是「先用佔位文字」，使用者這輪驗收時改成
不寫天數**：購物須知原本寫固定文字「付款完成後約 3 個工作天內出貨」，
後來使用者要求改掉，現在是「付款完成後，我們會盡快安排出貨。」，不承諾
具體天數（見下方「文字修正」小節）。沒有做成後台可設定。理由：這輪範圍
已經很大（結帳頁整個改版+選店流程+伺服器驗證+SQL），後台可設定需要再
新增一個類似「運費設定」的設定頁與讀寫路由，會讓這輪範圍再擴大一截；
之後如果使用者想要後台可設定，可以沿用運費設定頁已經建立的
`schedule_settings` type-as-key 模式直接加一個新 type，不需要另外設計
資料儲存方式。

**待付款訂單佔用庫存的清理方式**：這階段建立的現貨訂單狀態固定是
`pending`（付款待處理），`payment_method` 欄位記錄 `credit_card`/`atm`；
`create_storefront_order` 建單時就會扣減對應的 `stock_quantity`/
`preorder_quota`（沿用既有「下單即扣庫存」的行為，逾期釋放是階段3才做的
邏輯，這階段還沒有任何自動釋放機制）。如果 Staging 測試後想清掉某筆
待付款訂單並歸還庫存，目前沒有現成的「取消訂單歸還庫存」API，需要手動：
(1) 用 Supabase Dashboard 把該筆 `orders.status`/`payment_status` 改成
`cancelled`/`failed`（如果需要用狀態值標記，不影響庫存本身）；(2) 另外
手動把對應 `products`/`product_variants` 的 `stock_quantity` 加回扣掉的
數量（SQL 範例：
`update products set stock_quantity = stock_quantity + N where id = '...'`，
`N` 是該筆訂單扣掉的數量）；(3) 視情況刪除 `order_items`/`orders` 這兩筆
（照這輪沿用的做法，刪除前用 `order_no`/`customer_name`/`phone`/`email`
四個條件一起鎖定，避免刪錯）。目前 `orders`/`order_items` 沒有授予
`service_role` DELETE 權限（跟階段1報告記錄過的限制一樣），需要用
Supabase Dashboard 的 table editor 手動刪，或等並行的權限收斂工作補上
刪除授權。

**驗收測試對照（Staging，用 TEST 資料；沒辦法驗證的項目明確標註，不是
假裝測過）**：
1. ~~運費 60/門檻1000 數字判斷（999→60、1000→0）~~ **這階段仍無法用真正
   持久化的訂單驗證**：雖然 convenience_store 已經開放，但 Staging 還沒
   設定 `ECPAY_LOGISTICS_MERCHANT_ID`，`/api/checkout/convenience-store/
   start` 會直接回 503，走不完整個選店流程，所以還是拿不到一個真正通過
   `resolveConvenienceStore()` 的訂單。等使用者設定好這四個環境變數
   （Staging 填測試環境的值）並套用 SQL 之後，才能真正測到這一條。
2. ~~關閉免運開關：任何金額都收 60~~ 同上，原因一樣。
3. 已驗證：`/api/checkout/convenience-store/selection`（沒有 cookie 時
   回 `{store:null}`）、`/api/checkout/convenience-store/start`
   （環境變數沒設定時優雅降級回 503，不會讓結帳頁掛掉）。
4. 已驗證：竄改測試——convenience_store 訂單在沒有選店 cookie 時，不管
   前端送了什麼，一律被 `resolveConvenienceStore()` 擋下回「請重新選擇
   7-11 門市。」；前端本身也完全沒有門市輸入欄位可以竄改。
5. 已驗證：現貨+面交（回「現貨商品不提供面交。」）、現貨+預購混合
   （回「現貨與預購請分開結帳。」）、宅配（回「宅配目前暫不提供，請選擇
   其他配送方式。」）三條舊規則都還擋著，用真實商品 id 重新測過一次，
   沒有因為這輪的改動被破壞；另外新增驗證：convenience_store+預購
   （回「預購商品不提供 7-11 超商取貨。」）、convenience_store 缺付款
   方式（回「請選擇付款方式。」）、convenience_store 未勾購物須知
   （回「請先閱讀並勾選同意購物須知。」），全部用真實商品 id 測過，
   過程沒有產生任何新訂單（都在送進資料庫前被擋下）。
6. 預購購物車的結帳流程：**沒有重新建一筆新訂單去測**（避免再產生不必要
   的 TEST 資料），改用程式碼比對確認 JSX 逐行跟改版前一致，邏輯本身
   延續階段1補修已經驗證過的行為。
7. 未勾選購物須知不能送出：**已驗證**（見上方第5點，伺服器端也擋，不是
   只有前端 UI 擋）。
8. 手機版面：**沒有瀏覽器，純 CSS 推導**。新增的區塊（取貨方式卡片、
   付款方式卡片、購物須知區塊）都用跟既有區塊一樣的
   `grid gap-3 sm:grid-cols-2`／`space-y-*` 響應式寫法，沒有新增任何
   固定寬度；門市資訊文字較長時用 `break-words`/一般文字排版（沒有特別
   截斷），理論上不會爆版，但沒有實機截圖確認。
9. `npm run build` 通過：**已驗證**（全部改動完成後重新跑過，乾淨通過）。

**這輪沒有產生任何新的持久化 TEST 訂單**（所有測試請求都在
`validatePayload`/`validateItemComposition`/`resolveConvenienceStore` 任一
關卡被擋下，沒有一筆走到 `supabase.rpc('create_storefront_order', ...)`），
所以沒有新的 order_no 需要清理；階段1報告記錄的 `PKS2026111100001` 清理SQL
仍然有效、還沒被使用者套用。

**commit**（主專案；這輪完全沒有碰 `.backend-product-publish` 子模組）：
`a603a7f`（7-11選店伺服器端基礎設施：logistics-config/checkout-
convenience-store/三支API路由/orders路由改動/logout）、`39c4d77`
（現貨結帳頁改版）、`06a3d3e`（SQL累積版新增階段2改動）。

**Staging 網址**：`https://pinkkkuin-staging.vercel.app`（對應
`pinkkkuin-shop-pflbimwfd-lilys-projects-2a8e834c.vercel.app`），`/`、
`/checkout`、`/cart` 皆 200。

依使用者指示，階段 2 做完就停在這裡，等使用者設定 ECPay 物流環境變數、
套用累積版 SQL 並驗收之後才會開始階段 3。

### 文字修正：購物須知出貨天數改成不寫天數（this round）

使用者驗收階段 2 後要求：購物須知裡「付款完成後約 3 個工作天內出貨。」
改成不承諾具體天數的「付款完成後，我們會盡快安排出貨。」。全專案搜尋
「3 個工作天」「3個工作天」「個工作天內出貨」這三個字串，只有
`src/components/checkout-client.tsx` 一處命中並改掉。其餘搜到的「個
工作天」字眼（`src/lib/products.ts`/`src/lib/site.ts` 的「預購商品約
15 到 30 個工作天寄回」、`.backend-product-publish/lily-backend.html`
的示範現貨商品「1-2 個工作天出貨」、`docs/ecpay-integration-notes.md`
的「撥款…第幾個工作天」）都不符合使用者指定的三個字串、語意也是別的
事情（預購從日本寄回的實際天數、後台示範資料、綠界撥款週期），刻意
沒有動，只在回報裡列出讓使用者確認範圍有沒有抓對。

## Supabase 函式權限盤點 + `delete_community_order` 補建（有保護版）（2026-11-11，已部署 Staging，待使用者套用 SQL 並驗收）

唯讀盤點發現 Production Security Advisor 標出的 35 個 `public` schema `SECURITY
DEFINER` 函式其實都能被 `anon`/`authenticated` 直接呼叫——Supabase 建函式時除
了 `public` 以外，預設**另外**把 EXECUTE 授權給這兩個角色，不是 `public` 的子
集，過去 migration 裡只寫 `revoke ... from public` 完全沒收到。使用者已在
Production 用唯讀查詢證實這份 35 個函式清單。

- **收斂 SQL（可執行，尚未在任何環境套用）**：
  `supabase/manual-fixes/202611110003_lock_down_function_grants.sql`——32 個
  函式收到只留 `service_role`，2 個（`add_to_preorder_list`/
  `create_preorder_registration`，函式內已用 `auth.uid()` 自我限制範圍）收到
  `authenticated`+`service_role`，1 個（`create_storefront_order`，客人結帳不
  一定登入）刻意保留 `anon`+`authenticated`。檔案本身帶環境檢查、修正前/後
  驗證查詢、整段註解的還原區塊。內部呼叫鏈（`create_storefront_order`/
  `create_preorder_registration` 內部呼叫 `next_storefront_order_no`；
  `submit_livestream_order` 內部呼叫 `increment_livestream_product_number`）
  不受影響——SECURITY DEFINER 函式內部呼叫時 `current_user` 是函式擁有者本
  人，擁有者對自己的函式永遠隱含有 EXECUTE 權限。
- **新規則**：`AGENTS.md` Development Workflow 補了第 12 條——今後任何新
  `public` schema 函式，建立時就要 `revoke ... from public, anon,
  authenticated`，不能只 revoke from public；Important Current Risks 也補了
  一條記錄這次的發現，指向上面那支 SQL 檔案。
- **`delete_community_order(uuid)` 補建**：盤點時發現
  `src/app/api/backend/community/orders/route.ts` 會呼叫這支函式，但整個
  repo 找不到定義——後來確認 Staging 有一支**沒有任何保護**的舊版（直接刪，
  不檢查任何歷史紀錄）、Production 完全沒有。使用者看過孤兒資料風險（見下
  方）後要求改成有保護版本：刪除前先檢查
  `community_remittance_submission_orders`/`community_remittance_submissions`/
  `community_payment_refunds`/`community_shipment_requests`/
  `community_meetup_requests` 這 5 張表有沒有這筆訂單的紀錄，有就
  `raise exception 'order_has_history'`、不刪任何東西；都沒有才真的刪
  （`community_order_items` 明細用明確的 `delete` 清，不是單靠
  `ON DELETE CASCADE`——兩種寫法結果一樣，選明確寫法只是讓函式自己講清楚刪
  了什麼，不依賴讀者另外去查外鍵定義）。
  - SQL（可執行，尚未套用）：
    `supabase/manual-fixes/202611110004_create_delete_community_order.sql`。
  - API 層：`route.ts` 的 `DELETE` 方法新增判斷，RPC 錯誤訊息含
    `order_has_history` 時回 409 +「這筆訂單已有匯款、退款、出貨或面交紀
    錄，不能刪除。」，其他錯誤維持 500。
  - **前端目前沒有任何入口會呼叫這個整筆刪除 API**（找過 `lily-backend.html`
    全部 `method: 'DELETE'` 呼叫點，只有 `deleteCommunityOrderItem`——刪單一
    商品，打的是 `/api/backend/community/order-items/[id]`，不是這支）。這
    代表 409 訊息目前沒有 UI 按鈕會觸發它，是個已知缺口，不是這輪要補的範
    圍。既有的錯誤顯示機制（`showToast(error?.message || '...', 'error')`）
    本身會原樣顯示 API 的 `error` 欄位，如果之後要補刪除整筆訂單的按鈕，不
    需要額外處理顯示邏輯。
  - **⚠️ 另一個既有、刻意沒處理的同款風險**：`delete_community_order_item`
    （`202609220001_community_order_item_safe_delete.sql`，刪除最後一項商品
    時會連帶刪掉整筆 `community_orders`）完全沒有這次加的歷史紀錄保護，前端
    有真的按鈕會呼叫它（`deleteCommunityOrderItem`）。對一筆有匯款/退款/出
    貨/面交歷史的訂單刪到最後一項商品，一樣會留下孤兒資料，而且是現在就能
    被點到的路徑。這次沒有動它，留給使用者決定要不要排進下一輪補同款保護。
  - **清理 SQL**：
    `supabase/manual-fixes/202611110005_cleanup_test_community_order.sql`
    （鎖定 `notebook_name='TEST記事本'` + `nickname='TEST客人'`）。
  - 補充發現：`community_remittance_submission_orders`/
    `community_remittance_submissions`/`community_payment_refunds`/
    `community_shipment_requests`/`community_meetup_requests` 這 5 張「軟關
    聯」表會被寫入的唯一入口（`submit_community_remittance`/
    `submit_community_shipment_request`/`submit_community_meetup_request`
    這三支 RPC）在目前的 `src/` 裡完全找不到任何呼叫點，疑似已經是死功能
    （可能被 `submit_livestream_*` 系列取代）——這代表目前**沒有任何方式能
    透過正常應用程式流程產生「有歷史紀錄」的測試訂單**，這次的保護邏輯因
    此只驗證過程式碼/建置層面，沒有端對端測過「真的被擋下來」這條路徑，見
    下方測試結果。

**測試方式與結果**：
- `npm run build` PASS；確認 Staging 部署後 `/`、`/backend`、
  `/api/backend/community/orders`（GET）皆 200（第一次部署曾經 500——根因
  是忘了額外匯出 `.backend-product-publish` 子模組，`git archive` 不會帶子
  模組內容，`/backend` 路由在執行時直接讀那個檔案，重新匯出子模組後解
  決）。
- 用假的 UUID 直接 `curl -X DELETE` 打 Staging 的 API，確認回
  `404 找不到這筆社群訂單。`，確認程式碼路徑在部署後正常運作。
- **沒有自己在 Staging 建立測試訂單**，兩種情境（有歷史/沒歷史）都還沒有
  被實際跑過：
  - 「沒有歷史，可以刪除」這個情境，可以用後台「社群訂單匯入」功能匯入一
    筆 `notebook_name=TEST記事本`、`nickname=TEST客人`、商品/數量/單價隨意
    填（例如商品=TEST商品、數量=1、單價=100）的資料，匯入後直接對這筆訂單
    呼叫整筆刪除 API（目前沒有按鈕，要用 curl 或之後補的按鈕），預期成功
    （200）。
  - 「有歷史，應該被擋下來」這個情境**目前沒有任何安全、不涉及直接寫資料
    庫的方式可以準備測試資料**（上面提到的 3 支寫入 RPC 已經是死路）。要測
    這條，只能請使用者自己到 Staging SQL Editor 手動在上面 5 張表之一插入
    一筆引用剛剛那個 TEST 訂單 id 的資料，測完用
    `202611110005_cleanup_test_community_order.sql` 清掉訂單本身（手動插的
    那筆歷史資料需要另外清，這支清理 SQL 沒有處理那部分）。這件事這次故意
    沒有自己動手（直接寫表資料跟「執行 SQL」是同一類風險，這輪的規則要我
    不要碰），留給使用者決定要不要做。

**commit**：
- `0b2d331`（AGENTS.md 規則 + `202611110003`）、`4e1e40c`（`202611110004` 初版，
  無保護）、`80843f2`（`202611110004` 改成有保護版 + API 409 處理 +
  `202611110005` 清理 SQL）。
- 這輪沒有改動 `.backend-product-publish` 子模組本身的任何內容；部署時仍
  需要單獨匯出子模組（見上面 500 錯誤那段教訓）。

**Staging 網址**：`https://pinkkkuin-staging.vercel.app`（這份報告部署的版本
對應 `pinkkkuin-shop-mc5m8qnym-lilys-projects-2a8e834c.vercel.app`）。

依使用者指示，SQL 本身沒有被執行過、沒有連線或修改任何資料庫（Staging 也沒
有）；只有程式碼部分（API 的 409 判斷）部署到了 Staging。`202611110003`/
`202611110004` 要先套用到 Staging 並驗證過，才考慮要不要搬到 Production。

## Verification

- Root build: PASS on every round above. Backend inline JavaScript syntax: PASS.
- Deploying from the `community-orders` git worktree (`.tmp-community-desktop`) directly with `vercel deploy` fails/hangs with `Not authorized` — root-caused to the worktree's `.git` metadata, not the code. Workaround: `git archive <commit> | tar -x -C <clean temp dir>`, copy `.vercel/project.json` in, deploy from there.
- Multi-notebook payment, NT$20 discount, top-up/refund, fulfillment locks, cancellation unlock, history, safe deletion, and Excel import logic were not changed this round.
- This round (社群訂單頁分隔線版面/出貨申請表格化/付款審核欄位精簡) touched only `lily-backend.html` — no API route, no migration.
- **會員系統改版 第一段 round** (branch `member-auth-revamp`, commit `ee8e846`): `npx tsc --noEmit`/`npx eslint`/`npm run build` all PASS, new routes (`/member/{orders,profile,account}`, `/api/auth/google/start`, `/api/auth/line/{start,callback}`, `/api/member/password`, `/api/member/google[/start]`, `/api/member/livestream-orders[/[id]]`) all present in the build's route list. Supabase `@supabase/auth-js` 2.65.0 API surface (`signInWithOAuth`/`generateLink`/`verifyOtp`/`linkIdentity`/`unlinkIdentity`/`listUsers`) was verified against the actual installed `.d.ts` + `.js` in `node_modules`, not from memory — three assumptions it corrected: `verifyOtp` needs `type:"magiclink"` not `"email"`; `admin.listUsers` has no email-filter param in this version; `unlinkIdentity` runtime reads `identity_id` not `id`. Verified locally without a real account (dev server + curl/Invoke-WebRequest against the real Staging Supabase project): UI markup present, unauthenticated routes 307/401 correctly, Google start redirects to a real Supabase authorize URL with a correct PKCE challenge, `/auth/callback` handles no-code/provider-error/bad-code without throwing. **Not verified — needs a real Staging account**: same-`user.id` login via all three methods, the Google duplicate-account gate's two branches, LINE sign-in actually minting a usable session, password change, Google/LINE link-unlink-relink, livestream-order ownership (404 on someone else's id) and cancel-eligibility (409 on bought/paid) gating. Not deployed to Staging yet this round — pending the Supabase/LINE/Vercel dashboard setup listed in the feature section above.
- Search/filter UI unification round also touched only `lily-backend.html` — no API route, no migration. Verified via a Node `new Function()` syntax check over every inline `<script>` block plus a full `npm run build`.
- The 3-tweak alignment/divider round (訂單明細 right-align, 出貨申請展開 left-align, LINE 通知紀錄 divider) is a 7-line CSS/inline-style-only diff in `lily-backend.html`, nothing else touched.
- This round's community frontend change (single outer card + "我要匯款" modal) is a single-file diff in `src/components/community-orders-client.tsx`, verified with `npx tsc --noEmit`, `npm run build`, and `npx eslint` (clean — the one pre-existing unused-var warning is unrelated, not introduced by this change). `DesktopCombinedPaymentPanel` (the actual payment-submission logic) was moved to a new location, not edited — its diff is only "used from a different parent," not a body change. No API/data/migration touched.
- LINE 圖片下單 + 社群連線訂單 round: `npx tsc --noEmit`, `npx eslint` (all new/changed TS files, clean), full `npm run build` (all new routes — `/api/line/webhook`, `/api/backend/community/livestream-orders`, `.../[id]`, `.../import` — show up in the route list), and the backend HTML's Node `new Function()` syntax check, all PASS. Not end-to-end tested — needs migrations applied + `ANTHROPIC_API_KEY` set + the webhook URL registered in the LINE console (see dedicated section above); confirmed via `curl -X POST .../api/line/webhook` that the route is live and signature-checking (401 on an unsigned request, not 404), and via `vercel env ls` that `LINE_CHANNEL_SECRET` is already set on Preview but `ANTHROPIC_API_KEY` is not set anywhere yet.
- Community route and shared backend login route load successfully from their aliases after every deploy above.
- Backend-wide mobile header/floating-button overlap round: `npm run build` PASS, inline `<script>` syntax check PASS (3 blocks, all OK). **Not visually verified in a real mobile viewport** — no browser/screenshot tool available in this environment and the admin is login-gated, so this was verified by precise code reading + box-model reasoning only, not a rendered screenshot. Needs a real on-device check (see dedicated section above for the scenarios to check).
- 社群連線訂單加強 + 自助匯款申報 + 手機版導覽收斂 round: `npx tsc --noEmit` clean, `npx eslint` clean on all new/changed TS files, full `npm run build` PASS (new route `/api/backend/community/livestream-bank-info` shows up in the route list), backend HTML inline `<script>` syntax check `ALL OK (3 blocks)`. Redeployed and re-aliased to `pinkkkuin-staging.vercel.app`; `curl -X POST .../api/line/webhook` still returns `401` (route still live/signature-checking) and `/backend` still returns `200`. **Not end-to-end tested** — blocked on the 2 new migrations (plus the 2 already-pending ones) being applied; see "Blocked: migrations not yet applied" and the manual test list above. Not visually verified in a real mobile viewport for the same reason as the round above (no browser tool, admin is login-gated).
- Push-notification removal round (功能四): `npx tsc --noEmit` clean, `npx eslint` clean on the modified route, full `npm run build` PASS, backend HTML inline `<script>` syntax check `ALL OK (3 blocks)`. Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_9qHyYhqNHgwmqusGVy6ssUc9HYK5`, `/backend` returns `200`. **Not end-to-end tested for the same reason as above** (migrations still pending) — the actual "flip 購買狀態 to 已購買 and confirm nothing is sent" check needs a real bound test customer, which needs the migrations applied first.
- Topbar/search-row mobile simplification + 社群連線訂單刪除/編輯/摘要展開 + 自助取消訂單 (功能六) round: `npx tsc --noEmit` clean, `npx eslint` clean on all new/changed TS files, full `npm run build` PASS, backend HTML inline `<script>` syntax check `ALL OK (3 blocks)`. Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_HhVeLGoXk6ZeeBE6JKNUjmcmUGyr`, `/backend` returns `200`. **Not end-to-end tested** — blocked on all 5 pending migrations (including the new delete-grant one) being applied; the DELETE route, the backend delete/edit buttons, and 功能六's cancel flow can't be exercised against a real database yet. Mobile topbar/search-row changes also not visually verified in a real viewport, same limitation as the rounds above (no browser tool, admin login-gated).
- 圖片下單對話流程優化 round (silent upload / auto-generated product names / no "未辨識" wording): `npx tsc --noEmit` clean, `npx eslint` clean, full `npm run build` PASS. Single-file TS diff (`src/lib/line/livestream-orders.ts`) — no backend HTML, no API route, **no new migration** (`product_name` was already a nullable text column; this round just always writes a value into it). Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_HPLGwLwLCavfZByM1QmgB1ZbXxAv`, `/backend` returns `200`. **Not end-to-end tested** — still blocked on the 5 pending migrations; the conversation behaviour changes here can only be confirmed with a real bound test LINE account.
- 社群連線訂單卡片 UI polish round (單價常駐可編輯 / 批次列精簡並排 / 筆數合併 / 工具列圖示化): backend HTML inline `<script>` syntax check `ALL OK (3 blocks)`, full `npm run build` PASS. `lily-backend.html`-only diff — no TS/API/migration touched. Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_G1Qa233dVBQw1eS949ruCq7Swtxh`, `/backend` returns `200`. **Not visually verified in a real mobile viewport** — same limitation as every other mobile-layout round (no browser/screenshot tool in this environment, admin is login-gated); the always-editable 單價 input's actual autosave-then-total-refresh behavior also needs the pending migrations applied plus real data to click through.
- Configurable keywords + vertical quantity-confirmation list round: `npx tsc --noEmit` clean, `npx eslint` clean on all new/changed TS files, full `npm run build` PASS (new route `/api/backend/community/livestream-keywords` shows up in the route list), backend HTML inline `<script>` syntax check `ALL OK (3 blocks)`. **No new migration** — both new features reuse the existing `schedule_settings` table (a new `type` value each), same as 收款帳號設定 before it. Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_EuV3LyyPygBxoTrRznkTD4TamdMF`, `/backend` returns `200`. **Not end-to-end tested** — still blocked on the 5 pending migrations; both the keyword fallback/override behavior and the new vertical Flex bubble layout can only be confirmed with a real bound test LINE account (see updated manual test list items (k)/(l) and the reworded item (c) above).
- 社群連線訂單卡片精修 round (拿掉「未辨識」警示 / 單價不整份刷新): backend HTML inline `<script>` syntax check `ALL OK (3 blocks)`, full `npm run build` PASS. `lily-backend.html`-only diff — no TS/API/migration touched (this feature's routes were unaffected; the in-place price patch still calls the same, already-existing `PATCH` endpoint). Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_6kErQtZEgcGFqmCPmygyuNG1arSt`, `/backend` returns `200`. **Not manually clicked through** — same limitation as every other round on this table (5 pending migrations block having any real rows to test against); the no-reload/in-place-total-update/filtered-row-removal logic was verified by reading the code carefully, not by actually watching it run in a browser (no browser tool in this environment).
- "數量正確" quantity-lock round: `npx tsc --noEmit` clean, `npx eslint` clean on all changed TS files, full `npm run build` PASS, backend HTML inline `<script>` syntax check `ALL OK (3 blocks)`. One new single-column migration (`202609300004`, additive, no grant changes needed since the table's existing `service_role` grants already cover it). Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_CDCtWx5zH3qQmWSw8KdhydL2AMYi`, `/backend` returns `200`. **Not end-to-end tested** — now blocked on 6 pending migrations; confirming the lock actually blocks a quantity update (and that a second round isn't affected by an earlier lock) needs a real bound test LINE account with real rows to click through, see updated manual test list item (m).
- Backend PWA Phase 1 round: `manifest.json` valid JSON, all 3 icon PNGs valid at their exact target sizes, backend HTML inline `<script>` syntax check went `3 → 4` blocks (`ALL OK`) after the new SW-registration script, full `npm run build` PASS. No TS changes, no new migration — pure new static files (`public/backend/`) + a `<head>`-only diff in `lily-backend.html`. Locally confirmed via `npm run start` that the new static routes serve with correct content-types and that the storefront (`/`) has zero reference to the backend manifest; re-confirmed all of `/backend`, `/backend/manifest.json`, `/backend/sw.js`, and the 3 icon URLs return `200` on live Staging (`dpl_8QeStxxAp6BgxExKeG28AqjLba6x`). **Not verified**: the actual install prompt / standalone launch behavior on a real phone (see dedicated section above) — no browser tool in this environment. Also discovered (not fixed, documented instead): the login page (`renderBackendLoginPage` in `route.ts`) doesn't carry these tags, so "add to home screen" is only available post-login, not from the login screen.
- 自助取消訂單新增匯款狀態檢查 round (功能六): `npx tsc --noEmit` clean, `npx eslint` clean, full `npm run build` PASS. Single-file TS diff (`src/lib/line/livestream-orders.ts`) — no backend HTML, no API route, no migration (both columns checked already existed). Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_FreMvqUidTBVbsHtnFdHXGJNvdX6`, `/backend` returns `200`. **Not end-to-end tested** — still blocked on the 6 pending migrations; confirming a `confirming`/`paid` order is actually excluded from the cancel carousel (and rejected with the new wording on a direct postback replay) needs a real bound test LINE account, see updated manual test list item (n) and reworded item (h) above.
- "修改暱稱" trigger + `1件` quantity button + 匯款清單帶圖片 round: `npx tsc --noEmit` clean, `npx eslint` clean on all changed TS files, full `npm run build` PASS, backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`. No new migration — the 6th keyword group reuses the same `schedule_settings` row as the other 5. Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_EmF5tm6YmDZBag2o4FzJYceZKc9Z`, `/backend` returns `200`. **Not end-to-end tested** — still blocked on the 6 pending migrations; the pending-can-now-edit nickname behavior, the `1件` button's distinct color, and the Flex-with-photos remittance list all need a real bound test LINE account to actually see, see updated manual test list items (c)/(e)/(o) above.
- Mobile sidebar default-closed/click-outside/auto-width round: backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`, full `npm run build` PASS. `lily-backend.html`-only diff — no TS/API/migration touched. Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_H6HqoikKNJq93EGeCJmsL3kLFeFU`, `/backend` returns `200`. **Not visually verified in a real mobile viewport** — same limitation as every other mobile-layout round (no browser/screenshot tool in this environment, admin is login-gated); the click-outside-to-close and first-click-opens-correctly behaviors were verified by reading the actual event-handling code and reasoning through the DOM click-bubbling order, not by watching it run in a browser.
- Configurable reply templates (25 messages) + shortened quantity button labels round: `npx tsc --noEmit` clean, `npx eslint` clean on all new/changed TS files, full `npm run build` PASS (new route `/api/backend/community/livestream-reply-templates` shows up in the route list), backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`. **No new migration** — reuses the existing `schedule_settings` table (a new `type` value), same pattern as 收款帳號設定/關鍵字設定 before it. Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_2auWh9LC1WKBvB2jCQwTMPtiSmkm`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (route still live/signature-checking). **Not end-to-end tested** — still blocked on the 6 pending migrations; confirming a customized template's text (with placeholders and custom line breaks) actually shows up correctly, that 恢復預設文案 restores the exact original wording, and that the 5 quantity buttons no longer show truncated `...` labels on a real phone all need a real bound test LINE account, see updated manual test list item (p) and the reworded item (c) above.
- 社群連線訂單「全選」checkbox round: backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`, full `npm run build` PASS. `lily-backend.html`-only diff — no TS/API/migration touched. Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_G2goYmGPgGVPH9FWYn1ZfN9xQSX4`, `/backend` returns `200`. **Not manually clicked through** — same limitation as every other round on this table (6 pending migrations block having any real rows to test against); the select-all/deselect-all, indeterminate-state, filter-scoping, and batch-apply-after-select-all behaviors were verified by reading the code (all three reuse the pre-existing `communitySelectedLivestreamIds` Set and `renderCommunityLivestreamOrders()`/`updateCommunityLivestreamSelectionControls()` call chain, nothing new to those paths), not by watching it run in a browser against real data.
- 買家名字旁顯示下單時間 + 依下單時間排序 round: backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`, full `npm run build` PASS. `lily-backend.html`-only diff — no TS/API/migration touched (this was explicitly requested to stay Staging-only for now, no Production push). Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_4aZeb2XUuya6bcvGVSBpYbFL6wLD`, `/backend` returns `200`. **Not manually clicked through** — same limitation as every other round on this table (6 pending migrations block having any real rows to test against); the sort-toggle/re-render/persist-through-filter behavior was verified by reading the code (sort runs at the top of the one shared `renderCommunityLivestreamOrders()`, so every existing call site to it already re-applies the current sort with no new call sites needed), not by watching it run in a browser against real data.
- 社群名單面板順序對調 round (待處理名單移到上方): backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`, full `npm run build` PASS. `lily-backend.html`-only diff — a pure reorder of the two existing `<section>` blocks, no id/class/JS changed at all, no API/migration touched. Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_G7MAkWTUxXud65f6wj2NLJUuUhum`, `/backend` returns `200`. **Not visually confirmed in a real browser session** (admin is login-gated, no browser tool here) — but unlike the LINE 圖片下單 feature's rounds, 社群名單 reads from the pre-existing, already-working `community_line_bindings` table (not blocked on the 6 pending migrations), so this one just needs an admin to actually open the page and glance at it, no test data setup required. Record the result here once checked.
- 現貨/預購商品管理拿掉處理中遮罩、改樂觀更新 round: backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`, `npx tsc --noEmit` clean, full `npm run build` PASS. `lily-backend.html`-only diff (no TS/API/migration touched this round). Beyond static checks, ran an isolated Node `vm` test harness against the actual extracted function source (not reimplemented logic) for `setProductActive`/`deleteProduct`/`saveProductVariants`/`batchSetProductActive` with mocked `fetch`/`showToast`/render/persist hooks — all 12 success/failure/partial-failure/type (stock+preorder) scenarios passed, confirming the revert-on-failure logic is actually correct, not just read-and-assumed. Grep-confirmed the 4 overlay-wrapped functions (`saveProductToBackend`/`deleteProductFromBackend`/`syncProductsToBackend`/`deleteProductsBatchFromBackend`) have exactly zero other call sites outside product management, so editing them in place (rather than forking a copy) was safe. **Not deployed anywhere yet** — code-complete on branch `product-save-performance`, stacked on top of the still-undeployed performance round, pending user go-ahead to merge+deploy. **Not clicked through in a real browser** — same standing limitation as every other round (no browser tool here); the actual "no overlay flash" and "revert happens at the visually right moment" checks from the user's validation list still need a human to click through Staging once deployed.
- 第四期：預購清單頁面 + 規格圖片顯示 + 移除 `/products` round: `npx tsc --noEmit`/`npx eslint`/`npm run build` 全部乾淨（新路由 `/preorder-list`、`/api/member/preorder-list`、`/api/member/preorder-list/[id]`、`/api/member/preorder-list/submit` 都出現在路由清單；`/products` 不在清單裡，`/products/[id]` 還在）。`ProductVariant.imageUrl` 用 `npx tsx` 直接呼叫真實的 `getStorefrontProducts()`/`getProductDetailById()`（繞過 Next.js，對著真實 Staging 資料庫跑）驗證過一個有兩個規格、各自有專屬圖片（其中一個規格還有兩張圖片、要挑 `is_primary` 那張而不是 `sort_order` 最小的那張）的真實商品——兩個資料層回傳的 `imageUrl` 逐字元相同，且都正確對應資料庫裡的真實 `product_images.variant_id` 記錄；`storefront-preorder.ts` 用同一個 helper、跑過沒有報錯，但 Staging 目前沒有任何預購商品的規格有專屬圖片，沒有真實資料可以端到端驗證這一層（結構上跟另外兩層完全一致，只是没有資料能證明）。現貨購物車的 `variant?.imageUrl || product.images[0]` 是確認過上游資料正確後的單行邏輯，沒有額外重新驗證（cart-provider.tsx 本身是純前端 state，這個環境沒有瀏覽器可以實際點選加入購物車）。**這輪發現一個會擋住 GET /api/member/preorder-list 的權限缺口並寫了修正 migration（`202610190002`，尚未套用，已對 Staging 直接重現過 403 permission denied 的錯誤訊息，不是臆測）**，`PATCH`/`DELETE`/`submit` 三個路由程式碼確認不受這個缺口影響。**預購清單頁面本身（GET 讀取清單那條路徑）、送出登記產生真實訂單、會員中心看真實登記訂單這三項都還沒有、也沒辦法在這個環境端到端驗證**——前兩項需要先套用上面的 migration；第三項額外需要一個真實登入的會員帳號走完整個「加入清單→送出登記」流程（這個環境沒有瀏覽器，也沒有現成的測試會員密碼，查了 Staging 現有的 3 筆 `line_preorder_registration` 訂單，全部是先前測試留下的 `cancelled`/`user_id=null`，不符合「找一筆真實訂單」的條件，沒有造假資料充數）。/products 移除的引用清單重新搜過確認沒有過時，額外修正了使用者提供清單沒涵蓋到的後台子模組 `lily-backend.html` 三處殘留引用。已 commit 到 `official-next`（主 repo）+ `backend-staging`（子模組），**還沒執行任何 `vercel deploy`**。
- 社群訂單按鈕換成預購清單按鈕 round: `npx tsc --noEmit`/`npx eslint`/`npm run build` 全部乾淨，`/community-orders` 路由確認還在建置清單裡（頁面沒刪，只拿掉標頭入口）。Grep 確認 `src/` 裡沒有任何連結指向 `/community-orders`（只剩說明這件事的程式碼註解）、`Users` icon import 跟只給舊按鈕用的 `helpButtonVariant` 常數都清乾淨沒有變成死碼。數量徽章重用既有的 `GET /api/member/preorder-list`（沒有另外做 count API），`useEffect` 依 `[isMemberLoggedIn, pathname]` 重新抓——這支 API 仍受上一輪發現、尚未套用的 `202610190002` migration 影響，套用前徽章會因為 fetch 失敗靜默顯示 0。**沒有在真實瀏覽器裡視覺確認**按鈕的實際顏色/間距效果，也沒有用真實會員帳號測過徽章數字的即時性，都是同一個「這個環境沒有瀏覽器工具」+「migration 待套用」的既有限制。**還沒部署**，這次對話沒有執行任何 `vercel deploy`。
- 標頭預購清單改成淺黃色 + 預購清單/購物車合併成分頁抽屜 + 移除「全部商品」導覽 round: `npx tsc --noEmit` 乾淨，`npx eslint` 對所有新增/改動檔案乾淨（唯一的錯誤是 `cart-provider.tsx` 裡跟這次改動無關的既有程式碼，`git diff` 比對過沒有動到那一行），`npm run build` PASS（`/preorder-list` 從路由清單消失，其餘不變），後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`。導覽預設值移除的安全性用 Node `vm` 直接執行後台 `normalizeSiteNavigation()`/`defaultSiteNavigation()` 本體（純 JS，邏輯跟前台 TS 版逐行對應）驗證過：餵一組混了 `products` 項目的假資料，結果確認 `products` 被濾掉、其餘項目的既存設定（例如 `enabled:false`）正確保留。額外對 Staging 直接查詢確認上一輪發現、當時待套用的 `202610190002_preorder_list_items_service_role_grants.sql` 這次已經套用成功，`service_role` 能正常讀 `preorder_list_items`，GET API 的 service client join 不會再被擋。**沒有在真實瀏覽器裡驗證**：分頁切換視覺效果、兩個標頭按鈕各自預設分頁、抽屜內操作後徽章即時更新、未登入/未綁定提示畫面、送出成功後的畫面——都只用程式碼邏輯/API 回應形狀確認過，沒有人眼看過，也沒有用真實會員帳號走過完整流程。**還沒部署**，這次對話沒有執行任何 `vercel deploy`。
- 抽屜分頁改成資料夾標籤版設計 round（定案配色B：柔和淡黃）: `npx tsc --noEmit` 乾淨，`npx eslint` 乾淨（唯一的錯誤是跟這次改動無關、前幾輪就存在的 `cart-provider.tsx` localStorage effect），`npm run build` PASS。桌機改用直立資料夾標籤（`writing-mode:vertical-rl`）、手機維持橫向分頁列，兩套用 `md:hidden`/`hidden md:flex` 切換。文字顏色統一（`#111`/`#3a4150`/`#565e6d`）跟底部按鈕改外框風格（白底/淺色底+2px彩框+黑字）兩個分頁都套用，不只改預購清單那邊。過程中發現 `cart-provider.tsx` 整檔是 CRLF，造成 Edit 工具多行比對一直失敗，改用 Node 腳本正規化成 LF 後恢復正常編輯，`git diff --stat` 確認只有真正改到的行數被標記，不是整檔被當成改動。**沒有在真實瀏覽器裡驗證**：直立標籤的實際視覺效果（寬度差異/邊框接縫是否無縫）、柔和淡黃配色實際呈現、文字對比度、桌機點遮罩關閉抽屜——都只比對了 class/色碼字串跟設計稿 CSS 是否逐項一致，沒有人眼看過實際渲染畫面。**還沒部署**，這次對話沒有執行任何 `vercel deploy`。
- 標頭柔和淡黃 + 手機分頁順序 + 我的訂單拆三分頁 + 訂單明細 bug 修正 round: `npx tsc --noEmit`/`npx eslint`/`npm run build` 全部乾淨。**這輪用真實會員 session 直接對本機 production build 做了 live 驗證**（`admin.generate_link` + `/auth/v1/verify` 拿真實 access/refresh token，透過 `@supabase/ssr` 的 `createServerClient` 產生跟 app 本身同一套格式的 session cookie，對 `npm run build && npm run start` 起來的正式 server 直接打 API/頁面）：確認並修正了 `isUuid()` 正規表達式缺一個 dash 的 bug（3 個檔案都有，一起修），修正前後對照——訂單明細 API 從 404「找不到訂單」變成 200 正確帶出明細（3 筆真實訂單都測過）、`/products/<uuid>`（沒有 legacy_id 的商品）從找不到商品變成正確顯示商品名稱；`/member/orders` 的三分頁改版確認預設顯示現貨分頁、徽章正確套用該分頁底色。測試用的 session cookie 跟背景 server 用完都清乾淨，沒有殘留 scratch 檔案。**沒有在真實瀏覽器裡視覺確認**三個分頁切換、柔和綠配色、標頭按鈕柔和淡黃的實際畫面效果——只驗證了 class 字串跟 API 回應是否正確，沒有人眼看過渲染結果。**還沒部署**，這次對話沒有執行任何 `vercel deploy`。
- 標頭文字顏色統一 + 抽屜改版（去卡片化/標籤拉長/底部資訊/數量即時更新）round: `npx tsc --noEmit`/`npx eslint`/`npm run build` 全部乾淨（唯一的錯誤/警告跟這次改動無關，前幾輪就存在）。對本機 production build 直接 curl 首頁原始 HTML 確認 `h-[150px]` 出現在兩個資料夾標籤、舊卡片 class 完全消失、標頭按鈕文字 class 確認是 `text-penguin-gray`。全站文字顏色掃描結果（偏離 `text-penguin-gray` 但不在使用者指定例外清單裡的地方）已經在對話中列給使用者，這次沒有動任何一處，只有清單。**沒有在真實瀏覽器裡視覺確認**：150px 標籤實際置中留白效果、去卡片化分隔線視覺、紅底徽章疊在標籤左上角的實際位置、預購清單分頁的去卡片化（這個分頁不是 mount 時的預設分頁，curl 抓不到它的渲染 DOM，只能確認程式碼跟購物車分頁對稱）。**還沒部署**，這次對話沒有執行任何 `vercel deploy`。
- 標頭「註冊」按鈕文字顏色 round: `npx tsc --noEmit` 乾淨，`npx eslint` 乾淨（唯一警告是跟這次改動無關、前幾輪就存在的 `<img>` 效能建議），`npm run build` PASS。一行文字顏色改動（`text-penguin-pink-dark` → `text-penguin-gray`），邊框/底色/hover 都沒動；確認過手機導覽清單本來就過濾掉 `/login`/`/signup`，沒有對應的手機版按鈕需要一併處理。**沒有在真實瀏覽器裡視覺確認**實際顏色效果（這個環境沒有瀏覽器工具）。**還沒部署**，這次對話沒有執行任何 `vercel deploy`。
- 我的訂單切換分頁沒更新 bug 修正 round: `npx tsc --noEmit`/`npx eslint`/`npm run build` 全部乾淨（這次連警告都沒有）。用臨時安裝的 `jsdom`（裝卸都用 `--no-save`，確認 `package.json`/`package-lock.json` 完全沒變）+ `react-dom/client` 直接 render 真實的 `member-orders-tabs.tsx`、模擬點擊分頁/訂單列，9 項斷言全過，且做過負對照（拿掉 `key` 重跑一次，確認真的會在「切到預購分頁」那步照使用者描述的現象失敗，證明測試有效）。**沒有在真實瀏覽器裡驗證**實際視覺呈現（分頁切換過場、點擊回饋），但核心的「分頁切換後資料/互動邏輯是否正確」已經有 jsdom 實測證據，不是只憑程式碼推理。**還沒部署**，這次對話沒有執行任何 `vercel deploy`。
- 網站流暢度優化 第一階段 round: `npx tsc --noEmit`/`npx eslint`/`npm run build` 全部乾淨。這輪做了大量真實測量，不是只憑推理——詳見上方專屬章節：(1) 用 `scratch/ttfb-bench.mjs`（沒 commit）量過改動前基準；(2) 函式區域 hnd1/sin1/icn1 各部署一次 preview 實測；(3) 本機 production build 加 log 探針，證實同一個請求內 `auth.getUser()`/`appearance`/`brand` 設定查詢原本重複 3-4 次、改完都收斂成 1 次；(4) 本機實測存檔後 `revalidateTag` 立即生效（不用等 45 秒自然過期）；(5) 用臨時安裝、裝卸都 `--no-save` 的 `jsdom` + `react-dom/client` 驗證 `PreorderListProvider` 四種情境（未登入/未綁定零請求、有資格正常請求、`refresh()` 流程不受影響）；(6) 部署到真實 `pinkkkuin-staging.vercel.app` 後用真實會員 session cookie 跟後台密碼實測登入/登出/會員頁面/預購門禁/後台存檔，全部正常；(7) 部署後重新用基準腳本量過 TTFB 前後對照。`vercel.json` 的 region 變更沒有套用（測試用的三個 preview 部署完就讓它們留著，沒有特別清除），由使用者決定。**沒有在真實瀏覽器裡視覺確認**的部分：Vercel Data Cache 跨 function invocation 持久化這件事本身是建立在平台自己的保證上，沒有另外在 Vercel 環境重現「同一份快取真的被多個獨立 invocation 共用」的直接證據（本機已經證明這個邏輯本身是對的）。**還沒套用 region 變更，也沒有碰 Production**，這次對話的部署全部停在 Staging。
- 套用函式區域 hnd1 round: `npx tsc --noEmit`/`npx eslint`/`npm run build` 全部乾淨。新增根目錄 `vercel.json`（`{"regions":["hnd1"]}`，確認過套用前根目錄沒有這個檔案）。commit 後部署到 `pinkkkuin-staging.vercel.app`，`X-Vercel-Id` 確認首頁/`in_stock`/`preorder`/API 都真的跑在 `hnd1`（格式 `hkg1::hnd1::...`）。用同一支基準腳本連續跑兩次，5 個端點全部進入 0.5 秒以內（詳細數字見上方專屬章節的對照表）。功能驗證：登入/登出（真實 session cookie，確認登出正確清 cookie）、會員三個頁面（profile/orders/account 都 200）、預購門禁三種狀態（匿名看到「前往登入」、臨時建立的未綁定測試帳號看到「前往會員中心綁定 LINE」、真實已綁定帳號正常看到商品——測試帳號測完已刪除確認零殘留）、後台存檔立即更新（實際把首頁 description 改成測試標記、確認存檔後下一個請求立刻看到新內容、再復原回原始文字並確認首頁恢復正常）、LINE webhook 簽章驗證（無簽章 POST 回 401，不是 500 或被 region change 影響）全部對真實 Staging 測過，行為正常。**沒有在真實瀏覽器裡視覺確認**實際頁面渲染效果；Vercel 平台內部怎麼把 `hnd1` 的函式跟 edge 的 `hkg1` 連起來是平台自己的基礎設施，沒有另外驗證。**沒有碰 Production**，這次對話的部署全部停在 Staging。
- Free white-box price OCR round (original version): `npx tsc --noEmit` clean, `npx eslint` clean on all new/changed TS files, full `npm run build` PASS. `price-ocr.ts`'s own algorithm was verified **synthetically**, not against the 4 real reference photos this feature was requested against (they weren't accessible as files in this environment) — built a throwaway local script that generates fake "product photos" (colored background + a white price-sticker rectangle with black digits, plus a small off-white decoy patch to make sure it doesn't win) and confirmed `recognizePriceFromPhoto` correctly returned `280`/`800`/`830`/`280` for four such images and `null` for one with no white box at all. This synthetic test is what caught the `.greyscale()` bug (see "Deployment notes" above) before it ever reached Staging — without it, the feature would have silently returned `null` for every real photo too. Two dependency-level bugs found and fixed this round, both detailed in "Deployment notes" above: the `.greyscale()`/OCR interaction, and the `sharp` version conflict with Next.js's own bundled copy that crashed the webhook with `500` on Vercel (fixed by pinning `sharp` to `0.34.5`). After the fix, confirmed on Staging via `curl -X POST .../api/line/webhook` returning `401` (not `500`) — the function loads and runs cleanly again. Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_BCHHdqvGxE5RYb5CRq5MTnhcMdyB`.
- Multi-white-box + line-level numeric filtering round (upgrade): `npx tsc --noEmit` clean, `npx eslint` clean, full `npm run build` PASS. Extended the same synthetic-test approach with 3 scenarios built specifically for what this round changed: (1) regression check — the original single-clean-box case (`280`/`800`/`830`/`280`) still passes unchanged; (2) two white rectangles positioned **touching** each other (price `990` below, Chinese description `是一個盤子` above, deliberately merged into one connected white region by flood-fill) — confirmed it now correctly extracts only `990` and excludes the Chinese line, which is the exact failure mode this round was requested to fix; (3) two **separate** white boxes each containing a different clean number — confirmed it correctly returns `null` (genuine ambiguity) rather than picking one. All three passed. Still synthetic, not the real reference photos. Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_7PtUrFTWxT7VMFyr8BHAXkETr8uZ`; confirmed `curl -X POST .../api/line/webhook` still returns `401` (not `500`) — the `sharp` fix from the prior round continues to hold. **Not end-to-end tested against real customer photos** — that needs both the 6 pending migrations applied and a real bound test LINE account sending actual price-tag photos (the reference photos from the original request specifically, still not available in this environment), see updated manual test list item (s) below. Also still unverified: whether `tesseract.js`'s `worker_threads` + WASM core + first-time language-data download from the jsdelivr CDN behaves correctly inside the actual Vercel Lambda sandbox (network egress, `/tmp` write access) — the webhook no longer crashes at module-load time, but the OCR path itself has only run locally on Windows, never inside a real Vercel invocation.
- **Real-photo verification round (finally tested against the actual reference photos)**: `npx tsc --noEmit` clean, `npx eslint` clean, full `npm run build` PASS. Ran `recognizePriceFromPhoto` directly against the 4 real photos (dropped by the user into gitignored `scratch/price-ocr-samples/`) via the local, LINE-independent workflow described in "Local verification without LINE/webhook" above — **before** this round's fixes, all 4 came back `null`; visually inspecting the saved crops found two real bugs (rounded-corner padding bleed producing a stray non-letter symbol next to otherwise-correct digits; one crop tripping Tesseract's default PSM into returning nothing at all), both detailed and fixed in 功能二 above. **After** the fixes: 3 of 4 real photos correctly recognized (`280`, `270`, `280`); the 4th (the two-touching-stickers case, price fused with stray letters on the same OCR line) still safely returns `null` rather than guessing. Re-ran all 3 synthetic regression scenarios from the prior round afterward — all still pass, no regressions from either fix. Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_H2xVS5U3iQn599nJFbBDrPPFyzxa`; confirmed `curl -X POST .../api/line/webhook` still returns `401` (not `500`). **This is the first round of this feature verified against real photos rather than only synthetic test images or migration-blocked LINE end-to-end testing** — manual test list item (s) below can now be considered substantially covered for 3 of its 4 photos; the remaining gap is the touching-stickers case and genuine end-to-end testing through a real bound LINE account (still blocked on the 6 pending migrations).
- **Production incident round (tesseract.js worker-thread crash) — the OCR feature this was about was later removed entirely in `07521c6` (see "LINE 圖片下單 + 社群連線訂單" above); kept here as a historical verification log entry only.** `npx tsc --noEmit` clean, `npx eslint` clean, full `npm run build` PASS throughout every step (including the version that was actively crashing Production — this bug was never reproducible locally, only on a real Vercel deploy). Step 1 (emergency hotfix, call removed entirely): deployed to **Production** (`https://pinkkkuin-shop.vercel.app` → `dpl_8sRYrbgXFj2h5g4UcsoyjoXPgtzj`), confirmed via `curl -X POST .../api/line/webhook` returning `401` instead of `500`. Step 2 (real fix: `serverExternalPackages` + explicit `workerPath`): verified by re-enabling the call, deploying to **Staging only**, and POSTing all 4 real reference photos to a temporary auth-gated diagnostic route against the actual deployed function — got back `280`/`270`/`280`/`null`, exactly matching the prior round's local results, confirmed via `vercel logs` that zero crash/error entries occurred across any of the test calls. Diagnostic route deleted immediately after. **This fix has not been promoted to Production** — Production still intentionally runs the Step 1 hotfix (OCR disabled) until the user explicitly asks for the real fix to be promoted there too.
- 社群連線訂單卡片圖片放大 + 左右分欄 + 點圖預覽 round: backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`, full `npm run build` PASS. `lily-backend.html`-only diff — no TS/API/migration touched, Staging-only (consistent with every other round of this feature). Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_F8SrYo1AVFjmegu6yRb31L5qFGwz`, `/backend` returns `200`. **Not visually confirmed in a real browser session** — same limitation as every other mobile/layout round in this feature (no browser/screenshot tool in this environment, admin is login-gated); the grid-stretch sizing, the checkbox overlay repositioning, and the click-to-preview/close-on-background behavior were verified by reading the actual CSS/DOM structure and reasoning through grid layout + the existing `.modal-overlay.active` mechanism, not by watching it render in a browser. Needs a real on-device/desktop-browser check — see updated manual test list item (t) below.
- 客人回報「價格有誤」+ 後台「價格異常」篩選 round: `npx tsc --noEmit` clean, `npx eslint` clean on all new/changed TS files, full `npm run build` PASS (no new API route — reuses the existing GET/PATCH `.../livestream-orders` endpoints with new fields/params), backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`. **New migration** (`202610010001`, additive columns only, no grant changes needed) — now **7 pending migrations** total, see "Blocked: migrations not yet applied" above. Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_Dq6xJaMAEdXTJrZwKwcYg3vJNrDK`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500` — the tesseract.js fix from the prior round continues to hold). **Not end-to-end tested** — blocked on the pending migration specifically for this feature (the new `awaiting_price_dispute_for_order_id`/`price_disputed_at`/`price_dispute_suggested_price` columns don't exist in the DB yet, so the whole flow would currently fail at the DB call) plus the same long-standing need for a real bound test LINE account; see new manual test list item (u) above.
- 客人自助刪除待確認商品 + 卡片照片正方形/收緊間距修正 round: `npx tsc --noEmit` clean, `npx eslint` clean on all changed TS files, full `npm run build` PASS (no new API route, no new migration — reuses `deleteLivestreamOrder` and the existing "好了"/數量正確 list-building logic as-is), backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`. Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_5n3iDrx44YTsNasHvaGcmxb1Ehmx`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500`). The card CSS fix (square photo, tighter card-main gap) is a `lily-backend.html`-only change — **not visually confirmed in a real browser**, same limitation as every other layout round in this feature (no browser/screenshot tool here, admin login-gated); reasoned through the `aspect-ratio`/`align-self` CSS mechanics rather than watching it render. The self-delete flow is **not end-to-end tested** — blocked on the same 7 pending migrations (this flow doesn't need any *new* columns itself, but the whole feature is unusable until all 7 are applied in order) plus the usual need for a real bound test LINE account; see new manual test list item (v) above.
- 社群連線訂單批次刪除已選項目 round: backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`, full `npm run build` PASS. `lily-backend.html`-only diff — no TS/API/migration touched (reuses the existing single-item `DELETE /api/backend/community/livestream-orders/[id]` endpoint via `Promise.all`, no new batch-delete route). Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_6H6DJGUe17dMyFB5McJg43TP7mKy`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500`). **Not manually clicked through** — same limitation as every other round on this table (7 pending migrations block having any real rows to test against); the confirm-dialog count, the `Promise.all` fan-out to the existing delete endpoint, and the post-delete selection/全選 reset were verified by reading the code (modeled directly on the already-working `applyCommunityLivestreamBatchStatus` function, same clear-selection + reload sequence), not by watching it run in a browser against real data. See new manual test list item (w) above.
- 移除暱稱綁定/審核機制 round (功能一): `npx tsc --noEmit` clean, `npx eslint` clean on all changed TS files, full `npm run build` PASS, backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`. `src/lib/line/livestream-orders.ts`/`livestream-keywords.ts`/`livestream-reply-templates.ts` + `lily-backend.html`（移除「修改暱稱」關鍵字欄位、「綁定／暱稱」文案分組）— no API route changed, no new migration (`community_line_bot_states.awaiting_nickname` 欄位留著不讀寫，`community_line_bindings` 完全沒碰). Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_DhDJ32vJqma5wu48D5pQnTsfow3T`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500`). **Not end-to-end tested** — still blocked on the 7 pending migrations; confirming a brand-new/never-interacted LINE account can send a photo directly (no binding gate) and that its backend 社群暱稱 shows the real LINE display name needs a real bound test LINE account, see rewritten manual test list items (a)/(o)/(p) above. The first `vercel deploy --yes` attempt this round failed with a transient `"Not authorized"` error (not the known git-worktree issue from earlier rounds — this was run from the correct `official-next` checkout with a valid `vercel whoami`); an immediate retry succeeded cleanly, so this looks like a one-off API/auth hiccup rather than a real blocker — noting it here in case it recurs.
- 拿掉客人端數量/價格互動，匯款/取消訂單改成純展示 round (功能二/五/六): `npx tsc --noEmit` clean, `npx eslint` clean on all changed TS files, full `npm run build` PASS, backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`. `src/lib/line/livestream-orders.ts`/`livestream-keywords.ts`/`livestream-reply-templates.ts` + `lily-backend.html`（移除「完成」「數量確認」關鍵字欄位、「數量」「價格有誤回報」「客人自助刪除」文案分組）— no API route changed. **One new migration** (`202610020001`，`community_livestream_remittances.amount` 改成可為 null）— now **8 pending migrations** total, see "Blocked: migrations not yet applied" above. Deployed clean on the first `vercel deploy --yes` attempt this round (previous round's transient auth error did not recur) → `dpl_18ekH2zmdB7CCftyjBLnHRkisMKJ`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500`). **Not end-to-end tested** — still blocked on the 8 pending migrations; confirming the fully-silent photo upload, the 10-minute reminder text, the no-money 匯款 list, and the no-quantity 取消訂單 carousel all need a real bound test LINE account, see the substantially rewritten manual test list items (a)-(r) above. **Flagging an orphaned admin UI piece for a future round, not touched this round**: the backend's existing "價格異常" quick-filter button and red "客人回報：建議 NT$X" banner (`lily-backend.html`, from an earlier round) only ever get populated by `price_disputed_at`, which was exclusively set by the now-deleted customer-facing "價格有誤" reporting flow — going forward this filter/banner can never trigger on new data (it's not broken, just permanently unreachable for anything created after this round). Left as-is since it wasn't explicitly in scope and removing admin UI felt like it deserved an explicit go-ahead rather than being bundled in silently; worth a decision next round on whether to remove it too.
- 移除「價格異常」篩選按鈕與紅色提示 round (功能三): the orphaned admin UI flagged in the round above — user confirmed removing it. `lily-backend.html`-only diff — no TS/API/migration touched (DB columns `price_disputed_at`/`price_dispute_suggested_price` and the `PATCH` route's auto-clear-on-price-edit logic left exactly as-is, per instructions). Removed: the "價格異常" quick-filter button + its CSS, the card's red `.community-livestream-dispute-info` banner + its CSS rule, the `priceDisputedOnly` entry in `communityLivestreamFilters`/its query-string param/its `clearCommunityLivestreamFilters()` reset/its `toggleCommunityLivestreamQuickFilter()` boolean-branch case. Backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`, full `npm run build` PASS. Redeployed and re-aliased to `pinkkkuin-staging.vercel.app` → `dpl_AUn1X92TH4RJ31816zpCrQMucRfo`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500`). **Not visually confirmed in a real browser** — same limitation as every other UI round in this feature (no browser/screenshot tool here, admin login-gated); verified by reading the actual diff (every reference to `priceDisputedOnly`/`priceDisputeSuggestedPrice`/`dispute-info`/「價格異常」grepped down to zero matches in the file) rather than watching the filter bar/card render. Still blocked on the 8 pending migrations for any real click-through.
- 匯款流程全面調整：純圖片清單＋三顆銀行複製按鈕＋固定格式回報 round (功能三/五): `npx tsc --noEmit` clean, `npx eslint` clean on all changed TS files, full `npm run build` PASS (no new route — reuses the existing `GET`/`POST .../livestream-bank-info`, `GET .../livestream-orders` endpoints with changed payload shapes), backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`. **One new migration** (`202610030001`, additive `bank_name` column) — now **9 pending migrations** total, see "Blocked: migrations not yet applied" above. `parseRemittanceReport`'s lenient-parsing logic was unit-tested locally with a throwaway `node -e` script against 7 cases (standard format, shuffled/no-numbering/comma-in-amount, missing colon, empty value, non-numeric amount, 6-digit last-five, spaced-out digits with a `NT$` prefix) — all passed or correctly rejected as designed. Also fixed a real bug found while touching this code: the `GET .../livestream-orders` route's `remittanceAmount` field did `Number(remittance.amount)` unconditionally, which silently turned a `null` amount into `0` (introduced when `amount` became nullable in an earlier round) — the admin card would have shown "NT$0" instead of "—" for every remittance with no recorded amount; fixed to check `!== null` first. Deployed clean on the first `vercel deploy --yes` attempt → `dpl_GYarYRpBDQ6U8vaUkfXGQWfK5Rok`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500`). **Not end-to-end tested** — still blocked on the 9 pending migrations; confirming the enlarged photo-only list, the actual clipboard-copy behavior of the LINE clipboard buttons, and the lenient-parsing flow against a real LINE client's line-break handling all need a real bound test LINE account, see rewritten manual test list item (f) above.
- 新增「傳好了」確認信號 round (功能二): `npx tsc --noEmit` clean, `npx eslint` clean on all changed TS files, full `npm run build` PASS (no new route, no new migration — reuses the existing `schedule_settings`-backed keywords/reply-templates infrastructure with one new group/two new keys). Backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`. Sanity-checked the time-window math locally (`Date.now() - RECENT_PHOTO_WINDOW_MINUTES * 60 * 1000`) — confirmed it produces an ISO timestamp exactly 10 minutes before now. Deployed on the **second** `vercel deploy --yes` attempt this round — the first failed with the same transient `"Not authorized"` error seen once in an earlier round (not the known git-worktree issue; immediate retry succeeded cleanly) → `dpl_HsMNxMuJvXkavF7YLUsjoDakj7Ah`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500`). **Not end-to-end tested** — still blocked on the 9 pending migrations; confirming the actual 10-minute recency check against a real customer's upload timing (not just the math in isolation) needs a real bound test LINE account, see new manual test list item (s) above.
- 統一「傳好了」確認與匯款清單的圖片+商品名稱樣式 round (功能二/五): `npx tsc --noEmit` clean, `npx eslint` clean, full `npm run build` PASS. `src/lib/line/livestream-orders.ts`-only diff — **no backend HTML touched this round** (confirmed via `git status .backend-product-publish` showing a clean submodule, so no submodule commit/pointer-bump/backend-staging push needed this round, unlike every other round in this feature so far), no new route, no new migration. Introduced the shared `buildPhotoNameItemBlock`/`PhotoNameOrderRow` and deleted the now-redundant `buildRemittanceItemBlock`/`UnpaidOrderRow`. Deployed clean on the first `vercel deploy --yes` attempt → `dpl_HaY8XW7qw4NtAYk7GqdPuaZmqD1K`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500`). **Not end-to-end tested** — still blocked on the 9 pending migrations; confirming the actual Flex rendering (image sizing, product-name placement, the no-photo placeholder) in a real LINE client for both the 「傳好了」confirmation and the 「我要匯款」list needs a real bound test LINE account, see updated manual test list items (f)/(s) above.
- 匯款等待格式時優先辨識其他指令＋新增「取消匯款」逃生指令 round (功能五): `npx tsc --noEmit` clean, `npx eslint` clean on all changed TS files, full `npm run build` PASS (no new route, no new migration — reuses the existing `schedule_settings`-backed keywords/reply-templates infrastructure with one new group/one new key), backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`. The dispatch logic was unit-tested locally with a throwaway `node -e` simulation covering 11 scenarios (every known command from both inside and outside the `awaiting_remittance_last5` state, the escape keyword from both states, a well-formed report, and garbage text) — an initial version failed one case (`取消匯款` outside the waiting state incorrectly started a new remittance flow via substring-match overlap with `我要匯款`/`匯款`), found and fixed before shipping, then all 11 passed; see the 功能五 bullets above for the actual bug detail. Deployed clean on the first `vercel deploy --yes` attempt → `dpl_543SdS8r3K2ApWJ5UNNBMzpt7Knk`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500`). **Not end-to-end tested** — still blocked on the 9 pending migrations; confirming the actual escape/priority behavior against a real LINE client (not just the local keyword-matching simulation) needs a real bound test LINE account, see new manual test list item (t) above.
- 共用清單圖片改回舊版 60px 小圖＋橫向排列 round (功能二/五): `npx tsc --noEmit` clean, `npx eslint` clean, full `npm run build` PASS. `src/lib/line/livestream-orders.ts`-only diff — again **no backend HTML touched** (confirmed clean submodule), no new route, no new migration. `buildPhotoNameItemBlock` reverted from the enlarged square-image layout (`layout:"vertical"`, `size:"full"`) back to a horizontal 60px-thumbnail + name layout matching the pre-removal, quantity-button-era `buildOrderItemBlock` sizing; the grey placeholder-box fallback for photo-less orders was also dropped in favor of simply omitting the image (no broken/blank visual risk at this smaller scale). Deployed clean on the first `vercel deploy --yes` attempt → `dpl_AXXUyd3J1JtvekwewA5JoebRV2ad`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500`). **Not end-to-end tested** — still blocked on the 9 pending migrations; confirming the actual thumbnail rendering/alignment in a real LINE client for both the 「傳好了」confirmation and the 「我要匯款」list needs a real bound test LINE account, see updated manual test list items (f)/(s) above.

- 「傳好了」改回純文字確認＋新增「查詢訂單」關鍵字 round (功能二/六): `npx tsc --noEmit` clean, `npx eslint` clean on all changed TS files, full `npm run build` PASS (no new route, no new migration — `cancel` keyword group and `photo_confirm_success` template just got new/changed default values inside existing `schedule_settings`-backed structures). `src/lib/line/livestream-orders.ts`/`livestream-keywords.ts`/`livestream-reply-templates.ts` diff + a cosmetic one-line `lily-backend.html` placeholder update (取消觸發詞 textarea placeholder now mentions 查詢訂單 — purely a UI hint, the actual default keyword list is still served from `DEFAULT_LIVESTREAM_KEYWORDS` server-side, so this wasn't strictly required but kept the admin-facing hint in sync), backend HTML inline `<script>` syntax check `ALL OK (6 blocks)`. `handlePhotoConfirmTrigger` reverted from a full-row `select` + Flex-list reply (added two rounds ago) back to a lightweight `count`-only query, matching the shape it had before that round; `buildPhotoNameItemBlock`/`buildOrderListBubble` were deliberately left untouched — confirmed `handleRemittanceTrigger` is still the sole caller of `buildPhotoNameItemBlock` by grepping for its call sites after the edit. Checked the new `查詢訂單` default keyword for the same substring-overlap risk a prior round got bitten by (`取消匯款` vs `取消`/`匯款`) — manually compared it against every other group's default keywords (`order`/`remittance`/`photo_confirm`/`remittance_cancel`) and found no substring relationship either direction, so no restructuring of `handleTextMessage`'s check order was needed this round, unlike that earlier incident. Submodule commit `a9264c7`, pushed to `backend-staging` and bumped in `official-next` at `1b78922`. Deployed clean on the first `vercel deploy --yes` attempt → `dpl_5iZavn9852DShn7LegXVfC2ehtpp`, re-aliased to `pinkkkuin-staging.vercel.app`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500`). **Not end-to-end tested** — still blocked on the 9 pending migrations; confirming the actual one-line reply (no Flex list) for "傳好了", that "查詢訂單" produces the identical carousel "取消訂單" does, and that "我要匯款"'s list is unaffected, all need a real bound test LINE account, see new manual test list item (u) and the corrected item (s) above.

- 拆分獨立「查詢訂單」功能＋取消訂單排版改直向 round (功能六/七): `npx tsc --noEmit` clean, `npx eslint` clean on all changed TS files, full `npm run build` PASS (no new route, no new migration — new `order_query` keyword group and `order_query_empty`/`order_query_intro` templates just reuse the existing `schedule_settings`-backed generic infrastructure). This round corrects a mistake from the prior round, which had wrongly treated "查詢訂單" as a same-semantics alias of "取消訂單" inside the `cancel` keyword group — now split into a genuinely independent `order_query` group/feature (功能七) with its own query (no status filter at all, vs. `cancel`'s `not_bought`+`unpaid` filter) and its own reply styling (reuses `buildPhotoNameItemBlock`/`buildOrderListBubble` like 匯款, no button — vs. `cancel`'s new `buildCancelItemBlock` three-column row with a button). `handleCancelTrigger` rebuilt from a `{ type: "carousel" }` of `buildCancelBubble` bubbles (photo-on-top, button-below, one swipeable card per item) to a vertical `buildOrderListBubble` stack of `buildCancelItemBlock` rows (photo left / name middle / button right, all in one row) — `buildCancelBubble` deleted, `CancellableOrderRow`'s shape unchanged. Re-ran the local substring-overlap simulation (same class of check that caught the real `remittance_cancel`/`取消匯款` bug two rounds ago) across all 6 groups' current defaults — zero unexpected cross-matches (the only flagged pair was the already-known-and-handled `取消匯款` vs `取消`/`匯款` case); confirmed `查詢訂單` doesn't cross-match `cancel`'s defaults in either direction. Submodule commit `5518805`, pushed to `backend-staging` and bumped in `official-next` at `66fffe8`. Deployed clean on the first `vercel deploy --yes` attempt → `dpl_Gqcgqu6ebLR92WT8YibZhafrZrkP`, re-aliased to `pinkkkuin-staging.vercel.app`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500`). **Not end-to-end tested** — still blocked on the 9 pending migrations; confirming "查詢訂單" actually lists every status (including already-purchased/confirming orders) with no cancel button, and that "取消訂單" actually renders as a 3-column vertical row instead of a Carousel, both need a real bound test LINE account — see corrected manual test list item (u) and new item (v) above.

- 新增後台「匯款紀錄」頁籤 round (功能八): `npx tsc --noEmit` clean, `npx eslint` clean on the two new route files, full `npm run build` PASS (`/api/backend/community/livestream-remittances` and `.../[id]` both show up in the route list), backend HTML inline `<script>` syntax check `ALL OK (6 blocks)`. **One new migration** (`202610040001`, grants `update`/`delete` on `community_livestream_remittances` to `service_role` + adds `reviewed_at`) — now **10 pending migrations** total, see "Blocked: migrations not yet applied" above. No shared lib file added — the two new routes query the table directly, same shape as 功能三's `livestream-orders` list/PATCH/DELETE routes; no changes to `livestream-orders.ts` or the bot conversation logic at all this round (this is a pure backend-admin feature, the LINE-facing remittance flow is completely untouched). Backend HTML diff: new submenu item + section + ~210 lines of new JS/CSS, all under a `CommunityLivestreamRemittance(s)`/`community-remittances-*` naming prefix deliberately chosen to avoid colliding with the pre-existing, unrelated `loadCommunityRemittances()` (the old 記事本/社群訂單 system's own remittance review feature in the 社群訂單 tab) — confirmed via grep that no existing function/class name was reused or shadowed. Submodule commit `8a65e6b`, pushed to `backend-staging` and bumped in `official-next` at `eb982b9`. Deployed clean on the first `vercel deploy --yes` attempt → `dpl_HYayUC6k2vtLJYHL4BTNCm4Q6vTw`, re-aliased to `pinkkkuin-staging.vercel.app`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500`). **Not end-to-end tested** — blocked on the new pending migration specifically (the `reviewed_at` column and the `update`/`delete` grants don't exist in the DB yet, so every PATCH/DELETE on this new tab would currently fail, and GET would fail too since the whole table has never actually been created in any real database — this feature has been blocked on all its migrations since it was first built) plus the same long-standing need to generate at least one real remittance row via a bound test LINE account first; see new manual test list item (w) above.

- 數量改成常駐輸入框免刷新＋新增批次編輯模式＋修正商品編號競態條件 round (功能三/功能二): `npx tsc --noEmit` clean, `npx eslint` clean on the changed TS file, full `npm run build` PASS, backend HTML inline `<script>` syntax check `ALL OK (6 blocks)`. **One new migration** (`202610050001`, adds `community_line_bot_states.next_product_number` + `increment_livestream_product_number()` atomic-counter function, `execute` granted to `service_role`) — now **11 pending migrations** total, see "Blocked: migrations not yet applied" above. `generateFallbackProductName` switched from "count existing rows + 1" (the actual race-condition source — two near-simultaneous `handleImageMessage` calls could read the same count before either insert landed) to calling the new RPC; sanity-checked the RPC's `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` arithmetic with a throwaway `node -e` simulation of the same insert/update/return logic in plain JS (first call for a fresh key returns 1, then increments sequentially per key, independent across keys) — confirmed the off-by-one math before trusting the real SQL; the RPC itself was **not** exercised against a real Postgres instance (no local/staging DB available in this environment) since the migration is still pending, only logically reviewed. Added a non-reverting fallback (timestamp+random suffix, not the old counting method) for if the RPC call fails, which is actually the live code path right now since `202610050001` isn't applied anywhere yet. Backend HTML diff: 數量 promoted to an always-editable summary input mirroring 單價's existing `patchCommunityLivestreamUnitPrice` local-update pattern (new `patchCommunityLivestreamQuantity`), plus a new, deliberately separately-named 批次編輯 (bulk-edit) mode — toggle button, a `Map`-backed per-card staging mechanism (`stageCommunityLivestreamFieldChange`), dirty-border CSS, and a "保存全部修改（已改 N 筆）" button that fans out one `PATCH` per staged row via `Promise.all` (reusing the existing single-item endpoint, no new API). Submodule commit `0c20acd`, pushed to `backend-staging` and bumped in `official-next` at `5dc8223`. Deployed clean on the first `vercel deploy --yes` attempt → `dpl_4dNyCyArQzuZy9NtGUthF8uFUY69`, re-aliased to `pinkkkuin-staging.vercel.app`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500`). **Not end-to-end tested** — blocked on the new pending migration specifically (the RPC doesn't exist in the DB yet, so `generateFallbackProductName` is currently always hitting its timestamp-suffix fallback path, not the clean sequential numbering) plus the same long-standing need for a real bound test LINE account to actually fire concurrent photo uploads and click through the new quantity/bulk-edit UI against real rows; see new manual test list item (x) above.

- 新增「已購買」快速打勾按鈕 + 狀態變更改成免刷新局部更新 round (功能三): `npx tsc --noEmit` clean (no TS file touched, ran anyway per standard practice), full `npm run build` PASS, backend HTML inline `<script>` syntax check `ALL OK (6 blocks)`. `lily-backend.html`-only diff — no API/migration touched, reuses the existing `PATCH /api/backend/community/livestream-orders/[id]` endpoint for both the new checkmark button and the two status `<select>`s. New `patchCommunityLivestreamStatus(id, field, value)` + `applyCommunityLivestreamStatusToCard(id, field, value)` pair handles both `purchaseStatus`/`paymentStatus` with optimistic-update-then-revert-on-failure; manually traced through the failure path by reading the code (no live DB in this environment to actually force a failed PATCH against) — confirmed `previousValue` is captured *before* the optimistic DOM write, so a thrown fetch/response error correctly re-applies the pre-click value rather than some already-mutated one. Submodule commit `6b791fb`, pushed to `backend-staging` and bumped in `official-next` at `716517c`. Deployed clean on the first `vercel deploy --yes` attempt → `dpl_2TntKkZbuJpA71ZEcuVgzX1QUhxr`, re-aliased to `pinkkkuin-staging.vercel.app`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500`). **Not end-to-end clicked through** — same long-standing blocker as every other round on this table (11 pending migrations mean there's no real row to click against in any environment); the optimistic-update/revert-on-failure logic, the pill/select/button three-way sync, and the "batch-edit mode doesn't touch these two fields" exclusion were all verified by reading the code, not by watching it run against real data — see new manual test list item (y) above. **Also caught and fixed a real self-inflicted documentation bug from the prior round**: that round's `patch-handoff7.js` script called `process.exit(1)` partway through (when its migrations-list replacement failed to match) *after* three earlier `replaceOnce` calls had already mutated the in-memory `content` string but *before* the script's single `fs.writeFileSync` at the end — so the baseline section's feature-commit/staging-deployment-id/backend-source-commit updates for that round were silently never written to disk, even though the script printed "OK" for all three and a *separate*, later script successfully patched the migrations list itself. This file's baseline block was therefore stuck one full round behind (still showing `eb982b9`/`dpl_HYayUC6k2vtLJYHL4BTNCm4Q6vTw`/`8a65e6b`) despite that round's actual commits being `5dc8223`/`dpl_4dNyCyArQzuZy9NtGUthF8uFUY69`/`0c20acd`. Caught by noticing the feature-commit line still named the wrong round when starting this one; fixed by backfilling the missing link into this round's "Builds on" chain rather than silently skipping over it. **Lesson for future rounds using the indexOf-splice Node-script technique on this file**: a multi-`replaceOnce` script must either write to disk after *every* successful replacement (not just once at the very end) or the whole script must be re-run from scratch (not partially, by deleting only the already-succeeded calls) after fixing whatever caused the failure — deleting the already-"OK"'d calls and only re-running the remainder, as happened here, looks correct but silently loses any replacement whose write never happened.


- 社群連線訂單卡片重新排版，修正手機版按鈕超框問題 round (功能三): backend HTML inline `<script>` syntax check `ALL OK (6 blocks)`, full `npm run build` PASS. `lily-backend.html`-only diff — no TS/API/migration touched, no behavior changed on any button/input (purely CSS/HTML structure: moved elements, added `flex-wrap`/`min-width:0`, two new small CSS classes). `order.nickname` is no longer rendered on the card at all (the column/search/Excel-export use of it are untouched — this round only stopped *displaying* it); `createdAt` moved from the header into a new `.community-livestream-thumb-time` span under the photo; header now holds only `.community-livestream-customer-name` (LINE display name, `flex:1;min-width:0`) + the 已購買 toggle; 編輯/刪除 relocated into a new `.community-livestream-summary-status-row` (pills left via new `.community-livestream-summary-pills`, buttons right via the pre-existing `.community-livestream-card-actions` class reused in a second location); 數量×單價=總價 is now its own line with nothing else sharing it. Removed the now-fully-unused `.community-livestream-customer`/`-row`/`-time` CSS rules (confirmed via grep they had zero remaining references after the markup change) rather than leaving dead CSS behind. `applyCommunityLivestreamStatusToCard`/`patchCommunityLivestreamStatus` (prior round) needed **no changes** — they look up the pill/select/button by class name, not DOM position, so relocating those elements didn't touch that logic at all; confirmed by re-reading both functions after the markup change rather than assuming. Submodule commit `56514c0`, pushed to `backend-staging` and bumped in `official-next` at `914b4a7`. Deployed clean on the first `vercel deploy --yes` attempt → `dpl_46qe3zNSs1PoXneKLsCm2jzVhHK4`, re-aliased to `pinkkkuin-staging.vercel.app`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500`). **Not visually confirmed in a real mobile viewport** — same limitation as every other layout round in this feature (no browser/screenshot tool in this environment, admin login-gated); the flex-wrap/min-width:0 overflow fix was verified by reading the actual CSS/DOM structure and reasoning through flexbox wrapping behavior at narrow widths, not by rendering it. Needs a real on-device/narrow-browser check — see new manual test list item (z) above.


- 社群連線訂單新增「依客人統計」檢視 + 匯款紀錄頁籤改成「人名→匯款紀錄」雙層結構 round (功能八/九): `npx tsc --noEmit` clean, `npx eslint` clean on all new/changed TS files, full `npm run build` PASS (new route `/api/backend/community/livestream-customer-summary` shows up in the route list), backend HTML inline `<script>` syntax check `ALL OK (6 blocks)`. **No new migration** — `reviewed_at`/`bank_name` already existed from earlier rounds; this round is query/UI reshaping only. Verified the sort/alias logic with throwaway `node -e` simulations before trusting it: (1) `normalizeLivestreamBankName`/`isLivestreamBankNameAnomaly` against "中國信託"→"中信" (not anomaly), "中信"→"中信" (not anomaly), "台新"→"台新" (anomaly, unchanged) — matches spec; (2) the customer sort comparator against 6 synthetic customers (two 中信, one 富邦, one anomaly 台新, two with zero remittances) — came back in the exact order the spec describes (中信 newest-first, then 富邦, then anomaly, then the two zero-remittance customers alphabetically). `GET .../livestream-orders` gained `lineUserId`; `GET .../livestream-remittances` was rewritten from a flat array to the customer-nested `{customers:[...]}` shape the request specified, with `bank` replacing `reviewed` as the filter param; `PATCH .../livestream-remittances/[id]`'s `bankName` validation now enforces the 3 standard names (previously any non-empty string up to 50 chars). New `src/lib/line/livestream-bank-aliases.ts` (alias map + anomaly check, reusing `LIVESTREAM_BANK_ACCOUNT_LABELS` as the single source of truth for the standard-name list so it can't drift from 功能三/五's own bank list) and new `GET /api/backend/community/livestream-customer-summary` (per-customer aggregate totals). Backend HTML: 社群連線訂單's per-order-card markup was refactored into a standalone `buildCommunityLivestreamOrderCardHtml(order, openIds)` function so the new "依客人統計" accordion view and the existing flat list render identical cards from one template — confirmed by re-reading `patchCommunityLivestreamQuantity`/`patchCommunityLivestreamUnitPrice`/`patchCommunityLivestreamStatus`/`stageCommunityLivestreamFieldChange` afterward that none of them needed changes, since they all operate purely by order id with no DOM-position assumptions, as instructed. 匯款紀錄 tab's entire render layer was rewritten for the nested shape (customer block → remittance rows with expand/collapse order details → trailing 未匯款 row); old now-orphaned CSS classes (`.community-remittances-card`/`-grid`/`-field`/`-summary-line`/`-customer`/`-customer-row`/`-customer-time`) were removed rather than left dead, confirmed via grep showing zero remaining references after the rewrite. `vercel deploy --yes` failed once with the same transient `"Not authorized"` error seen in a few earlier rounds (not the known git-worktree issue; `vercel whoami` and working directory were both correct) — immediate retry succeeded cleanly, consistent with every prior occurrence of this. Submodule commit `cc19a62`, pushed to `backend-staging` and bumped in `official-next` at `ec430d7`. Deployed → `dpl_H3Nk7CE8piziXqhXqVucsXzcLrMw`, re-aliased to `pinkkkuin-staging.vercel.app`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500`). **Not end-to-end tested** — still blocked on the 11 pending migrations (this feature has never had a real row in any environment); confirming the actual aggregate math, the accordion/nested-row rendering, the bank alias normalization against a real two-spelling customer, and the dropdown's anomaly-option behavior all need a real bound test LINE account plus real data — see new manual test list items (aa)/(ab) above.


- 修正匯款格式誤判 + 後台手動新增匯款紀錄 + 匯款紀錄匯出 Excel round (功能五/八): `npx tsc --noEmit` clean, `npx eslint` clean on all changed TS files, full `npm run build` PASS (no new route — `POST` added to the existing `livestream-remittances/route.ts` file), backend HTML inline `<script>` syntax check `ALL OK (6 blocks)`. **No new migration.** The `handleTextMessage` fix (parse-before-escape-hatch ordering) was verified with two separate throwaway `node -e` simulations before trusting it: one reproducing the exact bug (a realistic copy-pasted `remittance_summary` prompt with answers filled in, which contains both "完成" and "匯款" substrings — confirmed the **old** ordering would have classified it as `matchesKnownCommand=true` and discarded the report, while the **new** ordering correctly parses and submits it regardless), and one regression-checking the original 5-scenario escape-hatch set from the round that introduced it (plain known-command words still escape correctly, pure garbage still gets the format-invalid reminder, a well-formed report still submits) — all 5 resolved to the same outcome as before. New `POST /api/backend/community/livestream-remittances`: validates `lineUserId`/`orderIds`/`bankName`/`accountLast5`/`amount`, re-verifies every `orderId` actually belongs to that customer and is still `unpaid` via a single `select...in()` count-match check (409 if anything's changed since the admin opened the modal) rather than trusting the client, snapshots `line_display_name` into `nickname`, and flips the covered orders to `confirming` after inserting — deliberately mirroring `handleRemittanceLast5Submission`'s own write sequence so a manually-entered record can't drift from what the LINE-driven path would have done. `guardBackendRequest` in that route file gained the `mutation` parameter (previously `GET`-only, no CSRF check existed in this file at all since there was no mutating verb in it yet) matching the pattern already used by `livestream-keywords`/`livestream-reply-templates`. Backend HTML: new "新增匯款紀錄" modal (customer select → unpaid-orders checkbox list reusing `communityRemittanceOrderItemHtml` for each row, default all-unchecked, a 全選 button, bank/last5/amount fields) and a new "匯出 Excel" button reusing the page's existing `XLSX` global (same pattern as the social-orders export, no new library loaded) — flattens `communityLivestreamRemittanceCustomers` into one row per actual remittance, explicitly excluding per-order line items and the "未匯款" pseudo-row. `vercel deploy --yes` hit the same transient `"Not authorized"` error seen in several earlier rounds (not the known git-worktree issue) — immediate retry succeeded cleanly, consistent with every prior occurrence. Submodule commit `8d40ba0`, pushed to `backend-staging` and bumped in `official-next` at `53f1865`. Deployed → `dpl_8sTxT5uZWgmhr5z6xPNjtBTwLer3`, re-aliased to `pinkkkuin-staging.vercel.app`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500`). **Not end-to-end tested** — still blocked on the 11 pending migrations (this feature has never had a real row in any environment); confirming the actual copy-paste scenario against a real LINE client, the manual-add modal's checkbox/select-all/validation behavior, and the exported file's encoding/column correctness all need a real bound test LINE account plus real data — see new manual test list item (ac) above.


- 關鍵字設定每組新增啟用/停用開關 round (Configurable trigger keywords): `npx tsc --noEmit` clean, `npx eslint` clean on all changed TS files, full `npm run build` PASS (no new route — same `livestream-keywords` endpoint, request/response shape extended), backend HTML inline `<script>` syntax check `ALL OK (6 blocks)`. **No new migration** — still the same `schedule_settings` row, just a different JSON shape inside `image`. `schedule_settings` JSON reshaped from a bare `Record<group, string[]>` to `{ groups, enabled }`; backward-compatibility on read verified with a throwaway `node -e` simulation of both shapes (old bare-object JSON correctly round-trips to "all 6 groups enabled," new `{ groups, enabled }` JSON with an explicit `false` correctly disables just that one group) before trusting the TypeScript implementation. `getLivestreamKeywords()` (the old function) was deleted rather than kept as a shim — grepped first and confirmed its only two call sites (the API route's `GET`, and `handleTextMessage`) both needed the new `enabled` data anyway and were switched to `getLivestreamKeywordSettings()`. Every `matchesAny(text, keywords.X)` call site inside `handleTextMessage` (the standalone `remittance_cancel` escape hatch at the top, the `matchesKnownCommand` escape-hatch list inside `awaiting_remittance_last5`, and the five main dispatch branches) was replaced with `matchesEnabledGroup(text, keywords, enabled, "X")`, which short-circuits to `false` — a real non-match, not a skipped check — when that group is disabled; verified this end-to-end with a second `node -e` simulation showing a disabled `cancel` group correctly fails to match "取消訂單" while a still-enabled `order` group correctly matches "我要下單" against the exact same settings object. Backend HTML: each of the 6 textareas in 關鍵字設定 gained an "啟用中"/"已停用" pill toggle button (`.community-livestream-keyword-toggle`, `data-enabled` attribute is the source of truth read back on save) and a dimmed-but-still-editable style for disabled textareas (`.community-livestream-keyword-textarea-disabled` — opacity only, never the `disabled` attribute, since the request was explicit that disabling only affects whether customers trigger it, not whether the admin can keep managing the word list). Submodule commit `491306a`, pushed to `backend-staging` and bumped in `official-next` at `5c27528`. Deployed clean on the first `vercel deploy --yes` attempt → `dpl_4wwxV77kzk2xiPSSZfPVgbHxJFLZ`, re-aliased to `pinkkkuin-staging.vercel.app`, `/backend` returns `200` and `curl -X POST .../api/line/webhook` still returns `401` (not `500`). **Not end-to-end tested** — still blocked on the 11 pending migrations (this feature has never had a real row in any environment, though this specific round doesn't actually depend on any of those tables — `schedule_settings` already exists and is already in use by several other settings screens in this backend, so the keyword-settings read/write path itself could in principle be tested right now; what's actually blocked is the LINE-side "does a disabled group really produce zero reply" check, which needs a real bound test LINE account like everything else in this feature); confirming the toggle UI, the awaiting-state interaction, and the backward-compatibility path against real previously-saved settings all need that — see new manual test list item (ad) above.

- **會員系統改版 第一段 — Staging real-account verification round**: `member-auth-revamp` merged into `official-next` (fast-forward, commit `d47896f`) and deployed to `pinkkkuin-staging.vercel.app`; confirmed the live deployment matched that commit (built ~24min after it, and every response body/redirect matched the code exactly). Ran all of the previously-"not verified" items against the real Staging Supabase project using a throwaway Node script (service-role `admin.createUser` + a `member_line_accounts` row + 4 `community_livestream_orders` test rows under a tagged `qa-line-uid-<timestamp>` id, then plain `fetch` against the live Staging URL with real session cookies from `/api/auth/login`) — all 20 checks PASS: `/api/auth/google/start`/`/api/auth/line/start` redirect correctly authed/unauthed; `/auth/callback`'s 3 edge cases still clean after the merge; `GET /api/member/livestream-orders` returns only the bound `line_user_id`'s 3 rows (no leak of an unrelated test customer's row); cancel succeeds on the `not_bought`/`unpaid` row, 409s with the exact `cancel_blocked_bought`/`cancel_blocked_paying` text on the other two, 404s on the unrelated customer's order id; password change works and the old password is rejected afterward; LINE unbind flips `linked` to `false`. **Test data fully deleted afterward and reconfirmed empty** (service-role delete + a follow-up `select`/`getUserById` showing zero rows and a deleted user) — nothing left in the Staging DB. Google/LINE unbind's actual "successfully unlinked a real identity" path still isn't covered (no browser to drive the OAuth consent screen to create a real linked identity in the first place) — only the "nothing linked" error branch (`DELETE /api/member/google` → 400 `目前沒有綁定 Google 帳號。`) was exercised.
- **會員系統改版 第一段 — Production re-verification round (partial)**: merged/deployed to `https://pinkkkuin-shop.vercel.app` (separate Supabase project, `rodncaahpiiukakahnxd`); user independently confirmed via `curl` that `/api/line/webhook`/`/login`/`/member`/`/api/auth/google/start`/`/api/auth/line/start` all behave correctly against Production. Independently re-confirmed `/auth/callback`'s 3 edge cases (no-code/provider-error/bad-code) directly against Production — PASS, same behavior as Staging. **The 3 remaining items (livestream-order ownership/cancel, password change, Google/LINE unbind's "not linked" branch) were NOT run against Production** — they need the same isolated-test-data approach as the Staging round, which needs the Production `SUPABASE_SERVICE_ROLE_KEY`; `vercel env pull --environment=production` was attempted to get it and was blocked by the auto-mode permission classifier (a sensitive-action guard, not a bug) — did not attempt to route around that block. Left for the user to either run that pull themselves and hand over a throwaway env file, or explicitly approve the pull.
- **網站功能開關 round (this round)**: see the dedicated "網站功能開關" section above for what this round built. `npx tsc --noEmit` clean, `npx eslint` clean on all new/changed TS files, full `npm run build` PASS (new route `/api/backend/site-feature-flags` shows up in the route list), backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`. **No new migration** — reuses the existing `schedule_settings` table (new `type` value), same pattern as 收款帳號設定/關鍵字設定/傳照片確認 before it. Verified locally end-to-end with a throwaway Node script against a local dev server (backend admin login + the new flags API): default/never-saved state is enabled+default-message on both flags; disabling `signup` with a custom message makes `/signup` show that exact text with no form, and `POST /api/auth/signup` return the same text with a 403 (API-level enforcement, not just UI); `login` untouched while only `signup` is disabled; disabling `login` makes `/login` show its message with the email form AND the Google/LINE buttons all gone, and `POST /api/auth/login`/`GET /api/auth/google/start`/`GET /api/auth/line/start` are all blocked server-side too (the two OAuth start routes 302 straight back to `/login` instead of ever reaching Supabase/LINE); re-enabling both restores normal behavior on both pages. Confirmed via `curl /backend` that the new menu item/tab markup is actually served. **Not deployed yet this round** (code-complete, verified locally only) — and the backend tab's actual visual rendering/placement was not visually confirmed (no browser tool in this environment), only confirmed present via `curl`.
- **網站功能開關擴充 round (single toggle UI + products/stock/preorder/live_order + maintenance windows)**: see the updated "網站功能開關" section above (rewritten, not appended, per this file's own convention — that section now describes current state, this log entry is the historical record of the round). `npx tsc --noEmit` clean, `npx eslint` clean (one pre-existing unrelated warning in `appearance-settings.ts` — `normalizeAnnouncement` unused — confirmed via `git diff` that my only change to that file was adding `export` to `isWithinSchedule`), full `npm run build` PASS, backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`. **No new migration.** Verified end-to-end against a local dev server with throwaway Node scripts (deleted after): found two real pre-existing test-fixture product rows via the service-role client whose UUIDs 404 on `/products/[id]` even with every flag enabled (a pre-existing data issue, confirmed unrelated to this round by testing baseline behavior before touching any flag) — switched to product ids pulled from the actual rendered `/category/in_stock`/`/category/preorder` HTML, which work correctly. With working ids, all of: disabling `products` blocks `/products` AND both a stock and a preorder product's detail page, but not `/category/live_order`; disabling only `stock` blocks `/category/in_stock` and the stock product's detail page but not the preorder product's detail page, `/products` itself, or `/category/preorder`; a maintenance window covering the current instant auto-blocks even with `enabled:true`, confirmed the displayed Taiwan-time window text against the actual system UTC clock (+8h math correct — e.g. system `07:21 UTC` produced a page showing `15:16 - 15:26` for a ±5min window, which is exactly `15:21 ± 5min`); a maintenance window already in the past no longer blocks (auto-restored on next read, no manual re-toggle); both maintenance fields left empty behaves identically to pure manual-toggle (no regression from the new fields). Re-ran the signup/login flag checks from the prior round after switching them to `isEffectivelyEnabled`/`getDisabledMessage` — same results, no regression. Confirmed via `curl /backend` that the old clickable-pill class name and its toggle JS function are completely gone from the shipped page (not left as dead code) and the new switch/status-pill markup is present. **Not deployed yet** (code-complete, verified locally only) — and the new switch's actual visual behavior/placement was not visually confirmed (no browser tool in this environment).
- **網站功能開關橫向表格版面 round**: pure `lily-backend.html` CSS/markup diff — no TS/API/migration touched, no JS logic changed (confirmed by re-reading `applySiteFeatureFlagEnabledState`/`loadSiteFeatureFlags`/`saveSiteFeatureFlags` afterward — none needed edits, since they already looked up elements purely by id, not by DOM position/ancestor class). Backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`, full `npm run build` PASS. Confirmed via grep that the old `.site-feature-flag-maintenance-row` class (from the stacked-card version) has zero remaining references after the rewrite — not left as dead CSS. Verified end-to-end against a local dev server with a throwaway Node script (deleted after): logged into the backend, confirmed the new `.site-feature-flag-table-row` class is actually served and the old 640px card wrapper string is gone from the page source; did a full save→read-back→frontend-gate round trip (set `stock` disabled with a message + a 10-minute maintenance window, confirmed the API echoed it back correctly, confirmed `/category/in_stock` was actually blocked with that message) to make sure the markup rework didn't silently break the save/load wiring; cleaned up back to all-enabled afterward. Also parsed the actual served CSS to confirm the grid rule and the `@media (max-width: 860px)` block are both syntactically well-formed. **Not deployed yet** — and the actual responsive grid→stack visual behavior at a real narrow viewport was not visually confirmed (no browser tool in this environment); only confirmed the CSS itself parses and the media query's breakpoint/rules are present and correct.
- **現貨/預購標籤改色 + 庫存篩選框固定顯示 round**: `npx tsc --noEmit` clean, `npx eslint` clean, full `npm run build` PASS. Single-diff across `src/components/product-card.tsx` (badge now `text-black` + `bg-emerald-100`/`bg-penguin-pink-light` instead of white bg + pink text), `src/lib/products.ts` (`statusLabels.sold_out`: 售完→缺貨 — a shared label, so every consumer picks it up, not just the filter checkbox), and `src/components/product-catalog.tsx` (`availableStatuses` now force-includes `in_stock`/`sold_out` via a new `alwaysVisibleStatuses` list, independent of whether `scopedProducts` currently contains that status; every other status keeps the original presence-based filtering, confirmed by re-reading the final filter predicate). No API/migration touched. Verified the compiled dev CSS actually contains `bg-emerald-100`/`bg-penguin-pink-light`/`text-black` (Tailwind's JIT scanner picked up both literal strings in the ternary — this also serves as a typo check, since a misspelled class name simply wouldn't appear in the compiled output at all). Ran a throwaway `node -e` simulation of the exact `availableStatuses` filter logic (copied verbatim from the component) across 6 scenarios — both category pages with zero matching products for the forced statuses, the default/all-products branch with and without `live_order` present, and the preorder page with zero preorder products at all — all 6 matched the expected forced/presence-filtered status lists. **Not visually confirmed** — `ProductCatalog` only renders the actual card grid (and therefore the badge markup) after client-side hydration, so a plain `fetch()`'d HTML page (no JS execution) never contains the rendered `<span>` text/classes to grep against; no browser tool available in this environment to actually render and inspect it.
- **現貨/預購商品管理改走 Supabase round**: see the dedicated "現貨/預購商品管理改走 Supabase" section above for full detail — this entry is just the historical verification record. Pre-migration data reconciliation (explicitly requested, gated with `AskUserQuestion` before proceeding) compared the Staging `StockProducts`/`PreorderProducts` Google Sheet (exported to CSV by the user) against the live Supabase `products` table: 5 of 6 Apps-Script-mirrored rows matched exactly; the 6th had a real id/legacy_id divergence (root-caused to float-precision loss on a `Date.now()+Math.random()` id stored in a Sheets numeric cell), user confirmed to ignore since it's test data — but this real finding directly motivated fixing the same id-generation pattern in `saveProductBatchRows`. Chat-pasted CSV content lost UTF-8 continuation bytes in the `0x80-0x9F` range twice during this process (confirmed byte-for-byte, not guessed) — all affected Chinese text was later independently cross-confirmed byte-correct against the real Supabase rows once testing began, with zero remaining ambiguity. `npx tsc --noEmit` clean, `npx eslint` clean on all new/changed TS files, full `npm run build` PASS (4 new routes show up in the route list), backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`. **No new migration** — writes to existing `products`/`product_variants`/`product_images`/`product_categories` tables, same as the Apps Script mirror always did. Ran a dedicated end-to-end Node test script against the real Staging Supabase project (clearly-tagged throwaway test products, deleted and confirmed empty afterward): create/update-is-upsert-not-duplicate/delete-then-reinsert-of-child-rows/sold_out-status-derivation/empty-variants-default/cross-type-delete-safety all PASS for both stock and preorder; confirmed the 4 real pre-existing Apps-Script-synced products' `updated_at` timestamps were untouched by the test run. **Not verified**: the unauthenticated-request-blocked case (local `shouldRequireBackendAuth()` no-ops the same way it did in the 網站功能開關 rounds — same already-trusted guard code, not re-litigated here) and the backend HTML's actual save/delete buttons clicked in a real browser (no browser tool in this environment; verified via direct API calls with payloads shaped exactly like `productSheetPayload()` produces, not by clicking through the UI itself). **Not deployed anywhere yet** — Staging-only was the explicit instruction for this round, and deployment itself hasn't happened yet, pending the user's go-ahead.
- **現貨/預購商品管理改走 Supabase — Staging deploy round**: merged `product-management-supabase` into `official-next` (fast-forward, commit `eba1802`), deployed with `vercel deploy --yes` (first attempt hit the known transient `"Not authorized"` error, immediate retry succeeded cleanly) → `dpl_DJxz5daSHdxdFHg2ocnESNpnxcxt`, re-aliased to `pinkkkuin-staging.vercel.app`. Post-deploy smoke test: `/backend` 200, `/products` 200, `curl -X POST .../api/line/webhook` still 401 (not 500), and both new product routes return 401 (not 404) when hit unauthenticated — confirming they're actually live and gated. Re-ran the create/delete cycle (clearly-tagged, deleted-after test product) against the real deployed Staging URL with a real backend-admin login: **this closed the one gap the local-dev round couldn't verify** — unauthenticated `POST /api/backend/products/stock` correctly returns 401 and writes nothing to Supabase on the real deployment (local dev's `shouldRequireBackendAuth()` had been no-oping this check, same known limitation as the 網站功能開關 rounds); authenticated create/delete both work correctly against the live Staging Supabase project, `source` correctly recorded as `"backend_admin"`. Test data deleted and confirmed gone immediately after. **Still not clicked through in a real browser** (no browser tool in this environment) — the backend UI's actual save/delete buttons, loading-spinner behavior, and toast messages haven't been visually confirmed, only the underlying API calls they make. **Production untouched**, as instructed — see the dedicated section above for what Production needs before it can be migrated (its own Sheet-vs-Supabase reconciliation first).
- **商品存檔效能優化（單筆平行化 + 批次 API）round**: see the dedicated section above (updated in place) for full detail. `npx tsc --noEmit` clean, `npx eslint` clean, full `npm run build` PASS (2 new `/batch` routes show up in the route list), backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`. **No new migration.** Verified against a local dev server on the real Staging Supabase project (all test data clearly tagged, deleted and confirmed empty after): single-item save still correct after parallelizing categories/variants/images (confirmed via a nested-select query — caught and fixed a bug in my *own test script*, not the product code, along the way: `product_categories` is a pure join table with no `id` column, only `product_id`/`category_id`, so the first version of the verification query itself errored with Postgres `42703`); a 3-item batch POST with one intentionally-empty-name item returned 200 (not 500) with a correct per-item `results` array, and Supabase confirmed only the 2 valid items were actually persisted; batch DELETE likewise reported correct per-item results; a 12-item batch (both save and delete) completed successfully end-to-end, sanity-checking the concurrency pool at a slightly larger scale. **Not verified**: the browser-devtools-network-panel confirmation the user explicitly asked for (parallel requests actually firing simultaneously, fewer total requests in a real batch operation) — no browser tool in this environment; only confirmed correctness and reduced-request-count indirectly via the API contract itself (one `/batch` call instead of N individual calls). **Not deployed anywhere yet.**
- **後台頂部：STAGING 標示併入標題 + 修改密碼/登出移到頂部列 round**: see the dedicated section above for full detail — this entry is just the historical verification record. `npx tsc --noEmit` clean, `npx eslint src/app/backend/route.ts` clean, full `npm run build` PASS, backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`, plus a separate Node `vm.Script` syntax check on the `route.ts`-injected JS string itself (it lives outside `lily-backend.html` so the usual check doesn't cover it). **No API/data/migration touched** — `lily-backend.html` + `src/app/backend/route.ts` only. Two isolated Node test scripts verified actual behavior rather than just reading the code: one ran the real extracted `renderSidebarBrandTitle()` source and confirmed it produces "麗麗後台-測試" when `IS_STAGING_BACKEND` is true and plain "麗麗後台" when false — both environments checked, not just Staging; the other ran the real `route.ts`-injected script against a minimal hand-built fake DOM and confirmed the 修改密碼/登出 buttons land in the correct position (between the module-order button and the bell icon, in the right order) both when `.topbar-right` is found immediately and when it's only found after a retry, that a permanently-missing container logs a `console.error` instead of failing silently, and that clicking 登出 fires the correct `/api/backend/auth/logout` call. **Not visually confirmed in a real browser** (no browser tool in this environment) — the actual rendered spacing/wrapping on a narrow viewport and the password-modal's appearance still need a human to check. Checked current Vercel state as a sanity step: `pinkkkuin-staging.vercel.app` is aliased to a deployment created ~2 hours before this round, but that deployment has no git-commit metadata attached (this project deploys via `vercel deploy` from local state, not a git integration), so it's not possible to tell from here which commits are actually live — **deployment status for this round and for whatever preceded it should be confirmed directly against Staging, not assumed from local git history.**
- **遷移 第一階段（商品列表讀取 + 商品標籤管理 + 擺攤/連線時程 + 品牌管理設定）round**: see the dedicated section above for full detail — this entry is just the historical verification record. `npx tsc --noEmit` clean across the whole project, `npx eslint` clean on every new/changed file, full `npm run build` PASS with all 9 new routes showing in the route list, backend HTML inline `<script>` syntax check `ALL OK (4 blocks)`. **No new migration** — every new `lib/backend/*-sync.ts` writes to tables that already existed and were already being mirrored into by Apps Script (`categories`, `stall_schedules`, `connection_schedules`, `schedule_settings`), confirmed via 4 parallel research agents reading `.gs`/`supabase/migrations/*.sql`/`src/lib/storefront-*.ts` before writing any code. Went further than code-reading verification this round: borrowed an **already-running** local dev server on port 3000 that pre-existed this session (my own attempts to background-launch one via both the Bash tool and PowerShell `Start-Process` failed — a `'node' not found` PATH issue backgrounding through the Bash tool, then a `.next/dev/lock` conflict with that pre-existing server when trying via PowerShell; no processes were started or killed by me in the end, just reused what was already there) — hit all 6 new `GET` routes against real Staging data and confirmed correct shapes (products correctly carrying `tagIds`/`variants`/`images`, tags correctly split `ip`/`category`, schedules correctly carrying `days`/`stallFee`); ran full create→update-not-duplicate→delete cycles against the real `POST`/`DELETE` routes for tags and both schedule types using clearly-tagged throwaway data, confirmed deleted after; tested `schedule-settings` `POST` including the one type-specific special case (`product-default`'s URL normalization — sent invalid input, confirmed it clears to `''`, then **immediately restored the real production-default-image value** so Staging's actual admin-visible setting wasn't left clobbered) and cleaned up the throwaway test `type` row directly via Supabase after (by design there's no per-type DELETE route for settings). Hit one self-inflicted snag along the way: an early manual `curl -d "...chinese..."` test with Chinese text typed directly into a shell command produced garbled text in the response — root-caused to the Bash tool's shell-argument encoding, not the API; fixed by writing the payload to a UTF-8 file and sending it via a Node `fetch`, after which it round-tripped perfectly — same family of gotcha as the Staging CSV chat-paste issue from an earlier round, this time self-inflicted rather than from a pasted user message. Also wrote an isolated Node `vm` test for `loadMigratedBackendData()`/`fetchJson()` against the actual extracted frontend source, confirming the "one endpoint fails, others still populate, failed key just omitted (not set to garbage)" resilience behavior the new `loadData()` depends on. Spot-checked that nothing outside this round's scope regressed: storefront `/`, `/products`, `/category/in_stock`, `/category/preorder`, `/guide` all still 200; `/backend` still 200. **Not visually confirmed in a real browser** (no browser tool in this environment) — actually clicking through 商品標籤管理/擺攤時程/連線時程/品牌管理's add/edit/delete buttons and watching the screen update, loading states, and toast messages still needs a human. **Not deployed anywhere yet** — done directly on `official-next`, no `vercel deploy` run this round; per the note in the round above, deployment status should be confirmed directly against Staging rather than inferred from local git history.
- **遷移 第二階段（叫貨處管理 + 廠商/購物網站/客戶訂單明細）round**: see the dedicated section above for full detail — this entry is just the historical verification record. Before writing any code, stopped and reported the read-path confirmation findings (same `readData()`-prefers-Supabase pattern as 第一階段, confirmed by re-reading the actual `.gs` source directly rather than relying on memory from the 第一階段 investigation) and got explicit user sign-off to skip CSV reconciliation and proceed — this was financial/purchasing data, so the extra checkpoint mattered. `npx tsc --noEmit` clean, `npx eslint` clean on all new/changed files, full `npm run build` PASS with all 6 new routes in the list and confirmed no path collision with the pre-existing (and functionally unrelated) `/api/backend/orders`. **No new migration** — `vendors`/`websites`/`backend_orders` all pre-existed with the same `legacy_id unique` upsert-key convention. Verified against real Staging data via the same borrowed dev server: the 3 `GET` routes return real data (`vendors`/`websites` legitimately empty right now, `orders` returned 2 real rows including one historical "整包目錄機制" leftover row whose `items[0]` was already the `isMeta` wrapper — independent confirmation that the dual-storage design read from the code is actually how the live data looks, not a guess); vendor and website create→update-not-duplicate→delete all PASS with clearly-tagged test data; order create→update→delete additionally verified by running a **verbatim copy of the frontend's actual `processAPIData()` function** against the API's response to confirm the meta-item round-trip produces the exact same `orderNo`/`trackingNo`/`items` the real frontend would compute, not just eyeballing the JSON; confirmed the new `vendor-orders` route does zero server-side filtering by running the real `CUSTOMER_ORDER_SOURCE_ID` client-side filter against the live 2-row dataset and checking the split counts summed to the total with no loss or double-count. A separate isolated Node `vm` test ran the actual extracted `callBackendApi` + 6 helper functions, confirming: the `saveOrder` meta-item gets correctly rebuilt before `applyLocalBackendMutation` is called; `skipRender` correctly suppresses the generic render/toast; both network and HTTP-level failures degrade to `null` + error toast without throwing; delete URLs are built with the correct id; an unknown action doesn't crash. Spot-checked no regressions outside scope: `/`, `/products`, `/category/in_stock`, `/backend` all still 200. **Not visually confirmed in a real browser** (no browser tool in this environment) — clicking through 叫貨處管理/廠商叫貨明細/購物網站叫貨明細/客戶訂單明細's actual add/edit/delete/出貨狀態切換 buttons still needs a human. **Not deployed anywhere yet** — done directly on `official-next`, no `vercel deploy` run this round.
- **商品詳情頁/卡片整體優化 round**: see the dedicated section above for full detail — this entry is just the historical verification record. `npx tsc --noEmit` clean, `npx eslint` clean on all new/changed files (including fixing 2 pre-existing `react-hooks/set-state-in-effect` violations surfaced by a newer `eslint-plugin-react-hooks` while touching those files), full `npm run build` PASS, backend inline `<script>` syntax check `ALL OK (4 blocks)`. **One new migration** (`202610140001_product_variant_images_and_original_price.sql`, additive — `products.original_price` + `product_images.variant_id`), **not yet applied anywhere**, and unusually important to apply promptly: a real regression was caught and fixed mid-round where adding the new columns to the shared product list/save queries would have broken those already-working features (not just the new ones) until the migration lands — see the dedicated section's "一" bullet for the `42703` vs `PGRST204` root cause and the fallback fix, both verified against the real (not-yet-migrated) Staging database by actually running a full product save→readback→delete cycle with the new fields populated. Also independently verified: `/contact` renders the admin-configured Instagram/LINE links (not the hardcoded fallback) pulled from real Staging data; the compiled CSS output (downloaded from the dev server, byte-offset-checked for `@layer` boundaries) confirmed the font-weight cascade-layer root cause and the fix; the admin's new variant-image dropdown logic (show/hide threshold, selected-option correctness, store updates) was verified via Node `vm` tests against the actual extracted source, which caught and led to fixing a real small bug (the "通用" option wasn't explicitly marked `selected`, only working via implicit browser default-first-option behavior). **Not visually confirmed in a real browser** (no browser tool in this environment) — this round has the broadest set of purely-visual changes of any round so far (card swipe/hover-arrows/dots, variant image switching, strikethrough sale price layout, square image + rebalanced grid columns, title/price size-and-weight relationship, spec-button boldness) and none of it has been seen rendered; also still blocked on the migration for any real sale-price/variant-image data to exist. **Not deployed anywhere yet** — done directly on `official-next`, no `vercel deploy` run this round.
- **商品編輯表單重排版 + 規格承接庫存/價格 + 一次保存 round**: see the dedicated section above for full detail. 動手前先做了全 repo 的「哪裡讀商品層級 price/cost_price/stock_quantity/original_price」調查並回報，拿到使用者對兩個架構決定的確認（migration 要回填既有成本價/原價到規格列；規格表格要把草圖沒列的「商品連結」欄位補回來）才繼續動工。`npx tsc --noEmit` 全專案乾淨、`npx eslint` 對所有新增/改動的 TS/TSX 檔案乾淨、`npm run build` PASS（所有既有路由都在清單裡，沒有新路由，這輪沒加 API 端點）、後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`。**一個新 migration**（`202610150001_product_variant_cost_and_sale_price.sql`，加 `product_variants.cost_price`/`original_price` 並回填既有商品的代表值），**還沒套用**。寫了一套 38 項的 Node `vm` 隔離測試，直接從 `lily-backend.html` 抓實際原始碼執行（不是重寫邏輯去測），涵蓋 `normalizeProductVariants` 的 cost/original 傳遞、`pickCheapestVariant` 的代表規格選擇、規格小縮圖挑選面板（`findAssignedVariantImageUrl`/`variantThumbPickerHtml`/`variantThumbPickerPanelOptionsHtml`）、規格列渲染（`productEditVariantRowHtml`/`productEditVariantTableHtml`，含表頭欄位順序跟特殊字元不破壞 HTML 兩項），全部通過。另外用借用的本機 dev server（port 3000，連到真實 Staging 資料庫，這次確認過上一輪的 migration 已套用、這輪的還沒）跑了一次完整的真實 HTTP 存檔流程：2 個規格（各帶 cost/price/original/quantity）存檔成功、讀回來規格數量/名稱/價格/庫存全對、cost/original 因為欄位還不存在正確退回 0/undefined（不是假裝存成功卻靜默遺失資料）、商品層級的代表值（最低價規格的價格、所有規格庫存加總）正確，刪除清理，11 項斷言全過；另外確認 `/products`/`/products/[id]`（真實雙規格商品）/`/category/in_stock` 三個頁面在這個「部分欄位還缺」的真實狀態下都是 200，詳情頁大圖價格正確顯示兩個規格裡較便宜、有庫存的那個（不是商品層級的舊快照值）。**沒有在真實瀏覽器裡視覺確認**（這個環境沒有瀏覽器工具）：整個重排版後的編輯表單（名稱/描述同一行、IP/類別同一行、圖片橫向排列＋垃圾桶圖示、規格表格視覺排版、規格小縮圖點擊彈出面板的實際互動）全部都還沒有人眼看過渲染結果；`collectProductEditVariants` 這個讀 DOM 收集規格資料的函式因為這個環境沒有 jsdom（沒有為了測試臨時加這個新依賴），只用程式碼比對驗證過邏輯正確（渲染端/收集端的 class 名稱、`data-variant-row-id` 屬性完全一致），沒有實際跑過真的 DOM。**還沒部署**——這輪是直接在本機的 `official-next` 分支上做的，這次對話過程中沒有執行任何 `vercel deploy`。部署前務必先套用這輪的 migration（連同確認上一輪的也已經套用）。
- **預購獨立流程 第一期（地基）round**: see the dedicated section above for full detail. 動手前先做了一輪跨資料庫/LINE 機器人/後台/前台的完整調查並回報（含對 Staging 實測 `admin.createUser` 的 email-less vs 合成 placeholder-email 兩種情況），拿到使用者對「照四期分法動工」跟「驗證碼連結只做時間到期、不做一次性 token 表」兩個決定後才開始寫這一期的程式碼。`npx tsc --noEmit` 全專案乾淨、`npx eslint` 對所有新增/改動檔案乾淨、`npm run build` PASS（`/api/line/preorder-magic-link` 在路由清單裡）。**一個新 migration**（`202610170001_preorder_registration.sql`，新表 `preorder_list_items` + 新 RPC `create_preorder_registration()`），**還沒套用，也還沒能對它做 live 測試**（直接查過 Staging 確認回 `PGRST205`，表還不存在）。對真實 Staging Supabase 專案做了兩組 live 測試（測完清乾淨並確認零殘留）：`findOrCreateMemberForLineUser`（查無綁定建新帳號／第二次查到同一個 userId 不重複建立／該帳號能正常走 generateLink 拿 hashed_token）9 項斷言全過；驗證碼連結的 HMAC 簽章/篡改/10 分鐘到期邊界/open-redirect 防護 11 項獨立測試全過。`linkLineAccountToExistingUser`（從既有 `/api/member/line/callback` 純提取出來，行為沒變）這次只確認程式碼邏輯逐字一致＋型別檢查通過，沒有重新跑一次 live 測試——上一輪「會員系統改版」已經對 Staging 真帳號測過這整段邏輯。**沒有在真實瀏覽器裡視覺確認**（這個環境沒有瀏覽器工具，而且這一期本來就沒有任何前端/UI 改動，純粹是資料庫+後端邏輯地基，不適用視覺確認）。**還沒部署**——這輪是直接在本機的 `official-next` 分支上做的，這次對話過程中沒有執行任何 `vercel deploy`。
- **預購獨立流程 第一期 — migration 套用後補測 round**: 使用者確認 `202610170001_preorder_registration.sql` 已套用到 Staging 後，對真實 Staging 專案補跑新表/新 RPC 的 live 測試（純驗證，沒有改動任何程式碼）。建一個測試會員走 `generateLink+verifyOtp` 拿真實 session（不是用 service role 繞過權限），建測試預購商品+規格，完整跑過「加入清單→呼叫 `create_preorder_registration()`→確認訂單/order_items/庫存扣減/清單清空」全流程，加上三個邊界情況（清單是空的要失敗、超過庫存要失敗且不會部分扣減、失敗後清單項目還在），共 27 項斷言全過；另外用 RLS 實測「幫別人的 user_id insert 清單項目」會被正確擋下來（401/403）。**過程中發現一個值得記住的專案限制，不是這次測試造成的瑕疵**：`preorder_list_items` 這張表 `service_role` 完全沒有任何 grant（連 SELECT 都沒有，查詢會得到 `permission denied`）——這跟這個專案一路以來「`service_role` 只給明確需要的表/函式明確 grant」的既定慣例一致，不是遺漏，驗證腳本要改成用測試會員自己的 access token 查才行；`orders` 表則是這個專案裡**沒有任何角色（含 `service_role`）有 delete 權限**（`202609080001_staging_grants_parity_cleanup.sql` 明確 revoke 掉的既有限制），3 筆測試訂單無法真的刪除，改用既有的 `cancel_storefront_order()` RPC 標記成 `cancelled`（`cancel_reason` 清楚標記測試用途）留在表裡——之後任何人在這個專案建測試訂單都會遇到同樣情況，順手記錄起來，不是這次才有的新限制。測試商品/規格/會員帳號三者都有真正刪除權限，確認零殘留。
- **預購獨立流程 第二期（LINE 機器人）round**: see the dedicated section above for full detail. `npx tsc --noEmit` 全專案乾淨、`npx eslint` 對所有新增/改動檔案乾淨、`npm run build` PASS（兩個新後台路由在清單裡）、後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`。**沒有新 migration**——`batchName↔categoryId` 對應表沿用 `schedule_settings` KV 模式，不開新表。寫了 73 項純邏輯測試專門驗證撞詞風險（直接比對 `parseBatchLinkMessage()` 原始碼逐字一致後執行），把既有社群連線訂單六組關鍵字的全部真實預設詞彙（含「綁定」「完成」）逐一驗證「沒有「｜」符號絕對不會被誤判」；6 項 vm 測試驗證標籤下拉選單排除停用標籤、正確分 IP/商品類別群組；對真實 Staging 專案做了 11 項 live 測試（測完清乾淨確認零殘留），涵蓋 `product_categories` 篩選真的有效（不是顯示全部商品）、`batchName` upsert-by-name 語意、設定 get/save round-trip、完整連結的 percent-encode 正確性（含 decode 回原始字串逐字一致）。**因為本機沒有設定 `LINE_CHANNEL_SECRET`，沒辦法對 webhook route 做真正的端對端 HTTP 測試**——這是整個 LINE 機器人功能從一開始就有的既有限制，社群連線訂單功能也從來沒有真正的整合測試環境過。**沒有在真實瀏覽器裡視覺確認**（這個環境沒有瀏覽器工具）：後台新增的兩個 modal 的實際排版、LINE 聊天室裡收到的 Flex 卡片長相，都還沒有人眼看過。**還沒部署**——這輪是直接在本機的 `official-next` 分支上做的，這次對話過程中沒有執行任何 `vercel deploy`。部署前除了既有 migration，還需要在 Vercel 新增環境變數 `LINE_OA_BASIC_ID`。
- **預購獨立流程：系列管理取代標籤批次機制 + 前台 `/category/preorder` 整頁改版 round**: see the dedicated section above for full detail. `npx tsc --noEmit`/`npm run build` 全專案乾淨（新路由都在清單：`/api/backend/preorder-series`、`/api/backend/preorder-series/[id]`、`/api/backend/preorder-link`、`/api/member/preorder-list`）、`npx eslint` 對所有新增/改動檔案乾淨（只有兩個 `<img>` 效能建議警告，跟既有 `ProductCard` 等元件一致，不是錯誤）、後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`。**一個新 migration**（`202610180001_preorder_series.sql`，新表 `product_series` + `products.series_id`/`estimated_arrival_date` + 新 RPC `add_to_preorder_list()`），**還沒套用**。本機 `npm run dev` 對著真實（還沒套用這個 migration 的）Staging 資料庫跑過：`/category/preorder` 回 200 且正確顯示 3 件真實預購商品（`共 3 件商品`），確認 `storefront-preorder.ts` 的欄位 fallback 生效（`404` 後自動退到沒有 `series_id`/`estimated_arrival_date` 的那層 select，不是整頁噴錯）；後台 `/backend` 正常載入，新的 `/api/backend/preorder-series` 因為 `product_series` 表還不存在正確回 500（`PGRST205`，確認是「表不存在」不是程式邏輯錯誤），且這個失敗不會拖垮其他已經能用的後台資料（`fetchJson()` 既有的 try/catch 生效）。**還沒做、需要 migration 套用後才能做的**：系列刪除保護的真實 RPC 層驗證、webhook 改接 `product_series` 後的真實查詢結果、`add_to_preorder_list` 同商品同規格累加語意對著真實資料表跑一次、**對照使用者提供的視覺範例 artifact 做實際畫面比對**（這個環境沒有瀏覽器截圖工具，只確認了 HTML 有渲染出正確的文字結構跟商品數量，沒有人眼看過實際排版/互動是否跟範例一致）。**還沒部署**——這輪是直接在本機的 `official-next` 分支上做的，這次對話過程中沒有執行任何 `vercel deploy`。
- **預購獨立流程：系列管理 — migration 套用後補測 round**：使用者確認 `202610180001_preorder_series.sql` 已套用到 Staging 後，對真實 Staging 專案補跑三項 live 測試（測完清乾淨確認零殘留）。(1) 系列刪除保護：直接呼叫真實的 `DELETE /api/backend/preorder-series/[id]`（不是只讀程式碼驗證），對一個掛著測試商品的系列正確回 409 跟含商品數量的中文訊息，刪除被擋下後系列確認仍存在。(2) webhook 改接 `product_series`：確認 `findSeriesIdByName` 的等價查詢（用系列名稱查 `product_series.name`）跟 `fetchPreorderProducts` 的等價查詢（`products.series_id = eq.<id>` 直接篩）都正確，另外用一個不相關的系列 id 查詢確認真的篩選有效、不是碰巧回全部。(3) `add_to_preorder_list` 累加語意：**跑這項測試時發現一個真的 bug**——這支函式沒有明確指定 `security definer`，Postgres 預設 `security invoker`，用真實測試會員的 access token（不是 service role）呼叫時得到 `permission denied for table products`，因為 `authenticated` 角色對 `products`/`product_variants` 完全沒有 schema grant（只有 RLS policy，沒有 grant 的話權限檢查這關就先被擋下來，RLS 根本不會被評估到）——先前 migration 裡「authenticated 本來就有權限」的假設是錯的。寫了修正 migration `202610180002_add_to_preorder_list_security_definer.sql`（改成 `security definer`，跟 `create_storefront_order`/`create_preorder_registration` 同一個模式，函式內部一樣用 `auth.uid()` 做範圍限制，沒有放寬授權範圍），**這份修正 migration 尚未套用，累加語意這一項測試還沒能跑完**，等套用後需要補跑。測試腳本本身也修了一個小 bug（清理階段原本想用 service role 手動刪 `preorder_list_items` 那一列，但那張表 service role 完全沒有 grant，改成直接刪測試會員、靠既有的 `on delete cascade` 自動帶走）。
- **預購獨立流程：系列管理 — 修正 migration 套用後補測 round**：使用者確認 `202610180002_add_to_preorder_list_security_definer.sql` 已套用到 Staging 後，補跑剩下兩項 live 測試（測完清乾淨確認零殘留，共 19 項斷言全過）。(1) `add_to_preorder_list` 累加語意：同一個會員對同商品/規格連續呼叫兩次（quantity 2 → 3），第二次正確回傳累加後的 `5`，`preorder_list_items` 只有一列，PASS——修正 migration 確實解決了上一輪的 `permission denied` 問題。(2) 「預購系列管理」CRUD round-trip：直接呼叫真實的 `GET`/`POST`/`DELETE /api/backend/preorder-series` route（不是只讀程式碼）——新增兩個系列、`GET` 列表正確依 `sortOrder` 排序、`productCount` 正確反映底下實際商品數（額外用一個掛 2 件商品的系列驗證回傳是 `2`，不是只測過 0 跟上一輪 409 訊息裡帶的數字）、編輯是用 `id` 更新不是新增一筆（讀回列表只有一筆、名稱/主圖網址/排序都正確更新、排序異動後列表順序立刻反映）、沒有商品掛著的系列能正常刪除成功（補上一輪沒測到的「真的能刪」這一半，上一輪只測過「有商品擋下來」）。**主圖上傳本身（`/api/upload` 真正呼叫 Cloudinary）沒測到**——本機 `.env.local` 沒有設定 Cloudinary 的三個環境變數，這幾個只存在於真正部署的環境，所以這次用純字串網址當 `coverImageUrl` 測完存取邏輯，但沒辦法在這個環境實際測「選檔案上傳」這個動作本身。
- **預購獨立流程：IP 標籤改掛在系列身上 round**：see the dedicated section above for full detail. `npx tsc --noEmit`/`npm run build`/`npx eslint` 全部乾淨，後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`。**一個新 migration**（`202610190001_series_categories.sql`），**還沒套用**。本機測試時先確認過不加 fallback 的話 `listBackendSeries()` 會因為 `series_categories` 還不存在整個查詢失敗（`PGRST200`），補上 fallback 之後重新驗證：`/api/backend/preorder-series` 正確回 200 並讀到使用者先前已經在 Staging 建立的 3 筆真實系列資料、`/category/preorder` 維持 200 正常顯示商品。另外用 Node `vm` 抓實際原始碼執行（不是重寫邏輯）驗證了 `tagCheckboxesInlineHtml`（預購拿掉 IP 群組、商品類別群組不變；現貨兩個群組都還在）跟 `seriesIpTagCheckboxesHtml`（只列 IP 類型標籤、停用中但已選中的標籤仍會顯示），11 項斷言全過。**沒測到的**：`series_categories` 真的存在之後的完整 round-trip（選 IP 存檔→讀回→刪除系列連帶清掉關聯），等 migration 套用後補測。
- **預購獨立流程：IP 標籤改掛在系列身上 — migration 套用後補測 round**：使用者確認 `202610190001_series_categories.sql` 已套用到 Staging 後，對真實 Staging 專案補跑系列 IP 多選的完整 round-trip（直接呼叫真實的 `GET`/`POST`/`DELETE /api/backend/preorder-series` route，不是只讀程式碼；用兩個清楚標記的測試 IP 標籤，測完清乾淨確認零殘留，共 11 項斷言全過）。新增系列時選兩個 IP 存檔，直接查 `series_categories` 表確認真的寫進去兩列；`GET` 列表讀回選中狀態正確；編輯系列只留一個 IP，確認存檔是「整組刪除重建」不是只累加（`series_categories` 表裡編輯後真的只剩一列，重新 `GET` 列表也正確只剩那一個）；刪除沒有商品掛著的系列成功後，確認 `series_categories` 的關聯真的被 `on delete cascade` 連帶清掉，系列本身也真的消失。至此「IP 標籤改掛在系列身上」這輪的資料庫層/API 層測試全部完成。
- **預購獨立流程 第三期（前台門禁）round**：see the dedicated section above for full detail. `npx tsc --noEmit`/`npm run build` 全專案乾淨，`npx eslint` 唯一的錯誤確認是跟這次改動無關的既有程式碼（`cart-provider.tsx` 裡一段被新版 `eslint-plugin-react-hooks` 規則擋下來，`git diff` 確認沒有碰到那一段）。**沒有新 migration**——`member_line_accounts`/`member_profiles` 都是既有表。驗證方式是這一期的重點：用 Node 腳本直接 `fetch()` 拿跟瀏覽器完全一樣的原始 HTTP 回應（等同手動 view-source），對著 Staging 上 3 件真實 active 預購商品的名稱逐一搜尋有沒有出現，分「未登入／已登入未綁定／已登入已綁定」三輪測。**先用 `npm run dev` 測出一個會誤判成真實漏洞的假陽性**：商品詳情頁原始回應裡找得到預購商品名稱，查證後是 Next.js dev 模式專屬的 fetch 除錯資訊（序列化 `supabaseFetch()` 的原始 Response 物件給開發工具面板用，跟 RSC props 序列化無關），改用 `npm run build && npm run start` 跑正式 production build 重新測，這段除錯資訊消失——**確認驗證「資料有沒有洩漏」必須對著 production build 測，dev 模式的原始回應不能直接拿來當結論**。對著 production build 跑的三輪測試，20 項斷言全過（其中一次字串比對「符合」是「維尼」這個預購商品名稱跟另一個真實現貨商品「維尼楓葉」子字串重疊的測試腳本誤判，修正比對邏輯後確認不是真的洩漏）：未登入/已登入未綁定的訪客，首頁/`/category/preorder`/商品詳情頁/`/search` 四個頁面的原始回應完全沒有任何真實預購商品名稱；已登入未綁定正確顯示「前往會員中心綁定 LINE」（不是「前往登入」，確認沒有把登入跟資格混為一談）；已登入已綁定的會員能正常看到真實預購內容（確認沒有矯枉過正）。全部用清楚標記的測試會員帳號，測完確認零殘留。**已知、刻意留著不動的缺口**：`/products` 全商品頁本身沒有加這層門禁（移除/改造它是原規劃第四期的範圍），這次只是把搜尋入口從 `/products` 改指到新的、有門禁的 `/search`，沒有連帶處理 `/products` 本身。**還沒部署**，這次對話沒有執行任何 `vercel deploy`。
- **預購商品卡比照現貨商品卡統一顯示規格 round**：see the dedicated section above for full detail. `npx tsc --noEmit`/`npm run build`/`npx eslint` 全部乾淨。**沒有新 migration**，`product_variants.original_price` 是更早一輪已經套用的既有欄位。對著 production build 用一個綁定 LINE 的測試會員登入，直接比對 `/category/preorder` 跟首頁兩邊商品卡的真實 HTML：加入按鈕的完整 class 字串逐字元相同、按鈕內的 `<svg>`（含 `lucide-shopping-cart` class、width/height/viewBox/stroke 屬性）完全一致、按鈕上畫面沒有文字；預購卡價格確認是單一值格式，沒有 `~` 範圍符號。測試會員測完清乾淨。**還沒部署**，這次對話沒有執行任何 `vercel deploy`。
- **預購商品卡：價格/數量/購物車改成跟現貨同一個排版容器 round**：see the dedicated section above for full detail（已併入同一個小節，current-state 描述）。`npx tsc --noEmit`/`npm run build`/`npx eslint` 全部乾淨。**沒有新 migration、沒有改動任何資料層邏輯**，純粹是 `preorder-catalog.tsx` 的 JSX 結構調整（把價格從獨立一行搬進跟 stepper/按鈕同一個 flex 容器）。對著 production build 用一個綁定 LINE 的測試會員登入，比對 `/category/preorder` 跟首頁兩邊商品卡：外層排版容器 class（`mt-auto flex min-w-0 flex-wrap items-center justify-between gap-1 sm:flex-nowrap sm:justify-start sm:gap-1.5`）、價格 wrapper class（`min-w-0 basis-full sm:flex-1 sm:basis-auto`）、數量 stepper 容器 class 三組都逐字元相同——Tailwind utility class 字串相同就代表編譯出來的 CSS 規則相同，不同螢幕寬度下的響應式換行/排列行為必然一致，不需要另外用不同視窗寬度各截一次圖驗證。測試會員測完清乾淨。**還沒部署**，這次對話沒有執行任何 `vercel deploy`。
- **系列圖跟商品格改成一排 5 個 round**：see the dedicated section above for full detail. `npx tsc --noEmit`/`npm run build`/`npx eslint` 全部乾淨。**沒有新 migration。**`SERIES_PAGE_SIZE` 常數、系列 banner `grid-cols-4`、商品格 `md:grid-cols-4` 三處同步改成 5，`grep` 確認改完後檔案裡已經找不到任何 `grid-cols-4`，手機版 `grid-cols-2` 原樣保留。純 class/常數調整，沒有改動資料邏輯，風險低。**還沒部署**，這次對話沒有執行任何 `vercel deploy`。
- **後台「新增系列」視窗重排版 + 批量新增系列功能 round**：see the dedicated section above for full detail. 後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`，`npx tsc --noEmit` 全專案乾淨（沒有碰任何 TS 檔案）。**沒有新 migration、沒有改動任何 API 行為**——`POST /api/backend/preorder-series` 沿用既有端點，批量新增是前端迴圈呼叫它，不是新路由。用 Node `vm` 抓 `seriesIpTagCheckboxesHtml()` 原始碼執行驗證新的 chip 樣式邏輯（選中狀態/`rowId` 區分/已停用但已選中仍顯示），9 項斷言全過。對著本機 dev server 的真實 Staging 資料庫模擬批量送出會驅動的 API 呼叫序列（這個環境沒有 jsdom 沒辦法模擬真的 DOM 互動，改驗證底層 API 行為）：故意讓中間一列名稱重複觸發失敗，確認前後兩列不受影響照常成功、資料庫裡剛好只有這兩筆，5 項斷言全過，測試資料清乾淨。`curl` 確認 `/backend` served 頁面裡新的 class/id 都有出現、被要求拿掉的括號說明文字確認不在頁面裡。**沒有在真實瀏覽器裡視覺確認**（這個環境沒有瀏覽器工具）：左圖右欄位排版、IP chip 實際顏色/勾勾效果、批量新增視窗的實際新增/刪除列/上傳縮圖互動都還沒有人眼看過。**還沒部署**，這次對話沒有執行任何 `vercel deploy`。
- **後台輸入框/按鈕/膠囊按鈕形狀統一 round**：see the dedicated section above for full detail. 後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`，`<style>` 區塊開合括號配對 808/808。**純 CSS 改動，沒有碰任何 TS/JS 邏輯、沒有新 migration、沒有改動任何 API**。`curl` 服務的 `/backend` 頁面確認新的 scoped 規則都正確出現在回應裡；同時逐條比對確認 `.dynamic-row input, .dynamic-row select`（叫貨/客戶訂單批次列共用）跟 `.product-row-actions .btn`（排程管理/會員管理共用）這兩條底層規則的字串跟改動前完全一致——這是「確認沒有動到範圍外畫面」的直接證據，不是只憑記憶判斷。**沒有在真實瀏覽器裡視覺確認**（這個環境沒有瀏覽器工具）：只確認了 CSS 數值正確產出、共用規則沒被波及，實際顏色/間距的視覺效果都還沒有人眼看過。**還沒部署**，這次對話沒有執行任何 `vercel deploy`。
- **連線代購 LINE 下單改版 第一階段 round**（`07521c6`，detail 見上方「LINE 圖片下單 + 社群連線訂單」一節）：`npx tsc --noEmit`/`npx eslint`（全部改動檔案）/`npm run build` 全乾淨，後台 inline `<script>` 語法檢查未另外跑（這輪沒有新增/改動任何既有 inline script 區塊結構，只新增一個頁籤 HTML/JS，`npm run build` 間接確認後台路由仍正常 serve）。**這輪罕見地真的用 playwright-core + 系統 Chrome 對本機 `npm run start`（production build）跑過完整端對端互動測試，不是只看程式碼推論**：391×844 視窗下 `/live/confirm` 的調數量/填單價（含「沒填完 disabled」）/移除一張/送出/完成畫面全部截圖確認過，過期 token 顯示友善頁面；用真正平行（`Promise.all`，非序列）的兩個送出請求確認 RPC 冪等、不會重複建單；後台「連線場次」桌機尺寸截圖確認新增/重疊擋下（讀出完整中文錯誤訊息）/刪除有訂單場次擋下（API 層確認 409 訊息）/台北時區顯示格式/狀態膠囊都正確；「社群連線訂單」頁籤場次篩選選項與「未分場次（舊資料）」篩選出真實 migration 前舊資料都確認過。閒置 10 分鐘／場次結束兩種惰性檢查（含「場次結束清除 staged 照片+Storage 檔案」「閒置後新照片正確忽略」「閒置後傳好了仍可用保留照片」）都用竄改 `order_last_activity_at`/`ends_at` 到過去的方式模擬並實測通過。**過程中順手修掉一個真實視覺 bug**：全站共用的浮動 LINE 聯絡按鈕（`layout.tsx`，`z-40`）會蓋住 `/live/confirm` 底部固定送出列，補上 `z-50` 解決，修完重新截圖確認解決。**測試環境限制、非功能缺陷**：本機沒有真實 LINE channel secret/access token，改用本機專用假密鑰 + HMAC 簽章模擬 webhook（簽章驗證邏輯本身是真的在跑，只是密鑰不是正式的）、以及一個經過使用者預先授權、測完已完全移除的臨時 `LIVE_TEST_BYPASS_DOWNLOAD` 繞過（讓 `downloadLineMessageContent` 不用真的呼叫 LINE API 就能測圖片上傳）——這代表「LINE 平台本身真的會把事件送到 webhook」這件事還沒有被驗證過，Staging 目前也還沒綁定真實 LINE OA，部署後第一次用真實帳號互動前這點需要留意。測試用的 `Utest*` 資料清理時發現 `service_role` 對 `community_line_bot_states` 沒有 DELETE 權限，少量測試列清不掉，已在上方「已知限制」小節附清理 SQL。`tsx`/`playwright-core` 測試完都已用 `--no-save` 解除安裝並確認 `package.json`/`package-lock.json` 只保留真正的 `tesseract.js`/`sharp` 移除差異；`scratch/` 已清空；本機伺服器與其所有子行程已確認停止、沒有殘留 headless Chrome 行程。已部署到 `pinkkkuin-staging.vercel.app` 並 curl 確認首頁/`/live/confirm`/webhook 簽章檢查/連線場次 API 都正常回應。
- **連線代購 LINE 下單改版 第二階段 round**（detail 見上方「LINE 圖片下單 + 社群連線訂單」一節）：`npx tsc --noEmit`/`npx eslint`（全部改動檔案）/`npm run build` 全乾淨，後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`。同樣用 playwright-core + 系統 Chrome 對本機 `npm run start` 跑過端對端測試：`/live/orders` 在 390×844 視窗下，未鎖定項目調數量/標記取消/儲存修改（局部更新、不整頁重載）、已鎖定項目（手動 PATCH 標記 `purchased_quantity` 模擬）正確顯示唯讀說明+沒有調整按鈕、過期 token 顯示友善頁面，全部截圖確認；直接呼叫 API 對已鎖定項目送修改/取消請求，確認兩者都回 `success:false` 且資料庫完全沒被改動；取消成功的項目資料庫確認是軟刪除（`order_status='cancelled'`，不是真的刪除資料列）。「查詢訂單」「取消訂單」兩個關鍵字都用本機模擬 webhook 測過，各自正確觸發 1 次回覆（同一支新函式），0 筆訂單時正確回 `order_query_empty` 不產生連結。後台「社群連線訂單」桌機截圖：「買到幾個」輸入框、展開表單 2x2 grid、批次購買套用按鈕已移除（DOM 查詢確認數量為 0），實際在畫面上填「買到 2 個」確認總價即時變化、購買狀態小圓點自動翻轉、資料庫確認真的寫入；「依客人統計」畫面確認「訂單總額」正確排除已取消訂單、改用客人填的單價計算。**過程中發現並修掉一個真實視覺 bug**：「買到」輸入框的 placeholder「未採買」在 54px 寬的框裡被裁切、視覺上像超出卡片邊框，改成單字 placeholder「—」+ 加寬到 60px 後重新截圖確認正常。**過程中發現並順手修正三個第一階段遺留、這次才發現的既有問題**（不是這輪新引入的 bug，是替換掉舊取消流程後順路發現的既有缺口）：會員中心「連線下單紀錄」頁面的 GET/DELETE 路由原本沒有 `order_status` 過濾且用舊的 `unit_price`/硬刪除/舊鎖定規則；後台「依客人統計」的「訂單總額」路由同樣只讀舊的 `unit_price`、沒有 `order_status` 過濾——三處都已修正，detail 見上方對應小節。**測試環境限制同第一階段**：本機沒有真實 LINE 憑證，webhook 用本機假密鑰模擬；Staging 還沒綁定真實 LINE OA，「LINE 平台真的會把事件送到 webhook」這件事仍未驗證。測試資料清乾淨（含這輪新增的 `Utest-stage2-*` 訂單與 Storage 照片，`community_livestream_orders`/Storage 零殘留；`community_line_bot_states` 殘留筆數比上次多 1 筆，同一個已知權限限制，同一組清理 SQL）；`tsx`/`playwright-core` 已解除安裝、`scratch/` 已清空、本機伺服器與 headless Chrome 行程已確認停止。已部署到 `pinkkkuin-staging.vercel.app`。
- **連線代購 LINE 下單改版 第三階段 round**（detail 見上方「LINE 圖片下單 + 社群連線訂單」一節）：新 migration `202610280001`（`seller_unit_price` 欄位 + 買到幾個上限 constraint）使用者已確認套用到 Staging 與正式環境後才動工。`npx tsc --noEmit`/`npx eslint`（全部改動檔案，含新增的 `livestream-pricing.ts`）/`npm run build` 全乾淨，後台 inline `<script>` 語法檢查 `ALL OK (4 blocks)`。本機模擬 webhook 完整跑過連線匯款全流程（用 4 種訂單狀態混合測試：未採買/部分採買/缺貨/未採買，共 4 筆，缺貨那筆正確被排除）：我要匯款 → 選連線（確認 `remit_step/remit_kind/remit_expected_amount/remit_order_ids` 狀態正確，金額算出 1250 = 1×100+4×250+1×150，缺貨的商品3不在清單內）→ 選中信銀行（`remit_step` 進到 `confirm_amount`）→ 我已經完成轉帳（進到 `await_last5`）→ 先測錯誤格式末五碼（4 碼，正確留在原步驟）→ 再測正確末五碼 → 狀態正確清空、資料庫確認 `community_livestream_remittances` 新增一筆（金額/銀行/末五碼都正確）、3 筆涵蓋訂單的 `remittance_id`/`payment_status` 正確更新、缺貨那筆完全沒被動到。另外測過：選「預購」正確回「尚未開放」且不異動任何狀態；完全沒有訂單時觸發「連線」不開始流程；全部都缺貨時回對應文案不開始流程；「取消匯款」在 `select_bank` 步驟正確逃生清空狀態，非流程中誤觸發「取消匯款」不會有任何反應。補強 1（買到幾個上限）：直接呼叫 API 填 999 確認被擋（回訊息帶實際訂購數量，資料庫沒被改動）、填合法值確認正常寫入；playwright 截圖確認後台前端填 999 自動 clamp 成訂購數量。後台「匯款紀錄」頁籤：刪除一筆有關聯訂單的匯款紀錄，確認**沒有像預期中那樣因外鍵限制失敗**（已修正）、關聯訂單正確解鎖（`remittance_id` 清空、`payment_status` 退回 `unpaid`）；手動新增一筆，確認正確連結 `remittance_id`；頁籤本身截圖確認客人列表、系統計算金額、未匯款金額都正確顯示（含一筆真實正式環境留下的舊資料「蔗（Lily）」，確認沒有被這輪改動影響）。`/live/orders` 頁面確認未匯款金額公式更新後數字正確（NT$400，對應唯一還沒匯款的部分採買項目）、鎖定說明文字正確區分「已採買」跟「已在匯款流程中」兩種。**測試環境限制同前兩階段**：本機沒有真實 LINE 憑證，webhook 用本機假密鑰模擬；Staging 還沒綁定真實 LINE OA；Quick Reply/postback 按鈕在真實 LINE App 上的顯示效果完全沒有驗證過，只確認了程式邏輯跟訊息格式正確。測試資料（含收款帳號設定的測試值）清乾淨：`community_livestream_orders`/`community_livestream_remittances`/Storage 全部確認零殘留，`community_line_bot_states` 殘留 16 筆（同一個已知權限限制，同一組清理 SQL）；收款帳號設定已還原成測試前的空白狀態；`tsx`/`playwright-core` 已解除安裝、`scratch/` 已清空、本機伺服器與 headless Chrome 行程已確認停止。**還沒部署到 Staging**（使用者這輪明確要求不部署正式環境，Staging 部署會在這份報告之後進行）。


## Next round

- **預購獨立流程：系列管理 round**：資料庫層/API 層全部測過並 PASS（系列刪除保護、webhook 改接 `product_series`、`add_to_preorder_list` 累加語意、「預購系列管理」CRUD round-trip、系列 IP 多選 round-trip，共四輪 live 測試），**使用者已確認部署到 Staging 後實際畫面（含主圖上傳、整頁改版視覺比對）都沒問題**——這個系列的 round 已經收尾，不用再追蹤。
- **預購獨立流程 第四期剩下的部分（前台購物體驗）**：第三期前台門禁已完成（見上方 Verification），第四期原本規劃的範圍裡還沒做的部分——獨立的「預購清單」檢視/編輯 UI（目前只有 `/category/preorder` 的「加入」按鈕這個單向動作，會員自己查看/調整/移除清單項目的畫面還沒做，也還沒有送出登記、呼叫 `create_preorder_registration()` 的前台入口）；移除 `/products` 全商品頁（9 處引用待改，第三期已經確認過 `/products` 本身目前仍未加門禁，這是已知留著的缺口，跟移除它是同一塊待辦）；會員訂單列表要重新確認能正常顯示無收件資訊的預購登記訂單的實際畫面（第一期已確認資料層沒問題，前端畫面還沒重新檢查過)。這幾塊要先跟使用者確認範圍怎麼切，不要自己假設。
- **第三期驗證方法上學到的一點，之後任何「驗證資料有沒有洩漏」的任務都要記住**：`next dev` 的原始 HTTP 回應會夾帶額外的 fetch 除錯資訊（序列化原始 Supabase REST 回應給開發工具面板用），拿 dev 模式測出來的結果判斷「有沒有洩漏」會有假陽性風險——這類驗證一律要對著 `npm run build && npm run start` 的 production build 測，不能只在 `npm run dev` 底下測完就下結論。
- **後台形狀統一 round 的後續**：這輪範圍限定「系列管理 + 商品管理（含批量新增商品）」，調查過程中發現幾個這次刻意沒動的候選項目，見上方「後台輸入框/按鈕/膠囊按鈕形狀統一」小節的「建議之後優先處理的其他區塊」清單——按優先度大致是：(1) `.status-pill` 重複定義的技術債清理（跟形狀統一無關，但順手可以一起處理）；(2) `.dynamic-row input/select`（叫貨/客戶訂單批次列）補齊到跟這輪 `.product-batch-row`/`.series-batch-row` 一樣的標準；(3) 搜尋/篩選列系統（`.product-filter-card` 等）要不要也拉齊到 modal 標準——這個範圍較大，建議另外開一輪明確討論，不要預設沿用這輪的結論；(4) 商品標籤管理頁面本身（`.product-tag-status`/`.product-tag-preview-pill`）這次沒有點名所以沒碰。另外部署到 Staging 後麻煩實際看一次畫面，確認形狀改動視覺上符合預期（這個環境沒有瀏覽器工具，只驗證了 CSS 數值本身跟共用規則沒被波及）。
- **預購獨立流程 第三/四期（前台真正門禁 + 獨立預購清單 UI）**：首頁預購區塊／商品詳情頁／新的搜尋結果頁的伺服器端資料篩選（目前只有 `/category/preorder` 一個入口做了專用資料讀取，其餘頁面的「預購商品只對已綁定 LINE 的會員可見」這個核心門禁要求還沒實作）；移除 `/products` 全商品頁（9 處引用待改，清單在原始調查結果裡）；獨立的「預購清單」檢視/編輯 UI（跟現貨購物車分開）——目前只有「加入」這個單向動作，還沒有讓會員自己查看/調整/移除清單項目的畫面；會員訂單列表要確認能正常顯示無收件資訊的預購登記訂單（第一期已確認資料層沒問題，前端畫面還沒重新檢查）。這幾塊在跟使用者確認「系列管理+前台改版」跟原本規劃的第三/四期之間的範圍如何銜接之前，不要自己假設已經涵蓋。
- **Backend-wide mobile UX fixes**: do the real on-device check (375px-ish width) — **STAGING badge and the floating 修改密碼/登出 buttons no longer exist as separate elements (see the dedicated topbar/sidebar section above) — the two checks that used to be here about them overlapping other content are obsolete and have been removed; the equivalent new checks (sidebar title showing "麗麗後台-測試" without wrapping, the two buttons sitting in the topbar without squeezing the bell/globe icons) are listed in that section's own verification notes instead, not duplicated here.** mobile nav showing only 社群管理 (社群訂單/社群名單/面交管理/社群連線訂單), topbar showing only the hamburger (回到主選單/調整模塊順序/開啟中分頁標籤列 all hidden), search rows (會員管理/記事本管理/訂單明細/出貨申請/社群連線訂單) fitting the search box + icon-only 搜尋/清除 buttons on one line, 社群連線訂單's own toolbar (關鍵字設定/訊息文案設定/收款帳號設定/匯入/匯出/重新整理, 6 buttons) fitting all of them icon-only on one row, its 購買/匯款 batch groups sitting side by side, its "共 N 筆・已選 N 筆" line reading as one merged block with tighter surrounding whitespace, the sidebar starting closed on load / opening to a no-wrap-fitting width / closing on an outside tap / not closing on a menu-item tap, and at least one other page still looks correct at the same width and unchanged on desktop. Record the result here. Longer-term, `.topbar`/`.topbar-right` still have zero *structural* mobile handling (only specific pieces were selectively hidden; `.sidebar` itself now has its own dedicated open/close/width behavior, see above) — full responsive collapse of the topbar is real scope for the larger "後台 app 化" initiative, not done yet. Also worth deciding: should mobile eventually get a "switch to full nav" escape hatch, or is community-only intentional long-term? `openTab()`'s "open tabs only ever grow" characteristic (see dedicated bullet above) is a known non-issue, not something that needs fixing unless it starts causing a real problem.
- **連線代購 LINE 下單改版 第一、二、三階段收尾**：三個階段都已完成並部署 Staging（第三階段「預購」匯款仍明確排除在範圍外，資料來源/流程還沒設計）。Staging 資料庫有少量測試殘留（`community_line_bot_states` 累計 16 筆、`community_livestream_sessions` 2 筆 `Utest` 開頭的列，因為 `service_role` 對 `community_line_bot_states` 沒有 DELETE 權限刪不掉）——見上方「已知限制」小節的清理 SQL，使用者方便時可以執行；不影響任何功能。三輪所有測試都是在本機 `npm run start` + HMAC 簽章模擬 webhook 進行（Staging 沒有綁定真實 LINE OA，無法端對端測試），部署到 Staging 後建議找時間用真實 LINE 帳號（或 Rich Menu 連結單一測試帳號，照下方「⚠️ Rich Menu」小節的方式，避免影響全部 1,546 位好友）實際走一次「我要下單→傳照片→傳好了→網頁確認送出→查詢/取消訂單→後台採買→我要匯款→選連線→選銀行→轉帳→末五碼」全流程，特別留意 LINE Quick Reply/postback 按鈕的真實顯示效果（本機模擬只驗證了程式邏輯跟訊息格式，沒有人眼看過真實 LINE App 畫面）。
- **Backend PWA Phase 1**: do the actual on-device check (open Staging on a phone while logged in, confirm "加入主畫面"/"安裝應用程式" appears and that launching from the installed icon has no browser chrome). Decide whether the login page also needs the manifest/meta tags (see "Known gap" in the dedicated section above) so install is offered even before logging in. Swap the placeholder icons for real logo art whenever that's ready — same filenames/paths, so it's a drop-in replacement. Actual layout/UX redesign for the backend app experience is a separate, later phase — not started.
- Confirm the `202609230002_community_line_notifications.sql` migration has been applied to Staging, then run the 3 live manual notification tests (see above) and record the result here.
- Confirm the `202609240001_community_notebooks_metadata.sql` migration has been applied to Staging, then run the 記事本管理時間設定/篩選 test above and record the result here.
- ~~Real delete for `community_orders`/`community_order_items` still has no DB capability~~ **此條已過時，見下方「Supabase 函式權限盤點 + `delete_community_order` 補建（有保護版）」小節**：整筆刪除其實早就有 `delete_community_order` RPC 可用（`src/app/api/backend/community/orders/route.ts` 的 `DELETE` 方法已經在呼叫它），只是 Staging 的函式定義沒有留下對應的 migration 檔案、Production 根本沒有這支函式——這次已經補成一份有保護（擋掉已有匯款/退款/出貨/面交歷史的訂單）的版本，SQL 待使用者套用。`delete_community_order_item`（單筆刪除，最後一項連帶刪整筆訂單）則完全沒有這層保護，是這次順手發現、刻意沒動的既有風險，見同一小節。
- Frontend "Next round" items from before this round are believed done (see Community frontend UI above) — re-confirm against the actual list if anything was missed: simplify frontend status wording ✅, clearer success feedback ✅, short process guide ✅, pending-work summary on the backend ✅, mobile/tablet big-card layout ✅ (this round).
- Underpayment/overpayment flows intentionally not touched.
- Decide whether a full per-send audit trail for 賣貨便可下單 notifications is actually needed (see 發送時間 field limitation above) — if yes, needs a new append-only table (migration), not built yet pending that decision.
- 社群連線訂單's hard-delete (backend button + 功能六's LINE self-cancel) doesn't clean up the row's photo in the private `community-livestream-photos` bucket — it's just left orphaned. Not addressed, flagged as a known gap; low priority unless storage cost/clutter becomes an actual concern.
- 功能六's self-cancel has no audit trail either (same "hard delete, no log" choice as the backend delete button) — revisit alongside the delete/audit question above if the business ever needs to know what got cancelled and when.
- **會員系統改版 第一段**: deployed to Staging and Production; Staging's full "needs a real account" test list (same-`user.id` login across methods, Google duplicate-account gate's two branches, livestream-order ownership/cancel gating, password change, LINE unbind) all PASS — see Verification log below. **Production is only partially re-verified**: `/auth/callback` no-code/provider-error/bad-code PASS; livestream-order ownership/cancel, password change, and Google/LINE unbind's "not linked" branch are still blocked — they need the Production `SUPABASE_SERVICE_ROLE_KEY` to safely create/clean up isolated test data the same way Staging's round did, and pulling that via `vercel env pull --environment=production` was blocked by the auto-mode permission classifier (sensitive-action block, not attempted around). Needs the user to either run that pull themselves and hand over a throwaway `.env.production.tmp`, or explicitly approve the pull, before those three Production checks can run. `MEMBER_SIGNUP_ENABLED` is gone (see 網站功能開關 section) — no longer part of this setup. Remittance reporting for 連線下單 stays LINE-only by design, not a gap to fix.
- **遷移 第一階段（商品列表讀取 + 商品標籤管理 + 擺攤/連線時程 + 品牌管理設定）**: code-complete on `official-next`, not deployed anywhere yet (see dedicated section above). Once deployed: open the real Staging `/backend` in an actual browser and click through — 商品標籤管理頁籤的新增/編輯/刪除/拖曳排序/啟用停用切換，確認「儲存標籤設定」按鈕存完之後畫面跟 Supabase 真的一致；擺攤時程/連線時程頁籤的新增/編輯/刪除，確認時程卡片畫面正確反映；品牌管理整包四個分頁（品牌/素材/首頁/資訊）的每一顆儲存按鈕，確認 Logo/浮水印/文字圖/公告/輪播/首頁區塊/導覽列/側邊欄模組順序/商品預設圖，這些全部存完之後重新整理頁面會正確讀回來（不是只在當下畫面看起來對，是真的寫進 Supabase）；確認 `/products`/`/category/in_stock`/`/category/preorder`、首頁、網站外觀（Logo/Banner/公告/導覽列）這些前台頁面在後台改了品牌/標籤/時程設定之後會正確反映最新內容；確認就算刻意斷開 Apps Script（例如改錯 `API_URL`）這四塊的畫面還是能正常載入跟存檔，驗證真的不再依賴 Apps Script 了。叫貨處管理、三個叫貨/訂單明細頁籤當時留到下一階段，這輪完全沒動——**已經在下面的「遷移 第二階段」round 接著做完**，該輪自己的瀏覽器驗證項目見那條 Next round 條目，這裡不重複列。另外也要補實測 `stall_schedules`/`connection_schedules` 目前沒有公開讀取 RLS policy 這個既有缺口（見上方該輪說明）會不會在未來某次改動後被不小心踩到——這次確認過目前還是靠 service-role key 繞過 RLS 正常運作，沒有急迫性，但值得找時間補上對照 `schedule_settings` 那樣的 public select policy。
- **網站功能開關**: code-complete (6 flags + maintenance-window scheduling + single-switch UI + horizontal table-row layout) and verified locally only — not deployed to Staging or Production yet. Once deployed: visually confirm the new iOS-style switch's actual look/click behavior in a real browser (the status pill should visibly NOT respond to clicks anymore), confirm the table-row layout actually looks like a table on a wide screen and collapses to stacked rows on a real narrow/mobile viewport (CSS was only verified to parse correctly, never rendered), confirm the 4 new product-browsing flags' disabled notices render correctly on `/products`/`/category/{preorder,in_stock,live_order}`/a real product detail page, and spot-check a maintenance-window save/restore cycle against the live deployment (the Taiwan-time +8h conversion was only verified against the local machine's own UTC clock, not a real Vercel-deployed instance).
- **遷移 第二階段（叫貨處管理 + 廠商/購物網站/客戶訂單明細）**: code-complete on `official-next`, not deployed anywhere yet (see dedicated section above). Once deployed: open the real Staging `/backend` in an actual browser and click through — 叫貨處管理頁籤的廠商/購物網站新增/編輯/刪除；廠商叫貨明細的批次新增商品、單筆/批次編輯商品、刪除商品、刪除整筆訂貨單、出貨狀態切換（整筆跟單一商品兩種）；購物網站叫貨明細同一套 UI 共用同樣要測一次；客戶訂單明細（`CUSTOMER_ORDER_SOURCE_ID` 篩選出來的那組）要確認畫面上看到的筆數跟分流邏輯正確，沒有把廠商/網站訂單混進去、也沒有漏掉真正的客戶訂單；確認訂單編號/追蹤編號/出貨狀態這些欄位存檔後重新整理頁面會正確讀回來（這條特別重要——程式碼邏輯已經用逐字複製的 `processAPIData()` 驗證過，但沒有人在真實瀏覽器裡實際看過畫面是否如預期）；確認就算刻意斷開 Apps Script 這三塊還是能正常載入跟存檔。順便決定要不要把現在已經沒有任何呼叫者的 `fetchAPI()` 這支函式整個刪掉（這輪跟上一輪都沒有被要求做這件事，刻意保留，之後想清理再處理）。帳表管理留到之後，這輪完全沒動。
- **現貨/預購商品管理改走 Supabase**: the save/delete migration itself is deployed to Staging (`pinkkkuin-staging.vercel.app`); the follow-up performance round (single-save parallelization + batch API) and the loading-overlay-removal/optimistic-update round (see the dedicated section above and the Verification log) are **code-complete but deploy status as of this document should be re-checked directly against Staging, not assumed** (see the note at the end of the 後台頂部 round's Verification entry below — local git history and what's actually live on Vercel are not reliably in sync in this project's workflow). None of the three rounds has **ever been clicked through in a real browser** (no browser tool in this environment). Once confirmed deployed: open the real Staging `/backend` in an actual browser and click through 新增/編輯/刪除 for both tabs, batch add/edit/delete/active-toggle, and the per-row 規格 editor — confirm single-item save's network panel shows the categories/variants/images requests firing in parallel (not sequential), confirm a batch operation now shows roughly one request instead of N, confirm the loading spinner/toast messages (including the new partial-failure toasts) still look right; confirm the "處理中" overlay no longer appears at all for any save/delete/batch action and that a deliberately-failed save/delete visually reverts to the pre-edit state with an error toast (not just logically — the Node `vm` test harness proved the logic, not the rendered DOM); confirm `/products`/`/category/in_stock`/`/category/preorder` on the storefront reflect backend edits correctly; confirm 帳表管理 (still on Apps Script — the only piece of the original 4-block "後台總覽/叫貨/帳表" cluster left untouched; 商品標籤管理/擺攤連線時程/品牌管理設定 moved off Apps Script in "遷移 第一階段" and 叫貨處管理/廠商·購物網站·客戶訂單明細 moved off in "遷移 第二階段", both sections above) is unaffected. **Production migration is a separate future round**, gated on first doing the same Sheet-vs-Supabase reconciliation against Production's own Google Sheet (see the dedicated section above) — not started. Known, deliberately-not-fixed issue carried forward: `ensureTagsByNames` (product **tag** creation, not product save) still generates ids with the same `Date.now() + Math.random()` float pattern that caused the id-mismatch bug found during the original data reconciliation — out of scope since 商品標籤管理 itself wasn't touched, but worth fixing if that area is ever migrated too.
- **後台頂部：STAGING 標示併入標題 + 修改密碼/登出移到頂部列**: code-complete, verified via isolated Node tests against the actual extracted/injected source (see dedicated section above), but **never clicked through in a real browser**. Once on Staging: confirm the sidebar title actually reads "麗麗後台-測試" there and plain "麗麗後台" on whatever is currently serving as Production's backend, confirm 修改密碼/登出 visually sit in the topbar between 調整模塊順序 and the bell icon without wrapping or overlapping on both desktop and a real narrow mobile viewport (icon-only on mobile, per the new `.topbar-account-btn .btn-label` rule), and confirm both buttons' actual click behavior (password-change modal, logout) still works exactly as before now that they're no longer the separately-injected fixed-position element they used to be.
- **商品詳情頁/卡片整體優化（規格圖片、特價、文案、排版）**: code-complete on `official-next`, not deployed anywhere yet (see dedicated section above). **Priority 0 — apply `202610140001_product_variant_images_and_original_price.sql` to Staging before/immediately after deploy**: without it the fallback logic keeps existing product-list/save features working, but 特價 and 規格專屬圖片 themselves cannot function at all until the columns exist. Once deployed and migrated, open real Staging `/backend` and the storefront in an actual browser and click through — none of this round's visual changes have been seen rendered (no browser tool in this environment): **後台商品圖片編輯區當時的「指定規格」下拉選單已經在「商品編輯表單重排版」round 整個換掉，改成規格表格裡的小縮圖挑選面板——這條驗證項目已經過時，實際驗證內容見下面那個新 round 自己的 Next round 條目，這裡不重複列**；卡片列表頁圖片手動滑動（手機觸控滑動、桌機 hover 才出現左右箭頭、一排小圓點）且單圖商品沒有箭頭/圓點；詳情頁點規格按鈕，有專屬圖的規格大圖立刻切換、沒有的維持原圖不跳動；後台填「原價」且大於目前售價時卡片與詳情頁都正確顯示劃線價＋特價，沒填維持原本單一價格；用瀏覽器 devtools 實際檢查規格按鈕文字 computed font-weight 是否真的是 900、視覺粗細跟價格/標題是否一致（這是這輪 CSS cascade-layers 修復的最終視覺驗證，目前只驗證了編譯後 CSS 內容本身，沒有人眼看過渲染結果）；複製商品連結按鈕複製出來的網址貼到瀏覽器能直接開到該商品；`/contact`、`/community-orders` 頁面上的 LINE/IG 連結在後台「品牌管理」改了之後前台正確反映新連結；商品圖片確實變正方形、「尚無圖片」灰框也是正方形、整體版面沒有被拉高（圖片欄變窄、價格卡變寬的視覺比例是否好看需要人工確認，目前的 grid 欄位比例 `0.46fr/0.54fr` 是換算值不是量出來的）；詳情頁標題變小且不是 font-black、`AddToCartButton` 價格顏色變深（`#ec4899`），確認價格視覺上明顯比標題更突出——這是這整組排版調整的最終目標。另外有一個本輪確認過的落差留給使用者參考、非 bug：`notice` 欄位在 Supabase 版 product-sync/storefront 程式碼裡完全不存在（只存在於舊的 TS 型別跟靜態 fallback 樣本資料），如果「特別須知」這個欄位目前在後台/前台其實是透過別的欄位名稱實作、或者根本還沒接上，需要另外確認後再決定要不要補。
- **商品編輯表單重排版 + 規格承接庫存/價格 + 一次保存**：code-complete on `official-next`，還沒部署（see dedicated section above）。**部署前務必先套用 `202610150001_product_variant_cost_and_sale_price.sql`**（連同確認 `202610140001` 也已經套用），沒套用的話規格層級的成本價/原價會安靜存不進去、既有商品的回填也不會發生。套用並部署後，開真實 Staging `/backend` 用瀏覽器實際點過一輪——這輪完全沒有被人眼看過渲染結果：編輯表單整體排版是否真的照 Artifact 草圖（名稱/描述同一行＋右側單一上下架按鈕、IP/類別同一行、圖片橫向排列只有垃圾桶圖示、規格表格欄位順序）；規格表格的新增/刪除規格列、每個規格填成本價/特價/原價/庫存/連結存檔後重新整理畫面正確讀回來；規格小縮圖點擊彈出的面板實際互動（列出已上傳圖片、點選指定、「清除」按鈕只在已指定時出現，多個規格分別指定不同縮圖後實際存檔、detail 頁面規格切換時對應圖片正確跳轉——這部分跟上一輪的「規格專屬圖片」功能是同一份底層資料，這輪只是換了個挑選入口）；故意刻意存檔失敗時（例如可以暫時擋掉網路、或在規格表格留一個空規格名稱觀察行為）toast 訊息是否真的講出哪裡失敗，不是通用訊息；多規格商品卡片列表頁正確顯示「NT$最低價 起」、QuickView 跟卡片的特價顯示一致；既有舊商品（套用 migration 前就存在的）打開新表單時，規格列的成本價/原價是不是真的被回填成原本商品層級的值（不是顯示 0/空白）——這條特別重要，是這輪跟使用者確認過的資料搬移決定，要實際打開一個真的有填過原價的舊商品驗證。另外兩個已知、刻意沒處理的缺口留給使用者判斷是否要排進之後的 round：(1) 後台「批量更新定價/成本價」這個 prompt 式批次工具，現在幾乎所有商品的規格都已經有真正的 `price`，這個工具的 `product.listPrice ?? ...` fallback 不會再被觸發，事實上已經失效（不是算錯、是完全改不動任何東西）；(2) 批量新增商品目前還是商品層級成本價/定價/庫存單一輸入，不能在批次新增時就設定多規格——新增後要用這次重做的編輯表單另外補規格。
- **預購獨立流程 第一、二期（地基 + LINE 機器人）**：code-complete on `official-next`，還沒部署（see dedicated section above）。migration 已套用、新表/新 RPC 已補測過；第二期的 webhook 訊息解析/產生連結工具/兩個設定編輯畫面也都做完並對真實 Staging 專案測過（撞詞風險的 73 項測試、11 項 live 測試，見上面的 Verification log）——這些待辦都已完成，不用再重複。**部署前除了既有 migration，還需要在 Vercel 新增環境變數 `LINE_OA_BASIC_ID`**（官方帳號的 Basic ID）。LINE webhook 本身因為本機沒有 `LINE_CHANNEL_SECRET` 一直沒能做端對端 HTTP 測試，部署後第一件事是**用真實 LINE 官方帳號實際測一輪**：產生一條真的預購連結、用真實 LINE 帳號點擊發送、確認客人端收到的 Flex 卡片長相/「進入」按鈕能不能正常導到商品頁並直接登入、確認既有社群連線訂單功能（下單/匯款/取消等六組關鍵字）完全沒有被這次改動影響（這是調查階段點名的最大風險，程式碼邏輯已經用 73 項測試驗證過不會撞詞，但真正跟 LINE 官方帳號互動還沒有人做過）。接下來照已經確認過的順序進行**第三期（前台門禁：首頁預購區塊／`/category/preorder`／商品詳情頁三處都要在伺服器端判斷完資格才決定要不要把預購商品資料放進任何 client component 的 props，不是只加一個顯示判斷；新增獨立搜尋結果頁）**——這一期要特別驗證「view-source/網路頁籤真的看不到預購商品資料」，不是只驗證畫面上看不到；現在已經有第二期做好的綁定流程，第三期開始前可以先手動建一個真的綁定帳號，實測門禁對「有綁定」跟「沒綁定」兩種身份是否真的生效。最後是**第四期（前台購物體驗：移除 `/products` 的 9 處引用——清單已經在調查報告裡列完整；獨立「預購清單」Provider/UI/送出流程；確認會員中心「我的訂單」顯示預購登記訂單的畫面，這塊調查階段已經確認幾乎不需要改動）**。

## Fixed deployment rules

- `pinkkkuin-staging.vercel.app` belongs only to `official-next`.
- `pinkkkuin-community-orders.vercel.app` belongs only to `community-orders`.
- Never deploy Production or run Production migrations without explicit approval.

## Backend submodule safety

- `.backend-product-publish` is a separate repository.
- Work on detached HEAD and push with `git push origin HEAD:backend-staging`.
- Do not check out the diverged local `backend-staging` branch.
