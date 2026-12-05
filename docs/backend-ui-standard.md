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

## 1. CSS 變數（`:root`，含深色模式對照）

| 變數 | 用途 |
| --- | --- |
| `--primary` / `--primary-hover` / `--primary-soft` | 主色（沿用既有 `--primary-color`/`--primary-hover`，不是新色） |
| `--trash-bg` / `--trash-fg` | 刪除類圖示按鈕底色/前景色 |
| `--text` / `--muted` / `--text-th` / `--link` | 內文字/輔助字/表頭字/連結字顏色（文字顏色的實際色值來源，見下方「文字顏色」小節） |
| `--text-main` / `--text-link` / `--text-success` / `--text-warn` / `--text-danger` / `--text-disabled` | 文字顏色語意別名，分別 `var()` 參照 `--text`/`--link`/`--ok-fg`/`--warn-fg`/`--bad-fg`，`--text-disabled` 是次要文字色降 40% 透明度算出的 rgba（不是另一組色碼） |
| `--ok-fg` / `--ok-bg`、`--warn-fg` / `--warn-bg`、`--bad-fg` / `--bad-bg`、`--info-fg` / `--info-bg`、`--rv-fg` / `--rv-bg` | `.pill` 六種狀態色（成功/警告/異常/資訊/待核對/灰），`--text-success`/`--text-warn`/`--text-danger` 直接沿用這裡的 fg |
| `--h` | 控制項標準高度，`34px` |
| `--r` | 標準圓角，`10px` |

深色模式（`@media (prefers-color-scheme: dark)`）有對應一組同名變數覆蓋，
新增變數時要記得同時補深色版本，不要只改亮色。

### 文字顏色（殘留項目 B，全檔案已統一套用）

- **主文字**（頁面標題/區塊標題/卡片視窗標題/表格內容/一般內文）：
  `var(--text)`（= `var(--text-main)` = `#2b2330`，深色模式自動換成
  `#f1e9f3`）。標題跟內容同色，只靠字級/粗細分層，不要再讓標題用
  `--primary-color` 或其他顏色跟內容區分。
- **表格欄位標題**：`var(--text-th)`（`#6b6073`／深色 `#c4b8cc`）。
- **次要文字**（說明文字、時間戳、placeholder、欄位旁小字、空狀態）：
  `var(--muted)`（= `var(--text-muted)` = `#7b6f82`／深色 `#b3a7bb`）。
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

### 按鈕

- `.btn`：標準按鈕，`34px` 高；`.btn-sm` 是 `28px` 高的縮小版。
- 顏色變體：`.btn-primary`／`.btn-secondary`／`.btn-soft`／`.btn-success`／
  `.btn-line`／`.btn-danger`。disabled 時透明度 0.45。
- `.ibtn`：32×32px icon-only 按鈕，搭配 `<svg class="isvg">`。顏色變體：
  - `.ibtn.edit`：淺粉底，編輯用。
  - `.ibtn.trash`：淺紅底，刪除/移除一列用。
  - `.ibtn.expand`：透明底，展開/收合用，`.open` 時 180° 旋轉（見
    「展開/收合」小節）。
  - `.ibtn.search-go`：34×34px，粉紅實色，搜尋送出用。
  - `.ibtn.clear`：34×34px，灰底，清除用。

  > 現況備註：「預購商品管理」的搜尋列已經改成 `.ibtn.search-go`/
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

新增圖示前先確認這 35 個裡面沒有語意相符的，不要為了單一頁面另外加
一顆長得差不多的圖示進 sprite。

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
「預購系列管理」單筆系列模態窗、批量新增系列的每一列、批量新增系列
「套用到全部」工具列，三處的上/中/下旬都已經換成 `.chip3` 按鈕，不是
原生 `<select>`。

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
  **現況（後台統一元件改版補做批次一已套用）**：「預購系列管理」的
  收單時間（單筆模態窗、批量新增每一列、批量新增套用到全部列）、
  「預購商品管理」編輯表單的預計到貨日期，都已經換成這個共用元件，
  不是原生 `<input type="date">`/`type="datetime-local">`。存進
  Supabase／API 送出的格式沒有變（`toTaipeiTimestamptz()` 現在同時
  接受舊的 `YYYY-MM-DDTHH:mm` 跟新的 `YYYY/MM/DD HH:mm`，預計到貨日期
  在送出前會轉成原本的 `YYYY-MM-DD`）。其他頁面（現貨商品管理、訂單
  管理等等）的日期/時間欄位還沒套用，留給後面的批次。
