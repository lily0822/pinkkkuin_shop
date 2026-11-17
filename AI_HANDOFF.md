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

## 一之二、後台手機版面精簡（只改後台，前台不動；階段一＋二已完成，階段三待排）

目標：後台只有使用者一人用（Android 手機），要求手機畫面精簡、控件不要無意義地大。三階段計畫的前兩階段已完成，只改 `.backend-product-publish/lily-backend.html`，**前台/API/migration 完全沒有碰**，桌機（>720px）用 headless Chrome 截圖比對確認沒有任何變化。這次的子模組 commit（`1c2c0ba`）**只留在本機，沒有推送到任何遠端**（含 `backend-staging`）。

- **階段一：兩張核心表格改手機卡片**——訂單管理表（`.storefront-order-table`）跟會員管理表（限定 `#section-backend-members` 這個區段，不影響共用同一 class 的其餘約 10 張表格）在 ≤720px 改成 CSS Grid 排版的直向卡片；訂單卡拿掉原本的 `position:sticky` 固定欄與橫向捲動，顧客姓名/手機/收件人/配送方式四欄不在卡片摘要顯示（本來就已經在既有「明細」展開列完整呈現，不是拿掉功能）。兩張表都只用 `nth-child` 定位既有 `<td>`，**沒有改動任何渲染 JS**（`renderStorefrontOrders()`/`renderBackendMembers()` 原封不動）。
- **階段二：控件與間距全站精簡**——頂部工具列手機版一列最多 3 顆、文字不換行改 ellipsis；`.btn` 最小高度 36→32px；輸入框/下拉選單字體 16→14px、高度收到約 36px；篩選區內距/間距再收緊一輪；彈窗裡的短欄位（總帳表金額/支出收入、叫貨單日期/叫貨處/訂單編號/出貨單號、時程檔期/地點/起訖日期/攤位機票住宿費、批量新增商品的成本價/定價/庫存）手機改兩欄或三欄並排，長欄位（名稱/描述/IP與類別勾選/結單時間相關/圖片上傳）維持單欄——新增 `form-row-2col`/`form-row-3col`/`product-batch-field-wide` 這幾個標記 class 到既有 HTML，沒有改任何欄位收集邏輯；頂部列 62→52px、底部導覽 76→60px（合計 138→112px，底部導覽圖示維持寬度 ≥40px）；其餘約 30 張表格（共用 `.table-wrapper th/td`）只縮小儲存格內距，版面邏輯不變。
- **驗證方式**：後台 inline `<script>` 4 個區塊全部 `node --check` 通過；3 個 `<style>` 區塊花括號配對正確；借用臨時安裝的 `playwright-core`（裝卸都 `--no-save`，`md5sum` 比對過 `package.json`/`package-lock.json` 前後一致）驅動系統 Chrome，把 `lily-backend.html` 用本機靜態伺服器開啟（不是 `file://`），在頁面全域作用域直接注入假資料呼叫 `renderStorefrontOrders()`/`renderBackendMembers()`（因為這兩個陣列是 `let` 宣告，不是 `window.xxx`，一開始用 `window.var=` 賦值踩了一次坑，改用 Playwright 的字串表達式模式才真的改到同一個全域綁定），對 390×844、360×800、桌機 1280×900 分別截圖比對，確認卡片版面、短欄位並排、工具列 3 欄 ellipsis、頂部列/底部導覽高度都如預期，且桌機截圖跟修改前逐張比對沒有變化。
- **還沒做（階段三，留給使用者看過 Staging 後排優先序）**：其餘約 30 張表格逐頁精簡排版（這輪只做了拿掉固定欄+縮小內距，版面結構沒動）；手機實機（非模擬）截圖確認；`.status-pill` 重複定義等技術債。

---

## 二、連線代購 LINE 下單系統（社群連線訂單）

完整下單/查詢/取消/匯款/社群綁定/扭蛋照片等功能已分三個大階段＋多輪微調完成，**全部已部署 Staging**。核心能力：
- 連線場次（時間範圍，同時只能一場進行中）；客人在 LINE 聊天室傳照片下單 → 網頁確認數量/單價/扭蛋分類 → 送出；查詢/取消訂單走獨立網頁 `/live/orders`；匯款走按鈕導引流程（選銀行→確認轉帳→確認金額→末五碼），支援同一筆訂單事後補差額；後台可標記「已退款」、依場次/客人統計。
- 社群綁定（暱稱／IG，`community_line_identities`，取代舊的 `community_line_bindings` 審核機制）；下單前可選擇要求先綁定（後台開關，預設開啟）。
- 扭蛋訂單可上傳「扭蛋照片」，客人查詢訂單時可按「看扭到什麼」看圖（縮圖本身不變）。
- LIFF 半屏視窗開確認頁/查詢頁，送出成功後用 `liff.sendMessages` 自動幫客人發「查詢訂單」訊息觸發機器人回覆最新清單。

**已套用到 Staging 的 migration**（由新到舊，`202610140001` 之後的記錄見下方各功能區）：`202610170001`～`202610290005` 全系列（場次/訂單狀態/結算模型/社群綁定/商品分類等）。**`202610290005`（商品分類一般/扭蛋）已同時套用到 Production 並驗證**——這是目前這整套 LINE livestream 功能唯一已上線 Production 的部分，其餘全部只在 Staging。

**⚠️ Rich Menu（真實帳號，1,546 位好友）**：任何會觸發下單流程的 Rich Menu，**絕對不要**設成全體預設（`POST /v2/bot/user/all/richmenu/{id}` 或 LINE console 的「設為預設圖文選單」）。測試一律用 `scripts/line-line-link-rich-menu-to-user.js` 只連結單一測試帳號，測完 `--unlink` 移除。目前整套流程都只在本機用模擬 webhook 測試過，**Staging 還沒綁定真實 LINE 官方帳號**，還沒有人用真實 LINE App 走過一次完整流程。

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

## 四、會員系統（登入方式擴充 + 會員中心 + 本輪新增：註冊精靈 + 結帳自動帶入）

### 既有能力（已部署 Staging + Production）
- 登入方式：Email+密碼、Google（`signInWithOAuth`）、LINE（限已綁定帳號）。Google 重複信箱有攔截已驗證 email 衝突的機制；LINE 登入靠 `member_line_accounts` 反查 `user_id`，不接受外部傳入 id。
- 會員中心拆成 `/member/{orders,profile,account}` 三個子路由＋側邊欄。
- `網站功能開關`：後台可開關 `signup`/`login`/`products`/`stock`/`preorder`/`live_order` 六個前台功能，支援維護時間排程（取代舊的 `MEMBER_SIGNUP_ENABLED` 環境變數，已整個移除）。

### 本輪（2026-11-17）新增：email 驗證碼註冊精靈 + 手機格式統一 + 補資料門禁 + 結帳自動帶入
- **註冊改成 3 步精靈**（`/signup`，仍受 `signup` 功能開關管控）：Step1 email 驗證碼（Supabase Auth Email OTP，`signInWithOtp`/`verifyOtp`，**實測是 8 位數，不是 6 位數**，已調整前後端驗證邏輯跟文案不寫死位數）；Step2 設密碼（規則直接重用 `src/lib/auth/password.ts` 的 `validatePassword`，畫面文字跟著規則走，不是寫死文案）；Step3 姓名/手機，完成導向 `/member`。
  - 新路由：`POST /api/auth/signup/{send-code,verify-code,set-password}`。「已註冊」判斷用 `admin.listUsers()` 分頁找 `email_confirmed_at` 有值的帳號（刻意不用 `generateLink` 做存在性檢查，因為那會吃掉同一封信的寄送頻率限制，導致後面真正寄信失敗）。
  - 中途放棄（驗證完 email 但沒設密碼，或沒填資料）不會變成卡死帳號：靠下面的「補資料門禁」統一接住，沒設密碼的人可以走既有「忘記密碼」流程恢復。
  - 新元件：`src/components/signup-wizard.tsx`、`src/app/(site)/complete-profile/page.tsx` + `complete-profile-form.tsx`。
  - **舊的 email+密碼+連結註冊路由 `src/app/api/auth/signup/route.ts` 跟 `auth-form.tsx` 裡 `mode==="signup"` 的分支已經不再被任何畫面呼叫，刻意留著沒刪**，使用者之後可以決定要不要清掉。**⚠️ 上 Production 前必須先移除這個舊註冊入口**（使用者已確認這點，列為上線前的硬性待辦，不是可選項）。
  - `POST /api/auth/signup/send-code` 已補上限流（沿用既有 `backend_hit_rate_limit` RPC，跟 `community/orders` 公開查詢同一套作法）：同 IP 10 分鐘內 20 次、同 email 10 分鐘內 5 次，超過回 429「請求太頻繁，請稍後再試。」。RPC 本身失敗時不擋（failsafe open，不讓限流基礎設施的問題擋住正常使用者）。
- **手機格式統一**：新增 `src/lib/phone.ts`（`normalizeTaiwanMobile`/`isValidTaiwanMobile`，`+886`/`886`→`0`，驗證 `^09\d{8}$`），`src/lib/blacklist.ts` 的既有正規化函式改成委派給這支共用函式（維持原本的 export 名稱，呼叫端不用改）；`src/lib/member/validation.ts` 的手機驗證規則也換成這支——**這連帶影響既有的 `/member/account` 一般會員資料編輯頁**（原本是寬鬆的 8-20 字混合符號規則），這是本輪刻意的範圍決定，不是意外副作用。手機號碼不要求唯一。
- **補資料門禁**：`src/lib/member/profile-completeness.ts` 的 `isMemberProfileComplete()`（純函式，檢查姓名非空 + 手機格式合法），同時掛在 `member/layout.tsx`、`checkout/page.tsx`、新的 `complete-profile/page.tsx`——Google/LINE 第一次登入、舊帳號缺資料、email 驗證碼註冊中途放棄，全部統一用這一道門禁接住，沒有另外寫「是否中途放棄」的特殊判斷。
- **結帳自動帶入**：`checkout/page.tsx` 讀 `member_profiles` 的姓名/手機當 `CheckoutClient` 的預設值，客人可編輯；**結帳頁的編輯不會回寫 `member_profiles`**。Email 欄位行為不變。
- **使用者需要自己在 Supabase Staging 後台做（我無法代做）**：
  1. Authentication → SMTP：換成自訂 SMTP（Resend）——內建信箱配額太小，測試會直接收到寄信失敗。
  2. Authentication → Email Templates：「Confirm signup」「Magic Link」都要加 `{{ .Token }}`，否則驗證碼不會出現在信裡。
  3. Email OTP 有效時間設 600 秒、最短重寄間隔設 60 秒。
- **已部署 Staging**（commit `a024369`，含上面的限流補丁）。真實瀏覽器視覺確認（3 步精靈排版、密碼眼睛圖示、進度條）、等上面三項 Supabase 設定完成後的信件實際收發測試，這兩項還沒做。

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

## 八、網站效能優化（TTFB）

- Vercel 函式區域已改成 `hnd1`（東京，跟 Production 資料庫同區，Staging 資料庫在新加坡但仍遠優於原本的 `iad1`），**已套用 Staging**，5 個量測端點全部降到 500ms 以內（原本 iad1 普遍 1~1.5 秒）。
- 搭配的程式碼優化（已套用 Staging）：同請求內的 `auth.getUser()`/外觀設定/品牌設定去重（`cache()`）；外觀/品牌/功能開關設定跨請求快取 45 秒（`unstable_cache` + `revalidateTag`，後台存檔立即失效不用等過期）；middleware 沒有 Supabase cookie 時跳過完整驗證；`PreorderListProvider` 沒資格時不送出任何 fetch。
- 登入/會員/庫存/價格/訂單/預購清單/預購門禁判斷**完全沒有快取**，一律即時查詢。
- **Production 完全沒套用**（包含 `vercel.json` 的 region 設定），是否要套用由使用者決定。

---

## 九、金流＋物流整合（目前狀態，只涵蓋前台購物網站「現貨」訂單；社群訂單/預購/LINE 面交不受影響）

整體規劃 6 階段（運費/移除宅配 → 超商選店 → 綠界付款 → 後台物流單 → 退款/黑名單 → 全流程測試）。**階段 1、2、3 已完成並部署 Staging。階段 4（後台物流單/標籤/狀態通知）、5（退款/黑名單）尚未開始。**

**Production 現況（2026-11-17，部分上線）**：程式碼 + 9 支 SQL 已上線 Production。待辦：綠界正式金鑰、`120001` 這批 SQL、換網址、升級 Supabase Pro 方案。上線前務必依下方「SQL 檔案現況」表的建議順序，確認 `pg_cron` 已啟用、Vercel Production 環境變數已填妥、寄信設定測過、做過一筆小額真實測試。

### 下單規則（現貨訂單）
- 宅配永久關閉；現貨購物車只能選 7-11 超商取貨；面交只給預購用；現貨跟預購不能同一次結帳混買。
- 運費：後台「運營管理 > 運費設定」，伺服器端重新計算，不信任前端金額。
- 7-11 選店：綠界電子地圖 API，選店結果存在簽章 httpOnly cookie（不是伺服器端表），下單時只採用 cookie 裡的門市資料。⚠️ 電子地圖回傳沒有官方簽章可驗證來源，只能靠一次性 nonce 比對。
- 收件人姓名/手機依綠界 C2C 規則驗證；購物須知必勾選（伺服器端也擋）。
- 下單改由伺服器用 `SUPABASE_SERVICE_ROLE_KEY` 呼叫 `create_storefront_order`（不再透過前端 anon session），`anon`/`authenticated` 執行權已收回，只留 `service_role`。
- **安全規則（`AGENTS.md` 第一條）**：網站絕對不接收/儲存/記錄/轉送信用卡資料；信用卡一律導向綠界付款頁。

### 綠界付款（信用卡/ATM）
- 信用卡：導去綠界 `AioCheckOut`，本站不接觸卡號；真正的付款結果以 `ReturnURL`（伺服器對伺服器通知）為準，`OrderResultURL` 只負責導頁。
- ATM：取號後 Email 通知銀行代碼/帳號；逾期（卡片 30 分、ATM 未取號 30 分、ATM 已取號則下單日次日 23:59+60 分）自動取消並還庫存（`pg_cron` 跑 `expire_unpaid_orders`，每 5 分鐘）。
- 冪等靠 `ecpay_payment_attempts` 表；金額不符標記 `payment_anomaly='amount_mismatch'`；取消後才入帳的極少數情況標記 `payment_anomaly='paid_after_cancel'`，需人工退款。
- 客人可自助取消「信用卡待付款」「ATM 未取號」的訂單（`cancel_unpaid_order_by_customer`）；ATM 已取號不開放自助取消。
- 訂單編號年份從 4 碼改 2 碼（只影響新產生的編號）；判斷「今天」改用台北時區（避免切換日期時差一天）。
- 環境變數（只列名稱）：`ECPAY_PAYMENT_MERCHANT_ID`/`_HASH_KEY`/`_HASH_IV`/`_ENV`。沒設定時 Staging 退回綠界公開測試帳號，Production 沒設定就是沒設定。`ECPAY_LOGISTICS_*` 是否跟付款金鑰共用，官方文件無明確定論，上線前要跟綠界確認。

### 「我的訂單」改版（已部署 Staging）
表格呈現、現貨訂單只顯示付款/出貨兩個狀態、已取消訂單顯示淺色 X、展開明細改商品表格（伺服器端讀圖）。

### 後台手機推播通知（PWA，已在 Staging 真機實測通過）
新訂單/取消訂單會推播到已訂閱的後台手機（`/backend` 本身已是可安裝 PWA）。**管理員新訂單的 LINE 通知已移除**，現在新訂單唯一的管理員通知就是這個手機推播——上 Production 前必須先備妥 VAPID 環境變數＋`admin_push_subscriptions` 表＋至少一台手機完成訂閱，否則 Production 新訂單會完全沒有任何通知。
- 內容只放商品名稱/規格/數量/金額/付款方式，不含姓名/手機/Email/地址。發送失敗一律吞掉，不影響下單/取消本身。
- Service Worker scope 明確鎖在 `/backend`。環境變數（只列名稱）：`VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT`——Staging 已設定，**Production 完全沒設定**，上線時需使用者自己產生新的一組。
- ⚠️ Android（尤其 OPPO/ColorOS）手機若收到通知但不跳出/不震動，先檢查系統「管理閒置應用程式」有沒有把 Chrome 跟這個已安裝的後台 App 排除在限制之外（已實機確認是手機系統設定造成，不是程式問題）。
- 還沒做：包裹未取通知（階段 D）。

### SQL 檔案現況（都在 `supabase/manual-fixes/`，只產生檔案、不會自動套用）

| 檔案 | 內容 | Staging | Production |
|---|---|---|---|
| `202611110001` | 運費/移除宅配/面交限預購/現貨與預購不混買/7-11 選店 | ✅ | 待補 |
| `202611110002` | 清測試單 | — | — |
| `202611110003` | 35 個函式收權限（見下方「Supabase 函式權限」） | ✅ | ✅ |
| `202611110004` | `delete_community_order` 有保護版 | ✅ | 待補 |
| `202611110005` | 清社群訂單測試資料 | — | — |
| `202611120001` | `create_storefront_order` 收回 anon/authenticated 權限 | ✅ | 待補（要跟 `202611110001` 一起、確認程式已不用 anon session 才貼） |
| `202611120002` | 清測試單 | ✅ | — |
| `202611120003` | 付款欄位/`ecpay_payment_attempts`/5 個函式/`pg_cron` 排程 | 待套用（需先確認 `pg_cron` extension 已開啟） | 待補 |
| `202611120004` | 訂單編號年份改短 | 待套用 | 待補 |
| `202611120005` | 客人自行取消未付款訂單函式 | 待套用 | 待補 |
| `202611120006` | 清 6 筆 Staging 測試單 | 待套用 | — |
| `202611120007` | 訂單編號改台北時區判斷日期 | ✅ | 待補 |
| `202611130001` | 黑名單計次表 | ✅ | 待補 |
| `202611130002` | 黑名單加手動封鎖欄位 | ✅ | 待補 |
| `202611140002` | 後台手機推播訂閱表 `admin_push_subscriptions` | 應已套用（真機推播已實測通過，需直接核對） | 待補 |

**Production 更版建議順序**（需使用者明確核准＋綠界審核通過）：先部署程式 → 依序貼 `202611110001`→`202611120003`→`0004`→`0005`→`202611120001`（下單只能走伺服器那條最後貼）→ 確認 `pg_cron` 已啟用 → Vercel Production 填入綠界正式金鑰 → 確認寄信設定 → 一筆小額真實測試。

### Supabase 函式權限
Production Security Advisor 曾抓到 35 個 `SECURITY DEFINER` 函式可被 `anon`/`authenticated` 直接呼叫（Supabase 建函式預設額外授權這兩個角色，舊 migration 只 revoke from public，沒收到這兩個）。`202611110003` 已在 Staging + Production 套用並驗證（Security Advisor 0 錯誤，6 警告，原本 72 個）。**新規則（`AGENTS.md` 第 12 條）**：今後任何新 `public` schema 函式建立時就要 `revoke ... from public, anon, authenticated`，只 revoke from public 不夠。

### 待查問題：已登入時右上角偶爾仍顯示「登入」按鈕（調查中，尚未重現）
排查過：middleware 刷新邏輯正常；密碼登入/OAuth 登入後都有強制重新整理 header。**有一個具體嫌疑，還沒確認**：`checkout-client.tsx` 預購/面交結帳成功後的 `router.push('/order-success...')` 是 client-side 導頁且沒有呼叫 `router.refresh()`，跟另外兩處會改變登入狀態的地方寫法不一致——如果 root layout 的 RSC payload 曾在登入前被 prefetch/cache 過，可能短暫顯示登入前的 header。**這只是假設，沒有實測重現**，需要使用者提供：是哪一頁、電腦或手機、是否剛好是結帳/綠界導回後看到的。確認後的建議修法是在那行 `router.push` 旁邊補 `router.refresh()`。

---

## 十、Verification 現況摘要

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
