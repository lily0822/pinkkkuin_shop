# 後台共用元件規範

本檔案記錄 `.backend-product-publish/lily-backend.html` 後台（`lily-backend.html`
單檔 vanilla JS，`<style>`/SVG sprite 都內嵌在同一個檔案裡）的共用 CSS
class、SVG 圖示庫、日期時間元件規格。後台新增頁面或功能時，一律先用這份
文件列出的共用元件，不要另外刻一份刪除鈕/編輯鈕/日期輸入框/狀態標籤/
表格樣式；缺的元件要先補進共用元件（這個檔案的 `<style>` 區塊）再使用，
不要在個別頁面各自定義一份。

這份規範的套用範圍：

- **圖示、文字顏色**：桌機版＋手機版都要套用。
- **日期時間元件**：桌機版（彈出式）＋手機版（底部抽屜）都要套用。
- **尺寸/按鈕/輸入框/下拉/表格/搜尋列/標籤**：目前只套用到桌機版；既有
  的手機版 media query 規則（`@media (max-width: 720px)` 裡的規則、底部
  導覽、既有卡片版型）維持原樣，沒有跟著這份規範改。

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

- `.tabs`/`.tab`：分頁籤。
- `.seg`：近期/長期這類二選一分段切換。
- `.field`：`<label class="lbl">`＋輸入框＋`.hint`（可選，`.hint.err`
  表示錯誤訊息）直向排列的欄位單位。
- `.stepper`：數量 +/- 步進器。
- `.tag`：可移除的小晶片。
- `.drop`：虛線拖放上傳區，`.drag-over` 表示拖曳中。
- `.thumb`/`.thumb-wrap`：72px 縮圖，`.thumb-wrap.main` 表示主圖（粉框+
  角標），`.thumb-wrap .x` 是縮圖右上角的刪除角標。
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

新增圖示前先確認這 37 個裡面沒有語意相符的，不要為了單一頁面另外加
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

### 用法

- 單一輸入框（不是分開的日期/時間兩個欄位），呼叫
  `initDatetimeField(inputEl, opts)` 掛上去（`input` 外層會自動包一層
  `.dt-wrap`，加上 `.ctl.dt-input` class）。
- 輸入格式 `2026/12/20 23:59`，打字時自動補斜線/冒號（`maskDT`）。
- 日期必須是實際存在的日期（會驗證月份天數），時 0–23、分 0–59，不符合
  blur 時顯示 `.hint.err`：「格式要是 2026/12/20 23:59，日期要存在、時
  0–23、分 0–59。」
- 只填日期沒填時間不能儲存（必須整組都有效才能送出）。
- 第一次挑日期時，時間預設帶入 23:59；之後再改日期不會動時間。
- 「清除」會把日期跟時間一起清空；快捷按鈕（今天/明天/一週後/兩週後/
  本月底）只改日期，不動時間。

### 桌機版（彈出式）

點輸入框彈出 `.dt-pop`：左側固定快捷鈕，中間月曆（可翻月），右側兩欄
可捲動的時/分清單（自動捲到目前選的時間），下方「清除」「完成」。

### 手機版（底部抽屜，`max-width: 768px`）

同一份內容（`dtContentHtml()`產出的 HTML 跟桌機版共用，差異全部由 CSS
media query 處理），改成固定在螢幕底部的抽屜：

- 快捷按鈕橫向可滑動。
- 月曆佔滿寬度，日期格 40px。
- 時/分兩欄各佔一半寬，160px 高。
- 輸入框字體至少 16px（避免 iOS 自動放大畫面）。
- 底部有安全區域 padding（`env(safe-area-inset-bottom)`），「完成」
  按鈕固定貼底（44px，`sticky`）。

### 日本出貨（年/月/旬）變體

不用月曆：年、月各一個 `<select class="ctl">`，上旬/中旬/下旬用
`.chip3` 三顆按鈕單選（`pickChip3()`／單筆欄位用 `syncChip3Value()` 帶
既有值，不透過使用者點擊）。**現況（後台統一元件改版補做批次一已套用）**：
「預購系列與商品管理」單筆系列模態窗、批量新增系列的每一列、批量新增
系列「套用到全部」工具列，三處的上/中/下旬都已經換成 `.chip3` 按鈕，
不是原生 `<select>`。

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
