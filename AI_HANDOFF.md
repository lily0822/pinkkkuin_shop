# AI Handoff — Pinkkkuin Staging

> 這份文件只保留「目前現況」，不是逐輪開發日誌。歷史決策/測試細節請查 `git log`／舊 commit message。
> 每次改完一輪工作，請直接修改對應小節成最新狀態（取代，不要在文件尾端加新的一輪記錄）。
> 最近一次整份重寫：2026-11-17（原檔案 2083 行/723KB，逐輪累積從未清理，這次照使用者要求重新整理）。

## 部署狀態查法（務必先看）

本專案的部署紀錄常常跟本機 git 歷史不同步（`vercel deploy` 是從本機狀態直接部署，不是 git 整合觸發），**不要假設「我剛剛做的這輪一定已經上 Staging」**，請用下列方式之一確認實際現況：
- `vercel ls` / `vercel alias ls`（看 `pinkkkuin-staging.vercel.app`、`pinkkkuin-shop.vercel.app` 目前各指向哪個 deployment）
- 直接 `curl`/開瀏覽器看 Staging 上某個新功能是否存在

下面每個小節寫的是「程式碼現況」，標註「已部署 Staging」的表示在那一輪工作結束時確認過；沒有特別標註的，部署狀態請重新核對。**Production 永遠需要明確核准才能動**，目前 Production 落後 Staging 很多輪，見文末「Production 現況」。

## 環境與分支

- Storefront repo 分支：`official-next`；Staging alias `pinkkkuin-staging.vercel.app`；Production `pinkkkuin-shop.vercel.app`。
- 後台子模組 `.backend-product-publish`：獨立 repo，工作時用 detached HEAD，`git push origin HEAD:backend-staging`；**不要 checkout 本機已經分岔的 `backend-staging` 分支**。
- 部署注意：不要從 `git worktree` 資料夾部署（Vercel 會卡在 Building）；需要「只含已提交內容」的乾淨版本時，用 `git archive <commit>` 匯出到沒有 `.git` 的資料夾（子模組要另外用 `git -C .backend-product-publish archive <commit>` 匯出，`git archive` 不會帶出 submodule 內容），複製 `.vercel/project.json` 進去再 `vercel deploy`。

---

## 一、後台統一新外觀（全站，已完成 10 輪，已部署 Staging，等待使用者整體驗收）

整個後台已經從舊的深色/飽和粉色風格，換成淺色系新外觀（粉白底 `#fdf5f8`／白卡片／淡邊線／主色 `#d9467e`／Noto Sans TC），鐵則「只改 CSS/class/HTML 包裝，不動 JS 函式/事件/id/onclick/data-\*」。範圍涵蓋：全域樣式、匯款紀錄頁、社群連線訂單頁、訂單管理/客戶訂單明細頁、商品管理四頁、社群管理四頁、運營管理四頁（數據總覽/匯率報表/品牌管理/網站功能開關）、叫貨管理四頁＋擺攤連線管理兩頁、帳表管理、全站收尾（toast/歡迎頁/手機選單/離線提示等零星殘留色碼）。

**累積待確認清單（使用者尚未逐項回覆，下一輪若要繼續美化可以從這裡挑）**：
- 買到/沒買到按鈕、刪除 hover 紅色、`.btn-success`/`.btn-danger`/`.btn-line`/`.btn-action-edit`/`.btn-action-delete` 全站共用按鈕色，要不要也統一。
- 扭蛋徽章、匯款結算小標籤的 inline 寫死色碼（在 JS 字串裡，沒有一起處理）。
- 匯款紀錄頁「未核對/全部」卡片在數字為 0 時的 opacity 判斷（目前沒有計算這兩類的人數）。
- 出貨/面交狀態下拉（`COMMUNITY_SHIPMENT_STATUS_OPTIONS`/`COMMUNITY_MEETUP_STATUS_OPTIONS`）目前都落在中性灰色（`communityStatusTone` 沒有收錄這些狀態值）。
- 商品頁圖片上傳/拖曳排序/預覽元件（含 logo 裁切圈）寫死色碼，風險較高，刻意留到之後處理。
- 匯率報表 JPY/CNY 數字顏色區分（已拿掉，使用者未決定是否要補）。
- 手機 390/360px 從未提供實機截圖，所有輪次都只是 CSS 推導，建議挑幾頁實機看一次。
- `.status-pill` 這個 class 名稱在檔案裡被定義兩次（技術債，跟外觀統一無關，建議找時間合併）。

---

## 一之二、後台 UI 精簡／統一規則（只改後台，前台不動；第一～三輪已完成）

目標：後台只有使用者一人用（Android 手機，OPPO Find X9s，CSS 寬度約 405～420），要求手機畫面精簡、控件不要無意義地大，第三輪另外加上全站色彩/搜尋列/按鈕文字/圖示化等統一規則。只改 `.backend-product-publish/lily-backend.html`，**前台/API 完全沒有碰**（第二輪黑名單部分額外改了 `src/lib/blacklist.ts`／`src/app/api/backend/blacklist/route.ts`／一支 SQL，見下方），桌機（>720px）用 headless Chrome 截圖比對確認除了明列的項目外沒有變化。子模組 commit（第一輪 `1c2c0ba`、第二輪 `372b88c`、第三輪 `ea2b004`、第三輪補齊 `78e279b`）**都只留在本機，沒有推送到任何遠端**（含 `backend-staging`）。

**第一輪（訂單/會員表 + 全站控件間距）**：訂單管理表／會員管理表改 CSS Grid 卡片（拿掉固定欄＋橫向捲動，顧客姓名/手機/收件人/配送方式四欄本來就在既有「明細」展開列呈現，沒有拿掉功能，`renderStorefrontOrders()`/`renderBackendMembers()` 原封不動）；頂部工具列一列最多 3 顆＋ellipsis；`.btn` 36→32px；輸入框字體 16→14px；彈窗短欄位改兩欄/三欄並排（新增 `form-row-2col`/`form-row-3col`/`product-batch-field-wide` 標記 class）；頂部列 62→52px、底部導覽 76→60px；其餘約 30 張表格只縮小儲存格內距。

**第二輪（網站功能開關／黑名單管理／匯率報表／品牌管理，逐頁精修）**：
- **網站功能開關**：手機版隱藏說明灰字；維護開始/結束兩個欄位維持同一行（蓋掉既有 860px 那條會改回直向堆疊的規則）；欄位標籤的括號補充文字（例如「（台灣時間，可留空）」）手機版隱藏，新增可重用的 `.mobile-hide-note` class。
- **黑名單管理**（桌機＋手機都改，是這輪唯二明列允許桌機改動的頁面之一）：拿掉「類型」欄，改成姓名／手機／Email／ATM逾期／包裹未取／狀態／最後更新／操作 8 欄；新增搜尋框（姓名/手機/Email 關鍵字，前端即時篩選，不打 API）；手動加入黑名單表單新增 Email 欄位（手機、Email 至少填一項）；同一人的手機列與 Email 列用新增的 `pair_key` 欄位關聯，後台列表自動合併顯示成一筆（計次取兩邊較大值，純顯示邏輯，不影響結帳比對），手動解除會連同 pair 的兩列一起解除。手機版改 CSS Grid 卡片。**資料庫**：`supabase/manual-fixes/202611180002_blacklist_pair_key.sql`（只加 `pair_key` 欄位，沒有新函式，不適用 AGENTS.md 第 12 條）——**Staging 待使用者套用／Production 未套，套用前黑名單合併顯示不會生效（沒有欄位可關聯，但單獨手機或單獨 Email 加入完全不受影響）**。後端程式（`src/lib/blacklist.ts`／`src/app/api/backend/blacklist/route.ts`）已經可以處理有無這個欄位的情況（查詢時 `pair_key` 是 `null` 就當獨立一筆，不會噴錯），所以程式可以先部署、SQL 之後再補。
- **匯率報表**：移除側邊欄選單入口（含手機版「更多」選單，因為手機選單是直接讀側邊欄 DOM `.submenu-item[data-module-item-key]` 動態生出來的，同一個地方改掉兩邊都生效）。確認過這個頁面是純展示用的即時匯率表（直接打公開 API `open.er-api.com`），沒有被叫貨/帳務/商品任何模組引用、沒有排程工作依賴它，所以**程式碼／`#section-exchange-rates`／`initExchangeRates()`／`fetchExchangeRates()` 全部保留，只是拿掉入口**。
- **品牌管理**：4 個頂層分頁改名「品牌識別/首頁內容/圖片素材/網站資訊」→「LOGO/首頁/圖片/聯絡」（桌機＋手機都改，是這輪唯二明列允許桌機改動的另一項）；手機版頂層 4 分頁＋子分頁（公告內容/Banner/導覽列）都改成不會橫向捲動的等分格狀（原本桌機跟手機共用的 `overflow-x:auto` 寫法手機版蓋掉）；子分頁膠囊手機版改小圓角長方形；LOGO 圖庫縮圖手機版改圓形（含無圖佔位）；商店名稱／英文品牌名稱手機版改同一行各半（新增 `.brand-name-row`，預設 `display:contents` 不影響桌機）；**公告內容**手機版改成「排序徽章＋標題＋展開箭頭」摘要列，點了才展開完整欄位（刪除鈕維持可操作，只是手機版挪到卡片右上角，不會因為收合就不能刪）；**桌機版把「排序」欄位移到第一個**（原本「公告名稱／備註」排第一個），是這頁唯一的桌機改動；**Banner**手機版縮圖改圓角正方形（前台 Banner 本身就是 `aspect-square`，這裡是貼近前台比例）＋可點擊放大預覽（新增 `#appearance-image-lightbox` 全域 overlay，只在 ≤720px 寬度才會觸發，桌機點縮圖沒有任何行為，完全不變）；展開按鈕文字（「收合／展開」）手機版只顯示箭頭符號、桌機維持文字＋符號都顯示；**導覽列**手機版還原成單行（把手／名稱／狀態／上下箭頭都同一行，蓋掉既有 920px 那條會拆成兩行的規則），欄位標頭文字（導覽名稱/狀態/備用排序）手機版隱藏。
- **驗證方式**：後台 inline `<script>` 4 個區塊 `node --check` 通過、花括號配對正確；`npm run build`/`npx eslint` 乾淨；臨時安裝 `playwright-core`（裝卸都 `--no-save`，`md5sum` 比對 `package.json`/`package-lock.json` 前後一致）驅動系統 Chrome，本機靜態伺服器開啟 `lily-backend.html`，對 4 個頁面（含品牌管理 4 個子畫面）分別截圖 390×900（手機）與 1280×900（桌機）比對。截圖過程中抓到並修掉 3 個真實排版 bug：①黑名單手機卡片一開始欄位被切到看不見，根因是 `.table-wrapper table{min-width:720px}` 這條既有全站規則蓋過了新的 `width:100%`，改用 `.table-wrapper .blacklist-table` 提高選擇器優先度解決；②黑名單手機卡片的兩個計次欄位一開始用 `1fr auto` 導致一欄過寬一欄被擠出畫面外，改成 `1fr 1fr`；③公告內容的手機摘要列一開始忘記設定桌機預設 `display:none`，導致桌機版多跑出一條沒有樣式的摘要列，已補上。
**第三輪（全站統一規則 R1～R10 ＋第 5～18 頁精修，commit `ea2b004`）**：

- **全站規則（電腦＋手機都套用）**：
  - **R1 色彩全站淡一級**：新增語意變數 `--primary-color`(`#e57ba0`，原 `#d9467e`)／`--primary-hover`(`#cf5d88`)／`--danger-color`(`#dc7b8b`)／`--danger-hover`／`--success-color`(`#58b585`)／`--success-hover`／`--line-color`(`#4fcf8a`)／`--line-hover`／`--toggle-on-color`，`.btn-success`/`.btn-danger`/`.btn-line`/`.btn-action-edit`（原本藍色 `#3b82f6` 拿掉改中性灰）/`.btn-action-delete`、網站功能開關的開關顏色（原本借用 `--status-success-fg`，這輪拆成獨立的 `--toggle-on-color`，不影響既有狀態徽章的綠色）、`theme-color` meta、約 20 處散落硬編碼色碼（`#ec4899`/`#16a34a`/`#dc2626` 等）全部改接變數或新色號。**商品標籤（IP／類別）依資料決定的色塊完全沒動**，確認過那些 `#ec4899` 是標籤預設色，不是 UI 色碼，特地跳過。
  - **R2 搜尋列共用元件**：新增 `.btn-search-icon`/`.btn-clear-icon`（34×34 正方圖示鍵，用 `font-size:0` + 圖示自己補字級的技巧，既有按鈕內的文字不用逐一刪，加上 class 就自動只顯示圖示），套用到全站**約 17 處**搜尋/清除按鈕：會員管理、社群訂單（notebook／明細／出貨申請）、社群連線訂單、訂單管理（含「清除條件」併入搜尋列）、客戶訂單明細、廠商／購物網站叫貨明細、擺攤／連線時程、黑名單、總帳表。現貨／預購商品管理原本**沒有清除功能**，這輪新增 `clearProductSearch(type)`。
  - **R3 按鈕文字簡化**：重新整理→刷新（7 處）、手動新增→新增、匯入 Excel→匯入、LINE 通知文案設定→文案、套用到已選項目→套用、批量新增系列／新增系列→批量新增／新增。
  - **R4 編輯／刪除圖示化**：後台原本大部分編輯/刪除鈕就已經是純圖示，這輪補上殘留的幾處文字（商品標籤、社群訂單明細、LINE 範本編輯鈕）；「批量」那排依例外維持兩字文字＋淡紅刪除。
  - **R5 儲存按鈕圖示化**：**只套用到頁面層級的儲存鈕**（會員 LINE 通知、商品標籤、擺攤/連線時程預設圖、網站功能開關、運費設定、黑名單門檻、品牌管理首頁設定、商品單筆編輯列、購物網站叫貨 marketplace URL），改圖示＋`title`/`aria-label`；**彈窗（modal）footer 的確定／儲存按鈕刻意維持文字沒改**——這是判斷：彈窗的主要送出動作（例如新增訂單、編輯時程）跟頁面工具列的儲存鈕性質不同，全部改圖示風險較高、使用者體驗上也通常預期看到文字，如果要連彈窗一起圖示化需要另外確認。
  - **R6 灰字移除**：拿掉「通知設定已載入」成功訊息、商品標籤管理「IP 與商品類別分開管理；排序與顯示狀態按儲存後才會寫入後端」、網站功能開關某段提示、社群綁定開關下的說明段落。**保留**：達到門檻自動列入黑名單的說明、手動加入黑名單欄位規則說明、預購連結文案的使用說明、匯款紀錄排程時間說明等——這些描述的是會影響操作結果/前台顯示的限制，不是單純教學文字。
  - **R7 多選核取框改開關按鈕**：會員 LINE 通知四個選項改成 `:has(input:checked)` 驅動的粉底／粉框／粉字樣式，底層還是同一個 `<input type="checkbox">`，存檔/讀取邏輯完全沒改。
  - **R8 空狀態縮成一行**：`.empty-state` 手機版 `padding` 3rem→0.9rem、字級縮小，site-wide 生效。
  - **R9 下拉配對（部分頁面）**：訂單管理 5 個篩選欄位（日期/類型/狀態/付款/配送）手機版兩兩一行；現貨/預購商品管理 IP／類別＋狀態同行。其餘頁面的下拉配對沿用既有共用 class（`.backend-member-filter-field` 等），沒有逐頁手刻。
- **各頁調整**：①社群綁定移除「只顯示待核准」「只顯示撞名」勾選框＋開關說明灰字；④社群連線訂單移除「無法辨識價格」快篩按鈕（只拿掉按鈕，`unrecognizedOnly` 判斷邏輯完全沒動）；⑥社群訂單四張統計卡手機版改一行四張；⑫⑬⑯⑱現貨/預購商品管理＋商品標籤管理：
  - **「預購連結文案」／「產生預購連結」兩顆按鈕從商品標籤管理搬到預購商品管理**（電腦＋手機同步搬，`openPreorderLinkSettingsModal()`/`openPreorderLinkGeneratorModal()` 跟兩個彈窗本身都沒動，只搬了觸發按鈕；已用 mock API 驗證搬家後兩個彈窗仍正常開啟、欄位正常載入）。
  - 標題右邊新增「新增」按鈕（這兩頁本來就沒有單筆新增功能，沿用跟「批量新增」同一支 `openProductBatchModal()`，是刻意的判斷：沒有新造一條新增流程，只是多一個入口，詳見回報）；批量操作收進 `.product-batch-toolbar` 小按鈕排；預設圖編輯從會撐出一大塊空白的 `flex:1 1 260px` 改 `flex:0 0 auto`。
  - 商品列表手機版改卡片摘要：勾選框／縮圖／商品名稱（單行省略）／IP·類別／庫存·成本·定價／狀態／編輯刪除圖示**全部直接顯示，沒有再疊加一層收合／展開邏輯**——這是跟樣張不同的簡化，因為這張表本身已經有「規格明細」展開列（`toggleProductVariantRow`，沒有動），怕兩種不同意義的展開疊在同一張卡片上容易搞混、也要多寫一套 JS 收合狀態，風險較高，改成全部攤開顯示，卡片會比樣張高一點但功能跟原本一樣多。
  - 商品標籤管理：編輯/刪除改中性色圖示、「儲存標籤設定」圖示化、IP/商品類別區塊新增「新增」小按鈕。
- **截圖驗證時抓到並修掉的真實 bug**：①商品卡片化 CSS 一度用描述選擇器（`.product-table td`）意外穿透進規格明細展開列裡的巢狀表格，規格名稱逐字直排——根因是既有全站規則 `.table-wrapper table{min-width:720px}` 也會穿透進同一個巢狀表格，兩條規則疊加後單純加寬度/改 `display` 壓不住，最後讓巢狀表格自己整組改用 `flex` 排版（不跟外層搶 `table-cell` 的 `display`），同時保留自己框內橫向捲動當保險；②商品名稱手機版一度沒有正確單行省略，根因是 `.product-table` 用 `auto` table-layout 先做了一輪基於內容的寬度計算，改成 `table-layout: fixed` 後 grid 的 `1fr` 欄位才正確吃到 `min-width:0` 收縮。
- **這輪刻意不做（使用者之後再給截圖逐頁處理，但 R1/R2/R3/R6/R8 這些全站規則已經套用）**：數據總覽、運費設定、叫貨處管理、匯款紀錄、社群綁定「尚未綁定」/「綁定紀錄」分頁細節、總帳表、集運帳表——這些頁面的版面重排（摘要列等）先不做。

**第三輪補齊（commit `78e279b`，子模組本機 detached HEAD，承接上面 `ea2b004` 標記未完成的橫滑表格頁）**：

- 新增全站共用的手機版「摘要列＋▼展開」grid 機制（`.mobile-card-table`/`.mobile-card-row`/`data-mc` 屬性：`lead1`/`lead2`/`line1`/`line2`/`status`/`chevron`/`detail`），安全模式——桌機原始 `<td>` 一律不搬動/不合併，新的合併摘要內容另外在同一列**附加**新 `<td>`（標 `class="mc-new"`，桌機預設 `display:none`），只有確定安全的欄位（例如展開鈕本身、已經是單一值的欄位）才直接在原 `<td>` 上加 `data-mc` 屬性重用，桌機完全不受影響。
- 依此機制補完 9 個頁面：廠商叫貨明細、購物網站叫貨明細、社群訂單（訂單明細／記事本管理／出貨申請／LINE 通知紀錄／匯入紀錄）、客戶訂單明細、預購系列管理、擺攤時程、連線時程。社群連線訂單確認過整頁本來就是卡片格式（不是表格），這輪沒有要動的地方。
- 現貨／預購商品管理：依使用者決定拿掉上一輪加的「＋新增」捷徑按鈕（這兩頁本來就沒有單筆新增，不要新增這個功能）；既有的「規格明細」展開跟新的「其餘欄位」展開合併成同一個 ▼ 按鈕／同一個 `.mc-open` state，不會有兩層展開鈕互相打架；商品摘要列最終欄位：勾選框／縮圖／商品名稱（單行省略）／IP・類別／庫存・價格／狀態／▼。
- R9 下拉/搜尋欄位手機版同行配對，補完：面交管理（日期｜地點一行、開始｜結束｜新增時段按鈕一行）、會員管理（LINE 狀態｜會員狀態一行、筆數＋分頁壓成一行）、廠商叫貨明細（廠商｜開始｜結束三格一行）、購物網站叫貨明細（購物網站｜出貨狀態一行、開始｜結束一行）、客戶訂單明細（開始｜結束｜出貨狀態三格一行，出貨狀態原本沒有可見標籤，這次補上）、擺攤/連線時程（搜尋地點｜時間日期｜搜尋｜清除四格一行，預設圖片 URL＋存檔圖示本來就同一行）。
- R10：預購系列管理／擺攤時程／連線時程的新增按鈕蓋掉手機版 `.page-header` 預設直向堆疊規則，改回跟標題同一行。
- **驗證時發現並修正共用機制本身的 2 個真 bug（影響所有用這套機制的頁面，不是只有這輪新增的 9 頁）**：
  1. 摘要列預設隱藏（`display:none`）原本沒加 `!important`，遇到桌機原始 `<td>` 本來就帶行內 `style="display:flex"`（例如編輯/刪除按鈕格，廠商/購物網站/客戶叫貨明細都有）會蓋過去，手機版意外冒出一排不該出現的圖示。已修正，全站這套機制的 `display` 規則統一加 `!important`。
  2. 同一列若出現兩個 `data-mc="line2"`（例如商品摘要列原本想用兩個 line2 各放「IP・類別」跟「庫存・價格」），CSS Grid 會把兩個 grid item 疊在同一格互相蓋住（grid 子項目的 `display` 值會被強制轉成 block，`display:inline`不會像一般行內文字自動並排），只會看到其中一個。**已規定每一列只能有一個 `data-mc="line2"` 的 `<td>`**，要合併顯示要在同一格裡把文字接起來；商品摘要列、連線時程（原本想分開顯示開始/結束日期）都已經照這個規則改好。
  3. 順手修正 `.customer-order-filterbar`（客戶訂單明細專用的篩選列容器）缺少 `position:relative`，導致開始/結束日期的 `.admin-filter-hint` 提示文字飄到頁面很下面（不是既有 `.filter-bar`/`.product-filter-card`/`.schedule-filter-card` 共用的 class，單獨漏掉）；這是既有問題，不是這輪新增的，順手補上。
- **驗證方式**：Playwright 驅動系統 Chrome（網路請求全部攔截導向本機靜態伺服器，避免頁面自己的 `loadData()` 打外部 API 失敗跟測試注入資料賽跑），對全部 9 個頁面在 360/390/412 寬各跑一次 `scrollWidth`／`clientWidth` 檢查（含辨識「detail 展開區裡本來就有自己 `overflow-x:auto` 的巢狀明細表」這種合法捲動，不誤判成違規）、展開/收合互動、桌機 1280 寬確認摘要列機制（`mc-new`/`line1` 等）不會冒出來，全部通過。
- **還沒做**：手機實機（非模擬）截圖確認（這輪跟之前一樣是無頭瀏覽器截圖，不是真人拿手機看）；R6 灰字逐條列出——檢查過這 9 個頁面本身目前沒有額外的「說明性灰字段落」（只有結構性標籤/計數顯示，不是 R6 要處理的教學文字），沒有新的待確認清單；`.status-pill` 重複定義等技術債。
- **已部署 Staging**（`vercel alias set` 到 `pinkkkuin-staging.vercel.app`，已用 curl 確認 `/backend` 回應含新的 `mobile-card-table`/`mc-chev-btn`）。

---

## 二、連線代購 LINE 下單系統（社群連線訂單）

完整下單/查詢/取消/匯款/社群綁定/扭蛋照片等功能已分三個大階段＋多輪微調完成，**全部已部署 Staging**。核心能力：
- 連線場次（`starts_at`/`ends_at` 時間範圍仍是必填欄位，但**不再決定開不開放**——開不開放改成後台手動開關 `is_active`，細節見下方「連線場次改成手動開關」）；客人在 LINE 聊天室傳照片下單 → 網頁確認數量/單價/扭蛋分類 → 送出；查詢/取消訂單走獨立網頁 `/live/orders`；匯款走按鈕導引流程（選銀行→確認轉帳→確認金額→末五碼），支援同一筆訂單事後補差額；後台可標記「已退款」、依場次/客人統計。
- 社群綁定（暱稱／IG，`community_line_identities`，取代舊的 `community_line_bindings` 審核機制）；下單前可選擇要求先綁定（後台開關，預設開啟）。
- 扭蛋訂單可上傳「扭蛋照片」，客人查詢訂單時可按「看扭到什麼」看圖（縮圖本身不變）。
- LIFF 半屏視窗開確認頁/查詢頁，送出成功後用 `liff.sendMessages` 自動幫客人發「查詢訂單」訊息觸發機器人回覆最新清單。

**已套用到 Staging 的 migration**（由新到舊，`202610140001` 之後的記錄見下方各功能區）：`202610170001`～`202610290005` 全系列（場次/訂單狀態/結算模型/社群綁定/商品分類等）。**`202610290005`（商品分類一般/扭蛋）已同時套用到 Production 並驗證**——這是目前這整套 LINE livestream 功能唯一已上線 Production 的部分，其餘全部只在 Staging。

**連線場次改成手動開關（2026-12-08 新增，核心邏輯改動，只在本機，SQL 待套用 Staging／Production）**：
- **背景**：以前「現在是哪一場」是 `starts_at`/`ends_at` 跟現在時間自動算的；改成後台在「連線場次」頁用開關手動開啟某一場，開新的一場會自動關閉原本開啟的那一場，同一時間資料庫層面最多只能有一場 `is_active = true`（partial unique index 擋住）。`starts_at`/`ends_at` 保留、仍為必填、既有時間重疊 exclusion constraint 不動，但只剩參考用途，不再決定開放與否。
- **新 migration**：`supabase/migrations/202612080001_community_livestream_session_active_toggle.sql`——`community_livestream_sessions` 新增 `is_active boolean not null default false`／`last_activated_at timestamptz null`；partial unique index 擋同時兩場開啟；新增 `set_active_livestream_session(p_session_id uuid)`（交易內先關別場再開指定場次）／`deactivate_livestream_session(p_session_id uuid)`（關指定場次）兩支 security definer 函式，都先 revoke 再只 grant `service_role`；套用當下會把「目前進行中」或「最快要開始」的場次自動設成開啟（上線不中斷），已有開啟場次時這段不會覆蓋（冪等）；同時用 `create or replace` 修正 `submit_livestream_order`（原本自己另外用 `now() between starts_at and ends_at` 判斷場次是否還能下單，跟「以開關為準」矛盾，已改成看 `is_active`）。**SQL 只提供檔案，由使用者自己在 Staging／Production 執行**。
- **後端判斷**：`src/lib/line/livestream-sessions.ts` 新增 `getActiveSession()`（查 `is_active=true`，唯一權威來源）；`getCurrentSession()`／`resolveCurrentOrUpcomingSession()` 改成直接回傳 `getActiveSession()` 的結果（後者以前會額外 fallback 到「即將到來的場次」，現在不會——沒開啟就是沒開放，不再有「下一場」這個概念）；`getCurrentOrMostRecentSession()` 改成：有開啟就是那一場，沒有開啟就退回 `last_activated_at` 最新的一場（讓客人在場次關閉後仍查得到剛結束那場的訂單／匯款），都沒有才 `null`；`getNextUpcomingSession()` 已整支移除（確認過全專案沒有其他呼叫端）。下單模式「場次結束」自動判斷（`src/lib/line/livestream-orders.ts` 的 `resolveOrderingGate`）原本比對 `ends_at` 是否已過，改成直接查該場次的 `is_active`——**行為差異**：場次 `ends_at` 已過但後台還開著，下單模式不會被自動結束（以前會）；場次被後台手動關閉時，就算 `ends_at` 還沒到，下單模式一樣會立刻視為「結束」並送出既有的「場次結束」提示（以前不會，要等 `ends_at`）。其餘呼叫端（`/api/live/order/submit`、`/api/live/confirm/submit`、`/api/live/order/route.ts`、`/api/live/order/items`、`remittance` 系列、`/api/live/wish`、`/api/member/livestream-orders`、`src/app/live/confirm`／`orders` 頁、後台 `livestream-orders`／`mark-refunded`／`unmark-refunded`）都是直接呼叫上面幾支共用函式，改完自動套用新邏輯，沒有另外改程式碼。
- **後台 API**：`GET`/`POST /api/backend/community/livestream-sessions`、`PATCH /api/backend/community/livestream-sessions/[id]` 回傳都加上 `isActive`／`lastActivatedAt`；新增 `POST /api/backend/community/livestream-sessions/[id]/active`（body `{active:boolean}`，套用既有後台登入/同源/速率限制 guard，呼叫對應 RPC，回傳目前所有場次的開關狀態讓畫面一次更新）；`DELETE` 同一支路由加上「開啟中的場次不可刪除」guard（先查 `is_active`，是的話回 409 可讀錯誤，不會讓使用者刪到正在開放的場次）。
- **後台「連線場次」頁**：原本「狀態」欄（未開始／進行中／已結束，依時間算）**整欄移除**，改成「開放中」欄位放共用 `.sw` 開關——決定移除而不是「保留成純時間標示」，是因為留著一個已經不影響開放與否、卻還長得像狀態指示的欄位，只會讓人誤以為它跟開放有關，容易跟新的「開放中」開關混淆；時間本身還是看旁邊既有的「時間」欄。頁面上方新增提示列：有場次開啟顯示「目前開啟的場次：《名稱》」，沒有任何場次開啟時顯示 `.alert warn`「目前沒有開啟任何連線場次，客人無法下單與許願」。開啟某一場：若目前已有別場開啟，先跳共用確認視窗「開啟「X」會自動關閉「Y」，客人下單與許願會改為這一場。確定嗎？」，沒有別場開啟就直接送出；關閉目前開啟的場次：先跳確認視窗「關閉後客人會看到「目前沒有開放連線」。確定嗎？」。開關狀態一律以伺服器回傳為準，只有 API 成功才更新本地狀態並重繪，失敗只顯示錯誤 toast（本來就沒有先樂觀改畫面，所以不需要額外的「還原」步驟）。新增場次視窗加「建立後立即開啟」核取框（預設不勾，建立成功後再呼叫一次開關 API）——**只在新增時顯示，編輯既有場次不重複做這顆核取框**（開關改走表格上的 `.sw`，避免跟「編輯時間不影響開啟狀態」這件事混在一起）。後台另外兩處「預設篩選場次」（匯款紀錄頁 `communityRemittancesResolveDefaultSessionId`、許願清單頁 `communityWishesResolveDefaultSessionId`）原本是比對時間算出「進行中」，已改成直接看 API 回傳的 `isActive`。
- **沒實測到的項目**：這輪一樣沒有即時瀏覽器環境，只做了 `node --check`（4 個 script 區塊）／CSS 大括號配對／`npx tsc --noEmit`／`npm run build` 全過；**完全沒有在真的 Staging 資料上跑過**開啟 A 場再開啟 B 場（A 自動關閉）、沒有任何場次開啟時三個入口（許願／下單視窗／LINE 下單觸發）是否真的顯示「目前沒有開放連線」、場次開啟但 `ends_at` 已過時客人是否真的還能送出訂單、場次關閉後下單模式是否真的自動結束並正確送出「場次結束」提示且暫存照片不丟、場次關閉後客人用 LINE 查詢訂單是否還查得到剛結束那場、刪除開啟中場次是否真的被擋下來、SQL 套用後「上線不中斷」的回填邏輯是否真的抓對場次。這些都需要使用者自己套用 SQL 後在 Staging 實測一輪。

**後台匯款紀錄頁改版＋客人端只看連線中/最近場次（2026-12-01 初版＋2026-12-02 最終版收尾，commit `e921b9a`／`3e06715`／`2e16e4d`／`02dcd94`，後台 submodule `6aa0323`→`2e16e4d`）**：
- **預設場次**：後台「匯款紀錄」開啟時優先選後台開關「開放中」（`isActive`）的場次（2026-12-08 起改成看這個欄位，不再用 `starts_at`/`ends_at` 跟現在時間推算，細節見上方「連線場次改成手動開關」）。**判斷用的是 `community_livestream_sessions` 表，不是 `stall_schedules`/`connection_schedules`**——2026-12-02 這輪有人提過要改用後者判斷，查過這兩張表在 `src/app` 底下完全沒有被引用（只在一支舊 migration 定義過），應該是另一個「擺攤/連線時程」管理功能用的表，跟這裡的「場次」無關，**刻意沒有改用它們**，如果之後真的要接這兩張表，需要先說清楚是哪個情境。沒有任何場次開啟就退回「最近的一個場次」——定義跟 `src/lib/line/livestream-sessions.ts` 的 `getCurrentOrMostRecentSession()`（客人查詢訂單頁本來就在用）完全一致：場次依開始時間新到舊排序，取第一個已經開始的；全部都還沒開始就退回最早要開始的那個。只在本頁第一次載入套用一次，使用者手動切換（含切回「全部場次」）不會被覆蓋。
- **卡片改版**：每位客人一張卡只剩一個展開鈕，標頭下方一行摘要（匯款N筆／匯款金額／預估金額／實際應付／應退款，算法見 `route.ts` 的 `buildCustomerHeaderSummary`，是跟既有 `orderSettlement`/`summary` 故意分開的獨立算法，不要搞混——**這套三態算法從 2026-12-01 定案後就沒再改過，2026-12-02 那輪「headerSummary還是舊的待確認購買邏輯」的說法已經過時，核對過程式碼不是事實**）；商品分三欄（有買到／沒買到／採買中，對應 `purchased_quantity` 為 null/0/>0，沿用既有的灰色 `--cr-unpaid-*` 色票）。商品縮圖 40px，點擊開共用的 `openImagePreview`（可選 `caption` 參數顯示商品名稱），✕／點空白處／Esc 都可關閉。**縮圖來源是 `community_livestream_orders.photo_storage_path`（客人下單時上傳的截圖，Supabase Storage 簽章 URL），不是 `product_images`**——查過 `community_livestream_orders` 沒有 `product_id` 欄位，完全沒有連到商品目錄，`product_images` 查不到這些商品的圖；2026-12-02 這輪有人要求改查 `product_images`，已經確認這個前提不成立，刻意沒有改，如果這個頁面的「商品」真的需要換成連到目錄商品的圖，需要先新增關聯欄位。
- **2026-12-02 最終版收尾（commit `2e16e4d`）**：場次標籤文字合併「・N 件採買中」後綴（拿掉原本摘要列另外顯示的獨立小標籤）；場次標籤來源改成「目前有選特定場次就一律顯示那個場次」（不再只靠客人的匯款紀錄反推，不然完全沒匯過款、只有未匯款商品的客人會看不到任何場次標籤），只有「全部場次」才退回舊的反推邏輯；摘要列「實際應付」在有採買中商品時文案改成「還有 N 件採買中，暫不計算」；「未匯款」區塊改成固定一定顯示，沒有未匯款商品時顯示「這位客人沒有未匯款的商品」而不是整塊省略。**這輪因為本機 Windows 環境暫時連不上任何 port（`EACCES: permission denied`，連 3000/3100/3200 都一樣，判斷是環境問題不是程式碼問題），沒有跑即時瀏覽器測試**，只做了 JS 語法檢查＋`npm run build`/`tsc`＋逐行程式碼比對規格；核心計算邏輯這輪完全沒改，上一輪已經用 Staging 真實資料做過完整端到端 Playwright 測試。**建議使用者之後方便時自己在 Staging 後台肉眼確認一次這三處新文案**。
- **客人端查詢**：`src/app/api/member/livestream-orders/route.ts`（會員中心）比照 `/live/orders`（LINE magic link 查詢頁）加上同一套場次篩選，避免客人在會員中心看到舊場次的歷史訂單。**只加場次篩選，會員中心依然不顯示匯款原始資料**（使用者明確決定不擴大範圍）。
- **後台 submodule 維持「只留本機、不 push」的既有慣例**——2026-12-01 中途一度發現並 push 了一個 `origin/official-next` 分支要補救另一個未推送的歷史缺口，使用者已經用 `git push origin --delete official-next` 刪掉，之後不要重複做這件事。

**LINE 許願功能（2026-12-02 新增，經過多輪規格修正；資料庫 migration 已經套用到 Staging 跟 Production 並驗證成功；主倉/後台 submodule 的程式碼都已經 push 到 GitHub 的 `official-next`，實際 Vercel 部署由使用者自己操作，不是這裡做的）**：

**多圖與純圖片許願**：許願表單支援一次選取多張圖片，選圖後自動展開成一圖一列，送出後每張圖各自建立一筆願望（維持每次最多五筆）；附有圖片時願望文字可以留空，純文字願望也能送出（前端略過整列空白的草稿列，POST `/api/live/wish` 伺服器端同步放寬成「文字和圖片至少要有一個」，不是只靠前端擋）；已上傳過的圖片用 `WeakMap` 快取，送出失敗重試不會重複上傳同一張。`live-entry.tsx` 的 LIFF 入口允許導向清單補上 `"wish"`（原本漏掉這個，LIFF 授權流程導向 `/live/wish` 會被這支檔案擋下來）。

- **觸發**：LINE 打關鍵字（第8組 `wish`，預設「許願」「我要許願」，跟既有7組同一套後台可編輯機制）→ 回卡片，按鈕用跟 `/live/bind` 同一套簽章連結機制（`createLivestreamMagicLink(userId, "wish")` + `buildLiveLiffUrl("wish", token)`），**不是 LIFF SDK 的身分驗證**（LIFF 只負責「用 LIFF 網址開半屏視窗」，身分一律是簽章連結，查過 `use-liff.ts` 確認）。webhook 比對刻意排在 `resolveOrderingGate` 之前，命中時一併清掉 `order_mode`/`remit_step`，是客人逃出下單/匯款流程中途的逃生點。
- **⚠️ wish 這組關鍵字預設是「停用」**（`DEFAULT_LIVESTREAM_KEYWORD_ENABLED.wish = false`），跟其他七組預設啟用不同——這是使用者明確要求的行為，管理員要自己到後台「關鍵字設定」視窗手動開啟才會生效。`sanitizeEnabled()`（`src/lib/line/livestream-keywords.ts`）缺漏/型別不對時的 fallback 這輪改成讀 `DEFAULT_LIVESTREAM_KEYWORD_ENABLED[group]` 自己的預設值（原本是寫死 `true`），所以 wish 缺漏時正確 fallback 回 `false`，其他七組仍然 fallback `true`，行為不變。後台關鍵字設定視窗的「啟用中／已停用」顯示本來就是資料驅動（`applyCommunityLivestreamKeywordEnabledState`），沒有另外為 wish 寫一套特殊顯示邏輯，這次改完預設值後自動正確顯示「已停用」。**伺服器端防護**：`/api/live/wish` POST（送出願望）在驗證完簽章連結 token 之後，會重新讀一次 `getLivestreamKeywordSettings().enabled.wish`，停用狀態下一律回 403「許願功能目前未開放。」，不是只靠「LINE 卡片沒有入口」這種擋法——網址/token 直接打開頁面照樣擋得住送出。GET 池子/我也要/刪除沒有加這層檢查（這輪範圍只要求擋「送出願望」本身）。

- **⚠️ 場次綁定是硬性規則**：許願必須歸屬到一個場次——2026-12-08 起改成只看後台開關：有開啟的場次用那一場；**沒有任何場次開啟時整個擋住**（以前「連線中」用時間算、沒有連線中會 fallback 到「即將到來」的下一場，這個 fallback 已經拿掉——開不開放現在完全由後台手動決定，不再有「下一場先讓你許願」這件事）：`/live/wish` 顯示「目前沒有開放許願的連線」且不顯示輸入區，LINE 關鍵字卡片也改回純文字同一句話（沒有按鈕）。**沒有「歸到未分場次」這種 fallback**，使用者明確決定過，不要加回去。判斷邏輯集中在 `src/lib/line/livestream-sessions.ts` 的 `resolveCurrentOrUpcomingSession()`（現在等同 `getActiveSession()`），GET 池子／POST 送願望／webhook 卡片三處都呼叫同一支。客人池子只看得到「這一場」：`community_wishes.session_id` 送願望時寫入、GET 用 `.eq("session_id", session.id)` 篩選，客人完全看不到舊場次願望、也沒有切換場次的 UI；舊場次願望只有後台「許願清單」頁看得到。

- **⚠️ 必須先綁定社群帳號才能許願**：視窗標題列右邊顯示目前這位客人的社群暱稱（未綁定顯示「未綁定」）。點「＋ 我要許願」時，如果還沒綁定，不會展開輸入區，改顯示「請先綁定社群帳號」提示卡（「前往綁定」／「取消」兩個按鈕）。「前往綁定」沿用既有 `/live/bind` 綁定流程（`next=wish`＋`wishToken` 參數，綁定完成後 `window.location.href` 導回 `/live/wish?token=<wishToken>&openForm=1` 並自動展開輸入區，見 `live-bind-form.tsx`／`live-wish-view.tsx`）。POST `/api/live/wish` 伺服器端用 `getLineUserBindingLabel(line_user_id)` 擋未綁定（403，不能只靠前端擋）。已綁定客人之後若被解除綁定，他以前發過的願望許願者顯示固定文字「已解除綁定」（不是暱稱也不是匿名——公開池完全不會出現「匿名」這個字眼）。按「我也要」不受這條限制。

- **客人端視窗版面**：標題列左邊「{場次名稱}-許願池」、右邊社群暱稱（或「未綁定」）；預設收起只顯示「＋ 我要許願」按鈕，點了才展開輸入區（最多5列，每列56px虛線圖片框+20字輸入框+橡皮擦/垃圾桶兩顆小按鈕，只有一列時不顯示垃圾桶，一次送出可以是多列、每列變成一則獨立願望，POST body 是 `{ token, items: [...] }` 陣列），沒有任何灰色說明文字/字數顯示；公開許願池一行3張圖（≤340px 改2張），每格下方「人形圖示+暱稱」（不加「許願者：」前綴、不加括號、不加「（我）」）→「我也要 N」按鈕，點圖放大才看到願望文字+「許願者：暱稱」（這個前綴只在放大 view 出現）；自己的願望圖片有琥珀框+右上角✕可刪除、不能按自己的讚。

- **⚠️ 後台「許願清單」管理頁這輪整頁重新設計（取消「隱藏」功能）**：
  - **拿掉「隱藏」**：後台不再有隱藏/取消隱藏按鈕，客人端許願池**所有願望一律公開顯示**（上面「客人端視窗版面」提到的池子不再有任何隱藏過濾邏輯），只有後台按「刪除」才會真正讓願望消失。`community_wishes` 表**沒有 `hidden` 欄位**（migration 已經移除，還沒套用到 Staging 過，直接改檔案沒有留著不用的欄位）；客人端/公開 API/後台 API 所有引用 `hidden`/`isHidden` 的程式碼都已經清掉。
  - **打勾＝「已完成」**（再按一次改回「未完成」）取代原本「新許願／已處理」下拉：純粹方便管理員自己分辨處理過的願望，**客人端完全沒有任何變化，不通知客人**。資料庫 `status` 值仍然是 `new`/`done`，只是畫面文字改成「未完成」／「已完成」。
  - **桌面版（>720px）**：一律是橫列卡片——左邊72px縮圖（點了放大預覽，沒圖顯示色塊+願望文字）、第一行「許願人數：N」+標題+暱稱「社群暱稱（LINE名字）」、第二行場次標籤+時間+備註輸入框（即時 debounce 存檔，不用按儲存鍵）、右邊打勾/刪除。已完成的卡片外框變綠色（`--cr-reviewed-fg`）。**桌面版沒有一般/簡約切換**。
  - **手機版（≤720px）**：標題列右邊多一個「一般／簡約」切換（CSS 只在 ≤720px 顯示這個控制項），兩種畫面**共用同一份資料跟篩選狀態**，切換不會重打 API、不會清掉篩選/搜尋條件。
    - 一般：56px收合列，第一行標題+人形圖示許願人數，第二行暱稱+展開鈕（▾，展開後旋轉180度），點了才看到場次/時間/備註（每筆各自獨立展開，不是全部一起）。右邊打勾/刪除直向排列（各約26px）。
    - 簡約：固定3欄縮圖grid（不像客人端在極窄螢幕會變2欄），每格下方人形圖示+暱稱、打勾/刪除並排（各佔一半寬）；已完成的圖片右上角疊加綠色勾勾徽章（不是外框）。點圖開詳細視窗（modal）：大圖/色塊+標題、人數、暱稱、場次、時間、備註輸入框、打勾/刪除、關閉鈕。
  - **篩選列**：狀態（全部/未完成/已完成）、排序（時間最新/人數最多）、場次（**預設當前場次**——2026-12-08 起改成優先選後台開關「開放中」的場次，沒有開啟的場次才退回「即將到來」裡最早的那一個，跟客人端判斷方向一致，差別是「都沒有」時後台退回全部場次而不是像客人端整個擋住；選項文字就是場次名稱，不加「（當前）」字樣）、搜尋（暱稱/內容）+搜尋鈕+清除鈕。桌面版一排排完；手機版字體12px、高度約30px，三個下拉同一行（場次下拉佔剩餘寬度、場次名稱過長用省略號），搜尋框+按鈕放第二行。
  - **按鈕配色**：全部沿用既有色票（打勾綠框/已完成綠底用 `--cr-reviewed-fg`；刪除淺紅底/紅圖示/淺紅框用 `--cr-anomaly-bg`/`--cr-anomaly-fg`/`--cr-notbought-border`），這些 token 本來就有 `@media(prefers-color-scheme:dark)` 的深色覆寫，沒有另外寫死一套只在亮色模式看得清楚的新顏色。
  - **全選＋批次刪除**：清單加全選 checkbox（桌面版/手機一般畫面放最左邊，手機簡約畫面放每張圖左上角疊加、全選框放「共N筆」那一行）+每筆的 checkbox；全選只作用在「目前篩選結果」（`communityWishesVisibleSortedList()`），不是整個資料庫。有勾選時才出現「刪除」按鈕（純文字「刪除」+垃圾桶圖示，**不帶已選數量**，`white-space:nowrap`，淺紅底/紅字/淺紅框線，圓角跟其他動作按鈕一致），用 `hidden` 屬性整個不渲染（不是 disabled 樣式）——**這裡修過一個 CSS 特異度 bug**：一開始按鈕共用 `.community-wishes-del` 這個 class，它的 `display: inline-flex` 跟瀏覽器對 `[hidden]` 的預設 `display:none` 同特異度，author CSS 贏，導致 `hidden=true` 時其實還是看得到按鈕；修法是讓這顆按鈕不再共用那個 class、改成自己一套樣式，並加 `#community-wishes-bulk-delete-btn[hidden] { display: none; }` 用 id 選擇器疊加確保一定蓋得過去。「全選」checkbox／「共N筆」文字／「刪除」按鈕三個**一定排在同一行**（`#community-wishes-count-line` 覆寫成 `flex-wrap: nowrap`，三個子元素都 `flex-shrink:0`，「刪除」按鈕額外 `margin-left:auto` 推到最右邊），窄螢幕也不會換行——這個 count-line 本身是桌面版/手機一般/手機簡約三種畫面共用同一塊 DOM（只有下面 `#community-wishes-list` 的內容依畫面切換），改一次就同時覆蓋三種畫面，不需要分開改三處。按下「刪除」跳出的確認視窗維持「確定要刪除這 N 筆願望嗎？刪除後無法復原。」，數量顯示在視窗文字裡，不是按鈕上。確認後才呼叫批次刪除端點 `DELETE /api/backend/community/wishes/batch`（body `{ids}`，單次上限100筆，同源請求+後台登入驗證，跟單筆刪除同一套清理邏輯：`community_wish_likes` 靠 `on delete cascade` 自動清掉、Cloudinary 圖片盡力刪）。部分失敗時顯示「已刪除 X 筆，Y 筆失敗」，失敗的 id 維持勾選（方便重試），全部成功才清空勾選。切換篩選/搜尋條件會清空勾選狀態（避免勾到篩選後看不到的願望），但切換「一般/簡約」畫面、重新整理列表（打勾/刪除後的 silent reload）都不會清空。單筆刪除（垃圾桶按鈕）維持原本行為不變，仍然用瀏覽器 `confirm()`。
  - **看「我也要」名單**：「許願人數：N」（桌面/手機一般畫面）跟簡約畫面詳細視窗裡的同一個數字全部改成可點擊（N=0 時維持純文字、不能點，不是 disabled 按鈕樣式，只是沒有底線＋不是 `<button>`），點了開「許願名單（共 N 人）」視窗，列出每個按過「我也要」的人的「暱稱、LINE名稱」，按時間先到後排序，不含許願者本人（伺服器端用 `line_user_id` 再濾一次，不只靠「不能按自己的讚」這個前提）。資料來源是新 API `GET /api/backend/community/wishes/[id]/likers`（要求後台登入驗證，**只有後台能拿到這份名單，公開 API 完全不受影響，沒有新增任何客人端能查到的個資**）：對 `community_wish_likes.line_user_id` 去查 `community_line_identities`，暱稱用 `binding_value`（查不到顯示「已解除綁定」），LINE名稱用 `line_display_name` 欄位（沒有顯示「未知」）——都是直接讀欄位，沒有另外呼叫 LINE Profile API。視窗可以點外側/關閉鈕/Esc 關閉，名單很長時內部可捲動，手機版寬度跟著螢幕縮。

- **資料庫**：`community_wishes`（`content` 上限 20 字；**沒有 `hidden` 欄位**）／`community_wish_likes` 兩張全新表，**沒有開任何 RPC**——跟 `storefront_blacklist_entries`/`admin_push_subscriptions` 同一套「純表格、全部走 service_role」模式。兩張表都先 `revoke all from public, anon, authenticated, service_role` 再只 `grant` 給 `service_role`。`community_wishes.session_id` 參照 `community_livestream_sessions(id) on delete set null`。**migration `202612020001_community_wishes.sql` 已經由使用者套用到 Staging 跟 Production 並驗證過兩張表都建好、欄位符合（含 `session_id`、不含 `hidden`）**——這兩張表現在在兩邊都已經存在，功能本身可以動了，只是程式碼有沒有真的部署到各環境的 Vercel 要看使用者自己有沒有部署。

- **隱私（使用者硬性要求，維持不變）**：公開 API（`/api/live/wish` GET/POST、`/api/live/wish/[id]/like`）只回傳算好的 `wisherName`（社群綁定暱稱或「已解除綁定」），**絕對不回傳 `line_user_id`／LINE顯示名稱／IG**；後台 API（`/api/backend/community/wishes`）則相反，刻意回傳真實身分給管理員看。所有寫入身分一律用簽章連結 token 解出來的 `line_user_id`，不信任前端參數。使用者輸入全部透過 React JSX `{}` 插值渲染（客人端）／`escapeHtml()`（後台），沒有用 `dangerouslySetInnerHTML`/`innerHTML`。

- **圖片**：只走 Cloudinary（`wishes/` 資料夾，只存 `secure_url`/`public_id`，JPG/PNG/WebP、上限5MB 伺服器端驗證），刪除願望會連同 Cloudinary 圖片一起刪。上傳路由（`/api/live/wish/upload`）獨立，不共用 `src/app/api/upload/route.ts`。

- **防洗版**：公開 API 全部用既有 `checkRateLimit` 限流（`@/lib/auth/rate-limit`）；分頁沿用 `livestream-remittances` 同一套「抓大批上限、排序/分頁在 Node 層做」的簡化做法，不是真游標分頁。

- **這輪沒有做**：`useLiff()` 的 `liff.sendMessages`／`liff.closeWindow()` 之類的錦上添花（除了綁定流程本身既有的 `next=order` 那段不受影響）——許願視窗全程是普通網頁導航（`window.location.href`），不依賴 LIFF SDK，跟整套系統「LIFF 只是 URL 包裝」的既有原則一致。

- **⚠️ 這輪因為本機 Windows 環境連不上任何 port（`EACCES: permission denied`），完全沒有跑即時瀏覽器測試**，只做了 `npm run build`／`tsc`／後台 HTML 內嵌 script 語法檢查＋逐行程式碼審查。**驗收清單完全沒有跑過**，資料庫 migration 雖然已經套用成功，Vercel 實際部署完成後請務必在 Staging（之後也在 Production）實測一輪：未綁定點「＋我要許願」出現綁定提示→前往綁定→綁定完成自動回到許願視窗並展開輸入區；一次選多張圖自動展開多列、純圖片願望可送出；一次送出多個願望變成多筆獨立記錄；已綁定客人被後台/其他方式解除綁定後，他的舊願望顯示「已解除綁定」；20字上限（可留空，有圖才行）/圖片上傳/刪除/我也要/取消我也要；公開 API JSON 沒有 line_user_id/LINE顯示名稱/IG；場次情境（連線中歸當場、空檔期歸下一場、都沒有時擋住送出並顯示提示文字、客人看不到舊場次）；後台場次篩選預設當前場次且可切換；後台打勾切換完成/未完成（確認客人端畫面完全不受影響）；後台手機版一般/簡約切換＋展開鈕/詳細視窗；後台單筆刪除連同 Cloudinary 圖片一起刪；**後台全選＋批次刪除（含部分失敗情境）、點「許願人數：N」開名單視窗**；卡在匯款流程中打「許願」能正常跳出；wish 關鍵字預設停用、後台手動開啟後才能觸發。

- **部署現況**：資料庫 migration 已經套用到 Staging 跟 Production 並驗證成功；主倉／後台 submodule 的程式碼都已經 push 到 GitHub `official-next`。**Vercel 的實際部署（Staging 跟 Production）由使用者自己操作**，這幾輪都沒有人幫她 deploy。

## 二之二、連線下單視窗（2026-12-03 新增，取代舊的傳照片下單流程——三段都已完成並本機 commit，只在本機，**沒有 push、沒有部署到任何環境**，沒有碰 Production；有 1 支 SQL migration 檔案待套用，見下方「補上第一段的落差」）

**目標**：用跟許願視窗同一套「簽章連結＋LIFF 開視窗」做法，做一個三分頁（下單／我的訂單／匯款）合一的新網頁，取代原本「LINE 對話傳照片→傳好了→確認頁」那一串步驟。三段都已完成：①新視窗本體（下單/我的訂單/匯款三分頁＋圈選合成照片）②四組關鍵字改開新視窗＋舊流程（聊天室傳照片暫存、逐步問答匯款）只關入口、程式碼完整保留③LIFF 認人備援（固定網址／圖文選單打開視窗時，沒有簽章連結 token 就用 LIFF ID token 換一個出來）。**三段分開 commit**（主倉 `0bd6f40` 第一輪視窗本體／`8269892` 第一段文字與推播／`828aeec` 第二段關鍵字整合／LIFF 認人這一段的 commit 見下方），方便使用者只想上到某一段就只部署到那個 commit。

- **⚠️ 開工前發現兩個跟使用者原始規格假設不一樣的地方，已經回報並拿到使用者明確決定**（細節見本輪對話，不要自己再假設別的方案）：
  1. **場次判斷分兩層**：視窗本身（標題、我的訂單/匯款分頁）用「連線中或下一場」（`resolveCurrentOrUpcomingSession()`，見下方）；「送出訂單」這個動作則維持 `submit_livestream_order` RPC 自己再查一次場次有效性的規則——**場次必須真的「可以下單」才能送**，沒有可下單場次時「送出訂單」按鈕直接擋住、顯示「連線還沒開始，開始後才能送出訂單。」。**2026-12-08 起這兩層的判斷依據都改成 `is_active` 開關**（細節見上方「連線場次改成手動開關」）：`resolveCurrentOrUpcomingSession()` 現在等同 `getActiveSession()`，RPC 內部的有效性檢查也在 `202612080001` 這支 migration 用 `create or replace` 改成看 `is_active`，不再是當時這裡寫的「完全沒有改」。
  2. **下單照片維持 Supabase Storage 私有 bucket**（`community-livestream-photos`，`uploadPrivateFile`/`createSignedUrl`），**沒有改成 Cloudinary**——跟舊流程/現有後台讀圖方式一致，圈選合成後的照片一樣走這套上傳。
- **`resolveWishSession()` 重新命名成 `resolveCurrentOrUpcomingSession()`**（`src/lib/line/livestream-sessions.ts`），改成許願視窗跟下單視窗共用同一支，不是各自寫一份——**只用在「視窗要不要開、標題顯示哪一場」這個層次，不是送出動作的場次有效性判斷**（兩個 feature 的送出規則本來就不一樣，見上面第1點）。
- **`submit_livestream_order` RPC 這輪（2026-12-03）完全沒有改**（2026-12-08 起已經改過一次，見上方「連線場次改成手動開關」，只動了場次有效性那個檢查式，這裡講的 UPDATE-only 行為沒有變），但它的設計跟新視窗的 UI 本來就不是直接對應：這支 RPC 的 `p_items` 每一項的 `id` 必須是「已經存在、`order_status='staged'` 的舊列」，**只會 UPDATE，不會 INSERT**（舊流程裡 staged 列是客人在 LINE 對話傳照片那一步建立的）。新視窗客人是在網頁上直接選照片，不是在 LINE 對話裡傳——所以 `/api/live/order/photo`（選照片/圈選合成上傳）跟 `/api/live/order/submit`（沒選過照片、純靠數量/單價/扭蛋填出來的列）都會**自己先 INSERT 一筆 staged 列**（欄位寫法比照 `livestream-orders.ts::handleImageMessage` 建立 staged 列時的寫法），拿到 id 之後才真正呼叫這支 RPC 做最後送出，RPC 本身一行都沒動。
- **圖片圈選（canvas 畫紅圈）**：縮圖右下角鉛筆圖示點了開圈選視窗，`<canvas>`（內部座標 800×800）用 `pointerdown`/`pointermove`/`pointerup` + `beginPath`/`lineTo`/`stroke` 畫紅色粗線圓頭圓角線條，「清除重畫」/「完成」。**canvas 背景圖來源故意用客人本機選的原始檔案（`URL.createObjectURL`），不是伺服器簽章網址**——避免 canvas 跨來源「tainted」導致 `toBlob()` 失敗的風險（本機 blob URL 一定同源）。「完成」時直接把整個 canvas（照片+紅圈已經是同一張圖）`toBlob()` 轉成檔案，用同一個 `/api/live/order/photo`（帶 `rowId`）覆蓋上傳，取代原本的照片——不是另外疊一層覆蓋圖再合成，canvas 本身畫的時候就已經是最終合成結果。沒有圈選（`toBlob` 前沒有畫過線）一樣可以送出，不是必填。
- **後台既有欄位確認過用途、沒有動**：`community_livestream_orders.gacha_result_image_url`（「看扭到什麼」按鈕用的扭蛋結果照片，後台上傳）跟舊的傳照片下單流程是**兩個獨立的東西**，不是要清除的舊流程殘留——這次新版「我的訂單」分頁**判斷後決定保留**這個按鈕（沿用既有 `shouldShowGachaResultButton()` 判斷），不然客人扭過的商品會突然看不到結果圖，是我自己的實作判斷，規格裡沒提到要拿掉或保留，但移除會是不必要的功能倒退。
- **已經做好的檔案**：
  - `src/lib/line/livestream-magic-link.ts` 新增 purpose `"order-window"`；`src/lib/line/liff-url.ts` 的 `buildLiveLiffUrl` 新增 subPath `"order"`；`src/components/live-entry.tsx` 的 LIFF 入口允許清單補上 `order`（跟上一輪許願漏掉 `wish` 同一種 bug，這次先加上，不要漏）。
  - `src/app/live/bind/page.tsx`／`src/components/live-bind-form.tsx` 新增 `next="order-window"` + `orderToken` 參數，綁定完成導回 `/live/order?token=...`（跟 `next="wish"` 同一套做法，刻意不跟舊流程的 `next="order"` 共用值，避免搞混）。
  - 新 API（都在 `src/app/api/live/order/`）：`route.ts`（GET 開窗資料：顯示用場次、是否真的連線中、綁定狀態、「我的訂單」紅點數字）、`photo/route.ts`（POST 上傳/圈選覆蓋上傳＋建立 staged 列，DELETE 清空一列）、`submit/route.ts`（POST 送出訂單）、`items/route.ts`（GET「我的訂單」清單，沿用 `livestream-pricing.ts` 的結算公式跟 `/live/orders` 頁同一套場次範圍 `getCurrentOrMostRecentSession()`）、`[id]/route.ts`（DELETE 取消一項，鎖定條件跟既有 `/api/live/orders/update` 完全一致）、`remittance/route.ts`（GET 匯款分頁資料）、`remittance/submit/route.ts`（POST 送出匯款，沿用 `submit_livestream_remittance` RPC，伺服器端重新查一次 owed>0 的訂單 id，不信任前端）。
  - `src/app/live/order/page.tsx` + `src/components/live-order-view.tsx`（三分頁視窗本體，含圈選 canvas 子元件 `CircleEditorModal`）。
- **商品編號「#N」顯示**：`product_name` 實際存的是「{LINE顯示名稱}-商品{N}」（RPC 內部邏輯，沒有獨立的數字欄位），新視窗用正規表達式取尾端數字顯示成 `#N`，不顯示完整字串——這是新增的小工具函式，沒有改資料庫。
- **採買狀態三態對應**：`computeLivestreamPurchaseChip()` 實際回傳的 tone 有四種（`pending`/`done`/`out`/`partial`），規格只要求「採買中／買到了／缺貨」三個篩選選項——新視窗把 `partial`（買到一部分）併進「買到了」篩選，`pending`→採買中、`out`→缺貨，這是我自己的判斷，規格沒有明確提到部分採買這個情境怎麼歸類。
### 補做第一輪沒做的 3 項（2026-12-03 第二次，只做這 3 項＋還原確認，沒有動關鍵字整合）

1. **「沒買到」畫面文字改「缺貨」**：`lily-backend.html` 全部 24 處字面文字（原本估 22 處，實際用 `grep -o` 算出 24 處，全部改掉，不是只改前 22 個）＋ `src/app/api/backend/community/livestream-remittances/route.ts` 的 2 處註解一起改。**資料庫欄位值（`purchase_status` enum 本身的 `not_bought`）跟程式內部判斷完全沒動**，純粹是 `sed 's/沒買到/缺貨/g'` 整檔替換顯示字串／註解，`value: 'not_bought'` 這個下拉選單的實際送出值確認過沒被動到。客人端新下單視窗本來就已經是「缺貨」（`livestream-pricing.ts` 的 `computeLivestreamPurchaseChip()` 本來就回「缺貨」，不是這輪改的），現在兩邊文字一致了。

2. **「已匯款」狀態拆出「已申報（核對中）」**：
   - **⚠️ 確認結果（使用者要求查清楚並寫進這份文件）**：這次之前，客人端看到的「已匯款」標籤**完全只看金額**（`computeLivestreamSettlement()` 算出 `owed===0` 就直接顯示「已匯款」），跟後台有沒有真的核對過這筆匯款**完全無關**。`community_livestream_remittances.reviewed_at`（`202610040001` migration：null=尚未核對、有值=管理員已核對過）原本只是那張表自己內部的處理進度旗標，從來沒有反映到客人看到的付款狀態上——也就是説，**在這次修正之前，「已匯款」實際上等於「客人已經送出申報」，不是「後台已核對過」**，跟使用者的猜測一致。
   - **修法**：`livestream-pricing.ts` 新增 `applyRemittanceReviewStatus(settlement, hasUnreviewedRemittance)`——`computeLivestreamSettlement()` 本身（owed/refundDue/group 的計算）完全沒改，只在它判定「已匯款」、但這筆訂單還被某筆 `reviewed_at is null` 的匯款涵蓋時，把 `paymentChip` 換成「已申報（核對中）」（新 tone `confirming`，淺橘色，跟 `attention` 共用同一組色票，使用者指定要淺橘色）。新增 `src/lib/line/livestream-remittance-review.ts` 的 `getUnreviewedRemittanceOrderIds()`：查這個客人「至少被一筆尚未核對的匯款涵蓋」的訂單 id 集合（用 `order_ids` 陣列是否包含這筆訂單 id 判斷，不是看「最新一筆」，這樣補差額情境——舊匯款核對過、新匯款還沒核對——才會正確顯示「核對中」而不是「已匯款」）。**沒有新增任何資料庫欄位**，純粹用既有 `reviewed_at` 查詢。
   - **套用範圍**：`/api/live/order/items`（我的訂單分頁）、`/api/live/order/remittance`（匯款分頁＋查看已匯款商品視窗）、**以及舊的 `/live/orders/page.tsx`**（這支雖然這輪稍後會失去 LINE 入口，但程式碼沒刪、算法跟新視窗共用同一套，順便一起修掉，避免留著一個已知不一致的重複實作）。LINE 聊天室文字回覆（`handleOrderManageTrigger`/`handleRemitStartLive`）**這輪沒有套用**，這兩支函式維持原樣（舊卡片按鈕 `remit_start`/`remit_quickstart` 還能用，但文字回覆暫時還是舊的「已匯款」邏輯，之後如果還有人透過舊按鈕走到這裡，看到的狀態文字可能跟新視窗不一致——目前新/舊關鍵字整合後這兩支已經不是正常客人會走到的路徑，影響範圍很小，但明確記錄這個已知落差）。
   - 已匯款金額統計（匯款分頁兩個金額格子）維持用 `owed===0`/`group==='paid'` 判斷，**不受這次修正影響**——使用者要求「已匯款」金額要包含「已申報（核對中）」，這本來就是這樣算的，只有畫面上的文字標籤變了，金額加總的範圍沒有變。
   - 已鎖定／不能取消的規則維持不變（看 `purchased_quantity`/`paid_amount`，跟 `reviewed_at` 無關），已申報跟已匯款都已經是 `paid_amount>0`，一樣鎖定。

3. **客人下單／匯款推播通知管理者**：沿用既有後台 PWA 推播（`sendAdminPush()`，見 `docs/module-admin-push-pwa.md`），**沒有另做一套**。新增 `src/lib/line/livestream-admin-push.ts`：`notifyAdminCommunityOrderSubmitted()`/`notifyAdminCommunityRemittanceSubmitted()`，分別在 `/api/live/order/submit`／`/api/live/order/remittance/submit` 成功之後呼叫，**整支包在 try/catch 裡、推播失敗只 `console.error`，不會讓客人送出失敗**（跟 `sendAdminPush()` 本身「永遠不 throw」的既有慣例一致，這裡再包一層純防呆）。推播文字用社群綁定暱稱（`getLineUserBindingLabel`），匯款通知**不顯示末五碼**。深連結：下單通知開 `/backend?communityTab=orders`（社群連線訂單分頁）、匯款通知開 `/backend?communityTab=remittances`（匯款紀錄分頁），`lily-backend.html` 新增 `openCommunityTabDeepLinkIfRequested()`，比照既有 `openOrderDeepLinkIfRequested()` 的做法，只是這裡只需要切分頁，不用額外搜尋/展開特定一筆。**「1分鐘內合併成一則」的做法**：不是伺服器端排隊延後發送（這專案的推播本來就是跟下單/匯款流程同步處理，沒有背景任務機制），而是每次都送，但 (a) 推播內容用「最近 60 秒內這個客人全部訂單/匯款」的**合計**文字，不是只算這一次的量，(b) `tag` 用同一個客人固定字串（不含時間戳）——瀏覽器對同一個 tag 的通知本來就是新的蓋掉舊的，所以連續送出時手機上只會看到最新一則、內容已經是合計後的數字，不會真的洗出一排通知。後台「手機通知」卡片（既有推播設定卡片，不是另開新設定區）新增兩個開關「客人送出訂單時通知」「客人申報匯款時通知」，預設都開啟，設定存在 `schedule_settings`（`community-livestream-push-settings`），新 API `src/app/api/backend/community/livestream-push-settings/route.ts`。

### 關鍵字整合＋舊流程停用（2026-12-03 第三次，第二段）

- **四組關鍵字改開新視窗**：「我要下單」→下單分頁、「查詢訂單」「取消訂單」→我的訂單分頁、「我要匯款」→匯款分頁，全部回同一張可編輯卡片（後台「訊息文案設定」新增「連線下單視窗」群組：`order_window_card_title`/`order_window_card_body`/`order_window_button_open`），按鈕用簽章連結（新 purpose `order-window`）+ LIFF（新 subPath `order`，`buildLiveLiffUrl("order", token, {tab})`）開視窗，沒有可用場次（`resolveCurrentOrUpcomingSession()` 回 null）就回純文字「目前沒有開放下單的連線」不給按鈕。綁定提示交給視窗內部處理（視窗自己的 bootstrap API 會回報綁定狀態），跟許願卡片同一套做法。
- **新函式 `handleOrderWindowTrigger`**（`livestream-orders.ts`）取代了 `handleTextMessage` 分派裡呼叫 `handleOrderTrigger`/`handleRemitStartLive`/`handleOrderManageTrigger` 的三個位置，但**這三支函式本身完整保留，一行沒刪**——它們現在只透過舊 postback（`remit_start`/`remit_quickstart`，見 `handlePostback`，完全沒有改動這支函式）被呼叫，舊卡片按鈕因此繼續能用。
- **webhook 既有行為核對過沒有壞**：許願排在 `resolveOrderingGate` 之前（沒有動這段）；「已知指令可從匯款流程逃生」的 `matchesKnownCommand()` 判斷邏輯跟位置完全沒有改，四組新導向的關鍵字依然在這個清單裡，照舊能把客人從卡住的 `remit_step` 救出來；各組關鍵字的「啟用/停用」開關機制（`matchesEnabledGroup`）沒有改，照舊生效。
- **「傳好了」「取消匯款」兩組預設改停用**：跟許願那輪同一套做法，改 `DEFAULT_LIVESTREAM_KEYWORD_ENABLED` 的預設值（`photo_confirm`/`remittance_cancel` 改 `false`），後台「關鍵字設定」視窗本來就是資料驅動顯示啟用/停用狀態，自動正確顯示，沒有改後台 HTML。**對應的處理函式（`handlePhotoConfirmTrigger`／`remittance_cancel` 那段 escape-hatch 邏輯）完全沒有刪除**，只是預設配置下不會被觸發，管理員隨時可以在後台重新打開。
- **聊天室直接傳照片**：`handleImageMessage` 整個改寫成「回覆『下單改用視窗』卡片（新文案群組 `order_window_legacy_photo_title`/`order_window_legacy_photo_body`/沿用 `order_window_button_open` 當按鈕文字），同一位客人 10 分鐘內只回覆一次（新欄位 `community_line_bot_states.legacy_photo_notice_sent_at`，見 migration）」，**完全不再暫存照片**。**原本的暫存邏輯整段保留，改名成 `handleImageMessageLegacyStaging`**，目前沒有任何呼叫點指向它——要還原「聊天室傳照片直接暫存」這個行為，只需要把功能二區塊最前面 webhook 分派對 `handleImageMessage` 的呼叫改成呼叫 `handleImageMessageLegacyStaging`，不用重寫任何邏輯。
- **舊暫存照片／場次結束清理邏輯完全沒有動**：`order_status='staged'` 的既有清理機制這輪沒有碰，新視窗的「我的訂單」/「匯款」分頁 API 查詢條件固定是 `order_status='submitted'`，從來不會把 staged 的舊暫存列顯示出來。
- **舊的逐步問答匯款流程（`remit_step` 狀態機）完整保留**：`handleRemitCustomAmountSubmission`/`handleRemitLast5Submission` 等函式都沒有改動，只是入口（文字關鍵字「我要匯款」）不會再把客人導進這個流程；已經卡在這個流程裡的客人（部署前就卡住的）、或透過舊 postback 按鈕重新進入這個流程的客人，走的路徑完全不變。

### 補上第一段的落差（LINE 聊天室付款狀態文字、推播合併機制）

- **LINE 聊天室「查詢訂單」卡片的付款狀態標籤**（`buildQueryItemRow` 顯示的 `settlement.paymentChip.label`）這輪補上跟新視窗一致的「已申報（核對中）」判斷——`handleOrderManageTrigger` 現在會先查一次 `getUnreviewedRemittanceOrderIds()`，套用 `applyRemittanceReviewStatus()` 到每一列的 settlement，`buildQueryChipBox`/`QUERY_CHIP_TONE_BG` 也新增了 `confirming` tone 的顏色（跟 `attention` 同一組淺橘色）。這條路徑現在已經不是正常客人會走到的（四組關鍵字都改開新視窗了），但舊卡片按鈕仍然可能觸發它，所以還是修了，不是只做新視窗那邊。
- **⚠️ 推播「1分鐘合併」機制重新確認過，上一輪的做法確實不夠**：Web Push 的 `tag` 機制只保證裝置「畫面顯示」新通知蓋掉舊通知，**不保證裝置本身不會每次送達都響鈴/震動**（那是瀏覽器/作業系統層的行為，伺服器端的 `tag`/`renotify` 設定管不到、而且這個專案沒有真實裝置可以實測確認）。改成**伺服器端真的判斷要不要發送**：`community_line_bot_states` 新增兩個欄位 `order_push_last_sent_at`/`remittance_push_last_sent_at`（見 `supabase/migrations/202612030001_community_push_merge_window.sql`，**還沒套用，SQL 待使用者自己貼**），60 秒內已經發送過就直接跳過這次（不更新欄位，讓下一次真的發送時的合計區間還是從上一次算起，內容不會漏），60 秒外才真的呼叫 `sendAdminPush` 並更新欄位。**沒有用記憶體快取**——Vercel serverless 環境下個別請求的記憶體不保證跨次共享/存活，記憶體快取在這裡不可靠，所以選擇加兩個 per-customer 的 timestamp 欄位（不是塞進 `schedule_settings` 那種單列 KV，因為那張表是「一個 type 一整列 JSON」，高頻逐客戶更新的話不同客人同時送出會有互相覆蓋寫入的風險，`community_line_bot_states` 本來就是一個客人一列，天然沒有這個問題）。
  - **⚠️ 已知限制，老實講**：這個專案的推播發送是跟下單/匯款流程同步處理，沒有任何排程/背景任務機制（沒有 `pg_cron` 或類似的東西）。如果 60 秒視窗內的最後一次送出之後，沒有人再觸發下一次送出動作，被跳過的內容**不會自動在 60 秒後補送一則**——只有在下一次「任何人」（實務上通常是同一個客人）送出訂單/匯款時，才會把累積的內容一起送出去。這是在沒有排程基礎設施的前提下，能做到「同客人短時間連續送出不洗通知」的版本；如果需要「保證最終一定會補送一則」，需要額外的排程機制（例如新增一個 `pg_cron` 工作），這輪沒有做，也沒有新增資料庫函式。

### LIFF 認人備援（2026-12-03 第四次，第三段）

**目標**：圖文選單／固定網址（例如 `https://liff.line.me/{LIFF_ID}/order`）打開視窗時沒有簽章連結 token，這段讓視窗改用 LIFF ID token 認人、換出一支一般的簽章連結 token，之後整個頁面/API 走跟「從 LINE 卡片按鈕點進來」完全相同的路徑——**簽章連結 token 永遠是主要機制，LIFF ID token 只是在網址沒帶 token 時的備援**，不是改用 LIFF 當身分來源。

- **流程**：`src/lib/line/use-liff.ts` 新增 `getIdToken()`（沒登入先 `liff.login()`，再 `liff.getIDToken()`）→ 新元件 `src/components/live-liff-auth-gate.tsx` 用這個 token POST `src/app/api/live/liff-auth/route.ts` → 新函式 `src/lib/line/liff-id-token.ts::verifyLiffIdToken()` 呼叫 LINE 官方的 `https://api.line.me/oauth2/v2.1/verify` 驗證簽章/`aud`/效期（不是自己手刻 JWT 驗簽）→ 驗證通過後呼叫既有 `createLivestreamMagicLink(userId, purpose)` 換出一支一般的簽章連結 token → 整頁 `window.location.replace` 導回同一個路徑＋這支 token，讓頁面重新渲染成跟平常一樣。
- **套用範圍**：下單視窗（`/live/order`，含 `tab` 參數會保留）、許願視窗（`/live/wish`）、綁定頁（`/live/bind`，固定網址進來不帶 `next`/`wishToken`/`orderToken`，綁完就停在綁定頁本身，不會有「綁完要導去哪裡」的語意——這是刻意決定，固定網址進來代表客人是主動要綁定，不是被某個流程導過來）。
- **判斷順序**：網址有 token 但驗證失敗（簽章連結過期）→ 直接顯示「連結已過期」，**不會**嘗試 LIFF（因為這代表客人是從 LINE 卡片按鈕進來的，不是固定網址，LIFF 認人失敗了也沒有其他路可退）；網址完全沒有 token → 才走 LIFF 認人備援；LIFF 認人本身失敗（不在 LINE 裡／拿不到 ID token／伺服器驗證失敗）→ 顯示「請在 LINE 裡開啟」（確定不在 LIFF 環境時）或「請從 LINE 重新開啟」（在 LIFF 環境但認人過程出錯）。**不在 LINE 裡打開固定網址時沒有做任何自訂登入流程**，就是純粹的錯誤畫面，照規格要求。
- **安全性**：`/api/live/liff-auth` 的 `purpose` 參數限制在白名單（`order-window`/`wish`/`bind` 三種，拒絕任意字串，避免被拿去換出 `order-confirm`/`order-edit` 這種舊流程專用的 token）；這支路由本身也套了既有的 `checkRateLimit`（同 IP 5 分鐘 30 次）。**所有既有的寫入 API 完全沒有改**——不管客人是走簽章連結進來還是走 LIFF 認人備援換出 token 進來，後續寫入動作一律用簽章連結 token 解出來的 `line_user_id`，從來不信任前端自己傳的任何身分參數，這點本來就是整套系統的既有原則，這段沒有新增例外。
- **⚠️ 使用者需要自己做的設定**：
  1. **`LINE_LOGIN_CHANNEL_ID`**——⚠️ **這次核對過，這其實不是新變數**：Staging（Preview）跟 Production 在 Vercel 都已經設定這個變數（連同 `LINE_LOGIN_CHANNEL_SECRET`/`LINE_LOGIN_REDIRECT_URI`，約 87～90 天前設的，是給既有「會員中心用 LINE 登入」那個功能用的）。**唯一要請使用者確認的關鍵問題**：這個已經設定好的值，是不是剛好就是「Pinkkkuin Member」這個 LINE Login channel 的 Channel ID。如果會員登入本來用的就是同一個 channel，這裡什麼都不用改；如果會員登入是另一個不同的 LINE Login channel，LIFF 認人會一直失敗（畫面顯示「LIFF 驗證失敗，請從 LINE 重新開啟」，不會有更明確的錯誤訊息指出是這個原因），要去 Vercel 把這個值改成「Pinkkkuin Member」channel 基本設定頁上的 Channel ID。CLI 看不到 Secret 類型變數的實際值，需要使用者自己到 Vercel 網頁後台或 LINE Developers Console 比對。
  2. **`NEXT_PUBLIC_LIFF_ID`（既有變數）**：原本只有伺服器端組 `https://liff.line.me/...` 網址時用到，這次新增的 `live-liff-auth-gate.tsx` 在瀏覽器端也要用它做 `liff.init({liffId})`（Next.js 會把 `NEXT_PUBLIC_*` 直接打包進前端）。**已核對 Vercel 實際設定值，兩邊都是對的，不用改**：Production 是正式 LIFF app `2011439114-0iUOPMzM`、Preview 是測試 LIFF app `2011439114-TRoWuo6K`。
  3. **圖文選單固定網址**：在 LINE 官方帳號後台的圖文選單設定裡，網址填 `https://liff.line.me/{LIFF_ID}/order`（下單分頁）、`https://liff.line.me/{LIFF_ID}/order?tab=mine`（我的訂單分頁）、`https://liff.line.me/{LIFF_ID}/order?tab=pay`（匯款分頁）、`https://liff.line.me/{LIFF_ID}/wish`（許願頁），`{LIFF_ID}` 換成實際要用的那個 LIFF app ID（正式帳號用正式 LIFF ID）。
- **⚠️ 這段完全沒有辦法在這個環境實測，比平常的「本機連不上 port」限制更徹底**：不只是沒辦法跑瀏覽器，這個環境**沒有真實的 LINE App／LIFF 執行環境，也沒有真實的 LINE 登入狀態**，所以 `liff.init()`/`liff.isInClient()`/`liff.getIDToken()`/LINE 官方驗證端點的來回、圖文選單固定網址實際點擊行為，全部都只做到「程式碼邏輯審查＋`npm run build`／`tsc` 通過」，**完全沒有任何一步跟真實 LINE 用過**。部署後請務必實機測試：①在 LINE App 裡點圖文選單固定網址（三個下單分頁參數＋許願頁）確認能正常開啟並正確顯示內容；②同一組固定網址貼到手機瀏覽器（不透過 LINE）打開，確認顯示「請在 LINE 裡開啟」；③故意用一支已經過期的簽章連結網址（不是固定網址）開視窗，確認顯示「連結已過期」而不是卡住或嘗試 LIFF；④確認 LIFF 認人換出來的身分跟原本用簽章連結進來的身分是同一個人（例如先用 LINE 卡片按鈕確認目前的綁定暱稱，再用固定網址打開同一支視窗比對暱稱是否一致）。

### 正式環境實測回報的 3 個真實 bug（2026-12-03 第五次，已修正）

使用者已經把前三段部署上線並實際用過，抓到下面 3 個問題，都已修正：

1. **多選照片只顯示一張**：`live-order-view.tsx::handleFileChange` 多選時額外新增的列用 `emptyRow()` 建立，只塞了 `imageFile`，**沒有設 `previewUrl`**——縮圖本來就是靠 `previewUrl` 顯示，下面自動上傳的 `useEffect` 也是靠 `previewUrl.startsWith("blob:")` 判斷要不要觸發，兩邊都因為這個欄位是空字串而失效，所以多選時只有第一張（原本點開的那一列，走的是另一條直接呼叫 `uploadRowPhoto` 的路徑）有效，其餘都既不顯示也不上傳。修正：額外列建立時一併 `previewUrl: URL.createObjectURL(file)`，跟第一張用同一套做法。
   - **順便處理的兩個相關情境**：逐張驗證格式/大小（原本是整批「其中一張不符就整批拒絕、且訊息不講是哪一張」），改成**點名哪些檔名有問題＋原因**，好的照片照樣加入，不會被壞的那張拖累；超過 20 列上限時明確提示「最多 20 個商品，多的 N 張照片沒有加入」，不是靜默丟棄。
2. **文案微調**：下單分頁提示文字「點 + 可一次選取多張照片，多商品請圈選想要的」改成「點 + 可一次選取多張照片，點鉛筆可以圈選你要的商品」。
3. **「我的訂單」分頁數量圓點改紅色**：原本是 `bg-penguin-pink-dark`，跟分頁選取中的粉紅底色混在一起分不清楚，改成 `bg-red-500`／`text-white`（跟購物車角標 `cart-provider.tsx` 用的是同一個既有色票，不是新寫一個顏色）。前台目前沒有深色模式（`globals.css` 沒有 `prefers-color-scheme` 切換），所以不需要另外處理深色模式下的版本。檢查過這個視窗裡（下單/我的訂單/匯款三分頁）只有這一處數量圓點，沒有其他地方要一併改。
- **⚠️ 這輪一樣沒有辦法在這個環境跑瀏覽器實測**（本機連不上任何 port），只做了 `npm run build`／`tsc` 通過＋逐行程式碼審查確認 `previewUrl`/`useEffect` 條件/驗證訊息邏輯正確。**使用者已經在正式環境用過這套功能，這次修正建議部署後優先驗收**：選 3 張照片應該變成 3 列、每列都有縮圖並各自上傳成功（上傳完每列都要有 `stagedId`）；故意混一張格式錯的/一張超過 5MB 的下去選，確認提示正確點名是哪一張、好的照片仍然加入；選滿 20 列後再多選，確認提示「多的沒有加入」而不是整批消失；清空（橡皮擦）後再選一次恢復正常；「我的訂單」分頁有未讀數量時圓點顯示紅色、沒有被選取狀態的粉紅底蓋掉看不清楚。

### 正式環境實測回報的 5 個項目（2026-12-03 第六次，已修正）

使用者實際用真實手機（OPPO、LINE 內建瀏覽器）測過下單視窗，抓到下面 5 個項目，都已修正：

1. **縮圖記號**：移除縮圖上的大紅圈（`row.marked` 疊的那個 `border-red-600` 圓框整個拿掉，**圈選結果照樣合成在照片裡上傳，這部分邏輯沒有動**）。右下角鉛筆小圓改成依狀態變色：還沒圈過＝綠色底（`bg-green-500`）、已經圈過＝紅色底（既有 `bg-red-500`），都是 Tailwind 既有色票，不是另外寫死顏色；前台目前沒有深色模式，不需要另外處理。
2. **注意事項文字**：改成三行＋編號（1. 可一次上傳多張照片／2. 點鉛筆可以編輯照片，圈選要的商品／3. 是扭蛋的請一定記得打勾【扭蛋】），第3行「【扭蛋】」用紅字粗體（既有 `text-red-600`）強調。
3. **(A) 「我的訂單」照片可點開放大**：縮圖改成按鈕，右下角疊一個小放大鏡圖示提示可點（`cursor-zoom-in`），點了開頁內 overlay（新 state `minePreview`，不是跳新頁、不是瀏覽器 `confirm`/`alert`）顯示大圖＋底下商品編號，點外側/✕/Esc 都可關閉；沒有照片的商品縮圖維持純色塊、不可點。跟「看扭到什麼」（`gachaPreviewUrl`）是兩個完全獨立的 state/overlay，確認過不會互相干擾。
   **(B) 圈選記錄持久化**（修之前：圈完存檔，再點鉛筆重新打開又變回原圖，圈不見了）：`OrderRow` 新增 `strokes` 欄位（每一筆圈選的座標點陣列，x/y 存成**相對 canvas 800×800 座標系的 0~1 比例**，不是螢幕像素，不管視窗多大重畫結果都一樣）。`CircleEditorModal` 改吃 `initialStrokes` prop，掛載時用原始照片（`file` 這個 prop 從第一次選圖到現在都還是客人最初選的那張原始檔案，從來沒被合成圖覆蓋過，這點沒有變）當底圖，把傳進來的筆畫全部重畫上去，使用者可以在這個基礎上繼續加畫新的圈。「清除重畫」清的是這次開啟期間的工作副本（`strokesRef`），不是直接改外面的 `row.strokes`。「完成」：把目前 canvas 內容（原圖＋目前全部筆畫，可能是 0 筆）轉成 blob，連同最終筆畫陣列一起交給父層——父層用筆畫陣列更新 `row.strokes`／`row.marked`（筆畫數 >0 才算已圈選），沿用既有 `rowId` 覆蓋上傳取代（跟修之前一樣不會多一筆訂單列、不會留孤兒檔案，upload 機制完全沒改）。按 ✕ 關閉（沒按完成）：工作副本隨著元件卸載直接丟棄，`row.strokes` 完全沒被動過，維持上一次完成時的樣子。只在同一次開啟視窗期間有效，不存資料庫，重新整理頁面本來就會從頭重新上傳照片，跟其他欄位一樣沒有跨次保存的需求。
4. **匯款分頁點輸入框橫向位移**——**⚠️ 根因**：帳號那一列的 `<span>` 裝著「(銀行代碼) 帳號」，帳號是連續 10 幾位數字、中間沒有空白可以換行，又沒有設 `min-w-0`——flex 子元素預設 `min-width: auto`（等於內容本身的最小可讀寬度），一串沒有斷行機會的長數字會把這個 flex item（連帶整列、連帶整個視窗）的最小寬度撐到超過手機螢幕寬度，形成一個平時裁掉看不出來、但瀏覽器在聚焦輸入框時會主動捲出來的橫向溢位（這解釋了為什麼只有匯款分頁有事：下單/我的訂單/許願都沒有這種連續長數字字串）。另外兩個輸入框字體是 `text-sm`（14px），低於 iOS Safari／多數 Android 瀏覽器（含 LINE 內建瀏覽器）聚焦時觸發自動放大的 16px 門檻，這個自動放大疊加在本來就存在的橫向溢位上，就是「點一下輸入框畫面整個被推走」最直接的誘因。
   **修正**：帳號文字 `<span>` 加 `min-w-0 flex-1 break-all`、複製鈕加 `shrink-0`；銀行三個按鈕改用 `grid grid-cols-3`（原本是 `flex-1`，不是固定寬度，但 flex item 預設 `min-width:auto` 一樣有被長文字撐寬的風險，改 grid 等分＋每顆按鈕加 `min-w-0 truncate` 更保險）；兩格金額卡片／「查看…商品」文字按鈕都加 `min-w-0`／`truncate` 防禦；「你匯的金額」「轉帳帳號末五碼」兩個輸入框字體從 `text-sm` 改 `text-base`（16px）＋都加 `min-w-0`；視窗最外層 `<main>` 加 `max-w-full overflow-x-hidden`，防止任何還沒抓到的子元素溢位把整頁橫向撐開；`/live` 這個 route group 的 `layout.tsx` 新增 `viewport.interactiveWidget: "resizes-content"`（Next.js 16 支援的設定），請支援的瀏覽器鍵盤跳出時把 layout viewport 本身縮小、內容重新排版，不是維持原尺寸讓鍵盤蓋上去或只動 visual viewport——這跟前面幾點是不同層次的防護（前面是「不要讓頁面本來就比螢幕寬」，這個是「鍵盤跳出時的版面調整策略」），只套用在 `/live`，沒有動到主站 `src/app/layout.tsx`。
   - **⚠️ 這幾個 CSS 修正一樣沒辦法在這個環境實機測試**，只做了逐個元素「有沒有 min-w-0／會不會被長文字撐寬」的邏輯審查＋`npm run build` 通過，**完全沒有在真實 OPPO 手機／LINE 內建瀏覽器上驗證過**。使用者部署後請重複原本發現問題的操作（手機寬度約 360～430px，匯款分頁點「你匯的金額」跟「轉帳帳號末五碼」兩個輸入框），確認畫面不再橫向位移、鍵盤收起後畫面正常。`interactiveWidget` 是否真的生效要看使用者手機上 LINE 內建瀏覽器的 WebView 版本支不支援這個較新的 viewport 設定，就算不支援，上面的 CSS 防禦（`min-w-0`／`break-all`／`overflow-x-hidden`／16px 字體）理論上也應該足夠解決橫向位移本身，`interactiveWidget` 是額外加分，不是這次修正唯一依靠的機制。
5. **「採買中」改「待採買」**：查過才發現商品本身的採買狀態標籤（`computeLivestreamPurchaseChip()`，`src/lib/line/livestream-pricing.ts`）其實原本就已經是「待採買」（tone `pending`）——這支共用函式被所有客人端畫面（新視窗／舊 `/live/orders` 頁／LINE 聊天室查詢回覆）共用，標籤本身一直都顯示「待採買」，真正還殘留「採買中」字樣的只有新下單視窗「我的訂單」分頁篩選下拉選單自己的選項文字跟對應的篩選比對字串（`live-order-view.tsx` 兩處），已經改成「待採買」。因為共用函式完全沒有被動到，確認過跟後台無關——後台 `lily-backend.html` 的「採買中」文字是它自己獨立寫死的字串，跟這支共用函式完全沒有關聯，**這輪沒有動後台任何檔案**。

**⚠️ Rich Menu（真實帳號，1,546 位好友）**：任何會觸發下單流程的 Rich Menu，**絕對不要**設成全體預設（`POST /v2/bot/user/all/richmenu/{id}` 或 LINE console 的「設為預設圖文選單」）。測試一律用 `scripts/line-line-link-rich-menu-to-user.js` 只連結單一測試帳號，測完 `--unlink` 移除。**使用者已經用真實 LINE App（OPPO 手機、LINE 內建瀏覽器）實測過下單視窗的部分流程**（這輪 5 個項目都是這樣抓到的），但圖文選單本身的固定網址／LIFF 認人這條進入路徑是否真的對接成功，目前還沒有確認過（見「LIFF 認人備援」小節列的待實機驗證清單）——測圖文選單時仍然要用上面講的隔離測試帳號方式，不要直接套用在真實帳號上。

**已知殘留/風險（不影響功能，供之後處理）**：
- `service_role` 對 `community_line_bot_states` 沒有 DELETE 權限，長期測試累積了一批 `Utest*` 開頭的殘留列（含少數孤兒測試場次），需要使用者自己在 Supabase SQL Editor 跑：
  ```sql
  delete from public.community_line_bot_states where line_user_id like 'Utest%';
  delete from public.community_livestream_sessions where name like 'Utest%';
  ```
- 「預購」匯款（`handleRemitStartPreorder`）完全還沒設計資料來源，程式碼保留但無法觸發。
- `delete_community_order_item`（刪除最後一項商品連帶刪整筆訂單）沒有歷史紀錄保護，跟已經補好保護的 `delete_community_order` 不同，風險較高，留給使用者決定要不要補。
- 後台「社群連線訂單」GET 路由仍保留 `paymentStatus`/`needsTopupOnly`/`hasRefundDueOnly` 三個已經沒有任何前端按鈕會送出的 query 參數（死程式碼，不影響功能）。

---

## 三、社群訂單管理後台（記事本/訂單明細/出貨申請/LINE 通知）＋後台整體 UX

- LINE 通知改成「後台手動批次送」（不是狀態變更自動觸發），依收件人去重；賣貨便通知移到每筆出貨申請自己的按鈕，記錄最近發送時間（只存最新一次，沒有完整歷史）。訊息範本可在後台編輯。
- 記事本管理改成一列一筆的精簡表格，含訂購日期/模糊預計出貨時間設定。
- 社群訂單頁版面改成分隔線風格（不是卡片），出貨申請/訂單明細都改成標準表格。
- 全站搜尋/篩選 UI 統一（拿掉外部 `<label>`，用 placeholder/`aria-label`，統一控制高度/圓角/邊框）。
- 後台手機版：導覽收斂成只顯示「社群管理」群組；頂部列/搜尋列窄螢幕精簡；側邊欄預設關閉、點外面關閉、寬度自動貼合。
- 後台 PWA Phase 1：`/backend` 可加入主畫面（manifest/service worker，無離線快取）。登入頁本身還沒有這些 PWA tag（只有登入後的 `lily-backend.html` 有），「加到主畫面」要先登入才看得到入口。

**阻擋中的 migration**：`202609230002_community_line_notifications.sql`（LINE 通知紀錄表）、`202609240001_community_notebooks_metadata.sql`（記事本訂購日期/預計出貨）都**還沒套用到任何環境**。套用前這兩項功能會安靜失效（通知紀錄面板空白、記事本顯示「未設定」），不會讓頁面壞掉。

**還沒做**：真機視覺驗證（本環境沒有瀏覽器工具，所有手機版排版都只靠程式碼推導，沒有實機截圖佐證）；賣貨便通知完整歷史記錄表（目前只能看最新一次）。

---

## 四、會員系統（登入方式擴充 + 會員中心 + 註冊精靈 + 忘記密碼改驗證碼 + 手機不可重複）

### 既有能力（已部署 Staging + Production）
- 登入方式：Email+密碼、Google（`signInWithOAuth`）、LINE（限已綁定帳號）。Google 重複信箱有攔截已驗證 email 衝突的機制；LINE 登入靠 `member_line_accounts` 反查 `user_id`，不接受外部傳入 id。
- 會員中心拆成 `/member/{orders,profile,account}` 三個子路由＋側邊欄。
- `網站功能開關`：後台可開關 `signup`/`login`/`products`/`stock`/`preorder`/`live_order` 六個前台功能，支援維護時間排程（取代舊的 `MEMBER_SIGNUP_ENABLED` 環境變數，已整個移除）。

### Email 驗證碼註冊精靈（`/signup`，已部署 Staging）
3 步：Step1 email 驗證碼（Supabase Auth Email OTP，`signInWithOtp`/`verifyOtp`，**實測是 6～8 位數，位數本身不固定**，前後端驗證都用 `/^\d{6,10}$/`，文案不寫死位數）；Step2 設密碼（重用 `src/lib/auth/password.ts` 的 `validatePassword`）；Step3 姓名/手機，完成導向 `/member`。新路由 `POST /api/auth/signup/{send-code,verify-code,set-password}`；已補限流（同 IP 10 分鐘 20 次、同 email 10 分鐘 5 次，沿用 `backend_hit_rate_limit` RPC）。中途放棄（驗證完 email 沒設密碼，或沒填資料）不會卡死——統一靠下面的「補資料門禁」接住，沒設密碼的人改用「忘記密碼」（現在也是驗證碼流程，見下方）恢復。**舊的 email+密碼+連結註冊路由 `src/app/api/auth/signup/route.ts` 跟 `auth-form.tsx` 的 `mode==="signup"` 分支刻意留著沒刪，⚠️ 上 Production 前必須先移除。**

### 忘記密碼改成驗證碼流程（`/forgot-password`，已部署 Staging，取代舊的寄連結流程）
背景：舊的寄連結流程換瀏覽器/連結用過一次就會失敗，且錯誤訊息誤顯示「Google 登入失敗」。新流程跟註冊精靈同一套 OTP 概念，同一頁兩步完成：
- Step1：輸入 email →「獲取認證碼」。伺服器用共用的 `findMemberAccountByEmail()`（`src/lib/auth/member-lookup.ts`，跟註冊 send-code 判斷「已註冊」共用同一支）判斷四種情況：沒註冊過／LINE 綁定用的合成佔位 email（`@line.placeholder.invalid`）→「此 Email 尚未註冊，請先註冊。」＋會員註冊連結；有 email 身分（含「驗證完信箱但沒設密碼」的中途放棄帳號，這個流程剛好可以順便幫他把密碼設起來）→ 呼叫 `resetPasswordForEmail` 寄碼；只有 Google 身分、沒有 email 身分→「此 Email 是使用 Google 登入的，請改用「使用 Google 繼續」。」
- Step2（同一頁）：驗證碼＋新密碼（含眼睛圖示），伺服器端 `verifyOtp(type:"recovery")` 成功後 `updateUser({password})`、登出暫時 session，導回 `/login?reset=success`。
- 新路由：`POST /api/auth/forgot-password/{send-code,verify-code}`；限流：寄碼同 IP 10 分鐘 20 次/同 email 10 分鐘 5 次，驗證碼比對同 email 10 分鐘 10 次（防暴力猜碼，獨立 scope）。
- **⚠️ 踩到的真實 bug，已修好**：`admin.listUsers()` 回傳的使用者物件**不含完整的 `identities` 陣列**（實測是 `null`，不是空陣列，跟 `admin.createUser()`/`admin.getUserById()` 的回傳形狀不一樣）——一開始直接用 `listUsers()` 回傳的 `identities` 判斷「有沒有 email 身分」，導致**所有已註冊帳號都被誤判成「尚未註冊」**，完全寄不出驗證碼。已修正：`findMemberAccountByEmail()` 找到帳號後，額外呼叫一次 `admin.getUserById()` 取得真正的 `identities` 才判斷。已用真實 Staging 帳號重現過這個 bug（修正前 100% 誤判、修正後正確），之後任何要讀 `identities`/判斷登入方式的程式碼，**不要相信 `listUsers()` 回傳列表裡的 `identities` 欄位**，一定要另外 `getUserById()`。
- 舊的 `/reset-password` 頁與 `/api/auth/reset-password` route **刻意保留沒刪**（給舊連結一個去處，不會壞），⚠️ 上 Production 前要評估是否移除。
- `/auth/callback` 的錯誤訊息這輪拆開：provider 本身回錯（使用者在 Google 畫面取消/拒絕）＝「Google 登入失敗，請稍後再試。」；`exchangeCodeForSession` 失敗（連結過期或已用過）＝新的「連結已失效或已使用，請重新操作。」（`?oauth=expired`），不再都說成「Google 登入失敗」。
- 已用真實 Staging 帳號測過：未註冊／LINE 佔位 email 都正確擋下且不寄信；已註冊帳號正確判定要寄信（寄信本身受限於 Staging 預設 SMTP 配額會 500，是環境限制不是邏輯問題，見下方「使用者需要自己做」）；錯誤驗證碼、已用過的驗證碼都正確拒絕；用 `admin.generateLink(type:"recovery")` 取真實 OTP 走完整流程，新密碼能登入、舊密碼登入失敗；連續 6 次觸發限流。**只測過 LINE 佔位 email 與有密碼兩種分支的完整流程，「只有 Google 登入」分支因為 Admin API 沒辦法直接造出「只有 google identity、沒有 email identity」的測試帳號（需要真的走一次 OAuth），這條分支只靠程式碼審查確認邏輯正確，沒有實測。**

### 手機格式統一 + 不可重複
`src/lib/phone.ts`（`normalizeTaiwanMobile`/`isValidTaiwanMobile`，`+886`/`886`→`0`，驗證 `^09\d{8}$`）、`src/lib/blacklist.ts` 既有正規化函式委派給它、`src/lib/member/validation.ts` 手機驗證規則也用它——**連帶影響既有的 `/member/account` 一般會員資料編輯頁**（原本是寬鬆的 8-20 字混合符號規則），是刻意的範圍決定。**這輪新增不可重複**：擋的是「別的帳號已使用這支手機」，自己的帳號沿用原號碼不算重複；錯誤文案「此手機號碼已被使用，請改用其他號碼，或登入原本的帳號。」，不顯示是哪個帳號用了這支手機。
- 應用層：`src/lib/member/phone-uniqueness.ts::findMemberIdByPhone()`（service role 查詢，繞過 `member_profiles` 的自我 RLS），掛在**唯一一個共用端點** `PUT /api/member/profile`（註冊精靈第 3 步、補資料頁、會員資料編輯頁三處 UI 都打這支，只改一個地方就涵蓋全部三個入口）。
- 資料庫：`supabase/manual-fixes/202611180001_member_profiles_phone_unique_index.sql`（partial unique index，只對非空值生效）＋ `PUT` 路由同時捕捉 `23505` unique_violation 轉成同一句友善訊息，當競態的第二道保險。**⚠️ 套用前查過 Staging 現有資料：`member_profiles` 目前只有 2 筆有填手機，這 2 筆剛好手機號碼一樣（`0963929010`，看起來是同一個人用不同 email 測試留下的兩個帳號，display_name 都是「鄧麗華」）——這支 SQL 還沒套用，等使用者決定怎麼處理這 2 筆再套用，詳見檔案內註解。手機唯一索引 SQL：Staging 待使用者套用／Production 未套。**
- 黑名單機制（`orders/route.ts` 依登入 email 或手機判斷）完全沒被動到，是獨立的表/邏輯。
- 已用真實 Staging 帳號測過：兩個帳號搶同一支手機，後一個被擋且訊息正確；原帳號沿用自己原號碼可以正常再存檔；1 個字姓名被擋。

### 姓名至少 2 個字 + 錯誤只在送出時顯示
`src/lib/member/validation.ts::validateDisplayName()`（Unicode 字元計數，`Array.from(value.trim()).length < 2`），掛在 `validateProfileInput()`（涵蓋註冊精靈第 3 步／補資料頁／會員資料編輯頁，同一個 `PUT /api/member/profile`）以及結帳頁顧客姓名欄位（`checkout-client.tsx` 的 `validate()`，沿用它原本就有的「送出時才顯示錯誤＋紅框」模式，這次只是把姓名檢查從「非空」換成「至少 2 字」）。手機欄位原本的即時綠字「格式正確：09xxxxxxxx」提示整個拿掉，改成跟姓名一樣的模式：平常不顯示任何提示，送出失敗才在欄位下方顯示紅字＋欄位變紅框（`signup-wizard.tsx` 步驟 3、`complete-profile-form.tsx`、`member-profile-manager.tsx` 的 `TextInput` 都補上 `error` prop 跟紅框樣式）。已用 Playwright 截圖確認：送出前沒有任何綠字/灰字提示，送出 1 字姓名+格式錯手機後兩個欄位都正確顯示紅框＋紅字錯誤訊息。

### 「重新發送」改成倒數按鈕（共用元件）
新增 `src/components/use-resend-cooldown.ts`（`useResendCooldown(key)`），註冊精靈 Step1、忘記密碼 Step1/Step2 都共用這一支，不是各自寫一套計時器。按鈕本身直接顯示「重新發送（59）」倒數、倒數中停用，不再有獨立的「重新寄送（N 秒後可用）」那一行。倒數結束時間存 `sessionStorage`（key 帶正規化後的 email），重新整理頁面後接續（不會重置成完整 60 秒也不會變回「獲取認證碼」），讀寫都包 try/catch。正常流程不會再跳出「請求太頻繁，請稍後再試。」的紅字——遇到 429（不管是自己的 RPC 限流還是 Supabase 自己的限流）一律直接讓按鈕進入倒數，秒數優先用後端回傳的 `retryAfterSeconds`，沒有就預設 60 秒。已用 Playwright 驗證：送出後按鈕顯示「重新發送（60）」並隨時間遞減、重新整理＋重新輸入同一個 email 後倒數正確從剩餘秒數接續（不是重置）；模擬 429（含自訂 `retryAfterSeconds:45`）確認不顯示紅字、按鈕直接顯示「重新發送（45）」。

### 驗證碼畫面拿掉「沒收到？請先看垃圾郵件匣」灰字（已完成，已部署 Staging）
`signup-wizard.tsx` 步驟 1 與 `forgot-password-wizard.tsx` 步驟 2（輸入驗證碼那一步）都拿掉「沒收到？請先看垃圾郵件匣，或確認 Email 有沒有打錯。」這行灰字，其他文字（已寄出訊息／「重新發送（N）」倒數按鈕／密碼規則提示）都保留。`forgot-password-wizard.tsx` 原本這行文字跟「重新發送」按鈕同一個 `flex justify-between` 列，拿掉文字後把容器改成 `flex justify-end`（只剩按鈕，靠右對齊），不是單純刪字留空行。用 Playwright 攔截 `send-code` API 回應（不需要真的收信）把兩個頁面都導到「已寄出驗證碼」畫面截圖確認：灰字真的不見、沒有留下空白間距，按鈕位置正常靠右。

### 使用者需要自己在 Supabase Staging 後台做（我無法代做）
1. Authentication → SMTP：換成自訂 SMTP（Resend）——內建信箱配額太小，這輪測試忘記密碼寄信時已確認直接收到 `Error sending recovery email`（500），跟註冊 OTP 當初遇到的限制一樣。
2. Authentication → Email Templates：「Confirm signup」「Magic Link」「Reset Password」都要加 `{{ .Token }}`，否則驗證碼不會出現在信裡（忘記密碼用的是 Reset Password 範本，使用者已自行確認改成只用 `{{ .Token }}`）。
3. Email OTP 有效時間設 600 秒、最短重寄間隔設 60 秒。

### 待查問題（調查中，尚未重現，尚未修復）
已登入時右上角偶爾仍顯示「登入」而不是「會員專區」。排查方向詳見下方「問題追蹤」小節。

---

## 四之二、退換貨說明／隱私權政策公開頁面（已完成，部署狀態請查 Staging）

背景：LINE Pay 業務要求網站先有這兩頁才提供串接資料。只新增前台兩個公開頁面＋加連結，不改資料庫、不改後台、不碰環境變數。

- 新增 `/returns`（退換貨說明）、`/privacy`（隱私權政策），放在 `(site)` 路由群組，版型比照 `/guide`（`SectionHeading` + 卡片式段落），文字預設色 `text-penguin-gray`，底部顯示「最後更新：{日期}」。兩頁都不登入也能看，沒有被任何登入/補資料門禁擋住（確認過 `(site)/layout.tsx` 沒有全域門禁，門禁只掛在 `member/layout.tsx`/`checkout/page.tsx`）。
- 聯絡資訊／商號／統編／最後更新日期集中在新檔案 `src/lib/policy-contact.ts`（`POLICY_CONTACT`/`POLICY_LAST_UPDATED`），不要散落在各頁面裡自己寫。`POLICY_CONTACT.lineUrl`（`@035siwqz`）是另一組客服專用 LINE 帳號，跟 `src/lib/site.ts` 的 `contactLinks.line`（行銷用的 `@pinkkkuin`）是不同帳號，兩者不要混用。**`POLICY_LAST_UPDATED` 目前填的是這輪部署當天（2026/11/17），正式上線前使用者需要自己更新成實際上線日期。**
- 加的連結位置：全站頁尾（`site-footer.tsx`，新增兩個連結＋「鵝鵝商行　統編 00829757」）；結帳頁購物須知區塊的七天鑑賞期那行後面補「詳見退換貨說明」連結，送出按鈕下方新增一行「送出訂單即表示同意退換貨說明與隱私權政策」（兩者皆連結，新分頁開啟）；註冊精靈第 3 步原本的「同意服務條款與隱私權政策」改成「同意隱私權政策與退換貨說明」（這個網站目前沒有「服務條款」頁，所以文案裡拿掉這個詞，兩個連結新分頁開啟）；`/guide` 購物須知「瑕疵與退換貨」那列補「完整規則請見退換貨說明」連結。
- 驗證：`npx tsc --noEmit`/`npm run build` 全部乾淨（`/returns`、`/privacy` 都出現在路由清單）；`npx eslint` 乾淨（`checkout-client.tsx` 僅有的錯誤是這次完全沒有碰到的既有 3 處 `react-hooks/set-state-in-effect`，用 `git diff` 比對過沒有動到那些行）。用臨時安裝的 `playwright-core`（裝卸都 `--no-save`，`md5sum` 比對過 `package.json`/`package-lock.json` 前後一致）對本機 production build 在 390px 與 1280px 寬度截圖確認兩頁排版、頁尾連結正常；另外抓編譯後的 client bundle 直接 grep 確認「退換貨說明」「送出訂單即表示同意」兩段新文字真的進了 checkout/signup 的 client bundle（這兩處是客戶端多步互動元件，靜態 curl 抓不到條件渲染後的內容，所以改用這個方式驗證，不是沒驗證）。
- **還沒做**：部署到 Preview/Staging（程式碼完成、建置通過，尚未執行 `vercel deploy`）；手機實機視覺確認（這次是無頭瀏覽器截圖，不是真人拿手機看）。

---

## 五、網站功能開關（詳細規格）

後台「運營管理 > 網站功能開關」，6 個 flag：`signup`/`login`/`products`/`stock`/`preorder`/`live_order`，每個可設「手動啟用/停用＋文字」＋「維護時間排程」（排程只有兩個欄位都填才生效，否則純看手動開關）。`isEffectivelyEnabled()`/`getDisabledMessage()` 是唯一判斷入口，6 個 flag 都走同一套（不是只有新 4 個有排程效果）。目前「預購」已經設為全站隱藏（賣場只放現貨，預購改走官方 LINE 下單）。資料存在 `schedule_settings`（type-as-key 模式），讀取失敗一律 fallback 回「全部啟用」，不會因為設定讀取失敗就誤擋前台。

---

## 六、商品管理（後台改走 Supabase，取代 Apps Script）

- **已完成並部署 Staging**：商品列表讀取、現貨/預購商品存檔刪除（含批次 API + 並行化 + 樂觀更新，拿掉處理中遮罩）、商品標籤管理、擺攤/連線時程、品牌管理整包設定（Logo/公告/輪播/導覽列/模組排序等）、叫貨處管理（廠商/購物網站）、廠商/購物網站/客戶訂單明細。
- **仍留在 Apps Script，未遷移**：帳表管理（總帳表/集運帳表）。
- **Production 完全沒動**——要遷移前必須先對 Production 自己的 Google Sheet 做一次跟 Staging 當時一樣的「Sheet vs Supabase」資料核對，還沒開始。
- 已知技術債：`ensureTagsByNames`（商品標籤建立）的 id 仍用 `Date.now()+Math.random()` 浮點數（商品本身的 id 已經在遷移時修成字串），沒有被這次遷移波及，之後如果商品標籤管理也要動再一起修。
- `stall_schedules`/`connection_schedules` 這兩張表只有 RLS、沒有 public select policy（跟 `schedule_settings` 不一樣），目前靠 `service_role` 繞過 RLS 才正常運作，是既有風險，沒有急迫性。

---

## 七、商品詳情頁/卡片 + 預購獨立購物流程

### 商品詳情頁/卡片（已完成，部署狀態請直接查 Staging）
- 規格專屬圖片（`product_images.variant_id`）、特價（`products.original_price`／`product_variants.original_price`）、圖片改正方形、標題縮小不加粗、價格加深、複製按鈕改複製商品連結、LINE/IG 聯絡連結全面改走後台設定。
- 商品編輯表單整個重排版（名稱/描述同一行、圖片橫排、規格表格含成本價/特價/原價/連結，一次保存），成本價/定價/庫存全部搬到規格層級，商品層級只保留代表值（最低有庫存規格）。
- **相關 migration**（`202610140001`、`202610150001`）已套用 Staging，**未套用 Production**。
- 已知、刻意沒修的缺口：後台「批量更新定價/成本價」這個 prompt 式工具現在實際上已經失效（規格都有自己的價格，商品層級 fallback 不會再被用到）；批量新增商品仍只能設商品層級成本/定價/庫存，不能一次設多規格。

### 預購獨立購物流程（LINE 綁定門禁，已完成第一～四期，部署狀態請直接查 Staging）
- 預購只對完成 LINE 綁定的會員開放；入口是官方 LINE 私訊（回頭客關鍵字 / 系列批次連結）或已登入會員直接逛 `/category/preorder`。
- 預購系列管理取代舊的「標籤批次對應」機制；系列可對應多個 IP（IP 標籤改掛在系列身上，商品不用自己選 IP 了）。
- 前台 `/category/preorder` 整頁改版（系列 banner＋IP 篩選＋倒數徽章＋五欄商品格），商品卡已統一成跟現貨卡一樣的小圖示加入按鈕/單一代表價格。
- 伺服器端門禁（不是只靠前端隱藏）：首頁/`/category/preorder`/商品詳情頁三處都是「先判斷資格，沒資格就不讀商品資料」，新增了不掛在導覽選單裡的 `/search` 頁取代舊的 `/products`。**`/products` 全商品頁本身已經移除**（詳情頁 `/products/[id]` 保留）。
- 購物車/預購清單合併成同一個側邊抽屜（分頁式，資料夾標籤版設計，柔和淡黃配色），購物車跟預購清單是完全獨立的兩條流程（預購商品不能加進購物車，所有「加入」入口已統一檢查 `productType`）。
- **已套用 Staging 的 migration**：`202610170001`、`202610180001`、`202610180002`、`202610190001`、`202610190002`。**全部未套用 Production**，LINE 機器人這塊除了既有 migration 外部署前還需要 Vercel 環境變數 `LINE_OA_BASIC_ID`。
- **還沒做**：真實瀏覽器視覺驗證（本環境沒有瀏覽器工具，已完成的 CSS/排版比對都是靠字串/class 比對，不是真人眼看過）；LINE 官方帳號端到端測試（本機沒有真實憑證）；獨立「預購清單」頁面本身讀取 API 有沒有資料可驗證（目前 Staging 上僅有的幾筆登記訂單都是測試留下、已取消的，沒有真實訂單可核對畫面）。
- 一個已知、刻意留下的 UX 落差：導覽預設值裡「全部商品」「現貨」兩個項目現在都指向 `/category/in_stock`，要不要合併/拿掉其中一個待使用者決定。

---

## 七之二、LINE 預購 LIFF 視窗（2026-12-04 新增，全新獨立功能——跟上面「預購獨立購物流程」是兩個不同入口，共用同一套商品/系列資料與訂單表；**已上正式環境**，下面有多輪正式環境實測回報的 bug 修正記錄）

**目標**：做一個跟連線下單視窗同一套做法（LIFF＋簽章連結，客人不用登入/感覺不到會員系統）的新視窗，三分頁「預購／我的訂單／匯款」，取代不了、也不影響既有「官方LINE現有預購流程」（回頭客關鍵字/批次連結→逛網站→加入預購清單→送出登記），兩條路是客人的兩種選擇，共用同一批商品/系列/訂單資料。

### ⚠️ 開工前查到的架構衝突，已經回報並拿到使用者明確決定

查完現有程式碼後發現兩個要求互相衝突：「認人方式照連線下單視窗」（純 LINE 身分，完全不碰會員系統）跟「資料表/PKP編號/預購RPC扣庫存行為沿用」。既有的「官方LINE預購流程」其實要求客人是真的 Supabase 會員（`auth.uid()`），而且會偷偷幫每個互動過的 LINE 使用者建一個會員帳號（`member_line_accounts`，見 `src/lib/line/member-binding.ts::findOrCreateMemberForLineUser`）——跟連線下單視窗「完全不碰會員系統」是兩套不同的身分模型。

**使用者選擇的方案（已採用）**：客人端維持純 LINE 身分（簽章連結/LIFF token，完全感覺不到會員系統），伺服器端在真正要送出預購/匯款時，才用 `line_user_id` 透過既有 `member_line_accounts` 找到或建立對應的會員帳號（跟官方LINE預購流程共用同一張綁定表，不是另開一套）——同一個客人不管從哪個入口送出預購，最後都算在同一個會員帳號底下，限購才有意義。新增一支參數化的 RPC `create_preorder_registration_for_line_user(p_user_id, p_items)`，內部呼叫跟舊的 `create_preorder_registration()`（維持零參數、`auth.uid()` 簽章完全不變）共用的核心邏輯 `create_preorder_registration_core(p_user_id, p_items)`，不是另外寫一套扣庫存演算法。單品狀態（預購中/已確認購買/已到貨/已取消——舊表完全沒有這個概念）存在新的側掛表 `preorder_item_fulfillments`（key 是 `order_items.id`），**不改動 `order_items`/`orders` 這兩張全站共用表的結構**。

### 關鍵字衝突檢查（使用者要求確認）

查過 `preorder-messaging.ts::handlePreorderLineEvent` 現有的兩種觸發格式：①整則訊息完全等於後台「回頭客關鍵字」（預設「【查看預購新品】」）；②訊息含全形「｜」且前半段能查到系列名稱。新關鍵字「我要預購」跟這兩種格式都不會撞——沒有「｜」、也不是預設的回頭客關鍵字文字。webhook 分派順序本身也不會有問題：`handlePreorderLineEvent` 先跑，比對不到就回 `false`，原封不動落到 `handleLineEvent`（連線代購既有分派），我把「我要預購」接在那邊最前面（跟許願同一個位置），兩邊井水不犯河水，**沒有修改 `handlePreorderLineEvent` 或它的觸發規則**。

### 截止時間只存到「日期」的真 bug（使用者要求確認並修正）

查證屬實：後台「預購商品管理」編輯表單其實一直是 `<input type="datetime-local">`（送出格式 `YYYY-MM-DDTHH:mm`），但 Supabase `products.deadline` 欄位型別是 `date`，時間部分被 Postgres 靜默截斷——管理員填的時間從來沒有真的存進去。**修法**：migration 把 `deadline` 欄位從 `date` 升級成 `timestamptz`（既有資料用「當天 23:59 台北時間」回填，没有更早的時間線索可用，這是唯一合理的假設）；`src/lib/backend/product-sync.ts` 新增 `toTaipeiTimestamptz()`（寫入時把 datetime-local 字串明確補上 `+08:00`，不依賴資料庫連線的 session timezone 設定）／`toTaipeiDatetimeLocalValue()`（讀出時把 Supabase 回來的帶時區 ISO 字串換算成台北本地的 `YYYY-MM-DDTHH:mm`，餵回 `<input type="datetime-local">` 才是合法值——**升級前這個輸入框讀回來其實一直是空的／不合法值，不是只有「存不到時間」這一個問題**）。客人端顯示（`preorder-messaging.ts`／`product-detail.ts`／`storefront-products.ts`）改用新共用函式 `src/lib/preorder-deadline.ts::formatPreorderDeadlineDisplay()`，統一顯示成「MM/DD HH:mm」台北時間格式。**這個欄位型別升級順帶讓舊有的倒數顯示（`preorder-catalog.tsx::getCountdown`）精確到小時，不是退步**。

### 身分橋接

`src/lib/line/preorder-window-identity.ts::resolvePreorderWindowUser()`——只在客人真的送出預購/匯款時才呼叫 `findOrCreateMemberForLineUser()`；視窗打開/查詢時（bootstrap／我的訂單／匯款分頁）只做**唯讀**查詢 `member_line_accounts`，查不到就回空清單，不會因為「只是看一下」就建立會員帳號。社群暱稱（視窗標題列右上角顯示的那個，跟「請先綁定社群帳號」提示）是完全獨立的另一層身分——沿用 `community_line_identities`／`getLineUserBindingLabel()`，跟上面的會員帳號橋接無關，兩層身分同時存在、互不影響，跟連線下單視窗的既有原則一致。

### 新增 SQL（檔案：`supabase/migrations/202612040001_preorder_liff_window.sql`，**還沒套用到任何環境，請貼到 Staging 的 SQL Editor**）

- `products` 新增 `preorder_limit_quantity integer`（限購，null＝不限）；`deadline` 欄位型別 `date`→`timestamptz`（見上方說明，既有資料回填 23:59 台北時間）。
- 新表 `preorder_remittances`（匯款申報，照抄 `community_livestream_remittances` 的 `reviewed_at` 核對進度概念）、`preorder_item_fulfillments`（單品履行狀態＋`paid_amount`／`remittance_id`，側掛在 `order_items`，不改它本身）。兩張表都先 `revoke all from public, anon, authenticated` 再只 `grant` 給 `service_role`，RLS 開啟但沒有 policy（只有 service_role 會動，Supabase 預設 service_role 本來就 bypass RLS）。
- 新函式：`create_preorder_registration_core()`（共用核心，只給 `service_role`）、`create_preorder_registration()`（**改寫但簽章/行為完全不變**，零參數、`auth.uid()`，給 `authenticated`）、`create_preorder_registration_for_line_user()`（新入口，只給 `service_role`）、`submit_preorder_remittance()`（只給 `service_role`）、`cancel_preorder_item()`（只給 `service_role`）、`set_preorder_item_status()`（後台批次/單筆狀態操作，只給 `service_role`）。全部先 revoke 再只 grant 給實際需要的角色，符合 AGENTS.md 第 12 條。

### 新增/修改的檔案（主倉）

- **資料層**：上面那支 migration；`src/lib/preorder-deadline.ts`（新增，台北時間格式化共用函式）；`src/lib/backend/product-sync.ts`（新增 `preorderLimitQuantity` 欄位、deadline 時區換算兩支函式、新增一層 SELECT fallback）；`src/lib/line/preorder-messaging.ts`／`src/lib/product-detail.ts`／`src/lib/storefront-products.ts`（deadline 顯示格式修正，**都只改顯示，沒有改任何判斷邏輯**）。
- **身分/推播/設定**：`src/lib/line/preorder-window-identity.ts`（新增）、`src/lib/line/preorder-admin-push.ts`（新增，沿用既有 `sendAdminPush()`，沒做連線下單視窗那套 60 秒合併機制——這次沒被要求要做，先簡單版本）、`src/lib/line/preorder-push-settings.ts`（新增，獨立的 schedule_settings KV，不跟連線下單視窗共用開關）。
- **關鍵字/LIFF 共用機制擴充**（都是加新的一個值，沒有改既有行為）：`src/lib/line/livestream-keywords.ts`（新增 `preorder_window` 組，預設關鍵字「我要預購」，**預設啟用**）、`src/lib/line/livestream-reply-templates.ts`（新增 `preorder_window_card_title`/`_card_body`/`_button_open` 三個文案 key）、`src/lib/line/livestream-magic-link.ts`（新增 purpose `"preorder-window"`）、`src/lib/line/liff-url.ts`（新增 subPath `"preorder"`）、`src/components/live-entry.tsx`（`ALLOWED_TARGET` 補上 `preorder`，吸取上次許願/下單視窗都各漏過一次這個檢查清單的教訓，這次先加上）、`src/app/api/live/liff-auth/route.ts`／`src/components/live-liff-auth-gate.tsx`（都補上 `"preorder-window"`）、`src/components/live-bind-form.tsx`／`src/app/live/bind/page.tsx`（新增 `next="preorder-window"` + `preorderWindowToken` 參數，跟 `order-window` 同一套做法）。新函式 `src/lib/line/preorder-window-trigger.ts::handlePreorderWindowTrigger()`，掛進 `livestream-orders.ts::handleTextMessage` 最前面（跟許願同一個位置，命中就清掉下單/匯款中途狀態當逃生點，**沒有改動既有任何一組關鍵字的行為**）。
- **視窗本體**：`src/app/live/preorder/page.tsx`、`src/components/live-preorder-view.tsx`（三分頁視窗，系列橫向卡用 pointer 事件手動拖曳+scroll-snap，`src/app/globals.css` 新增一個 `.hide-scrollbar` 共用小工具 class 隱藏捲動軸）、`src/app/live/layout.tsx`（沿用既有的 `viewport.interactiveWidget`，這支已經是 `/live` 整個 route group 共用，不用重複加）。
- **客人端 API**（都在 `src/app/api/live/preorder/`）：`route.ts`（開窗資料：系列＋商品目錄＋綁定狀態＋我的訂單徽章數字）、`submit/route.ts`（送出預購）、`items/route.ts`（我的訂單清單）、`[id]/route.ts`（DELETE 取消單品）、`remittance/route.ts`（匯款分頁資料）、`remittance/submit/route.ts`（送出匯款申報）。
- **後台管理**（都在 `src/app/api/backend/community/`）：`preorder-window-orders/route.ts`（GET 列表＋POST 批次狀態）、`preorder-window-remittances/route.ts`（GET 列表＋POST 核對完成）、`preorder-push-settings/route.ts`（GET/POST 推播開關）。
- **後台 HTML/submodule**：新增側邊欄「LINE 預購視窗」項目（放在社群管理群組，許願清單下面）；新增 `section-community-preorder-window`（表格式列表，全選/批次「標為已確認購買／已到貨／退回預購中」，單筆同樣三個按鈕；篩選：狀態/搜尋）；新增「匯款核對」按鈕開 modal（列出 `reviewed_at is null` 的申報，逐筆「核對完成」）；關鍵字設定 modal 新增「預購視窗觸發詞」一組；訊息文案設定新增「預購視窗」群組（3 個 key）；「手機通知」卡片新增 2 個獨立開關（客人送出預購/匯款時通知，預設開啟，跟連線下單視窗的開關分開）；`openCommunityTabDeepLinkIfRequested()` 補上 `communityTab=preorder-window` 深連結。客人顯示名稱後台是即時查 `member_line_accounts`→`community_line_identities`（跟連線下單/許願後台同一套查法），不是讀訂單建立當下寫死的 `orders.customer_name`——客人之後改綁定暱稱，後台這裡看到的會跟著換。

### 判斷題/刻意決定（不是漏看規格）

- **「匯款分頁只列已確認購買」放寬到「已確認購買或已到貨」**：使用者原文只寫「已確認購買」，但後台批次操作可能直接跳過「確認購買」把項目標成「已到貨」，如果嚴格只放行 `confirmed` 狀態，這些項目會永遠進不了匯款畫面，變成死胡同。改成 `confirmed`／`arrived` 都可以匯款。
- **限購/截止驗證同時套用到舊的「官方LINE預購流程」**：因為兩條路徑共用同一套核心 RPC（`create_preorder_registration_core`），限購本來就需要「不管哪個入口都算同一個人的累計量」才有意義，截止時間擋單也是同理——這不是誤傷舊流程，是讓兩條路徑的規則維持一致，否則客人可以靠切換入口規避限購/搶在截止後偷登記。
- **已取消的判斷同時看 `orders.status` 跟 `preorder_item_fulfillments.status`**：舊流程的訂單歷史上沒有單品取消機制（只有整張訂單層級的 `cancelled`），限購計算/匯款資格判斷都兩邊一起看，不會漏算舊資料。

### 伺服器端驗證摘要（給使用者核對用）

- **限購**：`create_preorder_registration_core` 送出前先把這次要送的商品依 `productId` 加總（含各規格合計），跟這個客人「所有未取消訂單項目」的歷史總量相加比對 `products.preorder_limit_quantity`，超過就整單擋下（不是只擋超過的那一項）。
- **截止**：逐項檢查 `products.deadline < now()`，過了就擋。
- **庫存/價格**：完全重新查詢當下的 `product_variants.stock_quantity` / `products.preorder_quota` / 價格，不信任前端傳的任何數字——跟舊的 `create_preorder_registration()` 原本的作法一致（這段邏輯幾乎逐字照搬，只是從「讀 `preorder_list_items`」改成「直接吃參數」）。
- **取消還庫存**：`cancel_preorder_item()` 只允許 `pending` 狀態＋系列未截止時取消，還庫存/限購額度的寫法照抄 `cancel_storefront_order()` 裡還庫存那一段（`product_variants.stock_quantity` 或 `products.preorder_quota` 加回去，`sold_out`→`active`），只是這裡是單品還庫存，不是整張訂單。

### ⚠️ 完全沒辦法測試的部分，照實講

- **本機環境依舊連不上任何 port**，這整個功能（migration SQL、RPC、API、視窗 UI、後台頁面）全部只做到：`npx tsc --noEmit`／`npm run build` 通過、後台 4 段內嵌 `<script>` 都 `node --check` 通過、逐行程式碼審查確認邏輯跟規格對應。**沒有任何一步在真實瀏覽器、真實 LINE App、或真實資料庫上跑過**——SQL 語法只能肉眼檢查，沒辦法實際執行驗證（例如 `jsonb_array_elements`/`group by` 的實際回傳形狀、RPC 的 row lock 行為、PostgREST 對 `orders!inner(...)` 這種巢狀 filter 語法的實際支援程度，都只能照文件/既有程式碼裡已驗證過的同類寫法類推，沒有實測）。
- **LIFF／LINE 實機測試完全沒做**：固定網址 `https://liff.line.me/{LIFF_ID}/preorder`（還有 `?tab=mine`/`?tab=pay`）、「我要預購」關鍵字觸發、LIFF ID token 認人備援，這些全部沿用上一輪「連線下單視窗」已經加好的 LIFF 機制，但這次的頁面/路徑是全新的，**一次都沒有真實驗證過**。
- **部署後請務必實測**：①LINE 傳「我要預購」收到卡片、按按鈕能打開視窗；②預購分頁選商品/規格/數量、送出預購、訂單編號是 PKP 開頭；③限購商品選到上限時「＋」正確反灰、顯示「已滿」；④系列截止後整張卡變淡、顯示「已截止」、無法加數量；⑤我的訂單分頁看到剛送出的項目、篩選正常；⑥在「預購中」狀態下可以取消，取消後商品名額/限購額度有還回去（可以在後台商品管理看庫存數字變化驗證）；⑦後台「LINE 預購視窗」頁面能看到剛送出的項目，批次「標為已確認購買」後客人端狀態同步變化；⑧確認購買後客人端匯款分頁出現該項目，勾選送出匯款申報，後台「匯款核對」modal 看得到、按「核對完成」正常運作；⑨後台「手機通知」兩個新開關正常儲存/生效；⑩確認舊的「官方LINE預購流程」（回頭客關鍵字/批次連結）完全沒有被影響——這個最重要，務必先測這個再上線新功能。
- **還沒做、需要使用者之後決定**：「已確認購買／已到貨」要不要額外用 LINE 推播通知客人（她明確說這次先不做，介面已經留好——`preorder_item_fulfillments.status` 變更的地方都集中在 `set_preorder_item_status` 這一支 RPC，之後要加推播直接在呼叫它的 API route 裡加通知邏輯即可，不需要改資料庫）。

### 正式環境實測回報的 3 個問題（2026-12-04 第二次，已修正）

1. **系列主圖選中外框被切掉**：根因——外層橫向滑動容器設了 `overflow-x-auto`，CSS 規則會連帶把沒明確設定的 `overflow-y` 強制變成 `auto`（瀏覽器規範：一軸是 `auto`/`hidden`/`scroll`、另一軸是預設 `visible` 時，`visible` 會被改成 `auto`），於是容器自己的框邊會把「畫在卡片外側」的 `outline` 裁掉（outline 不算進版面尺寸、會畫到卡片邊框外面，但容器裁切是按卡片的版面尺寸裁，不包含 outline 溢出的部分）。**修法**：改用使用者建議的方案一——`outline` 換成 `box-shadow: inset 0 0 0 3px var(--pink-dark)`（畫在卡片邊框「裡面」，不會溢出卡片本身的版面尺寸，自然不會被容器裁到）。已截止標籤本來就是絕對定位在卡片內部，沒有這個問題，順便確認過。
2. **系列沒設主圖時顯示壞掉的空色塊**：`src/app/api/live/preorder/route.ts` 組系列資料時，`coverImageUrl` 改成「後台系列主圖 → 這個系列第一個有圖的商品圖（跟商品牌面顯示順序一致，`created_at` 新到舊，不是另外重排）→ 兩個都沒有才真的空白」。空白時 `live-preorder-view.tsx` 改顯示一個淡粉色星星小圖示（`currentColor` 搭配 `/30` 透明度），不再是純空色塊。**前台 `/category/preorder` 預購頁完全沒有動，只改這個視窗自己的資料組裝邏輯。**
3. **商品牌面最後（或版面較短時任何一排）被底部固定「送出預購」列擋住**：量過固定列實際高度（按鈕 44px＋上下 padding＋safe-area，比原本給的 `pb-10`＝40px 明顯不夠），`<main>` 的底部留白改成「預購分頁用 `pb-28`、其他分頁維持 `pb-10`」（只有預購分頁才有這條固定列，其他分頁沒有這個問題不需要多留白）。
4. **順手加強拖曳手感**：系列橫向滑動容器的 `pointerdown` 補上 `setPointerCapture`，手指移動時即使滑出卡片範圍也不會中斷拖曳判斷——這是順手的強健性修正，不是回報裡列出的 bug，但跟「拖曳要順」這條驗收項目直接相關。
5. **⚠️ 這輪一樣沒辦法在這個環境實機測試**：只做了 `npx tsc --noEmit`／`npm run build` 通過＋逐行審查（CSS 盒模型/裁切規則、新的 fallback 圖片邏輯、padding 數值）確認邏輯跟規格對應，**完全沒有在真實手機 LINE 內建瀏覽器上看過修完後的實際畫面**。部署後請重複原本發現問題的操作確認：①選中系列主圖四邊粉色框完整、不被切；②後台沒設主圖的系列正確退回顯示第一個商品圖，兩者都沒有才顯示星星圖示；③系列橫向滑動在手機 LINE 內拖曳順暢、不誤觸選取；④捲到商品牌面最後一排，確認沒有被底部「送出預購」列擋住。

### 現況（2026-12-06，第三、四次回報後）

**客人端不分近期／長期**（第四次 A 項決策，取代第三次的「自動挑近期或長期」機制）：近期/長期只是後台自己的分類，客人端完全不分、不顯示切換鈕。視窗預設選中系列清單裡第一個未截止的系列；沒有任何未截止系列時顯示「目前沒有開放預購的系列」。`/api/live/preorder` 回傳的系列不再帶 `preorderType`（後台自己的「預購類型」欄位保留，只是客人端 API 不選、不回傳）。

**只載入未截止系列，已截止分級展開（第四次 B 項）**：`GET /api/live/preorder` 現在只回傳未截止的系列跟它們底下 `status='active'` 的商品（不再撈全部上架預購商品），額外回傳 `closedCount`（截止但還沒超過 `PREORDER_CLOSED_VISIBLE_DAYS=90` 天的系列數量，常數在 `src/lib/preorder-deadline.ts`，可調整）。視窗最下面新增可展開的「已截止（N）」區塊（`closedCount=0` 時不顯示），預設收合，點開才呼叫新路由 `GET /api/live/preorder/closed`（`page` 參數，一次回傳 6 個已截止系列＋商品，依截止時間新到舊排序，`hasMore` 判斷還有沒有更多）；截止超過 90 天的系列客人端完全看不到（資料庫/後台保留，不刪除）。兩邊共用的系列/商品查詢邏輯抽到 `src/lib/live-preorder-catalog.ts`，不是各寫一份。「我的訂單」「匯款」兩個分頁完全不受影響，舊訂單不管系列是否過 90 天都看得到。

**不限名額商品可以下單**（第三次 A2 項，仍然有效）：`quota` 欄位維持 `number | null`（不新增 `unlimited` 布林欄位），`null` 代表不限（有規格的商品 `quota` 本來就一律是 `null`，語意上跟不限名額共用同一個值不衝突）。確認過 RPC `create_preorder_registration_core`（migration `202612050001_preorder_status_rate_quota.sql`，**不是舊版 `202612040001` 那份**）已經正確用 `preorder_quota is not null` 才檢查/扣減，null 完全不受影響——**但這支 migration 實際有沒有套用到 Staging/Production 需要使用者確認，沒套用的話資料庫層還是會擋下不限名額商品**。

**系列橫向滑動卡頓＋圖片最佳化**（第四次 C 項）：觸控完全交給瀏覽器原生橫向捲動（移除 `touch-pan-y`/scroll-snap，手動拖曳只保留給滑鼠測試用）；系列主圖/商品圖是 Cloudinary 網址時自動加 `c_fill,w_320,h_320,f_auto,q_auto` 縮圖轉換參數，`<img>` 補 `loading="lazy"`/`decoding="async"`/固定寬高。

**客人端 API 沒有後台欄位**：`/api/live/preorder`／`/api/live/preorder/closed` 回傳的商品欄位只有 `id/seriesId/name/imageUrl/price/priceRange/quota/limitQuantity/myRegisteredQuantity/deadline/closed/variants`，沒有 `discountRate`／`costPrice`／`originalPriceJpy`／`exchangeRateAtSave`／`preorderType`。

**⚠️ 沒辦法測試的部分**：`npx tsc --noEmit`／`npm run build` 都過，**完全沒有瀏覽器/真實 LINE 環境測試過**——「已截止」展開區點開/載入更多的實際畫面、手機實機滑動系列是否真的順暢、圖片縮圖轉換參數實際出來的畫質/大小、`202612050001` migration 是否已經套用到目標環境，都只能靠讀程式碼推演，沒有實際跑過。

---

## 七之三、後台「預購系列管理」新增欄位（2026-12-04 第三次，只在本機，SQL 待套用 Staging）

**新增系列層級欄位**：收單時間（取代原本「系列顯示＝底下商品最早截止時間」的純推算值）、日本出貨年/月/旬（可留空）、預購類型（近期/長期，預設近期）、折扣％（只有後台看得到）。單筆新增/編輯、批量新增（含「套用到全部列」工具列）都支援。

### 單一來源：收單時間怎麼做到商品跟系列一致

查過 `products.deadline` 的讀寫位置（`product-sync.ts`／`preorder-deadline.ts`／`storefront-preorder.ts`／`/api/live/preorder`）後決定的最小改動做法：**不是讀取時 fallback，是寫入時 cascade**——

- `product_series` 新增 `deadline` 欄位，後台系列存檔（`saveBackendSeries`）成功後，立刻把這個系列底下**全部商品**的 `deadline` 同步成系列剛存的值（不管商品原本的值是什麼，整個覆蓋，確保不會有一個系列底下商品各自顯示不同時間）。
- 商品自己存檔（`saveBackendProduct`）時，**不再採信前端表單送來的截止時間**（表單本身也已經拿掉這個可編輯欄位，改成唯讀的「跟隨系列」文字顯示，選系列時即時更新），一律伺服器端重新查一次所屬系列目前的 `deadline` 寫入。
- 這樣做的好處：`preorder-messaging.ts`（LINE 回頭客關鍵字卡片）、`product-detail.ts`、`storefront-products.ts` 這些既有讀取商品 `deadline` 的地方**完全不用改**——因為商品欄位本身永遠跟系列同步，不是要它們各自改成查系列。真正要改讀取邏輯的只有兩處「系列本身」的顯示：`storefront-preorder.ts`（前台 `/category/preorder`）跟 `/api/live/preorder`（LIFF 視窗）—— 兩處都改成「`product_series.deadline` 優先，null 才退回原本『底下商品最早截止時間』的推算」，`/api/live/preorder` 的商品「是否已截止」判斷也改成看所屬系列的值，不是商品自己的欄位（雖然理論上兩者現在應該永遠一致，但判斷邏輯上明確以系列為準，不是巧合式的一致）。
- **舊系列回填**：migration 用「這個系列目前底下商品最早的截止時間」回填一次新欄位，回填完立刻 cascade 回底下全部商品——如果同一系列裡商品原本的截止時間彼此不一致，這一步會把它們統一成系列的值（這是達成「單一來源」的必要動作，不是誤改，已經在 migration 檔案的註解裡寫清楚）。沒有商品、或底下商品全部沒填過的系列，回填後維持 null，畫面還是顯示「截止時間未定」，不會變成新的意外狀態。

### 新增 SQL

`supabase/migrations/202612040002_preorder_series_fields.sql`（**還沒套用到任何環境，請貼到 Staging**，Production 使用者自己執行）：
1. `product_series` 新增 `deadline`／`japan_ship_year`／`japan_ship_month`／`japan_ship_period`／`preorder_type`（not null default `short_term`）／`discount_percent` 六個欄位。
2. 回填現有系列的 `deadline`（上面說明的邏輯），接著 cascade 回 `products.deadline`（**會改動部分既有商品資料，是刻意的**）。
3. `product_series` 的 `anon`/`authenticated` 讀取權限從整張表 `select` 改成**欄位層級** `select`，明確排除 `discount_percent`（`service_role` 的既有整表權限不受影響）。

### 折扣欄位不外洩——檢查清單

這次確認過的檔案，`discount_percent`／`discountPercent` 完全沒有出現在：`src/app/api/live/preorder/route.ts`（含它的 select 字串）、`src/lib/storefront-preorder.ts`（含它的 select 字串）、`src/lib/line/preorder-messaging.ts`、`src/lib/product-detail.ts`、`src/lib/storefront-products.ts`——這幾個檔案本身一律用明確欄位清單查詢，專案裡原本就沒有在任何跟預購相關的檔案用 `select(*)`，這次新增的查詢也延續這個慣例。只有後台專用的 `src/lib/backend/product-series-sync.ts`（`BackendSeries` 型別跟它的 select 字串）跟對應的 `/api/backend/preorder-series*` 路由會回傳這個欄位，這些路由本來就有後台登入驗證（`isBackendSessionValid`），不是公開端點。另外在資料庫層加了一道欄位層級 grant 當防呆（見上方 SQL 說明）——雖然目前全站客人端程式碼都是用 `service_role` 查詢（不受 `anon`/`authenticated` 的欄位限制影響），這道防線主要是防將來萬一有人直接用 `anon`/`authenticated` key 查這張表。

### 批量新增系列：圖片拖曳＋一次多張自動拆列

- 單筆、批量新增的主圖欄位都支援拖曳（也保留點擊選檔）。
- 批量新增新增一個大的拖放區，一次拖進／選取多張圖片會自動拆成多個系列列：優先填進目前「空白」的列（沒填名稱也沒圖片），填完才新增列，**已經填過名稱或圖片的列不會被覆蓋**；系列名稱預設用檔名去掉副檔名，可再改；每張圖各自獨立上傳，有自己的上傳中／成功／失敗狀態（失敗顯示「重試」，點了只重傳那一張，不會卡住其他列）；一次最多 30 列（含既有列），超過的部分不處理並提示。
- 每張圖上傳走既有 `/api/upload` → Cloudinary 流程（沒有新增上傳端點，沒有存 Base64），過大/非圖片格式由既有端點的驗證擋下，錯誤訊息顯示在該列的重試按鈕提示文字裡。

### 這輪完全沒做到客人視窗（live-preorder-view.tsx）的任何調整

使用者後續追加了一份「預購視窗客人端調整」的任務（系列主圖改跟商品圖同尺寸、邊框改 inset box-shadow、近期/長期切換 UI、日本出貨顯示文字等），**明確要求等這份後台任務 commit、欄位名稱確定後才開始**，這份沒有包含在這次改動範圍內，分開處理、分開commit。

### ⚠️ 完全沒辦法測試的部分，照實講

只做了 `npx tsc --noEmit`／`npm run build` 通過、後台 4 段內嵌 `<script>` 都 `node --check` 通過、逐行程式碼審查（含手動檢查新增的 HTML 區塊有沒有不小心把 JS 模板字串語法寫進純 HTML 裡——這輪真的抓到一個這樣的錯誤並修正，見下方「踩到的真實錯誤」）。**完全沒有在真實瀏覽器裡開過這個後台頁面**：單筆/批量新增系列表單有沒有正確顯示、年/月/旬下拉選項對不對、拖曳上傳的視覺回饋、套用到全部列的按鈕效果、商品編輯表單的「跟隨系列」文字會不會正確隨系列下拉即時更新，**一次都沒有實際點過**。部署後請務必測：①單筆新增/編輯系列，確認收單時間/日本出貨/類型/折扣都能存檔並讀回正確值；②批量新增試著拖 3~5 張圖片進空白的批量視窗，確認自動建立對應列數、檔名變成系列名稱；③批量新增時先填一組「套用到全部」再按，確認所有列同步變化；④到商品編輯畫面確認「結單時間」變成唯讀文字、換系列下拉後文字會跟著換；⑤後台系列列表的類型篩選正確只顯示該類型；⑥確認折扣欄位只在後台看得到，客人視窗跟網站預購頁都看不到任何折扣相關文字或資料（可以用瀏覽器開發工具檢查 `/api/live/preorder` 的回應內容確認）。

### 踩到的真實錯誤（已修正，寫下來提醒以後不要再犯）

批量新增系列的「套用到全部」工具列一開始把 `seriesYearOptionsHtml('')` 這種函式呼叫直接寫在**靜態 HTML** 裡用 `${...}` 包起來——這只在 JavaScript 的模板字串（backtick 字串）裡才會被解析，寫在一般 HTML 屬性/內容裡瀏覽器只會當成純文字顯示，不會真的執行。已經改成讓這三個下拉在 `openSeriesBatchModal()` 開啟時才用 JS 把 `innerHTML` 設成正確的選項內容，跟原本就在 JS 模板字串裡（每一列的下拉，寫在 `addSeriesBatchRow()` 的 `row.innerHTML` 範本字串裡）的另外三個同名函式呼叫不是同一種情況，沒有混淆。`node --check` 不會抓到這類「HTML 裡誤用 JS 語法」的錯誤（那串文字本身是合法的 HTML 內容，不是語法錯誤），這次是逐行比對規格跟程式碼時人工抓到的。

### 沒做到／需要使用者決定

- 商品編輯表單原本的「截止時間」輸入框拿掉後，改成唯讀的「跟隨系列：{時間}」文字顯示——這是依照使用者「改成跟隨系列或移除，並告訴我怎麼處理」的指示做的判斷，選了「改成跟隨系列」這個選項，不是拿掉整個顯示。
- 日本出貨旬的三個值固定是「上旬／中旬／下旬」，沒有做成可後台自訂的文字——使用者規格就是這三個固定選項，沒有多做。

### 預購視窗客人端調整（2026-12-04 第四次，接著上面的欄位直接對接，只在本機）

1. **系列主圖尺寸**：改掉寫死的 132px，用 `width: calc((100% - 1rem) / 3.15)` 跟下方商品牌面「一行三個」同一套欄寬/間距算法（分母故意比精確三等分的 `3` 略大一點，讓第四張系列卡自然露出一點點、提示可以往右滑；跟商品格幾乎一樣大，不是另外量一個數字）。
2. **邊框顏色**：三種狀態都改用 inset box-shadow（畫在圖片裡面，不會被橫向捲動容器裁到）——選中＝深粉粗框（`var(--pink-dark)` 3px，沿用上一輪已經修過的做法）、已截止＝灰框（`#9ca3af` 1.5px）、一般未選中＝淡粉細框（`#f7c9df` 1.5px，這次新增，上一輪只有選中才有框）。
3. **日本出貨顯示**：系列主圖下面新增一行「日本出貨：{japanShipDisplay}」，只有系列實際填過才顯示這一行（`japanShipDisplay` 是空字串時整行不渲染，不是顯示空白）。
4. **近期/長期切換**：預購分頁最上面、系列橫向列上方新增兩個小切換（沿用視窗既有的粉色圓角分頁風格，`grid-cols-2` 比三分頁窄一點），預設「近期預購」。切換時：該類型完全沒有系列→顯示「目前沒有系列」、不顯示系列列也不顯示商品區；有系列→自動選中該類型第一個未截止系列（都截止就選第一個），跟初次載入的預設邏輯共用同一支 `pickDefaultSeriesId()`，不是分開寫兩套判斷。
5. **折扣沒有外洩**：確認過 `/api/live/preorder/route.ts`／`live-preorder-view.tsx` 兩個檔案完全沒有 `discount`/`discountPercent` 字樣（只有警示註解提到這個名詞，沒有實際欄位）。
6. **上一輪已修的「最後一排被底部列擋住」沒有退步**：這輪沒有改動 `<main>` 的 padding 邏輯。

**⚠️ 完全沒辦法測試的部分**：只做了 `npx tsc --noEmit`／`npm run build` 通過＋逐行審查（CSS calc 算法、border 優先序、切換邏輯）確認跟規格對應。**完全沒有在真實手機 LINE 內建瀏覽器上看過畫面**——系列卡實際尺寸是否真的跟商品格視覺一致、三種邊框顏色實際顯示效果、拖曳在近期/長期切換後是否依然順暢不誤觸、「目前沒有系列」畫面，一次都沒有實際看過，不要當作已驗證。部署後請重複使用者規格裡列的 7 項驗收逐項確認。

---

## 七之三之二、預購系列與商品管理合併成一頁（Part A～D＋第二輪 A～F＋第三輪＋第四輪，**2026-12-16 已上 Production＋Staging**）

- 第一輪 commit：主倉 4e47cf8／002cccf／979ee9d；子模組 7fad2fb／c9ac9c8。SQL 202612150001（系列 is_active）。
- 第二輪（多選篩選 .msel、表頭欄寬、展開區底色/工具列、排序 1,2,3＋全部清除、商品編輯表單重排、規格顯示開關）：主倉到 21d936d，子模組到 c6ff1cc。SQL 202612160001（product_variants.is_visible＋LINE 預購下單擋）、202612160002（create_storefront_order 擋 is_visible=false，用 pg_get_functiondef 文字 patch）。使用者說兩支都已在 Staging＋Production 執行。
- 部署：從 21d936d＋子模組 c6ff1cc 用 git archive 匯出到 `.tmp-preorder-round2-release-21d936d/bundle`（本機 build 通過、後台 inline JS 語法 OK）。Production `pinkkkuin-shop-950e7vlcr`（上一版 `pinkkkuin-shop-38mjrwu4i`，要退版用它）；Staging `pinkkkuin-shop-iuxmqbzud`。
- 第三輪（商品列 hover 只亮單列、子表格 width:100%、移除規格說明文字、展開區只留 調整商品順序｜新增商品｜批量刪除）：子模組 16ce8d1、主倉 7378ed7，無 SQL。Production `pinkkkuin-shop-lkln7risa`（上一版 `pinkkkuin-shop-950e7vlcr`），Staging `pinkkkuin-shop-amzv7aaob`。子表格撐滿寬度實作者無法重現，只加防禦性 width:100%，待使用者確認。
- 第四輪（排序）：商品＝上傳順序（created_at ASC，批量新增寫入時依照片順序明確給號）、系列＝新的排第 1（trigger prepend_preorder_series_sort）、排序視窗一律 index+1、商品 trigger 改 max+1；前台／LIFF 備援排序改 created_at ASC。主倉 9402e90／0ef6c91／93fb8e0，子模組 5d7333e，SQL 202612170001（使用者說 Staging＋Production 都已跑）。既有同批商品 created_at 相同時用 id 排，不一定是真正的照片順序。SQL 202612170004（系列 prepend trigger 補 WHERE，避免 safeupdate 擋下新增系列）已在 Staging＋Production 跑過。
- 2026-12-16 LINE 預購視窗手機修正（commit 70a741e）：系列卡邊框改畫在圖片上方的 span（之前被 img 蓋住看不到）；沒有銀行帳號時整塊「匯到哪一家銀行」不顯示。**部署方式：以 93fb8e0 為底，只換 src/components/live-preorder-view.tsx 成 70a741e 版**，沒有帶上 AI 辦公室那批改動（ef8e7e6～0fb34ca，共 52 檔，含 /api/ai-office、upload route、backend-auth、SQL 170002／170003），那批還沒上購物網站。Production 目前 `pinkkkuin-shop-pag8l7rht`（同一份打包也產生了 qafwm540i；退版目標 `pinkkkuin-shop-6dodf12bz`），Staging `pinkkkuin-shop-os6za0mf9`。Staging LOGO 圖在 Cloudinary 已 404，要到 Staging 後台重新上傳。
- **2026-12-17 緊急：LINE 預購下單＋匯款都壞了（同一種 SQL 錯誤：`select count(*) ... for update`，PostgreSQL 不允許）**
  - 下單：202612160001 引入，商品有規格就失敗（正式站推測 12/16 起壞掉）。修正 SQL `202612170007_fix_preorder_registration_variant_lock.sql`（commit 9487f4a，我寫的）。**Staging＋Production 都已跑。**
  - 匯款：202612040001 起就壞（從沒成功過）。同時改規則成「客人申報＝核對中，後台核對完成才算已付款，退回可重新申報」。SQL `202612170006_preorder_remittance_review.sql`；程式主倉 4383a55／8d8aa12／f4052e6／19abbb3／8871b14，子模組 0de3e6b。**Staging＋Production SQL 都已跑**（Production 用 pg_get_functiondef 驗證 4 項 true）。
  - 部署：打包 `.tmp-preorder-remit-fix-8871b14/bundle`（以 93fb8e0 為底只換 5 個匯款檔＋子模組 5d7333e 套 0de3e6b 的 diff，沒帶 AI 辦公室與 170005 規格日圓欄）。Staging `pinkkkuin-shop-jr8sj7xiw`，**Production `pinkkkuin-shop-o234g8ncg`（2026-12-17，退版目標 `pinkkkuin-shop-pag8l7rht`；注意退版後程式不讀 status 欄，但 SQL 已改成核對制，舊程式的後台「核對完成」只會寫 reviewed_at、不會補 paid_amount，所以不要退版）**。
  - Staging 端對端測試（下單→確認購買→申報→核對中→核對完成／退回→重新申報）18 項全過。
  - 測試殘留：Staging 訂單 PKP26121700001／PKP26121700002（user_id 已 null、出貨進度表已刪、庫存已還原）service_role 沒權限刪，要使用者在 Staging SQL Editor 刪。
  - 已知舊問題（待改清單）：「我的訂單」金額卡只有打開過「匯款」分頁才會載入，直接點會顯示 0；後台系列存檔錯誤被包成「請稍後再試」看不到真正原因。
- **沒人實際點過**：後台這頁全部互動、規格關閉後官網／LINE 預購視窗是否真的隱藏與擋單、商品關再開後規格是否回原狀態、黑名單／集運帳表欄寬。
- 舊的「預購商品管理」頁還沒拿掉；使用者確認新頁好用之後才拿掉。

---

## 七之四、後台統一元件改版（2026-12-05 起，**批次一～四＋所有殘留項目已完成**，只在本機，沒有 push、沒有部署到任何環境）

**現況（只留現況，不留歷史過程）**：後台全部頁面（22+ 頁，含所有彈窗）已套用共用版面元件（`.ctl`/`.ibtn`/`.pill`/`.filter-row`/`table.std`/日期時間元件），文字顏色已全檔案統一。中途有過一次使用者糾正（「元件已建好」跟「頁面已套用」是兩件事，第一輪只做了圖示統一，版面/日期時間/文字顏色沒有真的套到頁面），之後改成分批做、每批commit+回報的方式完成剩下的部分。

### 已套用的共用元件（全後台）

- **輸入框/下拉**：`.ctl`（34px高/10px圓角/13px字），全檔案搜尋不到任何未加 class 的 input/select/textarea（`.form-group` 內的設定表單欄位沿用既有基準樣式，不要求額外加 `.ctl`）。
- **篩選列**：舊的 `.filter-bar` 白卡片已全部改用 `.filter-row`（不包卡片）或改成桌機限定（`min-width:721px`）CSS 覆蓋去卡片（給手機版耦合較深、不適合重新命名 class 的頁面用，例如訂單管理、會員管理、社群綁定系列頁）；按鈕統一 `.ibtn.search-go`/`.ibtn.clear`。
- **表格**：能安全套用的表格都已加 `table.std`+`<colgroup>`；sticky欄/橫向捲動/複雜手機卡片化的表格（訂單管理、客戶訂單明細、記事本管理等）保留原本結構，只套用控制項視覺，沒有強行套 `table.std`。
- **日期時間元件**：`initDatetimeField()` 已取代全站所有 `type="date"/"time"/"datetime-local"`（`type="month"` 不在規範置換範圍內，僅補視覺 class）；存檔格式一律維持跟改版前相同（date 類用 `dashToSlashDate`/`slashToDashDate`、datetime 類用新增的 `dashToSlashDatetime`/`slashToDashDatetime` 兩個方向轉換）。品牌管理公告/Banner 時間欄位原本是一套獨立的自製彈出式選擇器，已整合進同一個共用元件，刪除舊彈窗程式碼。
- **狀態標籤**：全部改用 `.pill`（ok/warn/bad/info/rv/gray 六色），色彩對應規則：完成=綠ok、等待付款/處理中=橘warn、進行中/已出貨=藍info、異常/已取消/待退款/缺貨=紅bad、待核對=紫rv、未開始/無效=灰gray。這輪過程中抓到並修正了好幾個「上色邏輯跟規則完全相反」的既有 bug（例如社群訂單的「已匯款」原本是紅色、「待匯款」原本是綠色；連線場次「進行中」原本是綠色、「已結束」原本是紅色；全站「待退款」原本用藍色）。
- **文字顏色**（殘留項目 B，已完成）：新增語意變數 `--text-main`/`--text-link`/`--text-success`/`--text-warn`/`--text-danger`/`--text-disabled`，全部 `var()` 參照既有的 `--text`/`--link`/`--ok-fg`/`--warn-fg`/`--bad-fg`；舊名稱 `--text-dark`/`--text-light`/`--text-muted` 改成指到 `--text`/`--muted` 的別名，不再是獨立色值。全檔案硬編碼 `color:` 色碼已掃描替換（詳見 `docs/backend-ui-standard.md`「文字顏色」小節）；仍保留不動的只有白底色上的白字（按鈕/徽章/toast/圖片遮罩）跟一組粉色上傳拖曳區塊裝飾色。字級階層：`.page-title` 22px/700、`.modal-header h3` 14px/600、`th`/`table.std th` 12.5px/600。LINE 通知狀態「未通知」原本跟匯款「待審核」共用紫色，已分離成灰色，「待審核」維持紫色不變。
- **圖示**：編輯/刪除/展開收合/搜尋清除/上傳/關閉等全站圖示統一用共用 SVG sprite（`docs/backend-ui-standard.md` 列了完整對照表），不再是零散的 Font Awesome class。

### 正式環境實測回報的 4 個問題（2026-12-06，已修正）

1. **B1 預購/現貨商品管理電腦版多出一欄**：`.product-table .mobile-only-cell { display: none; }` 原本只寫在 `@media(max-width:720px)` 裡面，電腦版完全沒有對應隱藏規則，表格最右邊多出手機摘要文字那一欄，後面欄位（操作欄按鈕）跟著往右多擠一欄，跟表頭對不齊。補上電腦版的隱藏規則；連帶發現現貨商品管理主列還有一個獨立的「說明」`data-mc="detail"` 欄位（設計上只給手機展開區用，桌面版名稱底下已經顯示說明，不該重複），同樣漏補電腦版隱藏規則，一併修正。全檔案確認過其他手機專用格機制（全站共用的 `.mc-new`）本身就是桌機預設隱藏，沒有這個問題。
2. **B2 總帳表篩選列日期框寬度對不齊**：開始/結束日期框包進共用日期時間元件的 `.dt-wrap`（`display:inline-block`，沒有設寬度），本頁 `.ledger-filter-card input` 原本設的 `width:100%` 沒有東西可以撐滿。補上 `.ledger-filter-card .dt-wrap { display:block; width:100% }`；順手清掉跟 `.ctl` 衝突的本頁專屬 border/padding/font 樣式。**往下查發現這其實是全域性問題**：所有彈窗共用的 `.form-group` 也是同樣「對 input 設 width:100% 但沒照顧到 .dt-wrap」的寫法，改成加一條全域的 `.form-group .dt-wrap { display:block; width:100% }`，一次修正全檔案所有彈窗內的日期時間欄位，不用每個彈窗各自補。篩選列上用固定寬度 class（`.w-m` 等）或本身是 CSS Grid 容器（`.backend-member-filter-field`／`.stall-day-row`）的日期欄位不受影響，不用修。
3. **B3 批量新增預購商品視窗破框、不能捲動**：`#preorderBatchModal` 用了只定義排列方式、沒有內距/捲動行為的過渡 class `.mh/.mb/.mf`（原本想逐頁取代 `.modal-header/-body/-footer`，但全檔案只有這一個彈窗真的在用）。改回套用既有 `.modal-header/.modal-body/.modal-footer`（直接繼承正確的捲動/手機版底部抽屜行為），刪除 `.mh/.mb/.mf`；商品列表格欄位有 `min-width` 撐開視窗的問題，補 `.pb-rows-wrap{overflow-x:auto}` 讓表格在區塊內自己橫向捲動、`#pb-blocks{min-width:0}` 讓外層能正常縮小；新增系列區塊後用 `scrollIntoView` 自動捲過去。
4. **B4／D 批量新增視窗圖片縮圖一直轉圈圈**：第一輪只補了失敗提示跟 30 秒逾時防護。第二輪（D 項）逐項跟「批量新增系列」上傳比對請求網址/方法/欄位名稱/folder 參數/對 `/api/upload` 的驗證需求，**完全一致，沒有找到結構性差異**；檢查過 `/api/upload` 本身的類型/大小限制、folder 白名單，都是全站共用、不分 productId 前綴。**仍然沒有找到確定的根本原因**（沒有瀏覽器/網路環境能實際重現），已排除的可能：欄位名稱不一致、folder 權限不足、檔案類型/大小被擋、後端對這個入口有特殊驗證；還剩的可能：CORS/Cloudinary 設定/網路環境問題，或單純使用者看到的時間點圖片還在上傳中。這輪實際改動：拖入圖片後立刻用 `URL.createObjectURL` 顯示本機預覽（不等上傳完成才有圖，上傳中在角落疊小轉圈），這同時是個診斷工具（能分辨是本機預覽都顯示不出來、還是本機預覽正常只是上傳卡住）；失敗時縮圖底下新增紅字顯示實際 HTTP 狀態碼與回應內容，方便使用者截圖回報；`console.error` 補齊 rowId/productId/檔名/檔案大小。
5. **⚠️ 沒辦法測試的部分**：B1~B4/D 全部只做到 `node --check`／CSS 大括號配對／逐行比對選擇器有沒有殘留引用，**完全沒有瀏覽器環境驗證過**。特別是 B4/D：無法確認使用者實測到的「一直轉圈圈」實際上是 CORS/認證/Cloudinary 設定/網路環境問題中的哪一種，只能確認並修正查得到的程式碼邏輯落差、補上逾時防護跟本機預覽/錯誤細節顯示，沒辦法保證症狀 100% 解決——下次使用者實測時，請直接看縮圖底下的紅字跟瀏覽器主控台的 console.error，把內容截圖回報即可定位。

### 後台預購頁面 UI 調整（2026-12-07，A/B 已修正，C 待使用者決定）

- **A 批量新增預購商品視窗**：電腦版視窗放寬到 90vw（上限 1400px，手機版底部抽屜寬度不變）；商品列表格改 `table-layout:fixed`+colgroup（圖片52/名稱180/初始價格·成本價·定價各100/限購80/刪除40px，描述吃剩餘寬度），數字欄位靠右、隱藏 number 輸入框 spinner；系列區塊內（含商品列表格）拿掉所有自己的捲軸，只留 `.modal-body` 一條直向捲軸；右側欄改成兩行（初始價格/定價並排、成本價預覽跟「套用全部」按鈕同一行）；成本價預覽補上初始價格欄位的 `oninput`（原本只有匯率/選系列會更新，先填匯率再填初始價格時會卡在「—」），改顯示完整算式，系列沒設折數時提示「以原價計算」，缺系列/匯率/初始價格時提示「請先選系列並填入匯率與初始價格」。
- **B 預購商品/系列管理欄寬**：兩張表格「名稱」欄原本在 `table-layout:fixed` 下沒設寬度，變成唯一吃剩餘空間的欄位；改成固定 220px，其餘欄位改用 `table.std col.grow`（原本定義了從未使用的既有共用 class，不指定寬度=平均分配剩餘空間），新增 `col.col-check`/`col.col-chev`/`col.col-thumb`/`col.col-name`/`col.col-action` 幾個共用欄寬角色 class，兩張表格共用同一套，之後合併成一頁可以直接沿用；縮圖補 `margin:0 auto` 真正置中（原本 `text-align:center` 對固定寬的 block/grid 縮圖沒有效果）；連帶修正一條過期的 nth-child 靠右對齊規則（改版後已經對不上預購商品管理目前的欄位，改成只限定現貨商品管理）。
- **C 「回到主選單」連結顏色（只調查，沒有改）**：確認是上一輪「文字顏色統一」把這個連結當成一般可點連結套用了 `.text-link`（粉紅+底線+半粗），原本是 `color:#475569`（深灰）+ 無底線；要還原的話把 `topbar-home-link text-link` 的 `text-link` 拿掉、補回對應樣式即可，等使用者決定要不要還原、還原成舊的寫死灰色還是改用現有的 `var(--muted)` token。

### 還沒處理、或刻意留著的項目

- 全檔案還有一批「待使用者決定」的色碼沒有自動替換（主要是社群連線訂單結算徽章跟客人端 LIFF 顏色綁定的一組顏色、Excel 圖示的品牌綠色、幾個扭蛋/已扭好小標籤的裝飾色），已在個別批次的回報裡列出色碼/位置/建議，等使用者確認。
- 集運帳表（`#section-freight-accounting`）目前仍是靜態示範資料，沒有接任何真實篩選/存檔邏輯，這輪只統一了視覺元件。
- 文字顏色的字級檢查只做了全站最大宗的三個共用選擇器（`.page-title`/`.modal-header h3`/`th`），沒有逐一檢查每個頁面內用 inline style 寫死字級的小標題（例如各頁區塊內的 `<h3 style="font-size:...">` 次標題）。
- 「回到主選單」連結的粉紅底線樣式是否要還原，待使用者決定（見上方 C 項）。

### 完全沒辦法測試的部分（照實講）

這整個任務全程沒有瀏覽器環境，所有驗證都是：`node --check`（語法）、CSS大括號配對（手算）、逐行比對選擇器/class有沒有殘留引用。**完全沒有實機驗證過**：所有新 CSS 視覺效果的實際呈現、日期時間元件在各頁實際點起來的手感、手機版底部抽屜/既有卡片化版面在改版後的實際顯示、狀態顏色修正後的實際配色效果、文字顏色統一後各頁的實際對比度與可讀性。

---

## 七之五、AI 辦公室：莓莓（採集）＋糯糯（上架）（2026-12-16，commit 在 official-next，**沒有部署**；batches 表已套用 Staging）

- 辦公室程式在 `src/app/ai-office/`，獨立 Vercel 專案 `pinkkkuin-office` 用 `deploy/pinkkkuin-office/prepare.ps1` 打包（新增檔案要同步加進複製清單）。只接 Staging。
- AI 文字一律轉台灣繁體：模型（inception/mercury-3）有時不照提示詞寫繁體（出過「吉伊卡哇开运祈愿系列」）。`src/lib/office/ai.ts` 的 `aiText()` 是讀 AI 回覆的唯一入口，內部呼叫 `src/lib/office/to-traditional.ts` 的 `toTraditional()`（套件 `opencc-js` 1.4.2，`cn`→`twp`，只載入簡轉繁字典約 1 MB，主專案和 deploy/pinkkkuin-office/package.json 都有）。品名翻譯、系列名稱、聊天回覆都經過它；之後新增 AI 呼叫也要用 `aiText()`。日文原名不轉。已存在批次單裡的簡體字沒有回頭修。
- 機房：`deploy/pinkkkuin-office/vercel.json`（`{ "regions": ["hnd1"] }`，東京），prepare.ps1 會一起打包；主站的 vercel.json 不動。
- 批次單清單（`office-batch-list.tsx`，莓莓、糯糯共用）：只列還沒處理完的（莓莓：採集中／待上架／上架中／失敗；糯糯：有商品的待上架／上架中／失敗），最多 3 張，其他收進「查看全部（N）」；已完成收進「已完成（N）」（預設收合、不會自動消失；清單 API 一次讀最近 60 張）。整個清單可收合成「待處理批次單（N）▸」，收合狀態存 localStorage。清單有高度上限（電腦 260px／手機 36vh，超過在清單內捲動），對話區不會被擠掉。每張旁邊有垃圾桶（淺紅底，同後台 `.ibtn.trash`；手機 44px），確認「確定刪除批次 #x？只會刪除這張批次單；已經上架到後台的商品不會被刪除。」，上架中停用（伺服器也會擋）。
- 🍓 莓莓（`strawberry-collect.tsx`）：聊天貼網址 → `POST /api/ai-office/batches` `create` → 一個網址一次 `extract` → `finish`（品名一次整批 AI 翻譯、推播）→ 批次單變「待上架」，糯糯的聊天紀錄記一筆「莓莓交來 批次 #x」。採集程式 `src/lib/backend/office-source-extract.ts`（6 個網站各一套讀法；台幣＝日幣×0.3 四捨五入到十位；款式怎麼分見下面「商品規格」）。抓不到時卡片上有「上傳另存的網頁」。
- 價格幣別：Shopify 會依連線地區換幣別（Vercel 在美國就回美元，曾經把 ¥3,080 抓成 25）。Shopify 三站一律讀 `/products/{handle}.json?country=JP&currency=JPY`（分類頁 products.json 也帶），用每個款式的 `price_currency` 確認是日圓；不是日圓就不存價格、`OfficeProduct.priceNote` 寫原因（糯糯表格標黃）。另存的 Shopify 網頁看 `Shopify.currency.active`，JSON-LD 網站看 `priceCurrency`。`priceWarning()`（office-batch-types）另外在日圓低於 ¥100 時標黃「價格可能不對」。已驗證：`country=JP` 蓋得過美國 cookie；本機 Node 讀 Shopify 仍會被 429（curl 可以），雲端正常。
- 品名裡的【予約・数量限定】【キャンセル不可…】這類括號說明：翻譯前拿掉（`nameWithoutNotes()`），搬到商品描述最前面（`nameNotes()`）；AI 沒翻譯時表格的預設名稱也不帶括號說明。
- 👓 糯糯（`glasses-publish.tsx`）：點批次單 → 糯糯在聊天紀錄最下面放一張「上架設定卡」（固定流程不用 AI），一次填完、按一次「確定，打開商品表」：類型（預購／現貨，預設預購）、系列（既有＝只顯示下拉／新開＝顯示下面的欄位，預設新開；選現貨時系列欄位全部隱藏），新開系列的欄位：系列名稱（預設 AI 建議 `publish.suggestedSeriesName`，沒有就用來源頁標題）、對應 IP（依來源網站猜，下拉可改）、收單時間（自由輸入框，`parseDeadlineInput()` 認 12/31 2359、12/31 23:59、2026/12/31 23:59、2026-12-31 23:59、1231 2359；沒寫年份取最近一個還沒過的日期、沒寫時間 23:59，台北時間；快捷鈕今天／明天／週日／月底；下面顯示「→ 2026/12/31（四）23:59」，已過時間只警告不擋；不用 datetime-local）、日本出貨（年＋月預填下個月，「還不知道」清空）、預購類型（短期預設）、系列主圖。折數不問（null）、啟用不問（一律先不啟用）。卡片內容 900ms 自動存到 `publish.plan`（`action: "plan"`，重新整理還在；未上傳的選檔不保留）；必填沒填按確定會標紅並停用確定；確定後顯示摘要＋「修改上架設定」回到卡片（商品表上的「修改上架設定」也會在聊天最下面重放一張卡）。系列主圖：預設第一個勾選商品的主圖（預覽讀這台電腦上商品表的勾選和主圖，換主圖會跟著變）；「選圖」可從採集到的圖挑或上傳 JPG/PNG/WebP。上傳照後台新增系列的做法放 Cloudinary `products/series-new/`（`action: "series-cover"`，按確定才上傳），換圖／取消批次／建系列失敗會刪掉沒用到的上傳圖；採集圖或預設圖在按確認上架建系列時才轉存到 `products/series-new/`，最後存 `product_series.cover_image_url`。不問排序（trigger 排第 1）也不問匯率。問完打開商品表：預購是一列一商品的表格（勾選｜主圖｜名稱｜初始價格｜成本價｜定價｜限購，描述／原文／來源收在展開區，點主圖跳選圖視窗勾圖＋設主圖，第一張是主圖；手機變卡片）；現貨維持卡片。確認後 `publish-start` → 逐筆 `publish-item`（圖片才上傳 Cloudinary `products/office-xxx/`，`saveBackendProduct()`）→ `publish-finish`（推播）。逐筆上架迴圈在 `office-publish-runner.ts`（模組層，不綁在表格元件上）：上架中可按「縮小」或 X，不會中斷，其他企鵝照常用；糯糯徽章顯示 3/8，完成變 ✓、有失敗變 !，點徽章打開結果（看過記在 localStorage `pinkkkuin_office_publish_seen_v1`）。分頁被關掉：批次狀態還是 publishing 且超過 45 秒沒更新，糯糯會說「批次 #x 上次上架到 3/8 中斷，要繼續嗎？」[繼續]，只跑還沒成功的。上架中關分頁瀏覽器會先跳離開確認。浮水印：後台手動上架不加工圖片，這裡也不加。
- 縮圖：`Thumb` 以前用 `useState(url)` 記住第一次的網址，換主圖後表格縮圖、系列主圖預覽都不會更新；現在只記「哪個網址讀不到要走代理」，url 一變就顯示新圖。已驗證上架後主圖（is_primary）是新選的那張。
- 聊天紀錄（`skill-chat.tsx`＋`office-chat-bus.ts`）：三隻企鵝只有一條聊天紀錄（sessionStorage），使用者打的字、AI 回覆、糯糯設定卡（`kind: "wizard"`，最新一張可以操作、舊的只留一行字）、莓莓交來的批次單、上架結果都是其中一筆，照發生時間接在最後面；重新整理後順序不變。以前設定卡固定畫在所有訊息後面，所以之後打的字會跑到卡片上面。面板外的事用 `postToChat(station, …)` 送進來。使用者在最下面時自動捲動；往上看舊訊息時不捲，顯示「有新訊息 ↓」。
- 商品規格（尺寸、盲盒單抽／整盒）：使用者定案「不同角色／圖案＝各自一筆；同一商品的尺寸、單抽／整盒＝一筆商品＋多個規格」。莓莓用程式判斷（不用 AI）：Shopify 三站讀 `.json` 的 `options`，選項名稱含 サイズ／SIZE → 尺寸；含 BOX／ボックス／単品／1個／1BOX，或選項值全是「単品」「BOX(10個入)」這類（Nagano、吉伊卡哇的盲盒選項名稱其實是「種類」）→ 單抽／整盒（規格名稱轉成「單抽」「整盒（10 入）」，`box: true`）；其他選項（種類／キャラクター／機種…）照舊拆成各自一筆；角色×尺寸＝每個角色一筆、各有尺寸規格。另存的 Shopify 網頁和ちいかわぽけっと只有款式名稱，全部是尺寸（S/M/L/XL/FREE/cm）或單抽／整盒才當規格。三麗鷗、迪士尼照舊拆開。`OfficeProduct.variants`（key＝官網款式名稱或合併前那列的 sourceKey、name、jpy、image、box、origin）。每個規格用自己的日圓算定價／成本價；整盒定價一律留空，標黃「整盒定價請自己填」。糯糯表格：有規格的商品在價格欄顯示「N 個規格」（點了收起／展開）＋成本價／定價範圍，下面是規格列（縮圖｜規格名稱｜初始價格｜成本價｜定價｜現貨多一欄庫存；縮圖點了從抓到的圖挑）；手機一個規格一列、欄位上下排。「合併成規格」→ 勾幾列 →「合併成 1 個商品」（`action: "merge"`，名稱預設拿掉共同部分：`mergedNames()`，「T 恤 S」「T 恤 M」→「T 恤」＋「S」「M」，可再改）；「拆開」（`action: "split"`，合併的原樣還原、官網規格拆成 `網址#款式`，跟以前拆開的 sourceKey 一樣，並記 `parentKey`）。開始上架後不能合併／拆開。已上架過提醒會比對每個規格（官網款式、合併前每一列、拆開前的商品）。上架：規格照後台商品編輯規格表的格式送（id `${legacyId}-v1…`、spec、price、costPrice、link；預購 quantity null＋unlimitedQuota＝不限名額；現貨每個規格庫存、商品庫存是加總），規格縮圖寫在圖片的 `variantId`（一張圖只能代表一個規格）；商品層級價格／日圓取最便宜那個規格。沒有規格的商品寫法不變。規格日圓：migration `202612170005_product_variant_original_price_jpy.sql`（`product_variants.original_price_jpy`，可留空；**還沒套用到任何環境**）。辦公室上架時每個規格的日圓寫進這欄，商品層級 `products.original_price_jpy` 仍是最便宜那個規格的日圓。後台預購／現貨規格表多一欄「初始價格（日圓）」（預購填了日圓會用商品表單上的匯率×系列折數自動帶出成本價，成本價可再手動改；現貨只存不算）。`product-sync.ts` 寫入時欄位不存在（42703／PGRST204）會先只拿掉這一欄重試，讀取多一層含規格日圓的 select、拿不到退回原本各層——還沒套 migration 的環境（正式站）後台照常讀寫，只是日圓存不進去。限購（`preorder_limit_quantity`）維持商品層級。已在本機接 Staging 實測（Nagano 盲盒、吉伊卡哇 T 恤 M/L、三麗鷗合併→拆開→再合併上架現貨，後台編輯畫面規格、名額、縮圖都正確），測試資料已刪、排序已還原。
- 預購匯率只用來算成本價（日幣×系列折數×匯率），預設 0.215；下一批預設帶「上一批有成功上架的預購批次」用的匯率（從 `office_import_batches.publish.exchangeRate` 讀，`lastPreorderRate()`）。定價另外固定日幣×0.3。
- 新開預購系列一律先不啟用、無折扣（`isActive: false`、`discountRate: null`），要啟用到後台開。
- 批次單存 `office_import_batches`（migration `supabase/migrations/202612170002_office_import_batches.sql`，RLS 開、只給 service_role、沒有新函式）。已套用到 Staging（2026-12-16）。
- 連哪個環境：`src/lib/office/environment.ts` 的 `officeEnvironment()`，只看 `APP_ENV`／`SUPABASE_ENV`：兩個都是 staging → Staging；兩個都是 production → 正式站（只有 pinkkkuin-office 專案，`NEXT_PUBLIC_OFFICE_STANDALONE=true`；主站的 /ai-office 一律只接 Staging）；其他（沒設定、不一致）頁面和所有辦公室 API 都擋下並顯示原因。以前寫死的「只接 Staging」（guard 的 stagingOnly、獨立站登入只收 Staging）都拿掉了。畫面：連 Staging 左上角固定顯示「STAGING」（`.office-staging-badge`，登入畫面也有），正式站不顯示；糯糯「到測試站後台確認」依環境連 Staging 或正式站後台（`office-environment.ts` 的 `OFFICE_BACKEND_URL`）。
- 登入：`src/lib/office/guard.ts` 統一檢查，辦公室一定要後台登入；只有本機開發連 Staging 從 localhost 開才略過，正式站任何情況都要登入。獨立站登入（`deploy/pinkkkuin-office/app/api/backend/auth/login/route.ts`）用連線環境的 `backend_admin_credentials`（跟後台同一組密碼）；正式站時 `verifyBackendPassword(..., { allowEnvBootstrap: false })`，資料庫沒有密碼就擋下，不會用 `BACKEND_ADMIN_PASSWORD` 另外建一組。
- 辦公室切到正式站（使用者做）：正式站套 SQL（`202612170002_office_import_batches`、`202612170003_office_warehouse_sessions`、`202612170005_product_variant_original_price_jpy`）；pinkkkuin-office 的 Production 環境變數換成正式站那組（APP_ENV／SUPABASE_ENV=production、SUPABASE_URL、SUPABASE_SERVICE_ROLE_KEY、BACKEND_SESSION_SECRET、CLOUDINARY_*、VAPID_*（跟主站 Production 同一組）、AI_GATEWAY_API_KEY、OFFICE_SESSION_ENCRYPTION_KEY、HOWGOWIN_*）。
- 推播 VAPID：要推到哪個環境後台訂閱的手機，就用那個環境主站的同一組 VAPID（Staging＝Staging 那組，正式站＝主站 Production 那組）。
- 已知：Shopify 三站（吉伊卡哇市場、Nagano Market、もぐもぐ本舗）從 Node 伺服器讀取時回 429（curl 可以，判斷是對方的機器人偵測），目前會走「另存網頁上傳」；Disney 商品頁一律 403，只能上傳另存網頁，Disney 的另存網頁解析還沒用真實檔案測過。三麗鷗新聞頁／列表頁、ちいかわぽけっと可以直接讀。
- 舊的 `product-url-import.tsx`／`chiikawa-collection-preview.ts`／`mogu-collection-preview.ts`／`download-product-images.ts`／`catalog-connection.ts` 已經沒有畫面在用，也沒有 commit，確認新流程 OK 再決定刪掉。`product-url-data.ts`、`chiikawa-preorder.ts` 還在用（url-import API、product-url-extract.ts、prepare.ps1 有引用），已經 commit，不能刪。
- 第二輪（系列設定卡、收單時間輸入、系列主圖、縮小上架＋中斷續傳、手機版）已在本機接 Staging 用瀏覽器實測過，測試資料已刪、排序已還原；還沒部署到 pinkkkuin-office。


## 七之六、AI 辦公室：📦 箱箱 好購運登入測試（第 1 步，2026-12-16，commit 在 official-next；辦公室已部署 7c54794、SQL 已套用 Staging；雲端修正待部署）

- 目的：確認雲端無頭瀏覽器能不能在 Vercel Hobby 登入好購運（member.howgowin.com.tw），可行才做第 2 步「自動填集運單」。這一步只登入，不填任何包裹資料、不按送出／Ok。
- 程式只在辦公室獨立站：`deploy/pinkkkuin-office/app/api/ai-office/matcha/`（`route.ts`、`howgowin.ts` 瀏覽器操作、`session-store.ts` 加密＋資料庫）。主站 `/ai-office` 沒有這支 API，面板會顯示「只在辦公室網站可以用」。面板 `src/app/ai-office/matcha-login.tsx`。
- 套件（只加在 `deploy/pinkkkuin-office/package.json`）：`playwright-core` 1.66.0、`@sparticuz/chromium` 158.0.1；`next.config.ts` 設 `serverExternalPackages`＋把 chromium `bin/**` 和整個 `playwright-core/**` 帶進 `/api/ai-office/matcha`（playwright-core 用 `require(path.join(...))` 讀 `browsers.json`，檔案追蹤看不到；7c54794 少了它，雲端一按就 `Cannot find module …/browsers.json`）。函式本機量約 91 MB（上限 250 MB）。
- 流程：「開始登入」→ 開瀏覽器到 `/auth/signin` 截驗證碼，當下瀏覽器狀態（含 `GlobalCargoHub.Session`）加密存 `pending_state` → 使用者輸入驗證碼 → 第二次開瀏覽器接回同一連線（擋掉再要驗證碼的請求）填帳密＋驗證碼送出 → 讀 localStorage `_acctoken` 判斷成功 → 進 `/member/entrust`（我的包裹）截圖 → 瀏覽器狀態加密存 `session_state`。驗證碼打錯會自動換一張新的。
- 失效判斷：權杖（JWT）的 exp 存在 `token_expires_at`；打開面板時過期、或「確認登入」時 API 回 401／被導回登入頁 → 狀態改「已失效」＋推播一次（`notifyOffice` penguin `matcha`）。沒有排程定時檢查。
- 資料表 `office_warehouse_sessions`（migration `supabase/migrations/202612170003_office_warehouse_sessions.sql`，RLS 開、只給 service_role、沒有新函式）。已套用到 Staging。
- 環境變數（辦公室 Vercel 專案，只列名稱）：`HOWGOWIN_USERNAME`、`HOWGOWIN_PASSWORD`、`OFFICE_SESSION_ENCRYPTION_KEY`（32 bytes，base64 或 64 位 hex）。`HOWGOWIN_LOCAL_BROWSER` 只給本機測試（指到電腦上的 Chrome／Edge），雲端不用設。
- 錯誤紀錄：`howgowin.ts` 每一步標記（開瀏覽器／打開登入頁／截驗證碼／填登入資料／送出登入／換驗證碼／打開我的包裹／保存登入狀態），失敗時 Vercel 紀錄 `matcha action failed {action, step, name, message}`，message 先經 `redactSecrets()` 遮掉帳密、金鑰、cookie、權杖、網址參數；面板訊息後面帶「（失敗步驟：xx）」。
- 雲端環境模擬：在 WSL（Ubuntu，沒裝 libnss3）用 Linux Node 22、設 `VERCEL=1`、只放追蹤清單裡的檔案，修正前重現 browsers.json 錯誤，修正後 Chromium 158 可啟動、登入頁 200、驗證碼出現。
- 已測：本機用 Edge 跑 `openCaptcha()` 兩次（截驗證碼 1～1.8 秒）、加密解密來回正確、辦公室打包檔建置通過。**沒測**：真的登入（要使用者輸入驗證碼）、Vercel 上實際跑（要部署修正後的 commit）、權杖多久失效、好購運有沒有擋機器人。


## 七之七、AI 辦公室：📦 箱箱 自動填集運單（第 2 步＋吉伊卡哇修改第 1 輪，2026-12-17，commit 在 official-next，**沒有用真實好購運測過**）

- 流程：聊天框貼上訂單文字，或用「上傳廠商表格」上傳 .xlsx／.csv／.tsv／.txt → 用固定規則（不用 AI，不送聊天 API）整理成「集運單確認表」→ 使用者核對、修改 → 按「確認送出」→ 雲端機器人一個包裹一個請求去好購運填寫。按確認送出之前，機器人什麼都不做。
- 解析：`src/app/ai-office/matcha-parsers.ts`，`PARSERS` 依序是樂天注文詳細、吉伊卡哇注文、廠商條碼表、範本表格。要支援新來源就加一個 `{ id, label, detect, parse }`。規則從 `Desktop\warehouse-fill-helper\panel.js` 搬來（那個資料夾只讀、沒有改）。`checkParcel()` 判斷黃色：沒單號、沒快遞公司、條碼找不到商品、缺名稱／單價／數量這些會擋送出；沒網址只是提醒，不擋送出。Excel 在瀏覽器裡用 fflate 讀第一個分頁（`matcha-files.ts`），檔案不會上傳。
- 卡號檢查：箱箱的聊天框和上傳的表格會先用 `withoutBarcodes()` 拿掉合法的日本 JAN 條碼（45／49 開頭、檢查碼正確），再跑 `containsCardNumber`，真的卡號照樣擋。
- 吉伊卡哇注文頁：訂單編號（「注文 (#CHIIKAWA-5004439)」）填進每個包裹的備註。商品連結在整理確認表時就查（`lookup` 動作，同一個編號在分頁內只查一次）：`/products/{編號}.js` 是 200 就用 `https://chiikawamarket.jp/products/{編號}`；不是的話依序試 `{編號}-01`、搜尋頁、`products.json` 前 4 頁；都找不到就標黃色「找不到商品連結」，請使用者自己貼。**一定要送 `accept-language: ""`**：Node 的 fetch 預設送 `*`，吉伊卡哇遇到任何 accept-language 都可能回 404／417（`search/suggest.json` 的 417 Unsupported buyer locale 也是這個原因，已不用它）。
- 確認表：`matcha-fill.tsx`。確認表本身是大視窗（`dialog.office-publish-dialog.office-fill-dialog`，跟糯糯的商品表同一款；桌機最寬 1180px，手機全螢幕），可以縮小。箱箱面板只留登入卡（`matcha-login.tsx`）和一行摘要（「打開確認表」、「上傳廠商表格」）。貼上訂單後會自動打開視窗；聊天紀錄只留一行摘要＋「打開確認表」按鈕（訊息 kind `fill`）。點工位上的箱箱徽章也會打開確認表（`taskRequest`）。填到一半要重新登入時，視窗開著就把登入卡放進視窗裡。確認表存 localStorage `pinkkkuin_office_matcha_parcels_v1`（只存包裹欄位，不存截圖）。版面用 container query：確認表寬度 ≤640px 時商品列改成上下排。「試填」預設是勾的（`pinkkkuin_office_matcha_try_only_v1`）：填好、截圖，不按 Ok，關掉瀏覽器就不會存。使用者同意後取消勾選才會真的按 Ok。已經填成功的包裹不會再送。
- 迴圈：`matcha-fill-runner.ts`，放在模組層級，縮小視窗也會繼續跑，工位徽章會顯示進度（skill-chat 的 `panelOwnsTasks` 已加 matcha）。登入失效時會停下來、剩下的包裹留著，畫面請使用者輸入驗證碼；`MatchaLogin` 登入成功時呼叫 `onLoggedIn` → `resumeFill()` 接著填。全部跑完會呼叫 notify 發一次推播，內容只有各狀態的包裹數。
- API：`deploy/pinkkkuin-office/app/api/ai-office/matcha/fill/route.ts`（只在辦公室獨立站）。
  - `fill`：參數 `parcel`、`tryOnly`，`tryOnly` 沒傳就當作試填。
  - `lookup`：參數 `jans`（最多 12 個）、`skus`（最多 20 個）。
  - `notify`：發完成推播。
  - 包裹內容不寫資料庫、不寫紀錄。截圖只回給畫面，不存 DB 或 Cloudinary。
  - 每次填完會把新的瀏覽器狀態加密寫回 `office_warehouse_sessions`。
- 機器人（`fill.ts`）：
  1. 進「我的包裹」。
  2. 用 `OPEN_PARCEL` 依文字找單號那一列，在同一列最右邊的鉛筆做記號，再用 Playwright 點。當前頁面找不到時，用搜尋框（placeholder 含單號／搜尋等字）搜一次。
  3. 用 `FILL_DIALOG` 填寫，有兩道安全檢查：
     - 視窗裡的單號必須完全相同，否則一個字都不填，狀態標「跳過」。
     - 已經有商品列也跳過。
  4. 任何欄位沒填到（表頭讀不全、找不到 +、列數不對等）就不按 Ok，狀態標「失敗」。
  5. 按 Ok 後等視窗關閉；沒關掉就讀錯誤文字、標失敗。
  - 找不到的單號放在「找不到的單號」區，每個都有「再試一次」按鈕。頁內程式在 `fill-page-scripts.ts`，用純 JS 字串、`data-pk-*` 做記號。
- 條碼查詢（`lookup.ts`）：只用官方 API。樂天商品搜尋（`RAKUTEN_APP_ID`，每秒 1 次）和 Yahoo!ショッピング V3（`YAHOO_SHOPPING_APP_ID`），兩個都是選填，沒設定就標黃色讓使用者自己補。樂天和 Yahoo 的搜尋頁都會擋自動讀取，所以不爬搜尋頁。吉伊卡哇的商品編號用 `chiikawamarket.jp/search/suggest.json` 找網址，handle 開頭要對得上才用。**兩個 API 都沒有金鑰可以測。**
- 共用：`session-actions.ts`（`markExpired`、`refreshStatus`、`now`，從 route.ts 搬出來）；`howgowin.ts` 改成 export `withBrowser`、`visitParcels`、`tokenExpiry`、`blockedHint`；`office-batch-list.tsx` 的 `TrashIcon` 改成 export，刪除按鈕用統一的垃圾桶。
- 沒有新資料表、沒有新 SQL。
- 已測：
  - 解析：用 jiti 測吉伊卡哇、樂天、廠商表、範本（多包裹）、實際的 `集運倉填寫範本.xlsx`、CSV、卡號檢查。
  - 頁內程式：用 Edge 在本機假頁面跑過：試填不存、按 Ok 正確存、已有商品列跳過、要搜尋才找得到、找不到、單號不符不填。
  - 主站 dev 畫面：桌機和手機都跑過（貼上、上傳、修改、新增／刪除列、取消勾選、送出、結果、徽章）。
  - `npm run build` 和辦公室打包建置都通過。
- 吉伊卡哇修改第 1 輪已測：真的打吉伊卡哇 market，4947864126506、4571609413806-01、4571609413806 都查得到，亂打的編號查不到。大視窗在桌機和手機都跑過：打開、縮小、聊天按鈕打開、徽章打開、試填結果（lookup／fill 用假回應，主站沒有箱箱 API）。
- **沒測**：真實好購運的「我的包裹」和編輯視窗（要使用者輸入驗證碼）；真實的吉伊卡哇注文頁（CHIIKAWA-5004439 還沒拿到，同一包裹多件商品要用真頁確認拆得對不對）；真實廠商表格；樂天／Yahoo API。

---

## 七之八、AI 辦公室：三隻企鵝「安全停止」＋換工作先問（2026-12-17，commit 在 official-next，沒有 SQL）

- 共用中樞 `src/app/ai-office/office-work.ts`：每隻企鵝的工作迴圈把「忙不忙、停止中、目前工作摘要」報上來（reportWork）；`requestStop` 只設「停止中」旗標，迴圈在做完手上這一件後才停；排隊工作（scheduleWork）在企鵝閒下來時自動接著做；使用者自己按停止時排隊的工作先等著（held），按「繼續」或「不做了」才放行；選「停掉舊的，先做新的」不會擋排隊。全部只在分頁記憶體，重新整理後排隊的工作會不見（舊工作各自還有「繼續」）。
- 選擇視窗 `office-ask.tsx`（askChoice），整個辦公室一個，掛在 office.tsx。
- 「這一件」的界線：
  - 莓莓：一個網址（一次 extract 請求）。迴圈搬到 `strawberry-runner.ts`（模組層級）。停下來的批次單維持 collecting、剩下的網址是 pending；「繼續」接著抓；「不做了」呼叫新 action `collect-skip`：pending 網址改成新狀態 `skipped`（沒抓），已抓到的照常翻譯、交給糯糯。
  - 糯糯：一個商品（一次 publish-item，含圖片、規格）；系列在 publish-start（確認上架）時一次建好，不會建一半。停下來不呼叫 publish-finish；「不做了」呼叫新 action `publish-drop`：沒有任何結果的商品從上架清單拿掉，其他照常整理結果；一件都沒做就回到「待上架」，已建的系列留著沿用。
  - 箱箱：一個包裹（一次 fill 請求，試填也一樣）。停下來剩下的包裹留在佇列；「繼續」＝resumeFill；「不做了」＝cancelQueue（確認表的資料還在）。再按「確認送出」時，之前停下來沒填的排在新的後面。
- 停止鍵：莓莓批次單卡片、糯糯商品表底部（停止上架）、箱箱確認表底部和摘要區；工位徽章旁的「停」（手機版可按範圍放大）。停止中顯示「做完這一件就停…」並變灰。停下來後在工作視窗和聊天回報做完幾件、沒做的（網址／商品名稱／單號，最多列 6 個）。
- 聊天說「停／停止／先不要做了／不要做了／取消…」（整句只有這些字，固定規則、不送 AI），而且那隻企鵝正在工作 → 跳確認「要停掉『…』嗎？」按「停止」才停；沒在工作就照一般聊天。
- 交代新工作先問（停掉舊的／排在後面／取消）：莓莓聊天貼網址、莓莓按「繼續」；糯糯「確認上架」「繼續」；箱箱貼訂單、上傳廠商表格。箱箱排在後面的是「整理進確認表」，不會自動送出，仍要使用者按「確認送出」。工位徽章顯示「排隊 N」。
- 驗證：本機（主站 dev 連 Staging，批次單和箱箱 API 全部用假回應，沒有寫任何資料）桌機＋手機跑過三隻的停止、繼續、不做了、聊天說停、停掉舊的、排在後面；npm run build、辦公室打包建置通過。**伺服器端新的 collect-skip／publish-drop 還沒在真的 Staging 資料上跑過。**

---

## 七之九、AI 辦公室：箱箱備註修正＋右側面板重排＋三個像素工作框（2026-12-17，commit 在 official-next）

- 箱箱備註：吉伊卡哇注文頁整頁任何地方出現 `CHIIKAWA-數字` 就當訂單編號（`chiikawaOrderNo`），找不到才退回「注文 (#…)」；都沒有時備註留空、標黃色「沒讀到訂單編號」（會擋送出，填了就解除）。Parcel 多了 `orderNo`（吉伊卡哇、樂天注文番号），只給工作紀錄用。**還沒用真的 CHIIKAWA-5004439 注文頁測**（等使用者貼）。
- 右側面板：好購運、集運單、莓莓／糯糯的批次單都改成一行一條（class `office-line*`，注意 `office-strip` 是糯糯選圖用的舊名字，不能共用）；好購運只有要輸入驗證碼、失效、有訊息時才展開。批次單清單預設收合（使用者展開過會記住），要處理的提醒（中斷要繼續嗎、莓莓的結果）收合時也看得到。電腦版聊天面板用 `contain: size` 跟左欄一樣高，聊天紀錄佔剩下全部、訊息少時貼在最下面。
- 工作框 `office-work-frames.tsx`：在插圖下面（左欄 `.ai-office-main`），電腦三個並排、手機左右滑。進行中／等待中／已完成（最近 5 件＋更多）。莓莓、糯糯由 office_import_batches 算；箱箱已完成來自新資料表 `office_fill_jobs`（`supabase/migrations/202612170008_office_fill_jobs.sql`，**Staging＋Production 都要套用**；沒套用時工作紀錄存不進去，但填寫照常）。API：`deploy/pinkkkuin-office/app/api/ai-office/matcha/jobs/route.ts`（GET 最近 40 筆、POST start／update），只存訂單編號、來源、包裹數、件數、各結果數量、時間。頭像用 `public/ai-office/penguin-sprites.png`（prepare.ps1 已加）。
- 點工作框的一件事：莓莓→展開並捲到那張批次單（`revealBatch`）；已交給糯糯的→糯糯的上架表；糯糯→上架設定卡或上架表（這次順便把糯糯「依要求打開批次單」從畫面計算中改到 effect，消掉 React 警告）；箱箱→確認表，或已完成（重新整理後）的數量結果視窗。進行中那一行有「停」。
- 排隊：莓莓「排在後面／停掉舊的」改成先開好批次單再排隊，重新整理後還在（變成「已停止」可以按繼續）；糯糯排隊的批次單重新整理後也還在（變成「上架中斷」可以繼續）；箱箱排隊的訂單只在分頁記憶體（不想把貼上的訂單原文存起來），重新整理會不見。
- 驗證：本機（主站 dev，批次單／箱箱 API 全部假回應）桌機 1440＋手機 375 截圖檢查；npm run build、辦公室打包建置通過。

---

## 八、網站效能優化（TTFB）

- Vercel 函式區域已改成 `hnd1`（東京，跟 Production 資料庫同區，Staging 資料庫在新加坡但仍遠優於原本的 `iad1`），**已套用 Staging**，5 個量測端點全部降到 500ms 以內（原本 iad1 普遍 1~1.5 秒）。
- 搭配的程式碼優化（已套用 Staging）：同請求內的 `auth.getUser()`/外觀設定/品牌設定去重（`cache()`）；外觀/品牌/功能開關設定跨請求快取 45 秒（`unstable_cache` + `revalidateTag`，後台存檔立即失效不用等過期）；middleware 沒有 Supabase cookie 時跳過完整驗證；`PreorderListProvider` 沒資格時不送出任何 fetch。
- 登入/會員/庫存/價格/訂單/預購清單/預購門禁判斷**完全沒有快取**，一律即時查詢。
## 七之十、AI 辦公室：企鵝變成通用 AI 助理＋像素風聊天（第一輪，2026-12-17，commit 在 official-next，沒有 SQL）

- 模型：預設 `alibaba/qwen3.5-flash`（AI Gateway 免費額度可用；Claude／GPT-6 等要先加值，免費帳號會 403）。免費額度每個模型每分鐘 5 次，被限流就換備用模型 `google/gemini-2.5-flash-lite` → `alibaba/qwen3.7-flash`（`src/lib/office/ai.ts` 的 callGateway）。可用 `OFFICE_CHAT_MODEL`／`OFFICE_CHAT_FALLBACK_MODELS` 改；搜尋用 `OFFICE_SEARCH_MODEL`（預設 perplexity/sonar）。翻譯品名也走同一條。
- 聊天 API（`src/app/api/ai-office/chat/route.ts`）：AI 自己決定用工具，最多 6 輪；回應是 NDJSON 串流（status／proposal／action／client／done／error）。工具在 `src/lib/office/chat-tools.ts`：web_search、read_webpage（沿用 import-public-file 的公開網址檢查）、query_data（事先列好的資料表／欄位，只 select、最多 50 筆，客人電話／地址／Email／LINE ID 不選）、read_todos、propose_todo／propose_complete_todo／propose_collect（畫面出確認卡，她按了才做）、open_publish、open_fill_table、list_warehouse_parcels（畫面工具：呼叫辦公室專用 `/api/ai-office/matcha` action `parcels`，雲端機器人只讀「我的包裹」表格，在 `deploy/pinkkkuin-office/app/api/ai-office/matcha/parcels.ts`）。
- 不回空白：模型回空會再要一次，還是空就給固定說明；卡號檢查改成「發卡機構開頭＋長度 14～19＋Luhn」，條碼／快遞單號不會誤判；AI 回覆只遮掉疑似卡號那一串。回覆會整理掉 Markdown、把 OpenCC 的「臺」改回「台」。
- 白板：`todo-store.ts` 共用（白板＋聊天），加緊急程度四級、負責企鵝、過期標紅；仍存瀏覽器 localStorage。
- 聊天畫面：像素風手機對話（左企鵝頭像、右基礎企鵝 `public/ai-office/penguin-base.svg`、連續訊息只第一則有頭像、時間今天 HH:mm／其他天 M/D HH:mm、三個點動畫）。
- 實測（本機連 Staging、真的 AI）：一般問題約 $0.0003～0.0005、要搜尋約 $0.006、查後台約 $0.0006～0.0008。
- 還沒做（第二輪）：記憶、聊天紀錄存資料庫、輪詢放慢、額度快用完提醒（AI Gateway 沒有公開查餘額的 API）。
- 還沒測：箱箱讀真的好購運「我的包裹」（要她登入驗證碼）；表格欄位是用通用方式讀的。

## 七之十一、莓莓緊急修正：貼網址一定出確認卡、AI 不准假裝做了、分類頁抓全部（2026-12-17，commit 在 official-next，沒有 SQL）

- 莓莓訊息裡有網址（只貼網址／「幫我抓這個 網址」／網址加一句話）一律由程式處理，不經 AI：出「開始採集」確認卡（列網址＋預估件數），按了才開批次單。AI 的 propose_collect 也走同一張卡。
- 聊天 API 檢查：這一輪沒有成功查到資料，AI 文字卻有「批次 #數字／正在採集／已新增／已上架…」→ 重問一次，還是這樣就換成固定說明（`FAKE_WORK`、`foundData` 在 chat/route.ts）。
- Shopify 分類頁（chiikawamogumogu、chiikawamarket、nagano-market）：分類頁 JSON 一頁 50 件自動讀下一頁（最多 10 頁＝500 件，超過顯示「以上」），直接用分類頁 JSON 建商品（不再一個一個打開商品頁，避免被網站限流）。一批最多 80 件；超過時這批抓前 80 件，抓完出「再開一批」確認卡（網址加 `pk_from=81`）。
- 批次 API 新增 `preview`（只數件數，不開批次單）。
- 翻譯品名改用 JSON 物件格式＋修正「」寫法＋失敗重試一次（qwen 有時把字串寫成「…」，整批翻譯會失敗）。

## 七之十二、📦 箱箱「預購訂單統整」（2026-12-17，commit 在 official-next，沒有新表／SQL）

- 打開：箱箱面板「訂單統整」［打開］；聊天打「統整訂單」「幫我統整 OO 系列的訂單」由程式關鍵字直接打開（不送 AI），有系列名就先勾（`orders-summary.tsx` 的 `summaryRequest`／`matchSeries`）。
- 資料：`/api/ai-office/orders-summary`（officeGuard、service_role 只讀）→ `src/lib/office/preorder-summary.ts`。算法同後台 LINE 預購訂單頁：order_type=preorder、未軟刪除、有 preorder_item_fulfillments；排除訂單取消、品項 cancelled／unavailable。已付＝品項掛的匯款回報 status=approved。訂購人只給名稱（LINE 綁定暱稱／IG，沒有就訂單名字）。
- 日幣：規格 original_price_jpy → 商品 original_price_jpy → 空白黃底。還沒跑 202612170008 的資料庫會自動退回只用商品日幣。
- 複製＝Tab 分隔；下載 Excel 用自寫的 `xlsx-writer.ts`（不裝套件）：總表＋每系列一張＋訂購人明細。
- Staging 測試殘留：6 筆已軟刪除的 TEST 訂單 PKP26121700003～008（service_role 不能刪 orders），清理 SQL：`supabase/manual-fixes/202612170009_cleanup_test_preorder_summary_orders.sql`（只在 Staging 跑）。

## 七之十三、莓莓小修：網址沒打 https:// 也認得（2026-12-18，commit 在 official-next，沒有 SQL）

- 共用 `src/lib/office/urls.ts`：`findUrls`（聊天文字找網址：http→https、沒 scheme 的「網域/路徑」補 https://；只認已知頂級網域、網域要有英文字母，「3.5 點」、v1.2、file.txt、Email 不算）、`normalizeUrl`。
- 前端 skill-chat 莓莓用 findUrls；伺服器 batches `parseUrls`、chat 的 propose_collect／read_webpage 都先 normalizeUrl 再檢查。
- 她這句話有網址又說「抓／採集」時，chat 的 read_webpage、web_search 會回錯誤：莓莓要用 propose_collect，其他企鵝請她到莓莓貼網址（`collectOnly`）。系統提示也加了這條規則。

## 七之十四、👓 糯糯「多規格設定」視窗（2026-12-18，commit 在 official-next，沒有 SQL）

- 入口：糯糯商品表「設定多規格／定價」→ `variant-setup.tsx`（4 步：點圖選多規格→全部定價→新增規格排順序→填規格價格）。資料直接寫進商品表草稿（`ItemForm.multi／variantsDone`、`VariantForm.custom／imageId`，型別在 `office-publish-form.ts`），存在 localStorage，重新整理還在；視窗裡不上架。
- 規格可以是使用者新增的（key 為 u＋英數字）；`variantsStillValid` 取代舊的 sameVariants：採集抓到的規格要還在批次單裡，自己新增的、換順序、刪規格都保留。
- 規格圖：伺服器 action `variant-image`（Base64 只是傳輸）→ Cloudinary `products/office-variants/<批次 id>/` 暫存；上架時 publish-item 讀暫存圖複製到 `products/<legacyId>/`（存 secure_url＋public_id）。刪規格 → `variant-image-drop`；整批刪掉、上架全部成功 → `destroyImagePrefix` 整個暫存資料夾清掉。伺服器只接受「這張批次單暫存資料夾」的網址。
- 預購規格的「數量」現在會寫成該規格的數量上限（空白＝不限）；現貨還是一定要填庫存。
- 辦公室打包：`prepare.ps1` 第二個清單要有 `app/ai-office/office-publish-form.ts`（伺服器路由用 @/ 路徑匯入）。

## 七之十五、👓 糯糯「品名批次整理」（2026-12-18，commit 在 official-next，沒有 SQL）

- 聊天工具 `propose_rename_products`（chat-tools.ts／chat/route.ts `proposeRename`）：刪字 remove、換字 replace、前加 prefix、後加 suffix 由程式算（`src/lib/office/rename-products.ts`）；只有「一般說法」(mode=ai) 才叫 `rewriteNames`（ai.ts）。範圍：`numbers`（第幾件）、`contains`（品名含某字），沒指定＝整批。
- 畫面送出前先列「改前／改後」：`rename-dialog.tsx`（縮圖｜原品名｜→｜可手改的新品名｜勾選；刪掉的字紅色刪除線、新加的字綠色；沒變動的不列）。按「確認修改」才打 `/api/ai-office/batches` 的 `rename-products`，同時把新品名寫進瀏覽器上架表草稿（`pinkkkuin_office_publish_form_v2_<批次 id>`）。
- 草稿裡的品名以聊天請求的 `drafts` 帶給伺服器（只收 ready／failed 批次），整理時以草稿目前的名字為準。
- 已上架、上架中、已開始上架（publish.items 有值）、採集中的批次一律拒絕：「已上架的要到後台改」。只改商品品名，不動規格名稱。
- FAKE_WORK 加了「改好／改完／刪掉了…」，並放行「已上架的…」這種說明句（`上架(?!的)`）。
- 辦公室打包：`prepare.ps1` 第一個清單加 `rename-dialog.tsx`，第二個清單加 `lib/office/rename-products.ts`。
- 已知：若上架表視窗正開著時才整理品名，表格自己的暫存會蓋掉；關掉再開才會看到新名字。

## 七之十六、企鵝選項按鈕＋「請按確認」保險（2026-12-21，commit 在 official-next，沒有 SQL）

- 新工具 `ask_choices`（三隻企鵝共用）：問題＋2～5 個選項（＋「其他，我自己打」）。畫面在泡泡下方出像素風按鈕（`.office-choices`），點了等於她送出那個選項文字，點過整組變灰；叫完這一輪就結束。對話歷史會把選項一起帶給 AI，所以回「1」也接得上。
- 保險（`chat/route.ts` `guardReply`、純函式在 `src/lib/office/chat-guard.ts`）：
  - AI 沒用工具卻列「1. 2. 3.」（或最後在問她的「・」條列）→ 程式自動變按鈕。
  - 回覆有「請按確認」之類，但這一輪沒有任何 propose_* 確認卡：莓莓且對話裡有網址 → 程式補出採集確認卡；其他情況換成「我還沒準備好確認按鈕，請再說一次要做什麼」。
- 防編造：系統提示加 6a／6b／6c；FAKE_WORK 加「抓過 N 頁」「已交給糯糯」。
- 辦公室打包：`prepare.ps1` 第二個清單加 `lib/office/chat-guard.ts`。

## 七之十七、AI 辦公室第二輪：伺服器接手工作＋聊天紀錄＋記憶＋新建系列＋歷史紀錄（2026-12-21，commit 在 official-next，有 SQL）

- **SQL**：`supabase/migrations/202612210001_office_jobs_chat_memory.sql`（`office_jobs`、`office_chat_messages`、`office_memories`；RLS 開、只給 service_role，沒有新函式）。Staging、正式都要跑；沒跑時歷史視窗會顯示「請套用 migration」。
- **工作搬到伺服器**：莓莓採集／糯糯上架／箱箱填單都是 `office_jobs` 一列，伺服器分段做（`src/lib/office/jobs.ts`，每段約 200 秒，用 `after()` ＋內部簽章 fetch 接下一段，不用 Cron、不加環境變數）。鎖 120 秒到期可被接手；打開辦公室時 GET `/api/ai-office/jobs` 會順便把中斷的工作接回來。停止＝寫 `stop_requested`，做完手上這筆才停。好購運驗證碼＝狀態 `waiting`，下次開辦公室跳輸入框。
- 瀏覽器端只顯示：`office-jobs-client.ts`（輪詢 2.5 秒／閒置 10 秒）；`office-work.ts`、`strawberry-runner.ts`、`office-publish-runner.ts`、`matcha-fill-runner.ts` 都改成讀 jobs 的轉接層，對外介面不變。
- 工作框：已完成只留最新 2 筆；「歷史紀錄」按鈕（關鍵字搜尋、20 筆一頁、點開原詳細視窗）。箱箱每包結果存 DB（不存截圖）。
- 聊天紀錄存 DB（`chat-store.ts`、`/api/ai-office/chat-history`）：長文字只存一行摘要，Email／電話／地址遮掉；每個聊天框有「清除對話」。
- 記憶（`memory-store.ts`、`/api/ai-office/memories`）：企鵝問「要記住嗎？」三個按鈕；工作設定可看／改／刪；「忘掉 OO」走確認卡。
- 新工具：`list_batch_products`（批次全部品名，每次 40 筆可續）、`propose_memory`、`propose_forget_memory`、`propose_create_series`（糯糯；預設不啟用；`series-create.ts` 走後台同一條 `saveBackendSeries`）。FAKE_WORK 已涵蓋「記住了／忘掉了／建好了」。
- 辦公室打包：`prepare.ps1` 加上 `office-jobs-client.ts`、`jobs/chat-store/memory-store/series-create`、四條新路由。
- 限制：舊批次沒有 job 紀錄，歷史只從現在開始；伺服器跑的填單不回截圖；函式被殺時要等辦公室被打開才接回（Hobby 不能用 Cron 推進）；舊 `office_fill_jobs` 表不再寫入。

## 八、網站效能優化（TTFB）

- Vercel 函式區域已改成 `hnd1`（東京，跟 Production 資料庫同區，Staging 資料庫在新加坡但仍遠優於原本的 `iad1`），**已套用 Staging**，5 個量測端點全部降到 500ms 以內（原本 iad1 普遍 1~1.5 秒）。
- 箱箱填單遇到好購運彈出視窗（p-dialog）：點鉛筆前先自動關掉並記進結果（「好購運跳出：標題（已自動關閉）」）；付款／同意條款／帳號異常這類不替她按，標失敗並寫出內容。失敗的包裹會把當下頁面截圖存 Cloudinary `office-debug/`（只留最近 20 張），明細裡有「看失敗當下的畫面」連結（`matcha/debug-shot.ts`）。
- 搭配的程式碼優化（已套用 Staging）：同請求內的 `auth.getUser()`/外觀設定/品牌設定去重（`cache()`）；外觀/品牌/功能開關設定跨請求快取 45 秒（`unstable_cache` + `revalidateTag`，後台存檔立即失效不用等過期）；middleware 沒有 Supabase cookie 時跳過完整驗證；`PreorderListProvider` 沒資格時不送出任何 fetch。
- 登入/會員/庫存/價格/訂單/預購清單/預購門禁判斷**完全沒有快取**，一律即時查詢。
- **Production 完全沒套用**（包含 `vercel.json` 的 region 設定），是否要套用由使用者決定。

---

## 九、金流＋物流整合（目前狀態，只涵蓋前台購物網站「現貨」訂單；社群訂單/預購/LINE 面交不受影響）

整體規劃 6 階段（運費/移除宅配 → 超商選店 → 綠界付款 → 後台物流單 → 退款/黑名單 → 全流程測試）。**階段 1、2、3 已完成並部署 Staging。階段 4（後台物流單/標籤/狀態通知）、5（退款/黑名單）尚未開始。**

**⚠️⚠️ 2026-12-02 更新（取代下面 2026-11-30 那段的結論，細節保留供參考）：使用者已經決定不再維護 `release/card-only` 這條獨立精簡分支，改成直接把這份 `official-next` 補齊資料庫後部署成新的 Production**（見 `supabase/manual-fixes/` 清查結果——下面 SQL 表格已更新）。部署流程是使用者自己的四步驟：①補齊 Production 資料庫（已完成，見下方 SQL 表格，**不需要再執行任何 SQL**）②使用者自己 build/匯出/部署（不是 Claude 的工作）③部署後測註冊/忘記密碼/登入/結帳(真卡小額)/匯款紀錄頁 ④測完才貼 `202611120001`。下面這整段「`release/card-only` 現況」描述的是 2026-11-30 以前的狀態，**部署完成後這整段會過時，屆時請整段改寫，不要保留當作「現況」**。**⚠️ Production 目前實際在跑的是另一個獨立分支 `release/card-only`**（不是這份 `official-next`、也不是舊版 `9b355b8`／`release/policy-pages`），由另一個 git worktree
（`C:\Users\lily.deng\Desktop\pinkkkuin_shop-release-policy-pages`）維護，已經 push 到 `origin/release/card-only` 並部署上線。這個分支的根是 `release/policy-pages`（`657e338`，再往上是 `9b355b8`），只 cherry-pick／移植了少數幾個功能上去（結帳只留信用卡、結帳頁多項改版、頁尾/聯絡頁改版等，見下面「release/card-only 現況」），**完全不含** `official-next` 這份工作目錄累積的其他功能（註冊精靈、後台新版面、黑名單強化等）。

**`official-next` 這份工作目錄的 128+ 個本機 commit 全部還沒 push、也還沒合併進 Production 在跑的分支**，使用者要自己 review 後才會決定如何處理，目前純粹是本機存著。**兩個分支已經不是「谁包含誰」的關係，而是各自獨立演進、部分功能互相移植**——這次（2026-11-30）已經把 `release/card-only` 在 `2dc461f` 之後新增的全部改動（結帳頁會員資料預填/鎖定/伺服器覆蓋、付款方式信用卡+LINE Pay、7-11 取貨方式改版、頁尾/聯絡頁改版、全站粉色小標移除等）手動移植回 `official-next`（commit `8900dba`／`a482f2b`／`a98f300`／`ff17360`，**只到本機，沒有 push**），移植時刻意跟 `official-next` 自己既有的機制（結帳頁 complete-profile 門禁、姓名驗證規則等）相容共存，不是整段覆蓋，細節見下面「下單規則」小節。反過來，`official-next` 這邊新增但 `release/card-only` 還沒有的東西（ATM 移除後的黑名單門檻隱藏、本文件其他大部分章節描述的功能）**沒有也不會自動回饋過去**，如果之後 Production 分支也需要這些功能，要再手動移植一次。

**上線前待辦**：綠界正式金鑰、`120001` 這批 SQL、換網址、升級 Supabase Pro 方案。上線前務必依下方「SQL 檔案現況」表的建議順序，確認 `pg_cron` 已啟用、Vercel Production 環境變數已填妥、寄信設定測過、做過一筆小額真實測試。

### 下單規則（現貨訂單）
- 宅配永久關閉；現貨購物車只能選 7-11 超商取貨；面交只給預購用；現貨跟預購不能同一次結帳混買。
- **付款方式只剩信用卡（2026-11-26 拿掉 ATM 轉帳，commit `a5e3c52`；2026-11-30 又疊上結帳頁會員資料預填/鎖定與 LINE Pay 停用選項，commit `8900dba`）**：`checkout-client.tsx` 付款方式顯示信用卡（已預設選好）＋停用的 LINE Pay（標「即將開放」）；`api/orders/route.ts` 伺服器端驗證只接受 `payment.method==="credit_card"`，送 `atm` 一律回「請選擇付款方式。」（已用真實測試帳號+真實商品走過結帳頁＋直接呼叫 API 雙重驗證過，測試帳號測完已刪除）。原因：ATM 待付款期間要保留庫存、逾期沒有通知、退款要人工轉帳，維護成本高。**LINE Pay 還沒做，按鈕先停用，之後要做是另一輪工作。**這些都只到 `official-next` 本機 commit，**沒有 push**，部署狀態請重新核對（見文件最上面「部署狀態查法」）。**Production 實際在跑的 `release/card-only` 分支是另外獨立 cherry-pick 了 `a5e3c52` 上去的（已部署），跟這份 `official-next` 本機版本是同一個邏輯改動、但各自獨立的 commit，不要搞混。**
- **2026-12-02 重新核對（沒有改任何程式碼，確認已經完全符合規格）**：結帳頁會員資料預填——`checkout/page.tsx` 已經會讀 `member_profiles`（姓名/手機）＋`auth.user.email`（LINE 假信箱 `.invalid` 結尾會排除，email 留空給客人自己填），全部傳給 `CheckoutClient` 當 `initialCustomer`；前端姓名/手機/Email 三個聯絡欄位「有值才鎖唯讀」，收件人姓名/手機只預填不鎖（可改）；`api/orders/route.ts` 建單時再用 `member_profiles`/`auth.user.email` 覆蓋一次聯絡資料當最後一道防線（收件人完全不覆蓋，用前端傳來的值）。付款方式區塊（信用卡＋停用的 LINE Pay「即將開放」、沒有灰色說明文字、沒有卡號輸入欄位）、7-11 取貨合併成一個寬框（選擇門市/更換門市按鈕＋只顯示門市名稱不顯示編號地址、`text-penguin-gray`、舊的兩段說明文字已經不在）都已經是最終規格，**這三項這輪沒有任何程式異動**。
- 運費：後台「運營管理 > 運費設定」，伺服器端重新計算，不信任前端金額。
- 7-11 選店：綠界電子地圖 API，選店結果存在簽章 httpOnly cookie（不是伺服器端表），下單時只採用 cookie 裡的門市資料。⚠️ 電子地圖回傳沒有官方簽章可驗證來源，只能靠一次性 nonce 比對。**目前門市選擇功能本身還沒啟用**（下一階段串接物流前不會建立正式超商取貨訂單），這也是這次 ATM 移除驗證時無法走到「真的導去綠界付款頁」那一步、只能驗證到伺服器驗證層的原因，不是這次改動造成的新問題。
- 收件人姓名/手機依綠界 C2C 規則驗證（中文姓名需 2~5 個字，不能中英文混用）；購物須知必勾選（伺服器端也擋）。
- 下單改由伺服器用 `SUPABASE_SERVICE_ROLE_KEY` 呼叫 `create_storefront_order`（不再透過前端 anon session），`anon`/`authenticated` 執行權已收回，只留 `service_role`。
- **安全規則（`AGENTS.md` 第一條）**：網站絕對不接收/儲存/記錄/轉送信用卡資料；信用卡一律導向綠界付款頁。

### 綠界付款（信用卡）
- 信用卡：導去綠界 `AioCheckOut`，本站不接觸卡號；真正的付款結果以 `ReturnURL`（伺服器對伺服器通知）為準，`OrderResultURL` 只負責導頁。
- 冪等靠 `ecpay_payment_attempts` 表；金額不符標記 `payment_anomaly='amount_mismatch'`；取消後才入帳的極少數情況標記 `payment_anomaly='paid_after_cancel'`，需人工退款。
- 客人可自助取消「信用卡待付款」的訂單（`cancel_unpaid_order_by_customer`）。
- 訂單編號年份從 4 碼改 2 碼（只影響新產生的編號）；判斷「今天」改用台北時區（避免切換日期時差一天）。
- 環境變數（只列名稱）：`ECPAY_PAYMENT_MERCHANT_ID`/`_HASH_KEY`/`_HASH_IV`/`_ENV`。沒設定時 Staging 退回綠界公開測試帳號，Production 沒設定就是沒設定。`ECPAY_LOGISTICS_*` 是否跟付款金鑰共用，官方文件無明確定論，上線前要跟綠界確認。**這次移除 ATM 完全沒有動到任何金鑰設定。**

**ATM 相關程式碼/資料全部刻意保留不刪**（`src/lib/ecpay/payment.ts`、`src/lib/email/atm-payment-info.ts`、`src/app/api/payments/ecpay/payment-info/route.ts`、`supabase/manual-fixes/` 內所有 SQL、`order-success`/`member-order-list` 裡的 ATM 顯示分支）：這些都只在既有 `payment_method==='atm'` 的歷史訂單（Staging 還有 ATM 測試訂單）才會被用到，新訂單已經無法再產生 `atm` 的付款方式，所以不會有新訂單走到這些程式碼；刪掉的話既有訂單的訂單頁/通知信會壞掉。訂單確認信（`order-created.ts`）跟會員 LINE 通知（`member-notifications.ts`）的付款方式標籤函式原本沒有對應 `credit_card`/`atm`，這次一併補上（原本新訂單的信用卡付款方式會在信件/LINE通知裡顯示成英文原始值 `credit_card`，不是 ATM 相關但發現了就順手修了）。

**黑名單跟 ATM 移除的關係**：「刷卡不付款」維持現況不計入黑名單（`cancel_reason='payment_abandoned'`，不累計——看不出是惡意還是銀行擋刷，信用卡沒付款不出貨也沒損失）。ATM 已移除後「ATM 逾期未付款」計數不會再增加，但 SQL／既有計數資料都沒有清理或改動。**後台黑名單頁「ATM 逾期」相關欄位已依使用者決定隱藏（2026-11-26，子模組本機 commit `36f0b1d`）**：門檻次數卡片的「ATM 逾期未付（次）」輸入框、列表的「ATM 逾期次數」欄位都用 CSS/行內 `display:none` 隱藏（`.backend-product-publish/lily-backend.html`，門檻輸入框在「門檻次數」卡片內、表格欄位隱藏用全站共用的 `.blacklist-table th:nth-child(4), .blacklist-table td:nth-child(4) { display:none !important; }`，手機卡片版同步補了 `td:nth-child(5)` 的 `grid-column:1/-1` 避免留空白）；只是隱藏，**資料庫欄位／計數邏輯／`src/lib/blacklist.ts`／`src/app/api/backend/blacklist/route.ts`／`src/app/api/backend/members/route.ts` 完全沒動**，之後要恢復顯示只要刪掉那幾條新增的 CSS/行內 style。已用 Playwright 驗證：隱藏後「包裹未取（次）」門檻可以正常單獨修改並儲存（送出的 payload 仍會帶著 ATM 門檻原值一起送，不會連動壞掉），桌機 1280／手機 390 都沒有版面跑位。黑名單列表每筆資料「備註」欄若是系統自動列入的 ATM 逾期項目，仍會顯示「系統自動：ATM逾期」字樣（這個沒有一併隱藏，不在使用者這次的要求範圍內，如果也要藏要再確認一次）。

**對外文字同步更新**：`/returns`、`/faq`、`/guide` 三頁拿掉「匯款」「ATM」「賣貨便」字樣（`/faq`「可以匯款嗎？」整題直接拿掉，「付款方式」「LINE Pay」兩題改寫；`/guide`「付款方式」「出貨方式」兩段重寫）；結帳頁購物須知「逾期未付款或逾期未取貨各累計3次」改成「逾期未取貨累計3次」（ATM 移除後不會再有逾期未付款的情況）。

**2026-11-30 從 release/card-only 移植過來的其餘文字/版面變動（commit `a482f2b`／`a98f300`／`ff17360`，只到本機）**：全站 `SectionHeading` 的粉色英文小標（eyebrow）全部拿掉（Admin/Campaign/FAQ/Guide/Policy×2，Contact 也拿掉並改標題），跟先前已經拿掉的部分一致；聯絡頁 `/contact` 拿掉「下單流程」卡片（下單已經是真的結帳，不是私訊），官方帳號改 IG/LINE/Email 三行文字連結並拉寬，標題簡化成「聯絡我們」；頁尾加入後台品牌 LOGO（沒設定時退回 🐧）、標題改灰黑色、說明文字分兩行、IG/LINE 也改文字連結；`src/lib/site.ts` 新增 `handleFromUrl()` 共用函式（頁尾/聯絡頁共用，從設定的網址自動取出帳號顯示用的最後一段）；會員專區按鈕（電腦版標頭）改淡綠色系。

**2026-11-30（使用者確認後）同一批小標再收尾一次（commit `063afaa`，從 release/card-only 的 `2faaa85` 移植過來，只到本機）**：登入/註冊「功能暫未開放」卡片（`feature-disabled-notice.tsx`，拿掉 `eyebrow` prop 跟顯示用的粉色小標，login/signup 呼叫端原本傳的 `eyebrow="Pinkkkuin Member"` 一併拿掉）跟登入/註冊/忘記密碼/重設密碼共用表單（`auth-form.tsx`）最上面的「Pinkkkuin Member」粉色小標，都拿掉了，跟上面的 SectionHeading eyebrow 同風格收尾。**到這裡全站粉色英文小標已經處理完。**

### 「我的訂單」改版（已部署 Staging）
表格呈現、現貨訂單只顯示付款/出貨兩個狀態、已取消訂單顯示淺色 X、展開明細改商品表格（伺服器端讀圖）。

### 後台手機推播通知（PWA，已在 Staging 真機實測通過）
新訂單/取消訂單會推播到已訂閱的後台手機（`/backend` 本身已是可安裝 PWA）。**管理員新訂單的 LINE 通知已移除**，現在新訂單唯一的管理員通知就是這個手機推播——上 Production 前必須先備妥 VAPID 環境變數＋`admin_push_subscriptions` 表＋至少一台手機完成訂閱，否則 Production 新訂單會完全沒有任何通知。
- 內容只放商品名稱/規格/數量/金額/付款方式，不含姓名/手機/Email/地址。發送失敗一律吞掉，不影響下單/取消本身。
- Service Worker scope 明確鎖在 `/backend`。環境變數（只列名稱）：`VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT`——Staging 已設定，**Production 完全沒設定**，上線時需使用者自己產生新的一組。
- ⚠️ Android（尤其 OPPO/ColorOS）手機若收到通知但不跳出/不震動，先檢查系統「管理閒置應用程式」有沒有把 Chrome 跟這個已安裝的後台 App 排除在限制之外（已實機確認是手機系統設定造成，不是程式問題）。
- 還沒做：包裹未取通知（階段 D）。

### SQL 檔案現況（都在 `supabase/manual-fixes/`，只產生檔案、不會自動套用）

**⚠️ 2026-12-01/12-02 清查結論：下表列的 9 支「待補」在 Production 其實全部已經套用過了（見下面「Production 資料庫實際清查過程」），不是真的缺。`supabase/manual-fixes/` 資料夾本身、migration 歷史、這份文件都沒有留下任何套用紀錄，純粹是當初直接在 Production SQL Editor 貼執行、沒有回頭補登記——這份表格之前（到 2026-11-30 為止）的「待補」欄位是過時資訊，已經在這次更新改正。之後如果又有人看到「待補」就想重貼，請先照下面的方法重新查一次現況，不要直接貼執行（這些函式都是 `create or replace`，重貼不會報錯也不會壞掉，但沒必要、也浪費一次確認連線目標的風險）。**

| 檔案 | 內容 | Staging | Production |
|---|---|---|---|
| `202611110001` | 運費/移除宅配/面交限預購/現貨與預購不混買/7-11 選店＋`create_storefront_order` 權限收尾 | ✅ | ✅ 已套用（2026-12-01 確認） |
| `202611110002` | 清測試單 | — | — |
| `202611110003` | 35 個函式收權限（見下方「Supabase 函式權限」） | ✅ | ✅ |
| `202611110004` | `delete_community_order` 有保護版 | ✅ | ✅ 已套用（2026-12-01 確認） |
| `202611110005` | 清社群訂單測試資料 | — | — |
| `202611120001` | `create_storefront_order` 收回 anon/authenticated 權限，鎖住下單只能走伺服器 | ✅ | **待套用，刻意延後**——使用者決定要等 Production 部署後①註冊②忘記密碼③登入④結帳（真卡小額）⑤匯款紀錄頁都測過一輪，確認沒問題才貼，讓 Staging／Production 在這點上一致。**不要自己判斷「反正功能都一樣」就提前貼**，這支的套用時機是使用者親口留的，不是技術判斷。 |
| `202611120002` | 清測試單 | ✅ | — |
| `202611120003` | 付款欄位/`ecpay_payment_attempts`/5 個函式/`pg_cron` 排程 | 待套用（需先確認 `pg_cron` extension 已開啟） | ✅ 已套用（2026-12-01 確認） |
| `202611120004` | 訂單編號年份改短 | 待套用 | ✅ 已套用（2026-12-01 確認） |
| `202611120005` | 客人自行取消未付款訂單函式 | 待套用 | ✅ 已套用（2026-12-01 確認） |
| `202611120006` | 清 6 筆 Staging 測試單 | 待套用 | — |
| `202611120007` | 訂單編號改台北時區判斷日期 | ✅ | ✅ 已套用（2026-12-01 確認） |
| `202611130001` | 黑名單計次表 | ✅ | ✅ 已套用（2026-12-01 確認） |
| `202611130002` | 黑名單加手動封鎖欄位 | ✅ | ✅ 已套用（2026-12-01 確認） |
| `202611140002` | 後台手機推播訂閱表 `admin_push_subscriptions` | 應已套用（真機推播已實測通過，需直接核對） | **使用者決定不貼**——這支檔案自己的開頭就寫「Production 不要貼」，這次清查刻意排除，沒有查 Production 現況 |
| `202611180001` | `member_profiles` 手機唯一索引 | 待套用 | **卡著，不要套**——Staging 發現 2 筆手機號碼重複，使用者說要自己先處理重複資料，還沒處理完；Production 這支也跟著一起卡住，等使用者說可以才查/套 |
| `202611180002` | 黑名單 `pair_key` 欄位（同一人手機+Email 合併顯示） | ✅ | ✅ 已套用（2026-12-01 確認） |
| `202611190001` | 黑名單 `blocked_at`／`reason` 欄位 | ✅ | ✅ 已套用（2026-12-01 確認） |

**Production 資料庫實際清查過程（2026-12-01/12-02，第一次真正連線到 Production 做唯讀查詢）**：
使用者準備把 `official-next` 部署到 Production 前的「步驟①補齊 Production 資料庫」。原本以為上表這 9＋2 支都還沒套用，照原計畫要排序貼上去；但 Production 沒有留任何套用紀錄可查，所以改成「先用唯讀 SQL 查現況，查到真的缺才套」，流程：
1. **連線方式**：`vercel env pull --environment=production` 原本被 Claude Code 的 auto-mode 分類器擋下（之後使用者核准過一次才成功執行），但執行後發現 `SUPABASE_URL`／`SUPABASE_SERVICE_ROLE_KEY`／`APP_ENV`／`SUPABASE_ENV` 全部被 Vercel 標成「Sensitive」，CLI 層級直接回傳 `[SENSITIVE]` 佔位字串，拉不到明文——**這是 Vercel 平台本身的保護，不是 Claude Code 權限問題，之後遇到同樣情況不用再嘗試繞過**。改成由使用者自己在 Production 的 Supabase SQL Editor 貼唯讀查詢、把結果貼回來，Claude 全程沒有拿到過 Production 的任何金鑰。
2. **查詢內容**：
   - 「環境確認」（`current_database()`/`inet_server_addr()`）先單獨跑一次，確認真的連的是 Production，不是 Staging。
   - 逐一欄位/表/函式用 `information_schema.columns`／`to_regclass`／`pg_proc` 查存在與否（涵蓋上表全部 9 支，不含 `202611140002`／`202611180001`）——**結果全部顯示「已存在」**。
   - 既有 `202611110003` 檔案裡本來就附的「35 個函式權限」查詢（`has_function_privilege('anon'/'authenticated'/'service_role', ...)`）直接拿來重用，貼出完整現況——結果 33 支已經是 `anon=false, authenticated=false, service_role=true`，只有 `add_to_preorder_list`／`create_preorder_registration` 是 `authenticated=true`（其餘同 false）。
   - 用 `pg_get_functiondef('...'::regprocedure)` 把 `create_storefront_order`／`delete_community_order`／`next_storefront_order_no` 的函式內容整個印出來比對，確認是新版（例如 `next_storefront_order_no` 查到 `uses_2digit_year=true`／`uses_taipei_timezone=true`，對應 `202611120004`＋`202611120007` 都已套用）。
3. **關鍵判讀**（不是只看查詢結果就下結論，有查程式碼交叉比對）：
   - `create_storefront_order` 現在是 `anon=false, authenticated=false, service_role=true`，乍看跟 `202611110003` 分類C 的註解「必須保留 anon+authenticated（客人結帳不一定登入）」矛盾。查 `src/app/api/orders/route.ts:361-382` 確認：**前端從來不會直接呼叫這支 RPC**，一律先打 `/api/orders`（Next.js 伺服器路由），由伺服器用 `SUPABASE_SERVICE_ROLE_KEY` 呼叫。所以 Production 現在的鎖法才是正確、安全、guest 結帳不會壞的狀態；`202611110003` 那段註解反映的是「下單改走伺服器」完成之前的舊架構假設，已經過時。
   - `add_to_preorder_list`／`create_preorder_registration` 保留 `authenticated=true` 是刻意的：查 `src/app/api/member/preorder-list/route.ts`／`submit/route.ts` 確認這兩支是用會員自己的登入 session（`createSupabaseRouteClient`，anon key + 使用者自己的 cookie）直接呼叫，函式內部用 `auth.uid()` 限制在呼叫者自己名下——符合 `202611110003` 分類B 的設計，不是漏鎖。
4. **結論**：上表 9 支（黑名單四件套＋`202611110001`／`202611110003`／`202611110004`／`202611120003`／`202611120004`→`202611120007`／`202611120005`）在 Production **全部已經是最新狀態，這次「步驟①」完全沒有對 Production 執行任何 SQL**。唯一還沒解決的是 `202611180001`（卡在 Staging 重複手機號碼，使用者自己處理中）跟 `202611120001`（使用者決定測完再貼，見上表）。
5. **之後遇到類似「不確定 Production 有沒有套過某支 SQL」的情況，照這個方法查**：先查 schema（欄位/表/函式存在與否）→ 查函式的 grants（`has_function_privilege`）→ 對有「內容版本」疑慮的函式用 `pg_get_functiondef` 印出來比對關鍵字/邏輯 → 查呼叫端程式碼交叉驗證「這個權限狀態跟現在的程式碼邏輯搭不搭」，不要只看 migration 歷史或這份文件有沒有記錄就下結論（這次證明兩者都可能沒更新）。

**Production 更版建議順序**（需使用者明確核准＋綠界審核通過）：資料庫這邊已經不需要再補（見上）。剩下：Vercel Production 填入綠界正式金鑰 → 確認寄信設定 → 部署程式 → 依序完成①註冊②忘記密碼③登入④結帳（真卡小額）⑤匯款紀錄頁測試 → 測完確認沒問題才貼 `202611120001` → 確認 `pg_cron` 已啟用。

### Supabase 函式權限
Production Security Advisor 曾抓到 35 個 `SECURITY DEFINER` 函式可被 `anon`/`authenticated` 直接呼叫（Supabase 建函式預設額外授權這兩個角色，舊 migration 只 revoke from public，沒收到這兩個）。`202611110003` 已在 Staging + Production 套用並驗證（Security Advisor 0 錯誤，6 警告，原本 72 個）。**新規則（`AGENTS.md` 第 12 條）**：今後任何新 `public` schema 函式建立時就要 `revoke ... from public, anon, authenticated`，只 revoke from public 不夠。

### 待查問題：已登入時右上角偶爾仍顯示「登入」按鈕（調查中，尚未重現）
排查過：middleware 刷新邏輯正常；密碼登入/OAuth 登入後都有強制重新整理 header。**有一個具體嫌疑，還沒確認**：`checkout-client.tsx` 預購/面交結帳成功後的 `router.push('/order-success...')` 是 client-side 導頁且沒有呼叫 `router.refresh()`，跟另外兩處會改變登入狀態的地方寫法不一致——如果 root layout 的 RSC payload 曾在登入前被 prefetch/cache 過，可能短暫顯示登入前的 header。**這只是假設，沒有實測重現**，需要使用者提供：是哪一頁、電腦或手機、是否剛好是結帳/綠界導回後看到的。確認後的建議修法是在那行 `router.push` 旁邊補 `router.refresh()`。

---

## 十、黑名單強化（會員管理整合＋加入時間/備註＋自動帶入＋註冊與下單雙擋，只動 Staging）

範圍：後台（黑名單管理頁、會員管理頁，手機＋桌機）、黑名單判斷的後端邏輯、註冊/補資料/結帳/Google 新帳號的黑名單檢查、一支 SQL。**Production 完全沒碰，環境變數沒碰。**

### SQL：`supabase/manual-fixes/202611190001_blacklist_blocked_at_reason.sql`
`storefront_blacklist_entries` 新增兩欄：`blocked_at`（手動加入黑名單的時間）、`reason`（備註原因，限 100 字）。只加欄位，沒有新函式，不適用 AGENTS.md 第 12 條。**Staging 待你套用／Production 未套**。套用前的容錯：`src/lib/blacklist.ts` 有一個 60 秒短效快取探測這兩欄在不在——讀取（黑名單列表）會自動退回舊版查詢（不含這兩欄，不會壞掉）；但**寫入（手動加入黑名單）在套用前會直接擋下**，顯示「黑名單「加入時間／備註」功能尚未啟用，請先在 Supabase 套用...後再試一次」，不會寫入失敗卻沒有任何說明（這是這輪刻意的設計，跟之前 `pair_key` 那支「套用前還能照常用」的容錯策略不同，這裡選擇明確擋下+提示）。

### 黑名單管理頁（手機＋桌機，桌機版這次只有這一頁跟會員管理頁有變化）
- 列表新增「加入時間」「備註」兩欄：手動加入的列顯示 `blocked_at`；系統自動累計到門檻的列顯示「系統自動：ATM逾期」/「系統自動：包裹未取」＋`updated_at` 當加入時間；都沒有則留空（手機卡片版空值該行自動省略，不留空白）。
- 手動加入表單新增「備註原因」欄位；輸入姓名／手機／Email 任一欄失焦，或按「帶入」按鈕，會呼叫新路由 `POST /api/backend/blacklist/lookup` 自動查會員資料帶出其他欄位（Email 優先、其次手機、其次姓名；姓名查到多筆最多列 10 筆讓你選；查不到會員，按「加入黑名單」時會先跳確認「查無此會員，仍要加入嗎？」，確認後仍可把自行輸入的手機／Email 加入，給還沒註冊的人用）。
- 搜尋改版：原本單一關鍵字即時搜尋，改成姓名／手機／Email 三個獨立欄位，按「搜尋」才篩選（不是即時），填了幾格比對幾格、全部符合才顯示，手機比對前雙方都先正規化（去空白/連字號/括號，+886 轉 0 開頭）。
- 查詢 API（`/api/backend/blacklist/lookup`）沿用既有後台登入驗證＋限流；Email 查詢用既有 `findMemberAccountByEmail()`（不信任 `admin.listUsers()` 回傳列表裡的 `identities` 欄位，這個已知限制見下面「既有能力」小節）；回傳只含姓名/手機/Email/userId，日誌不印這些欄位。

### 會員管理頁（手機＋桌機）
- 操作欄新增「黑名單」按鈕：點擊跳確認視窗，姓名/Email 直接用列表已載入的資料（這兩個欄位本來就沒遮罩），**手機另外呼叫既有的 `GET /api/backend/members/{id}?reveal=1` 端點取得真正號碼**——這個端點本來就是既有、會寫入稽核紀錄（`member_pii_reveal`）的「看真實個資」機制，這裡選擇沿用它而不是讓列表 API 直接外洩真正手機，是刻意維持既有的個資遮罩/稽核邊界（跟原始任務指示字面上「直接用列表資料不用再查」不完全一樣，這是考量既有隱私設計後的調整，列表 API 完全沒有多送出任何一筆真正手機）。按「加入黑名單」才真的送出，備註原因選填。
- 已在黑名單的會員（Email 或手機任一筆 `manual_blocked` 或計次達門檻）：顯示「黑名單」標籤，按鈕改「解除」。
- 「是否在黑名單」這個判斷**在 `GET /api/backend/members` 同一次請求裡伺服器端算完**（`src/app/api/backend/members/route.ts` 內用真正的 email/手機比對黑名單清單，只回傳一個 `isBlacklisted` boolean，不會多送出任何個資），不是前端另外一人一次打 API，也不是前端拿遮罩過的手機去比對（遮罩過的手機本來就比對不出來）。

### 註冊／結帳黑名單雙擋（Email 或手機任一命中就擋）
共用 `src/lib/blacklist.ts::isStorefrontCustomerBlacklisted()`；文案：「此 Email（或手機號碼）已被限制，無法註冊。如有疑問請聯絡客服。」依命中的是 Email 還是手機顯示對應字樣，結帳文案維持原樣沒改。
- 結帳（`/api/orders`）：原本就擋登入 Email／結帳表單手機，這輪多加一個來源——`member_profiles` 存的手機（可能跟結帳表單臨時填的不同支），三者任一命中就擋；`isStorefrontCustomerBlacklisted()` 新增 `extraPhones` 參數供多個候選手機一起查。
- 註冊第 1 步（`/api/auth/signup/send-code`）：寄驗證碼前先查 Email，命中就擋、不寄信（省一次寄信額度）。
- 註冊第 3 步／補資料頁／會員資料編輯（共用 `PUT /api/member/profile`）：存檔前查手機，命中就擋、不存檔。**例外**：如果這支手機本來就已經是自己名下存的那支（先前存檔時還沒被拉黑，之後才被後台加入黑名單），重新存檔其他欄位（例如只改姓名）不會被卡住——不新增「既有會員被拉黑後連自己資料都不能編輯」這種額外限制，跟下面「既有會員被拉黑只擋下單」的原則一致。
- Google 開新帳號（`/auth/callback`）：若新帳號的 email 命中黑名單，比照既有「email-exists」分支刪掉剛建立的帳號、登出，導回 `/login?oauth=blacklisted` 顯示黑名單文案。**LINE 開新帳號沒有真實 email**（用合成的 `@line.placeholder.invalid`），不會在這裡被攔到，會在補資料頁填手機時由上面的 `PUT /api/member/profile` 擋下。
- 既有會員被拉黑：仍可登入、看自己的訂單與會員資料，只擋下單——沒有新增擋登入的邏輯。
- 查詢失敗一律放行（fail open，`isStorefrontCustomerBlacklisted()` 本身既有行為），只記錯誤、不印手機或 Email。

### 軟刪除技術債（已處理，見下一輪「Google 新帳號改真正刪除」）
上面三個分支原本都用 `service.auth.admin.deleteUser(user.id, true)`，第二個參數 `true` 其實是 `shouldSoftDelete`（軟刪除／匿名化，只會把 email 打亂成亂碼、保留那一列），不是「確認刪除」——已在下一輪修正為 `deleteUser(user.id)`（不帶第二個參數＝真正刪除），詳見下面「十一、Google 新帳號被擋時改成真正刪除」。

### 驗證
`npm run build`／`npx tsc --noEmit`／`npx eslint`（全部涉及檔案）全部乾淨；後台 inline `<script>` 4 區塊 `node --check` 通過、`<div>` 標籤開合數一致。用臨時安裝的 playwright-core（裝卸都 `--no-save`，`md5sum` 比對 `package.json`/`package-lock.json` 前後一致）搭配 `page.route()` 攔截 API 回應（未套用 SQL 前無法用真實後端測試這些新端點）截圖驗證：黑名單管理頁新欄位/自動帶入單筆與多筆/三欄搜尋/清除；會員管理頁三種狀態（有手機+Email、只有 Email、已拉黑）的按鈕與標籤、加入黑名單確認視窗（手機正確顯示 reveal 後的真實號碼，不是遮罩過的）。截圖過程中抓到並修掉 2 個真實排版 bug：手機版搜尋列「搜尋」按鈕一度被錯誤規則撐成滿版（改成只有「清除」滿版，符合「姓名｜手機／Email｜搜尋」兩列排版）；桌機版「備註」欄一度逐字換行（補上 `nowrap`）。
**還沒做**：實際對 Staging 資料庫測試（SQL 尚未套用，前述驗證全部是 mock API 回應跑介面邏輯，不是對著真實資料庫跑過一次完整流程）；手機實機截圖。

---

## 十一、Google 新帳號被擋時改成真正刪除（只動 Staging，已完成）

背景：`/auth/callback` 在 Google 新建帳號被擋（註冊關閉／Email 已存在／Email 在黑名單，共 3 處分支）時，原本都用 `service.auth.admin.deleteUser(user.id, true)`。Supabase Admin API 的 `deleteUser(id, shouldSoftDelete)` 第二個參數是 `shouldSoftDelete`，`true` 其實是軟刪除（把 email 打亂成亂碼、保留那一列），不是「確認刪除」——三處全部改成 `deleteUser(user.id)`（不帶第二個參數＝真正刪除）。

- 改動範圍只有這 3 處呼叫＋相鄰註解，判斷條件（`isNewUser && !hasEmailIdentity`，只抓「這次登入剛建立的新帳號」）完全沒動，不會擴大刪除範圍到既有會員。
- `src/lib/line/member-binding.ts` 原本就是正確的 `deleteUser(id)`（沒帶第二參數），這輪沒有動它。
- **驗證方式**：這個工具環境沒有真實 Google OAuth 瀏覽器操作能力，無法直接跑「Google 登入→被擋→檢查」的端到端流程；改用對 Staging Supabase 的 Admin API 直接驗證 `deleteUser(id)` 這個呼叫本身的真實語意——建立一個測試帳號 → `deleteUser(id)`（不帶第二參數）→ `getUserById(id)` 確認回傳「User not found」（列真的消失，不是殘留一筆亂碼 email）→ 用同一個 email 重新 `createUser()` 確認可以乾淨重新建立（沒有殘留衝突）→ 清掉測試帳號。四步都通過，確認這個工具環境裡 Staging 的這個呼叫是真正硬刪除。`npm run build`／`npx tsc --noEmit`／`npx eslint` 全部乾淨。
- **還沒做**：沒有用真實瀏覽器走過一次「Google 帳號→signup-disabled／email-exists／blacklisted 三種情況被擋→`auth.users` 裡確認沒有殘留→解除限制後同一個 Google 帳號可以重新註冊」的端到端流程，需要你實際用瀏覽器操作後確認。
- 既有會員用 Google 登入：判斷條件完全沒動（`isNewUser` 只有剛建立帳號的 60 秒內為真），不受影響。

---

## 十二、Verification 現況摘要

- `npm run build` / `npx tsc --noEmit` / `npx eslint`：本文件涵蓋的所有功能在各自完成當輪都確認過乾淨（新路由出現在 build 的路由清單裡、後台 inline `<script>` 都用 `node --check`/`new Function()` 驗證過語法）。
- 本環境沒有瀏覽器自動化工具/screenshot 工具；凡標註「視覺未驗證」的項目，都是靠讀程式碼/CSS/比對編譯後 class 字串驗證邏輯正確，沒有人眼看過實際渲染畫面——這是貫穿全部功能的**既有環境限制**，不是個別功能的疏漏。少數輪次臨時安裝過 `playwright-core`（驅動系統已裝的 Chrome）或 `jsdom`，用完都立刻解除安裝並確認 `package.json`/`package-lock.json` 沒被動到。
- 任何牽涉「資料有沒有洩漏」的驗證，必須對著 `npm run build && npm run start` 的 production build 測，不能只在 `npm run dev` 底下測——dev 模式的原始 HTTP 回應會夾帶額外的 fetch 除錯資訊，可能造成誤判（已踩過一次，詳見預購門禁那輪）。
- 大量功能因為 Staging 沒有綁定真實 LINE 官方帳號，只能用本機 HMAC 簽章模擬 webhook 測試，LINE App 裡的實際顯示效果從未驗證過。

---

## Fixed deployment rules

- `pinkkkuin-staging.vercel.app` 只屬於 `official-next`。
- `pinkkkuin-community-orders.vercel.app` 只屬於 `community-orders` 分支。
- 沒有使用者明確核准，絕對不部署 Production、不跑 Production migration。

## Backend submodule safety

- `.backend-product-publish` 是獨立的 repo。
- 在 detached HEAD 上工作，用 `git push origin HEAD:backend-staging` 推送。
- 不要 checkout 本機已經分岔的 `backend-staging` 分支。
