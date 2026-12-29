# 後台共用元件規範

本檔案記錄 `.backend-product-publish/lily-backend.html` 後台（`lily-backend.html`
單檔 vanilla JS，`<style>`/SVG sprite 都內嵌在同一個檔案裡）的共用 CSS
class、SVG 圖示庫、日期時間元件規格。後台新增頁面或功能時，一律先用這份
文件列出的共用元件，不要另外刻一份刪除鈕/編輯鈕/日期輸入框/狀態標籤/
表格樣式；缺的元件要先補進共用元件（這個檔案的 `<style>` 區塊）再使用，
不要在個別頁面各自定義一份。

這份規範的套用範圍：

- **圖示、文字顏色**：桌機版＋手機版都要套用。
- **日期時間元件**：桌機版＋手機版都要套用，第 9 輪改版後桌機/手機
  共用同一個彈出面板（不再有獨立的底部抽屜 DOM，見第 5 節）。
- **日本出貨選擇面板**：桌機版＋手機版都要套用（第 9 輪新增，見第 5 節）。
- **尺寸/按鈕/輸入框/下拉/表格/搜尋列/標籤**：預設只套用到桌機版；
  「預購系列與商品管理」這一頁第 9 輪改版起，手機版也全面套用（頂部
  按鈕、搜尋/篩選列、系列卡、商品卡），其餘頁面既有的手機版 media
  query 規則（`@media (max-width: 720px)` 裡的規則、底部導覽、既有
  卡片版型）維持原樣，還沒跟著這份規範改，之後要做類似的手機版改版
  可以直接照抄「預購系列與商品管理」這頁的做法（見第 8 節）。
- **下拉/面板不可超出視窗或螢幕（硬性規則）**：見第 9 節，全後台適用，
  不分桌機/手機。

## 1. CSS 變數（`:root`）

| 變數 | 用途 |
| --- | --- |
| `--primary` / `--primary-hover` / `--primary-soft` | 主色（沿用既有 `--primary-color`/`--primary-hover`，不是新色） |
| `--trash-bg` / `--trash-fg` | 刪除類圖示按鈕底色/前景色 |
| `--text` / `--muted` / `--text-th` / `--link` | 內文字/輔助字/表頭字/連結字顏色（文字顏色的實際色值來源，見下方「文字顏色」小節） |
| `--text-main` / `--text-link` / `--text-success` / `--text-warn` / `--text-danger` / `--text-disabled` | 文字顏色語意別名，分別 `var()` 參照 `--text`/`--link`/`--ok-fg`/`--warn-fg`/`--bad-fg`，`--text-disabled` 是次要文字色降 40% 透明度算出的 rgba（不是另一組色碼） |
| `--ok-fg` / `--ok-bg`、`--warn-fg` / `--warn-bg`、`--bad-fg` / `--bad-bg`、`--info-fg` / `--info-bg`、`--rv-fg` / `--rv-bg` | `.pill` 六種狀態色（成功/警告/異常/資訊/待核對/灰），`--text-success`/`--text-warn`/`--text-danger` 直接沿用這裡的 fg |
| `--h` | 控制項標準高度，`34px` |
| `--r` | 標準圓角，`10px` |

後台與登入頁固定使用淺色色票。`color-scheme: only light` 讓瀏覽器原生輸入框、下拉選單等控制項也沿用淺色。

### 文字顏色（殘留項目 B，全檔案已統一套用）

- **主文字**（頁面標題/區塊標題/卡片視窗標題/表格內容/一般內文）：
  `var(--text)`（= `var(--text-main)` = `#2b2330`）。標題跟內容同色，只靠字級/粗細分層，不要再讓標題用
  `--primary-color` 或其他顏色跟內容區分。
- **表格欄位標題**：`var(--text-th)`（`#6b6073`）。
- **次要文字**（說明文字、時間戳、placeholder、欄位旁小字、空狀態）：
  `var(--muted)`（= `var(--text-muted)` = `#7b6f82`）。
- **連結/可點文字**：`var(--text-link)`（= `var(--link)` = `#cf5d88`），
  套用共用 class `.text-link`（底線＋`font-weight:600`，hover 變
  `--primary-hover`）。
- **狀態文字**：成功 `var(--text-success)`、警告 `var(--text-warn)`、
  錯誤 `var(--text-danger)`——跟 `.pill` 狀態標籤同一組 `--ok-fg`/
  `--warn-fg`/`--bad-fg`，不是另外取值。
- **停用文字**：`var(--text-disabled)`（次要文字色的 60% alpha，不是
  固定色碼）；其他 disabled 元件大多原本就用 `opacity` 做視覺降階，不用
  跟著改成這個變數。
- **舊名稱**（`--text-dark`/`--text-light`/`--text-muted`，全檔案合計
  近 300 處引用）：維持這三個名稱可用，但改成 `var(--text)`/`var(--muted)`
  的別名，不是獨立色值——之後只要改 `--text`/`--muted` 本身，全站會
  一起變，不用逐一改名。
- 字級階層（桌機＋手機同一套顏色變數，字級以桌機為準，手機既有的
  `@media` 版面縮放規則不受影響）：頁面標題 `.page-title` 22px/700、
  區塊標題 16px/600、卡片/視窗標題 `.modal-header h3` 14px/600、內文
  13px、表格欄位標題（`th`/`table.std th`）12.5px/600、次要文字 12px。
  數字欄位用 `font-variant-numeric: tabular-nums`。

## 2. 共用 class 清單與用途

### 輸入框／下拉／寬度

- `.ctl`：標準輸入框/下拉，高度 `34px`（`--h`）、圓角 `10px`（`--r`）、
  focus 時粉色光暈；`<select class="ctl">` 會自動套用自畫下拉箭頭（data
  URI 背景圖），不用另外加圖示。
- 寬度四檔（只能用這四個，不要自己寫 `width:`）：`.w-s`（90px）、
  `.w-m`（150px）、`.w-l`（220px）、`.w-grow`（`flex:1`）。
- `.msel`：多選下拉（勾選式），視覺跟 `.ctl` 對齊（`34px` 高觸發鈕、
  `10px` 圓角、focus/開啟時粉色光暈），用在「一次可選多個標籤/分類」
  的篩選情境。結構：
  ```html
  <div class="msel w-m" id="...">
      <button type="button" class="ctl msel-toggle" onclick="..." aria-haspopup="listbox" aria-expanded="false">
          <span id="...">全部 IP／類別</span>
          <svg class="isvg"><use href="#i-chev"></use></svg>
      </button>
      <div class="msel-panel" role="listbox" aria-label="...">
          <!-- 由 JS 動態塞入 .msel-clear + .msel-group-title + .msel-option -->
      </div>
  </div>
  ```
  - 觸發鈕文字規則：未選任何項目顯示「全部 OOO」；剛好選一個顯示該項目
    名稱；選多個顯示「已選 N 個」。
  - 面板最上方固定放一顆 `.msel-clear`（清除按鈕），其下依群組
    （`.msel-group-title`）列出 `.msel-option`（checkbox + label）。
  - 點擊面板外部要自動收合：比照既有 `.menu2`（如 `closeStatusMenu2`/
    `closeStatusMenu2Outside`）的作法，開啟時掛
    `document.addEventListener('mousedown', closeXxxOutside, true)`，
    用 `!root.contains(event.target)` 判斷點擊位置，收合時移除監聽。
  - 跟現貨頁既有的 `.tag-select-menu`/`.tag-select-button`（40px 高、
    `border-radius: 0.625rem`）是兩個獨立元件，不要混用或互相改寫：
    `.tag-select-menu` 尺寸本來就跟 `.ctl` 不一致，是舊元件，保留給
    還沒遷移的頁面（現貨頁）；新頁面需要多選下拉一律用 `.msel`。
  - **觸發鈕不一定要是 `.ctl` 方框**（Part E 新增用法）：像「選取後用
    可移除標籤顯示在按鈕旁邊」這種情境，觸發鈕可以換成
    `<button class="pill clickable gray msel-toggle">`（省略 `.ctl`、
    不放 chevron），`.msel-panel`/`.msel-option` 的定位/樣式規則都還是
    生效（只靠 `.msel` 父層 `position:relative` 定位，不依賴觸發鈕本身
    是什麼元素）；選取結果改成渲染在按鈕旁邊的 `.tag`（可移除標籤，見
    下面「其他」小節），不用面板裡 checkbox 的勾選摘要文字。範例：
    預購商品編輯表單的「＋選擇IP/類別」（`preorderEditCategoryMselHtml`）。
- `.msel.msel-single`：單選版（第 10 輪新增），取代原生 `<select>`
  篩選下拉（例如「類型」「狀態」），選了就自動收起，不用再按一次確定。
  結構：原生 `<select>` 留在 DOM 裡但隱藏（`style="display:none"
  aria-hidden="true" tabindex="-1"`），純粹當「值的儲存位置＋change
  事件來源」，既有商業邏輯（讀 `.value`、監聽 `onchange`）完全不用改；
  視覺另外用一個 `.msel.msel-single` 包一顆 `.msel-toggle` 觸發鈕＋
  `.msel-panel`：
  ```html
  <select class="ctl w-m" id="xxx-filter" onchange="..." style="display:none" aria-hidden="true" tabindex="-1">
      <option value="">全部 OOO</option>
      <option value="a">A</option>
  </select>
  <div class="msel msel-single w-m" id="xxx-msel" data-select="xxx-filter">
      <button type="button" class="ctl msel-toggle" onclick="toggleSingleMsel('xxx-msel')" aria-haspopup="listbox" aria-expanded="false">
          <span id="xxx-msel-label">全部 OOO</span>
          <svg class="isvg"><use href="#i-chev"></use></svg>
      </button>
      <div class="msel-panel" id="xxx-msel-panel" role="listbox" aria-label="OOO"></div>
  </div>
  ```
  共用 JS：`renderSingleMsel(mselId)`（依 `data-select` 指到的
  `<select>` 選項渲染 `.msel-opt-single` 按鈕清單＋更新觸發鈕文字）、
  `toggleSingleMsel(mselId)`/`closeSingleMsel(mselId)`/
  `closeSingleMselOutside(event)`（開合＋點外部收合，比照既有 `.msel`
  的作法）、`pickSingleMselOption(mselId, value)`（設定 `<select>.value`
  →`dispatchEvent(new Event('change', {bubbles:true}))`→自動收合）。
  範例：「預購系列與商品管理」篩選列的「全部類型」「全部狀態」
  （`#preorder-type-msel`/`#preorder-status-msel`）。新頁面需要單選篩選
  下拉，一律用這組，不要再用原生 `<select>` 或自己另外刻一個。

### 按鈕

- `.btn`：標準按鈕，`34px` 高；`.btn-sm` 是 `28px` 高的縮小版。
- 顏色變體：`.btn-primary`／`.btn-secondary`／`.btn-soft`／`.btn-success`／
  `.btn-line`／`.btn-danger`。disabled 時透明度 0.45。
- `.ibtn`：32×32px icon-only 按鈕，搭配 `<svg class="isvg">`。顏色變體：
  - `.ibtn.edit`：淺粉底，編輯用。
  - `.ibtn.trash`：淺紅底，刪除/移除一列用。
  - `.ibtn.add`：成功色底，「新增一筆到這個群組/系列」這類局部新增用
    （跟 `.btn.btn-primary` 的「新增一整批/開一個新表單」不同語意，
    `.ibtn.add` 是列表裡某一列自己的小動作按鈕）。
  - `.ibtn.expand`：透明底，展開/收合用，`.open` 時 180° 旋轉（見
    「展開/收合」小節）。
  - `.ibtn.search-go`：34×34px，粉紅實色，搜尋送出用。
  - `.ibtn.clear`：34×34px，灰底，清除用。

  > 現況備註：「預購系列與商品管理」的搜尋列已經改成 `.ibtn.search-go`/
  > `.ibtn.clear`，其他大部分頁面還是用舊的 `.btn.btn-primary.btn-
  > search-icon` / `.btn.btn-secondary.btn-clear-icon`——這組舊 class
  > 的尺寸（34×34px）、圓角（`--r`）、顏色實際上已經跟新class等價
  > （`.btn`/`.btn-primary`/`.btn-secondary` 本身已經套用 `--h`/`--r`/
  > `--primary`），視覺上沒有不一致，純粹是還沒整併成一組。新寫搜尋列
  > **一律用 `.ibtn.search-go`/`.ibtn.clear`**，不要再用
  > `.btn-search-icon`/`.btn-clear-icon`；其他既有頁面要不要一次性
  > 改名整併，排進之後的批次。

- 電腦版「圖示＋文字」、手機版只留圖示（2026-12-26 預購匯款「催款文字」
  新增）：單一顆 `.btn`/`.btn-sm` 裡文字包一層 `<span>` 子元素，手機版
  `@media` 直接把那個 `<span>` 設 `display:none`，不用像第 8 節「同一顆
  按鈕，桌機/手機各自顯示其中一顆」那樣準備兩顆各自獨立的按鈕——這個
  做法只適合「手機版純粹少顯示文字、圖示本身語意不變」這種單純情境；
  如果桌機/手機要呼叫不同的互動（例如整寬長條 vs. 小圖示鈕），還是要
  用第 8 節那組兩顆按鈕的做法。範例：匯款頁「尚未匯款」卡片右上角的
  `.rmt-tpl-btn`（催款公版）。
- 統計卡片（`.stat`，本身是 `<button>`）右上角要疊一顆額外的小按鈕時
  （例如上面的「催款公版」），不能把新按鈕包進 `.stat` 裡面變成按鈕
  疊按鈕（瀏覽器不允許、互動也會衝突）——改成外層包一層
  `position:relative` 的容器，新按鈕跟 `.stat` 變成互不包含的兄弟節點，
  用絕對定位疊在右上角，點新按鈕不會連帶觸發 `.stat` 本身的 onclick。

### 標籤／狀態

- `.pill`：24px 高的狀態標籤，變體 `.ok`/`.warn`/`.bad`/`.info`/`.rv`/
  `.gray`；加 `.clickable` 表示可以點擊（例如預購系列列表的下單/貨運
  狀態，點了會跳出 `.menu2` 快速切換選單）。
- `.ck`：16px 自訂核取框（粉色勾勾）。
- `.sw`：38×22px 開關（圓形滑塊切換 `.on`/未加 class），用在「顯示中/
  隱藏中」這類二元狀態，不要再用文字 pill（「顯示中」/「隱藏中」）表示
  開關狀態。
- `.chip-f`：篩選用的選取晶片，`.on` 表示已選取。

### 搜尋／篩選列

- `.filter-row`：取代舊的 `.filter-bar`（白卡片、邊框、圓角、內距）——
  不包卡片，直接放在頁面底色上，一列排完，放不下才換行。固定順序：
  搜尋框（`.ctl.w-grow`，吃剩餘寬度）→ 下拉（`.ctl`+寬度檔）→
  `.ibtn.search-go` → `.ibtn.clear`。舊的 `.filter-bar` 還留著給沒遷移
  的頁面用，新頁面一律用 `.filter-row`，不要再用 `.filter-bar`。

### 表格

- `table.std` + 外層 `.std-wrap`：固定版面（`table-layout:fixed`）、
  文字置中、超出省略、hover 淡粉；跟既有的 `.mobile-card-table`（手機版
  摘要卡片機制）可以同時套在同一張 `<table>` 上，互不衝突（`.mobile-
  card-table` 的手機 media query規則都用 `!important`，優先權天然蓋過
  `table.std` 桌機規則，桌機寬度以上才是 `table.std` 生效）。
- 每張表格的 `<th>` 寬度建議同時用 `<colgroup><col style="width:...">`
  明確列一次（跟 `<th style="width:...">` 的值對齊），不要只靠
  `<th>` 自己的 inline width——`table-layout:fixed` 雖然兩種寫法都認，
  但 colgroup 比較不會被之後其他人改表頭時不小心漏改。
- **表頭文字不可被截斷省略（硬性規則）**：`table.std th/td` 預設都有
  `overflow:hidden; text-overflow:ellipsis`，但這只能套用在「資料內容」
  （`<td>`）上——`<th>` 標題文字永遠要完整顯示，不能被裁成「…」。欄寬
  不夠時，先檢查同一張表裡有沒有欄位本來內容就比較短/比較有餘裕（例如
  `.pill`/狀態欄、數字欄），優先縮窄那一欄把空間讓出來，而不是放著標題
  被裁切不管。

### 其他

- `.req`：必填欄位標籤後面的紅色星號（`<span class="req">*</span>`）。

- 必填欄位驗證（2026-12-24 預購補單新增）：提交按鈕永遠不 `disabled`，
  點了才檢查──沒填的欄位加 `.pwbd-field.err`（或同等的欄位包一層
  `.field` 容器＋`.err`）讓輸入框變紅框、底下跟著一行 `.field-err-text`
  寫「XXX為必填」（持續顯示到改對為止，不要動畫）；點擊當下再對整個
  表格／卡片群組套一次性的 `.field-shake`（抖動＋紅框，`setTimeout`
  約 450ms 後移除 class），讓老闆娘一眼看到「按了但哪裡沒填」。勾選類
  批次操作（例如「歸類勾選的商品」）如果完全沒勾，不要走這組驗證，
  改用 `showToast('請先勾選要歸類的商品', 'error')` 這種提示。範例：
  `.backend-product-publish/lily-backend.html` 的「客人補單」分頁、
  「＋幫客人補單」「綁定LINE」兩個視窗。之後新頁面缺必填驗證就沿用
  這組 class，不要另外做一套。
- 必填欄位驗證補充（2026-12-26 預購匯款「催款文字」新增）：`.field`
  本身現在也支援 `.field.err`（讓裡面的 `.ctl`/`textarea` 變紅框），不用
  再比照 `.pwbd-field` 另外加前綴 class——`.field`/`.pwbd-field` 兩種
  前綴都可以配 `.err` 讓輸入框變紅框、配 `.field-err-text` 顯示「XXX為
  必填」，挑哪一個純粹看該頁原本在用哪一種欄位容器。`textarea.ctl`
  也補了全站通用的樣式（高度跟著 `rows` 走、可垂直調整，不會被壓成
  一行），之前只有「商品名稱/說明」那一列單獨處理過。範例：催款公版
  視窗的公版文字欄位、預設天數欄位。
- `.chip-token`（2026-12-26 新增）：「點一下插入游標目前位置的文字
  代碼」小晶片，虛線框＋主色字，用在催款公版編輯視窗的
  `{LINE名字}`/`{天數}`/`{明細}` 代碼按鈕。跟 `.chip-f`（篩選用的選取
  晶片，`.on` 是切換態）、`.tag`（可移除標籤）是三個不同語意的元件，
  不要混用。

- `.tabs`/`.tab`：分頁籤。
- `.seg`：近期/長期這類二選一分段切換。
- `.field`：`<label class="lbl">`＋輸入框＋`.hint`（可選，`.hint.err`
  表示錯誤訊息）直向排列的欄位單位。
- `.stepper`：數量 +/- 步進器。
- `.tag`：可移除的小晶片。
- `.drop`：虛線拖放上傳區，`.drag-over` 表示拖曳中。
- `.thumb`/`.thumb-wrap`：72px 縮圖，`.thumb-wrap.main` 表示主圖（粉框+
  角標），`.thumb-wrap .x` 是縮圖右上角的刪除角標。
- `.img-picker`（第 9 輪新增）：72px 虛線框圖片選取器，中間放
  `i-plus`，點了選檔/也可拖放；一旦設定圖片，JS 把同一個元素的 class
  從 `.img-picker` 換成 `.thumb` 並塞進真正的 `<img>`（空/有圖是同一個
  元素切換 class，不是兩個元件疊在一起）。用在新增系列視窗（單筆、
  批量每一列）的主圖欄位，取代原本「縮圖 + 另外一顆上傳按鈕」的寫法。
- `.mc-cell-label`（第 9 輪新增）：手機卡片版面裡，一格裡「灰色小標
  在上、粗體數值在下」的小標籤（`<span class="mc-cell-label">初始
  價格</span><strong>¥500</strong>`）。桌機版預設 `display:none`（桌機
  已經有 `<th>` 表頭文字，不用再顯示一次），只在各頁面自己的手機
  media query裡改回 `display:block`。用在「預購系列與商品管理」的
  商品卡詳細格、批量新增預購商品的商品列。
- `.alert`/`.empty2`/`.spin2`/`.menu2`/`.stat`/`.card2`：提示條/空狀態/
  loading/下拉選單/統計數字/卡片，用途看字面。
- `.chev-toggle`：沒有包在 `.ibtn` 按鈕裡、單純 `cursor:pointer` 的展開/
  收合圖示（例如表格儲存格本身可點），`.open` 時旋轉 180°，CSS 規則跟
  `.ibtn.expand.open` 是分開但等價的兩條規則（因為適用的元素結構不同，
  一個是按鈕，一個可能是裸的 `<svg>`）。

## 3. SVG 圖示庫（`<body>` 開頭的隱藏 sprite）

用法：`<svg class="isvg"><use href="#i-xxx"></use></svg>`（`.isvg` 統一
16px，`stroke="currentColor"`，顏色跟文字顏色一致，由外層容器的
`color` 決定）。icon-only 按鈕一定要加 `title`/`aria-label`。

| id | 用途 |
| --- | --- |
| `i-edit` | 編輯 |
| `i-trash` | 刪除/移除一列 |
| `i-chev` | 展開/收合（向下箭頭，展開時轉 180°） |
| `i-chev-r` | 導覽用右箭頭（「還有更多，點我進去」，不是展開/收合） |
| `i-back` | 返回 |
| `i-search` | 搜尋 |
| `i-eraser` | 清除（篩選條件） |
| `i-x` | 關閉（modal/面板/抽屜） |
| `i-copy` | 複製 |
| `i-plus` | 新增 |
| `i-save` | 儲存 |
| `i-refresh` | 重新整理 |
| `i-upload` | 上傳 |
| `i-download` | 下載 |
| `i-excel` | 匯入/匯出 Excel |
| `i-eye` / `i-eye-off` | 預覽/隱藏內容（不是顯示中/隱藏中開關，那個用 `.sw`） |
| `i-link` / `i-unlink` | 綁定/解除綁定 |
| `i-ban` | 封鎖/黑名單 |
| `i-check` | 確認/完成 |
| `i-image` | 圖片佔位 |
| `i-camera` | 拍照/上傳照片 |
| `i-truck` | 出貨/物流 |
| `i-invoice` | 發票/單據 |
| `i-bell` | 通知 |
| `i-chat` | 訊息/聊天 |
| `i-calendar` | 日期 |
| `i-zoom` | 放大檢視 |
| `i-more` | 更多（填色圓點，`fill="currentColor" stroke="none"`） |
| `i-drag` | 拖曳排序把手（填色圓點） |
| `i-info` | 一般提示 |
| `i-warn` | 警告 |
| `i-sort` | 排序 |
| `i-user` | 使用者/會員 |
| `i-layers` | 批次/批量操作（跟單筆的 `i-plus` 區分，語意是「一次處理一疊」） |
| `i-gear` | 設定（文案設定、進階設定這類非資料列表的頁面層級設定按鈕） |
| `i-bank` | 銀行／收款帳號設定 |
| `i-crown` | 後台外框品牌列皇冠圖示／歡迎畫面大圖示（後台新外框，第 11 節） |
| `i-chart` | 數據總覽（側邊選單固定項目＋手機底部導覽「首頁」＋手機全部功能面板） |
| `i-receipt` | 叫貨管理（大模塊圖示） |
| `i-box` | 商品管理（大模塊圖示）／手機底部導覽「商品」 |
| `i-users` | 顧客管理（大模塊圖示） |
| `i-cart` | 訂單管理（大模塊圖示）／手機底部導覽「訂單」 |
| `i-list` | 手機底部導覽「更多」（開啟全部功能面板） |
| `i-live` | 社群連線訂單／連線場次／擺攤連線管理（大模塊圖示）／手機底部導覽「連線」 |
| `i-hand` | 面交管理 |
| `i-tag` | 商品標籤管理 |
| `i-star` | 許願清單 |
| `i-store` | 擺攤時程 |
| `i-plane` | 叫貨處管理／採購相關頁 |
| `i-book` | 帳表管理（大模塊圖示） |
| `i-ship` | 集運帳表 |
| `i-palette` | 網站設定／品牌管理（大模塊圖示） |
| `i-toggle` | 網站功能開關 |
| `i-home` | 手機底部導覽「首頁」備用圖示（與 `i-chart` 語意相近時依實際頁面擇一，不重複加） |
| `i-menu` | 外框左上收合側欄按鈕（☰，第 11 輪修正新增） |
| `i-key` | 修改密碼（電腦版上方列按鈕／手機版圖示鈕，第 11 輪修正新增） |
| `i-logout` | 登出（電腦版上方列按鈕／手機版圖示鈕，第 11 輪修正新增） |

以上 18 顆（加上第 11 輪修正另外新增的 `i-menu`／`i-key`／`i-logout`
共 21 顆）是後台新外框（第 11 節，照模板
`8VwJc75b3EeRzDHAvWe7ym`／`G9x6pNKRpUie1U9kHmkBGi`）新增，僅用於側邊
選單大模塊圖示、手機底部導覽、手機全部功能面板、歡迎畫面、上方列
收合／修改密碼／登出按鈕；「回到主選單」按鈕直接沿用既有的
`i-back`（修正輪改成模板的彎箭頭 ↶ undo 樣式），沒有另外新增一顆；
`i-sort` 也在修正輪把圖形換成模板的排序圖示（直線＋上下箭頭＋三條
橫槓），語意不變，沿用既有 symbol id。

新增圖示前先確認這 56 個裡面沒有語意相符的，不要為了單一頁面另外加
一顆長得差不多的圖示進 sprite。沒有語意相符、又不是高頻共用的情況
（例如 loading 中的轉圈圈），可以借用既有圖形加一個 CSS 動畫達成，
不用為了「轉圈圈」特地畫一顆新 symbol——見 `.isvg-spin`（`i-refresh`
加 0.8s 線性無限旋轉），用在批量新增系列/批量新增商品的圖片上傳中
縮圖。

## 4. 展開/收合規則

- 統一用**單一下箭頭圖示**（`i-chev`）+ 旋轉，**不要**切換成不同形狀的
  箭頭（例如 chevron-right ↔ chevron-down 這種換圖示的寫法）。
- 收合＝預設方向（朝下）；展開＝`.open` class，CSS 轉 180°（朝上）。
- 包在 `.ibtn` 按鈕裡的用 `.ibtn.expand`，裸圖示（例如整個表格儲存格
  `cursor:pointer`）用 `.chev-toggle`。
- 「點了會跳到別的頁面/分頁」的導覽型右箭頭跟這個規則是分開的，固定用
  `i-chev-r`，不旋轉。
- 連帶要注意：如果某個地方原本是用 JS `classList.toggle`/`.replace` 在
  兩個 Font Awesome icon class 之間切換，改成這套 `.open` 機制時，**要
  一併檢查這個圖示有沒有被其他「強制展開」的輔助函式單獨操作過**（例如
  批量新增/編輯/刪除後自動展開剛剛那筆的邏輯）——這類輔助函式如果沒有
  跟著改成切換 `.open`，圖示會不旋轉，或者因為找不到舊的 `<i>` 標籤而
  丟 JS 例外。這是這輪改版實際踩到、也在同一輪修正掉的情況。

## 5. 日期時間元件

**第 9 輪整個重做**：拿掉底部抽屜（`.dt-drawer`/`.dt-drawer-mask`，
連同整段 CSS/DOM 都移除了，不是只是隱藏），桌機/手機共用同一個彈出
面板 `#dt-pop-global`，差異只靠 CSS media query 調整面板本身的定位/
寬度（手機版整行內嵌展開在欄位下方，桌機版維持彈出式），不再有兩套
不同的 DOM 結構。

### 用法

- 單一輸入框（不是分開的日期/時間兩個欄位），呼叫
  `initDatetimeField(inputEl, opts)` 掛上去（`input` 外層會自動包一層
  `.dt-wrap`，加上 `.ctl.dt-input` class）。
- 輸入格式 `2026/12/20 23:59`，打字時自動補斜線/冒號（`maskDT`）。
- 日期必須是實際存在的日期（會驗證月份天數），時 0–23、分 0–59，不符合
  blur 時顯示 `.hint.err`：「格式要是 2026/12/20 23:59，日期要存在、時
  0–23、分 0–59。」
- 只填日期沒填時間不能儲存（必須整組都有效才能送出）。
- **打開時**：欄位本來有值就停在該值對應的日期；欄位是空的（或剛按過
  「清除」）就預設選今天、月曆停在本月——不再是空白月曆要使用者自己
  翻找。
- 「清除」會把日期跟時間一起清空。
- 送出格式（`toTaipeiTimestamptz()`）、純日期模式（`{ mode: 'date' }`）
  都沒有變。

### 月曆頭：點年月跳月份選單

月曆標題列中間原本是純文字「2026年12月」，第 9 輪改成可點的按鈕
（`<button class="cal-head-ym">2026年12月 ▾</button>`，呼叫
`dtToggleMonthPopup()`），點了在同一個面板裡切換成「年份←→切換 + 12
個月份按鈕（4×3 grid，共用下面日本出貨面板的 `.jaship-month-grid`
樣式，不是另刻一份）」的選月畫面，點月份直接跳過去、面板切回月曆。
**拿掉的東西**：原本左側固定一排快捷鈕（今天/明天/一週後/兩週後/
本月底，`DT_QUICK_OPTIONS`/`dtQuickButtonsHtml()`/`applyDtQuick()`）
整組移除，不是隱藏。

### 時間：快捷時間 chips

時/分兩欄可捲動清單還在（預設 23:59），下面新增一排快捷時間 chips
（`DT_QUICK_TIMES`：23:59、21:00、8:00、9:00，目前選中的那顆
`.on` 高亮），點了直接套用時間、不用自己捲時/分清單。中間另外有一顆
「現在」按鈕（`applyDtNow()`，取目前時間捨去到分鐘）。底部固定
「清除」「確定」（原本「完成」字樣改成「確定」）。

### 面板定位

全站只有一份面板 DOM（`#dt-pop-global`，第一次用到才動態建立並搬動
到觸發它的 `.dt-wrap` 底下），不是每個輸入框各自一份——這樣同一頁
有好幾個收單時間欄位（例如批量新增系列每一列）才不會疊出一堆閒置
面板節點。

- **桌機**：`position:absolute` 彈出在欄位正下方，`max-width:
  calc(100vw - 2rem)` 避免超出螢幕（見第 9 節）。
- **手機**（`max-width: 768px`）：`position:static`，整行內嵌展開在
  欄位正下方、把下面的內容往下推，不是浮出去蓋住別的東西，也不是底部
  抽屜。月曆佔滿寬度；時/分兩欄各佔一半寬，160px 高；輸入框字體至少
  16px（避免 iOS 自動放大畫面）。
- 不論桌機/手機，都不能被 `.modal-overlay`（z-index 1000）蓋住，也
  不能超出視窗或螢幕——這是第 9 輪修的 bug（舊版手機抽屜 z-index 71
  被 modal 蓋住，完全看不到）。

### 日本出貨選擇面板

**第 9 輪整個重做**：拿掉原本的「年 select + 月 select + `.chip3`
上中下旬」，改成跟收單時間元件同一套「可點欄位 + 整行內嵌展開面板」
手感，共用 class 前綴 `.jaship`：

```html
<div class="jaship">
    <input type="hidden" class="jaship-year" value="">
    <input type="hidden" class="jaship-month" value="">
    <input type="hidden" class="jaship-period" value="">
    <div class="jaship-field" onclick="toggleJashipPanel(this)">未定（點選）</div>
    <div class="jaship-panel" hidden></div>
</div>
```

- 欄位本身是一個可點的框，沒選過顯示「未定（點選）」，選過顯示
  「2027年3月上旬」/「2027年3月」（整個月時不帶旬）。
- 點了在欄位下方整行展開面板：`<` 年 `>` 年份切換、12 個月份按鈕
  （`.jaship-month-grid`，4×3，跟日期元件的選月畫面共用同一份樣式）、
  選完月份才出現「整個月／上旬／中旬／下旬」四顆按鈕、「清除」。
- 選完旬自動收起面板；資料存的格式（年/月/period 三個值）完全沒變。
- 同一頁同時有日期面板跟日本出貨面板時，兩種面板互相排斥——打開
  其中一個會自動關掉另一個已經打開的（`openDatetimeField`/
  `toggleJashipPanel` 互相呼叫對方的關閉函式），不會同時有兩個面板
  攤開在畫面上搶視線。
- 套用範圍：「預購系列與商品管理」單筆系列模態窗、批量新增系列的
  每一列、批量新增系列「套用到全部」工具列、桌機版同一組欄位——這四
  處都是同一份 markup（只是 id/class 定位方式不同：單筆模態窗用 id，
  批量列用 class），底層 JS（`toggleJashipPanel`/`renderJashipPanel`/
  `jashipPickMonth`/`jashipPickPeriod`/`jashipClear`/`jashipNavYear`/
  `refreshJashipFieldDisplay`/`closeAllJashipPanels`）一律用
  `closest('.jaship')` 抓外層容器，不假設是 id 還是 class 定位。

## 6. 模板連結

- 共用元件規範（CSS class/圖示/日期時間）：這份規範本身就是依照使用者
  提供的「模板一（共用元件規格）」「模板二（日期時間元件規格）」「模板
  三（現況盤點）」三份口述規格整理，原始模板沒有另外存成檔案/連結，
  規格內容已經寫進這份文件跟 `lily-backend.html` 的 `<style>` 區塊註解
  裡。
- 日期時間範例：見 `lily-backend.html` 裡 `initDatetimeField()` 跟
  `dtContentHtml()` 的程式碼與行內註解，裡面有完整的桌機/手機版行為
  說明。`initDatetimeField(inputEl, { mode: 'date' })` 支援純日期模式
  （不顯示時分欄、`parseD`/`formatD`，給「預計到貨日期」這種只有日期
  的欄位用），不帶 `mode` 就是預設的完整日期時間模式。
  **現況（後台統一元件改版補做批次一已套用）**：「預購系列與商品管理」
  的收單時間（單筆模態窗、批量新增每一列、批量新增套用到全部列）、
  編輯商品表單的預計到貨日期，都已經換成這個共用元件，
  不是原生 `<input type="date">`/`type="datetime-local">`。存進
  Supabase／API 送出的格式沒有變（`toTaipeiTimestamptz()` 現在同時
  接受舊的 `YYYY-MM-DDTHH:mm` 跟新的 `YYYY/MM/DD HH:mm`，預計到貨日期
  在送出前會轉成原本的 `YYYY-MM-DD`）。其他頁面（現貨商品管理、訂單
  管理等等）的日期/時間欄位還沒套用，留給後面的批次。

## 7. 可展開列表＋子項目（Part B：預購系列與商品管理頁改版新增）

「系列列表，點展開看底下商品」這種父層列表＋子層明細的頁面，之後要做
類似的（例如某個分類底下掛著一串項目）可以直接照抄這一套，不用重新想
一次版面。

### 子表格樣式：不要「卡片疊卡片」

展開區塊裡的子表格**不要**用 `.table-wrapper`（白底、圓角邊框那套卡片
樣式）——父層列表本身已經是一張卡片，子表格再包一層卡片會變成「卡片
裡面還有卡片」。改用專屬的包裹 class（本頁是
`.preorder-series-product-wrapper`，之後類似頁面可以沿用同一個模式另
取名字）：

- 背景用既有的 `--gray-bg`（介於 `--bg-color` 跟 `--surface-color` 之間
  的既有色階，不要另外調一個新顏色）。
- 左邊一條 `border-left: 2px solid var(--primary)`，當作「這是從上面
  那一列展開出來的」唯一視覺提示，不要再加其他邊框/圓角/陰影。
- 列與列之間只靠 `border-bottom: 1px solid var(--border-color)` 分隔
  （最後一列不要），不要每一列各自是一張卡片。
- 子表格本身仍然用 `table.std`（置中、省略號、固定欄寬那套規則不變），
  只是外層包裹容器換掉。

### 雙層開關：同一個 `.sw`，兩種含意

父層（系列）跟子層（商品）各自有自己的「上架」開關，都是同一個共用
`.sw` 元件，但含意不同、各自獨立：

- 父層開關關掉：底下**所有**子項目即使自己是上架狀態，客人也看不到
  （父層狀態優先、會蓋過子層）。
- 子層開關：只控制這一個項目自己，不影響同一層的其他項目，也不會
  反過來打開父層。
- 兩顆開關各自呼叫各自的 API/狀態更新函式，不要共用同一個 toast 文案
  ——父層關閉的後果比子層嚴重（影響一整群），文案要講清楚「看不到整個
  系列」而不是只講「狀態已更新」這種通用文字。本頁範例：
  `seriesActiveSwitchHtml()`/`toggleSeriesActive()`（父層，系列）vs.
  `productStatusSelectHtml()`/`setProductActive()`（子層，商品，這支是
  既有函式，父層新增的開關沒有共用它）。

### 展開區自己的批次工具列（不要全頁共用）

如果子層支援勾選＋批次操作（批量上架/下架/編輯/刪除等），工具列要放進
**每一個父層項目自己的展開區塊裡**，不要放在頁面最上面、對整頁所有子
項目共用一份——共用一份會讓使用者在 A 展開區勾了幾筆、又跑去 B 展開區
多勾幾筆，結果按下批次按鈕時誤觸到跨群組的項目。版面固定由左到右：

1. 左：「已選 N 件」即時計數（只算這個父層底下的，不含其他展開區）。
2. 中：批次操作按鈕群組，沒有勾選東西時全部 disabled。上架/下架類的
   操作**只用文字按鈕**（例如「批量上架」/「批量下架」），不要用
   眼睛/眼睛劃掉（`i-eye`/`i-eye-off`）這類圖示表示上/下架——那組圖示
   在這份規範裡保留給「預覽/隱藏內容」的語意，跟「上架狀態」是兩回事，
   容易讓人誤會成內容預覽功能。
3. 中：如果父層本身是關閉狀態，額外顯示一個 `.pill.warn` 警示，提醒
   「這裡勾的東西即使自己上架，客人也看不到」（呼應上面雙層開關的
   父層優先規則）。
4. 右（`margin-left: auto` 靠右對齊）：排序/新增這類跟批次勾選無關的
   單次性操作按鈕。

實作上，勾選狀態如果仍然儲存在單一全域的 Set／陣列（本頁是
`pickedPreorderProducts`，各展開區各自勾選互不清空，只是共用同一個
Set），批次函式又是跟別的頁面共用、不能改參數簽章時，可以用一個模組
層級變數暫存「這次批次要套用到哪個父層」，批次函式呼叫前設定、呼叫
後清掉——前提是那支批次函式是 `async function` 且讀取勾選 id 的那行
在它的第一個 `await` 之前（JS `async function` 語意：同步段落會先整段
跑完才真正讓出執行權），這樣呼叫完就能立刻清掉這個變數，不用等它
`resolve`。本頁範例：`preorderBatchScopeSeriesId` + `runPreorderSeriesBatch()`
包住共用的 `batchSetProductActive`/`batchEditProducts`/
`batchDeleteProducts`，完全沒有改到這三支函式本身的參數，`stock` 頁
那條路徑讀的是即時 DOM 勾選、跟這個變數無關，不受影響。

## 8. 手機版卡片改版（第 9 輪：預購系列與商品管理）

這頁手機版的「父層系列卡／子層商品卡」改版做法，之後其他頁面要補手機
版可以直接照抄，不用重新設計一套。核心機制還是既有的
`.mobile-card-table`/`data-mc`（見下面小節），這裡記錄的是「一張表格
同時要給桌機固定欄位、又要給手機排成卡片＋多欄detail」這種情境下，
怎麼在不改桌機 `<td>` 數量（避免表頭/內容欄位對不齊）的前提下做到。

### 同一顆按鈕，桌機/手機各自顯示其中一顆

父層卡片需要「展開看底下子項目」的入口，桌機版用小圖示按鈕（貼在縮圖
旁邊）、手機版想要整寬一條文字長條（「商品 N 項／展開」），兩種視覺
但要操作同一個狀態、同一個 DOM 目標：

- 共用同一個 toggle 函式（本頁 `togglePreorderSeriesProducts`），兩顆
  按鈕都指向同一個 `aria-controls`。
- 文字版按鈕額外放一個 `.xxx-toggle-label` 子元素，toggle 函式裡多做
  一步 `label.textContent = open ? '收合' : '展開'`（圖示版本單純靠
  CSS `.open` 轉向就好，不用額外處理文字）。
- CSS 用 `display:none` 讓兩顆按鈕在桌機/手機互斥顯示，同一時間畫面上
  只看得到其中一顆，不會兩顆都在、也不會兩顆狀態不同步（因為同一時間
  只有一顆是「活的」，等螢幕寬度跨過 breakpoint、下次重新渲染，兩顆的
  `open` 狀態都會從同一份資料重新算出來）。

### 需要「detail 分好幾欄＋欄間分隔線」時：加寬欄位數，不要合併 `<td>`

手機版常常想要「這幾個欄位排成同一行 N 格、格子間畫直線分隔」（例如
系列詳細的類型/收單/日本出貨一欄＋下單/貨運/商品數一欄＋編輯刪除
一欄；商品詳細的初始價格/定價/限購/編輯刪除一行四格）。**不能**把這
幾個 `<td data-mc="detail">` 合併成一個 `<td>`——桌機版這幾個值仍然是
各自獨立對應各自 `<th>` 的欄位，合併會讓桌機表格欄位數跟表頭對不上、
後面的欄位全部往左位移。

正確做法：維持原本的 `<td>` 數量不變，只在該頁專屬的手機 media query
裡把 `.mobile-card-table` 的 `grid-template-columns`/`grid-template-
areas` 加寬成更多欄（夠用就好，桌機版的欄位寬度不受影響，這個改動
只在 `max-width` media query 裡生效），讓 CSS Grid 的隱性列自動排版
（`grid-auto-flow`）把目標的那幾個 `<td data-mc="detail">` 用
`nth-child()` 配 `grid-column` 各自丟進對應的欄位，自然排成同一行、
不用的欄位讓它空著。要畫分隔線的欄位加 `border-left`。範例：
`#preorder-series-tbody > tr.mobile-card-row`（系列詳細三欄）、
`.preorder-series-product-wrapper .product-table > tbody > tr.mobile-
card-row`（商品詳細一行四格）。

### 子層展開區要「同一張卡片的延伸」，不要「卡片外面貼一塊」

第 7 節的舊做法（左邊一條 `border-left: 2px solid var(--primary)`
粉線）在手機版卡片化之後視覺上會變成「卡片旁邊另外貼了一塊東西」，
不夠像同一張卡片。第 9 輪手機版改成用 `:has()` 選擇器讓主卡展開時
拿掉下緣圓角/框線、子層展開區塊補上同樣的左右框線＋下緣圓角銜接：

```css
tr.mobile-card-row:has(+ tr.xxx-products:not([hidden])) {
    margin-bottom: 0; border-bottom-left-radius: 0; border-bottom-right-radius: 0; border-bottom: none;
}
tr.xxx-products:not([hidden]) > td {
    border: 1px solid var(--border-color); border-top: 1px dashed var(--border-color);
    border-radius: 0 0 0.85rem 0.85rem; background: var(--gray-bg);
}
```

背景一樣用 `--gray-bg`，桌機版（第 7 節的粉線做法）不受影響，這只是
手機版 media query 裡的額外規則。

## 9. 下拉/面板不可超出視窗或螢幕（全後台硬性規則，第 9 輪新增）

任何下拉選單、彈出面板，不論桌機還是手機，都不能超出 `.modal-
overlay` 或螢幕可視範圍。檢查/修正方式分兩種，依元件使用範圍選：

- **這個元件只有少數幾個地方在用、可以放心重寫**：改成「手機版整行
  內嵌展開在觸發欄位下方，把下面內容往下推」，不要用 `position:
  absolute`/`fixed` 浮出去（浮出去的面板在小螢幕上很容易超出視窗）。
  本輪的 `.dt-pop`（日期時間）、`.jaship-panel`（日本出貨）都是這種
  做法；`.msel-panel` 也補了 `@media (max-width:768px) { .msel-panel {
  position:static; width:100%; ... } }`，手機版一樣改成內嵌展開。
  - **例外：篩選列（搜尋列上方）的 `.msel`** 不適用「往下推」——篩選列
    在表格/卡片列表正上方，面板往下推會把整個清單擠下去，使用體感很
    差。第 10 輪把篩選列三個 `.msel`（`#preorder-tag-msel`/
    `#preorder-type-msel`/`#preorder-status-msel`）改成「浮在清單上方
    （`position:absolute`），但夾在螢幕範圍內，不會把表格往下推」：
    `top:calc(100% + 0.25rem)`、`max-width:calc(100vw - 32px)`，預設
    `left:0` 往右展開，最右邊那一欄（`#preorder-status-msel`）改
    `left:auto; right:0` 往左收，避免貼著螢幕右緣被裁切。視窗內表單
    欄位（日曆、日本出貨、批量列 IP）維持上面的內嵌展開規則不變，只有
    「篩選列」這個情境改用浮動＋夾擠。新頁面的篩選列 `.msel` 一律比照
    這個做法，不要做成往下推。
- **這個元件被很多不相關頁面共用、牽動範圍太大不敢整個重寫**：改成
  「算出彈出位置後，夾擠（clamp）在視窗範圍內」，不改變架構。本輪的
  `openStatusMenu2()`（`.menu2`，訂單/出貨狀態快速切換選單，全後台一堆
  地方在用）就是這種做法——算出 `left`/`top` 之後，用
  `Math.min`/`Math.max` 把它限制在 `window.scrollX/scrollY` 到
  `window.innerWidth/innerHeight` 扣掉選單自身寬高的範圍內，不讓它跑出
  螢幕，但選單本身還是 `position:fixed` 的彈出式，沒有改成內嵌展開。

新增任何下拉/面板元件前，先想清楚它的套用範圍落在上面哪一種，再決定
要整行內嵌展開還是做視窗內夾擠定位，不要兩種都不做。

## 10. 新風格共用樣式（`lsv-` 前綴，社群連線訂單／匯款紀錄合併頁第一個採用）

白底細框工具列／篩選白卡／表頭淡粉底／金額小晶片／卡片選中粉框這套
視覺，是社群連線訂單／匯款紀錄合併頁（2026-12-28）第一次做出來的，
寫在 `lily-backend.html` 共用 `<style>`（不是頁面專屬），之後其他頁
要套用同一套風格就直接用這組 class，不要另外抄一份。顏色變數（
`--lsv-bd`／`--lsv-bd-strong`／`--lsv-soft`／`--lsv-th`／`--lsv-shadow`）
跟底下的 class 都定義在同一處。

- `.lsv-toolbar`：頁首工具列容器，裡面的 `.btn.btn-secondary` 改成白底
  細框、圖示主色、hover 淡粉底。
- `.lsv-filterbar` + `.lsv-filter-row`：篩選列收進白卡（細框
  `--lsv-bd`、圓角 14、淡陰影 `--lsv-shadow`），橫向排列用 flex；
  `.lsv-spacer` 是中間的彈性空白，把搜尋框／按鈕推到最右邊。
- `.lsv-tabs`：分頁用的灰底膠囊切換（跟 `.seg` 類似但是共用新風格的
  膠囊配色），`.on` 是目前選中的分頁；按鈕尺寸固定 `height:28px`、
  `padding:0 14px`（照模板 `.seg button`，不要改大）。
- `.lsv-cards` + `.lsv-card`（`.on` 選中態）：統計卡片列，細框＋陰影，
  選中時粉框＋淡粉底。
- `.lsv-table-wrap` + `.lsv-table`：表格外框細框＋陰影，表頭淡粉底
  `#fbeef3`、表頭字色 `var(--lsv-th)`。商品／客人這兩欄標題維持置中
  （跟其他欄一樣），資料格用 `.l` 左靠；不要在 `<th>` 上加 `.l`。
- `.lsv-bulkbar`：表格上方的整批操作列（勾選的改已購買／缺貨＋已選
  N 件），沒有勾選東西時兩顆按鈕要 `disabled` 並降透明度，不是一直
  可以按。
- 按客人分組（照模板 custHead／orderRow 的結構，兩分頁共用同一張表、
  同一份表頭，不是另外各自包卡片/各自開一張小表）：在 `.lsv-table`
  的 `tbody` 裡插入一列 `tr.gh`（`colspan` 等於總欄數），點整列
  展開/收合該客人的訂單列（直接不渲染那些列，不是用 max-height 做
  開合動畫）；預設展開，使用者點掉才收合。
  - `.lsv-table tr.gh td`：白底＋下方 1px 虛線（`border-bottom:1px
    dashed var(--lsv-bd)`），hover 才變淡粉 `var(--lsv-soft)`——模板
    檔案前半段看起來像粉底，但檔案後段「新風格」override 區塊
    （`.ot tr.gh td{background:#fff;border-bottom:1px dashed...}`）
    蓋掉一次，瀏覽器實際渲染／`getComputedStyle` 核對過是這版，不要
    照前半段看起來的樣子做（階段二第一輪就做錯過一次）。
  - `.lsv-gh-row` / `.lsv-gh-name` / `.lsv-gh-meta` / `.lsv-gh-amts`：
    分組列內的排版（名稱＋件數＋一排金額）。
  - `.lsv-amt`（+ `.pri`/`.ok`/`.rv`/`.warn`/`.owed`）：分組列裡的
    金額，是淺粉圓角晶片（`border-radius:999px`、細框 `--lsv-bd`、
    底色 `--lsv-soft`、`padding:2px 10px`），文字依語意上色——同樣是
    模板「新風格」override（`.ot tr.gh td .meta[style]>span{...}`）
    把原本看起來像純文字的 `amt()` 輸出轉成晶片外觀，不是純文字，
    不要只看模板前半段 CSS 就以為是純文字（階段二第一輪也做錯過，
    跟上面白底虛線是同一次 override 區塊一起蓋的）。跟一般 `.pill`
    狀態標籤是兩回事，不要混用／共用 class。
- 圖示／按鈕／核取框／標籤本身一律還是用既有共用元件（`.ibtn`、
  `.ibtn.expand`+`i-chev`、`.ibtn.edit`、`.ibtn.ok`/`.bad`（`.sel`）、
  `.ibtn.search-go`、`.ibtn.clear`、`.ck`、`.pill`(`.ok`/`.warn`/`.bad`/
  `.info`/`.rv`/`.gray`)、`.ctl`/`.btn`），`lsv-` 這組只負責外層容器的
  新風格排版/配色，不重複定義這些元件本身。

### 10.1 匯款分頁（階段三，2026-12-28 退回重做）：照模板真實結構，status 狀態機

第一版曾經把獨立版「匯款紀錄」頁既有的「每人一張卡＋`reviewed_at`
布林已核對/未核對」渲染函式整組搬進新分頁殼，理由是「模板的 per-
session 樹狀結構／退回流程是簡化過的假資料 mockup」。這個版本被
老闆娘退回重做：不接受沿用舊頁簡化版，要求照模板 `remit-overview.html`
的真實結構（客人／場次／明細三層樹狀、「第N次匯款」合併儲存格、
`status` 狀態機、退回填原因、鉛筆改金額、5 張可點擊統計卡）實作，
schema／RPC 比照同一天做的「預購匯款」核對狀態機。下面是退回重做
之後的實際結構：

- Schema（`supabase/migrations/202612280002_community_livestream_remittances_review_workflow.sql`）：
  `community_livestream_remittances` 新增 `status`
  （`pending`/`approved`/`rejected`，取代純 `reviewed_at` 布林）、
  `rejected_reason`、`original_amount`、`amount_edit_note`、
  `amount_edited_at`；新 RPC `review_livestream_remittance(id, action,
  reason?)`（approve 時才把 `paid_amount` 加回訂單，reject 時解除
  `remittance_id` 讓客人可以重新申報）、`update_livestream_remittance_amount
  (id, amount, note?)`（只能改 `pending` 的申報金額）；
  `submit_livestream_remittance` 改成只在送出當下設定
  `remittance_id`，不再立刻套用 `paid_amount`（搬到核對通過時才算），
  同一批訂單已經有一筆 `pending` 的申報時會擋下來
  （`pending_review` 例外）。
- GET `/api/backend/community/livestream-remittances` 回傳形狀改成
  `customers[].sessions[]`（每個 session 就是模板 `cs(c,s)` 的真實
  版：`subtotal`/`dedAmount`/`payable`/`paidAmount`/`pendingAmount`/
  `owedAmount`/`refundAmount`/`state`/`remittances[]`/
  `unassignedOrders[]`），外加一個 `totals` 物件給 5 張統計卡／最下面
  合計列用。`$20` 賣貨便預留目前是顯示用的固定估算（`RESERVE_DEDUCTION`），
  精確扣款正確性留到階段五的扣款 RPC 一起做，但狀態機／樹狀結構／
  退回流程現在就是真的，不是等階段五才補。
- 前端（`lily-backend.html`）：
  - 統計卡／核對卡片／改金額表單直接沿用同一天「預購匯款」核對
    狀態機已經建好的共用元件 `.rmt-cards`/`.stat`、`.field`/
    `.field-err-text`/`.field-shake`（必填驗證：按鈕不鎖，按儲存才
    檢查，不合法就晃動＋紅框＋小紅字）——這些 class 是全站共用、不是
    預購頁專屬，不要另外刻一份。
  - 客人／場次／明細樹狀表沿用階段一二已經建立的 `.lsv-table`/
    `tr.gh` 分組列（見上面 10.「按客人分組」那一段），明細表（第N次
    匯款 rowspan 合併儲存格）也是同一張 `.lsv-table`，不是另一套
    表格樣式。
  - 兩層／三層只看 `communityRemittancesFilters.sessionId` 是否為
    特定場次，不是看這位客人實際有幾場：選到特定場次時客人直接展開
    成那一格的明細（兩層），選「全部場次」時客人展開成每場次一列、
    各自再展開明細（三層）。
  - 核心函式：`clmLoadRemitData`／`clmRenderRemitBody`／
    `clmRemitDetailTableHtml`（主樹）、`clmRenderRemitReviewModalBody`
    （「匯款核對」小視窗，跨客人攤平列出所有 `pending` 申報＋銀行
    分頁篩選）、`clmRemitStartEdit`/`clmRemitSaveEdit`/
    `clmRemitStartReject`/`clmRemitConfirmReject`/`clmRemitApprove`
    （改金額／退回／核對完成，主樹跟核對視窗共用同一份狀態，存在
    `CLM.remitEditing`/`CLM.remitRejectingId`/`CLM.remitRejectReason`）。
  - `communityLivestreamRemittanceCustomers`（舊的扁平「每人一張卡」
    全域變數）只保留給还没重寫的「登記匯款」`communityRemittanceManualAddModal`
    跟「匯出 Excel」`exportCommunityLivestreamRemittances` 這兩支既有
    函式用，靠 `clmBuildLegacyRemitCustomers()` 把新版樹狀資料轉成
    它們看得懂的扁平形狀，不是還在用扁平卡片渲染主畫面。
  - 舊版「每人一張卡」整套渲染函式（`communityRemittanceRowHtml`／
    `-CustomerBlockHtml`／`renderCommunityRemittancesOverview`／
    `renderCommunityLivestreamRemittances` 等）已經整段移除，不是
    留著備用的死碼；`communityRemittanceOrderItemHtml`／
    `communityRemittanceOrdersDetailHtml`／`communityRemittanceBankSelectHtml`／
    `patchCommunityLivestreamRemittance`／
    `deleteCommunityLivestreamRemittance` 這幾支真的被新版繼續呼叫
    的才留著。
- 獨立版「匯款紀錄」頁（`#section-community-livestream-remittances`、
  左側選單「匯款紀錄」項目、`openTab` 的
  `community-livestream-remittances` 分支）已經整個移除，深連結
  `?communityTab=remittances` 改成設定 `CLM.view='remit'` 再
  `openTab('community-livestream-orders', ...)`。

### 10.2 手機版四分頁＋匯款核對/登記匯款視窗（階段四，2026-12-29）

照 `.tmp-livestream-merge-templates/mobile.html`，範圍是「照時間／按
客人／匯款／開賣場」四分頁的卡片版型＋「匯款核對」視窗的手機卡片
（「登記匯款」視窗本身是單欄 `.form-group` 表單，套用全站既有的
「彈窗手機版變底部視窗」規則就已經正常，沒有另外改）。判斷斷點一律
用 `clmIsMobile()`（內部是 `window.matchMedia('(max-width:720px)')`，
跟全站既有慣例一致），每個桌面版 render 函式在回傳桌面表格/HTML 之前
先判斷 `if (clmIsMobile()) return xxxMobile(...)`，資料載入／篩選／
API 呼叫（`clmFilteredOrders`、`clmSetPurchased`、`clmRemitStartEdit`/
`clmRemitSaveEdit`/`clmRemitStartReject`/`clmRemitConfirmReject`/
`clmRemitApprove` 等）桌機/手機完全共用同一份，不是另外接一套資料。

- 照時間／按客人：`clmOrderCardHtml(o, showCust)` 商品卡（`.clmm-ic`），
  `clmRenderTimeViewMobile`/`clmRenderCustomerViewMobile` 輸出卡片列表，
  按客人的客人卡（`.clmm-c1`）展開後裡面是同一份商品卡（`showCust=
  false`）；全選/批次改購買狀態的工具列抽成 `clmBulkBarMobileHtml`
  兩個分頁共用（照模板 `orderViewM` 的 `bar`，兩分頁都有）。
- 匯款：5 張統計卡沿用桌面版 `.rmt-cards`/`.stat`（`#section-
  community-livestream-orders .rmt-cards` 手機 media query 改 3 欄，
  跟「預購匯款」同一個既有前例），客人／場次／「第N次匯款」改用
  `clmRenderRemitBodyMobile`/`clmRemitBlocksMobile` 輸出
  `.clmm-c1`/`.clmm-c2`/`.clmm-c3`/`.clmm-rb` 卡片，兩層/三層判斷邏輯
  跟桌面版一樣看 `communityRemittancesFilters.sessionId`。改金額／
  退回的欄位 HTML 從原本桌面版專用的 `clmRemitEditRowHtml`/
  `clmRemitRejectRowHtml`（`<tr><td>` 包裝）拆出
  `clmRemitEditFieldsHtml`/`clmRemitRejectFieldsHtml`（純欄位，不含
  表格標籤），桌面版表格列、手機卡片、「匯款核對」視窗手機卡片三個
  地方共用同一份欄位 HTML＋同一組 `CLM.remitEditing`/
  `CLM.remitRejectingId` 狀態與動作函式，不是另外刻三份表單邏輯。
- 匯款核對視窗：桌面版 8 欄表格在手機寬度放不下，
  `clmRenderRemitReviewModalBodyMobile` 改用卡片（`.clmm-kc`，照模板
  `allSheet()` 的 `kc`），資料來源、銀行分頁篩選、展開看商品明細
  （沿用 `communityRemittanceOrdersDetailHtml`）都跟桌面版同一份。
- 開賣場分頁沿用 `clmRenderPlaceholder` 既有置中版面，手機寬度下不用
  額外處理。
- 新 CSS 一律加 `clmm-` 前綴，範圍限定在
  `#section-community-livestream-orders`（body 卡片）／
  `#communityRemitReviewModal`（核對視窗卡片）底下的
  `@media(max-width:720px)`，不會影響其他頁面或桌面版；桌面版渲染
  路徑完全不變。
- 手機版篩選列「購買狀態/類型/付款狀態」三個下拉包了一層
  `.clmm-filter3`：桌面版是 `display:contents`（不影響原本 flex 排版，
  三顆照舊跟場次/搜尋框同一行自然換行），只有手機 media query 裡才變
  成 3 欄 grid（照模板 `.r3`）——新增這種「桌機不變、手機另外成組」的
  包裝 div 都要記得補 `display:contents` 預設值，不然會在桌面版也多
  擠出一行。
- 驗證方式：假資料 Playwright harness
  （`.tmp-livestream-merge-templates/new-page-fake-data-harness.cjs`）
  在既有 1440×900 桌機視窗之外加一組 390×844 手機視窗，跑過四分頁
  切換／展開收合／篩選／改金額（含驗證失敗晃動）／退回／核對完成／
  開關兩個視窗，兩個視窗尺寸都是 0 個 console error 才算過。

## 11. 後台外框（第 11 輪新增，照模板 `8VwJc75b3EeRzDHAvWe7ym`／
`G9x6pNKRpUie1U9kHmkBGi`）

這節只規範「外框」——左側選單、頂部列、分頁列、手機頂部列/底部導覽/
全部功能面板、調整模塊順序視窗、無分頁時的歡迎畫面。頁面內容
（`#section-*` 裡面的東西）不受這節規範約束，維持各自既有規則，會
在之後各頁改版輪次逐頁套用新外框時再一併處理。

### 11.1 尺寸

| 項目 | 數值 |
| --- | --- |
| 側邊選單展開寬度 | `--bk-side-w: 236px` |
| 側邊選單收合寬度（圖示軌） | `--bk-side-c: 68px` |
| 頂部列高度 | 60px（沿用既有 `.topbar`） |
| 頂部列圖示按鈕（收合/返回/通知） | `.topbar-icon-btn`，36×36px，圓角 10px，白底 1px 邊框 |
| 頂部列文字按鈕（調整模塊順序/修改密碼/登出） | `.topbar-action-btn`（專屬 class，不沿用全站 `.btn`/`.btn-secondary`），高 36px，白底 1px 邊框，圓角 10px，字 13px/700 |
| 側邊選單大模塊名稱／固定釘選「數據總覽」字級 | 14px/700（`.menu-item`／`.menu-item.single`） |
| 側邊選單子項目字級 | 13.5px（`.submenu-item`，不受大模塊字級調整影響） |
| 分頁（tab）高度 | 34px，圓角 10px，寬度跟隨名稱長度，**不截斷、不固定寬** |
| 手機斷點 | `max-width: 720px`（沿用全站既有斷點，不是 760px） |
| 手機頂部列高度 | 52px |
| 手機頂部列控制項（選單鍵/調整順序/修改密碼/登出） | 38×38px |
| 手機底部導覽列高度 | 64px（`--mobile-nav-height`，第 11 輪修正從 60px 改成模板數值） |
| 手機全部功能面板圖示方塊 | 30×30px，圓角 9px |

### 11.2 顏色／字體

外框顏色全部沿用既有 `:root` 變數，**沒有另外建一套平行色票**：

- 選中頁面背景／選單文字：`--sidebar-active`／`--primary-color`
- 選單 hover：`--primary-hover` 系列既有 hover 邏輯
- 邊框：`--border-color`
- 模板裡數值相同的 `--pri`/`--act`/`--bd`/`--pri-h` 一律對應成既有的
  `--primary-color`/`--sidebar-active`/`--border-color`/`--primary-hover`，
  不要照模板原樣另外宣告一組同名變數。
- 例外（第 11 輪修正新增）：側邊選單文字（`.menu-item`/`.submenu-item`
  未選中狀態）跟右上角使用者名稱（`.user-profile span`）直接寫死
  `#3f3a45`，**不要**用 `var(--text-muted)`（那是 `rgb(123,111,130)`，
  跟模板數值不同，`--text-muted` 本身全站還有近 200 處引用，不能直接
  改變數值）；分頁未選中底色直接寫死 `rgb(246,240,243)`，不要用
  `var(--gray-bg)`（那個變數值是 `rgb(240,234,241)`，全站其他按鈕/
  灰底元件也在用，同理不能改變數本身）。
- 字體（第 11 輪修正新增）：外框容器（`.sidebar`/`.topbar`/
  `.mobile-bottom-nav`/`.sidebar-flyout`/`.topbar-popover`/
  `#mobileModuleSheet`/`#moduleOrderModal`/`#backendPasswordModal`/
  `.bk-empty`）統一覆蓋成 `font-family: 'Inter', 'Noto Sans TC',
  sans-serif`（模板順序），**只在這些外框容器內覆蓋**，不改 `body`
  本身的全站字體，避免影響還沒換版的各頁內容排版。

### 11.3 分頁（tab）規則

- 每個分頁寬度跟隨名稱長度，名稱一律完整顯示，不截斷、不省略號。
- 分頁放不下時，分頁列本身橫向捲動，右側出現「全部分頁 N」按鈕；點開
  是彈出清單：目前分頁用淺粉底標示，點清單項目可跳轉，項目右側 ×
  可個別關閉，清單底部有「關閉其他分頁」「全部關閉」兩顆按鈕。清單
  跟其他彈出面板一樣，不可超出視窗（沿用第 9 節規則）。
- 滑鼠中鍵點分頁本身、或點清單裡的項目，等同按 ×關閉該分頁，且要
  `preventDefault` 擋掉瀏覽器中鍵點擊的原生自動捲動（見
  `midClickCloseTab`，用 `onmousedown`/`onauxclick` 實作，不是
  `onclick`）。
- 所有分頁都可以關閉，包含「數據總覽」本身。
- 沒有任何分頁開啟時：分頁列顯示淺灰色提示文字「從左邊選單打開頁面」；
  主畫面顯示歡迎畫面（皇冠圖示＋「嗨，{使用者名稱} 👋」＋說明文字＋
  6 張常用頁面卡片：數據總覽／社群連線訂單／購物網站訂單／預購訂單／
  現貨商品管理／會員管理，卡片上會標示所屬模塊，點了直接開啟）。
  使用者名稱目前沒有真的登入系統可以讀，先寫死「Lily」——這是已知
  缺口，不是本輪要解的範圍。

### 11.3b 修改密碼／登出／通知鈴（第 11 輪修正新增）

- 按鈕直接做在外框 `.topbar-right`／手機 `.topbar-right`
  （`.topbar-pwd-btn`／`.topbar-logout-btn`）裡，不再由
  `src/app/backend/route.ts` 的 `renderAuthToolsScript()` 動態插入
  （那段已拿掉，避免同一個位置出現兩組按鈕）。
- `backendLogout()` 呼叫既有的 `POST /api/backend/auth/logout`；修改
  密碼視窗 `#backendPasswordModal` 呼叫既有的 `POST
  /api/backend/auth/change-password`（欄位名稱維持
  `currentPassword`/`newPassword`/`confirmPassword`），必填驗證照
  統一規則（`.field-shake`/`.field-err-text`），密碼只送到這支 API，
  不 log、不存 localStorage。
- 通知鈴（`.topbar-bell-btn`）這輪只保留按鈕本體（跟返回鈕同款
  36×36 圖示鈕），拿掉原本接的匯款待核對提示邏輯，不放數字/紅點，
  點了沒有反應，等「通知中心」模板確定後再接新訂單／連線下單／
  匯款申報／預購補單的通知；手機版這輪不放鈴。

### 11.4 側邊選單收合/展開＋手機導覽

- 初次載入所有大模塊預設收合（第 11 輪修正：拿掉原本寫死在「訂單
  管理」HTML 上的 `expanded`/`open`）；切換到某個模塊底下的頁面
  （`activateTab()`）時，該模塊自動展開，不會自動收合其他本來已展開
  的模塊。
- 收合後只剩圖示軌（68px），hover 顯示項目名稱 tooltip，點大模塊圖示
  會彈出該模塊的頁面清單（flyout），flyout 一律做視窗邊界夾擠，不會
  超出畫面；目前作用中的模塊圖示有淺粉底標示。
- 手機底部導覽固定 5 顆：首頁（數據總覽）／訂單（購物網站訂單）／
  連線（社群連線訂單，取代舊版「社群」）／商品（現貨商品管理）／
  更多（開啟全部功能面板）。判斷目前分頁該亮哪一顆用**完全比對**
  （`MOBILE_NAV_EXACT_KEY`，只有這 4 個 `openTab` 名稱對應到前 4 顆，
  其餘一律落到「更多」），不是用字首/陣列模糊比對，避免之後新增頁面
  意外被歸類到某顆底部導覽。
- 手機「全部功能面板」：標題「所有後台功能」/「選擇要管理的項目」，
  數據總覽固定在最上面，其餘照新選單分組順序排列，每個頁面是白底卡片
  ＋左側淺粉底圖示，兩欄排版。

### 11.5 左側選單分組（新分組，取代舊「社群管理」等舊分組）

| 大模塊 key | 名稱 | 包含頁面（`data-module-item-key`，`openTab` key 不變） |
| --- | --- | --- |
| （固定釘選，不屬於任何模塊，不可拖曳） | 數據總覽 | `data-overview` |
| `orders` | 訂單管理 | `storefront-orders`（改名「購物網站訂單」，原「訂單管理」）／`community-preorder-window`／`community-livestream-sessions`／`community-livestream-orders`／`community-fulfillment` |
| `products` | 商品管理 | `stock-products`／`preorder-products`／`product-tags` |
| `customers`（新） | 顧客管理 | `backend-members`／`community-line-identities`／`community-wishes`／`blacklist` |
| `purchasing` | 叫貨管理 | `vendors`／`vendors-orders`／`website-orders` |
| `schedules` | 擺攤連線管理 | `stall-schedules`／`connection-schedules` |
| `accounting` | 帳表管理 | `general-ledger`／`freight-accounting` |
| `operations` | 網站設定（原「運營管理」改名） | `brand-management`／`site-feature-flags`／`shipping-settings` |

已移除：「社群管理」模塊本身（頁面已重新分配到上面幾組）；
「客戶訂單明細」（`customer-orders`）選單與頁面整個拿掉，Google Sheet
底層資料不動；「匯率報表」（`exchange-rates`）選單原本就按不到，這輪
把 `#section-exchange-rates` 和它專用的 `initExchangeRates()`/
`fetchExchangeRates()` 一併刪除乾淨。

### 11.6 調整模塊順序＋舊資料遷移

存檔位置不變：`schedule_settings` 的 `'backend-module-order'` 列，
`image` 欄放 `{groups:[{key, items:[...]}]}` JSON。重新分組後讀取舊
存檔要套用下面兩條規則（**只在讀取時換算，不會反過來改寫 Staging/
Production 既有存檔**，使用者按「儲存」才會真的存成新格式）：

- **大模塊（groups）順序**：`reconcileModuleGroupOrder(savedKeys,
  defaultKeys)`——舊存檔裡還存在的大模塊，彼此之間維持舊存檔的
  相對順序；新的/改名的大模塊照新版預設順序「卡」在它自己的預設
  位置（不是整批排到最後）；舊存檔裡已經拿掉的大模塊直接忽略。
- **小模塊（items）順序**：`reconcileModuleItemOrder(savedItems,
  defaultItems)`——舊存檔裡還留著的小模塊照舊順序排在前面，因為重新
  分組而「搬進來」這個大模塊的新項目一律排在最後面。
- 「數據總覽」永遠固定在最上面，不參與排序、不可拖曳。
- 拖曳規則照模板：整個大模塊一起拖；小模塊只能在同一個大模塊內部
  拖曳，拖去別的大模塊會跳 toast 警告（「小模塊只能在同一個大模塊裡
  拖曳」）並擋下移動，不是真的允許跨組再復原。
- 排序元件沿用全站既有的 SortableJS，不是另外接模板原生的 HTML5
  drag-and-drop，跟既有其他排序頁面（例如商品標籤排序）維持同一套
  實作方式。

### 11.7 Staging/Production 差異

- `#sidebarStagingBadge`（新，桌面收合/展開都在品牌列）跟既有
  `#mobileStagingBadge`（手機頂部列）用同一份環境判斷邏輯切換
  `hidden`，Production 設定下兩者都不可見，Staging 設定下兩者都要
  顯示 STAGING 字樣。
