# 後台 PWA ＋手機推播通知（Web Push）

後台（`/backend`）是可安裝的 PWA，並用 Web Push 在「有新訂單」「訂單被取消」時推播到已訂閱的手機。這份文件只記錄這個子系統的設計，不是逐輪開發紀錄；目前狀態（哪些已套用、哪些還沒）請看 `AI_HANDOFF.md` 的「後台手機推播通知（PWA，目前狀態）」小節。

## 範圍

- 目前只做兩種通知：新訂單、訂單取消（取消時如果該單已付款，標題會改成「需要退款」）。
- 系統自動逾時取消（`pg_cron` 排程的 `expire_unpaid_orders`）不發通知。
- LINE 的新訂單通知維持不動，不互相取代；是否之後關掉 LINE 是獨立的後續決定。
- 不處理「包裹未取」通知（屬於之後物流單階段，目前只是預留概念，程式完全沒碰）。
- 只涵蓋前台購物網站（現貨/預購）訂單；社群／連線代購／LINE bot 完全不在範圍內，程式碼也沒有互相依賴。

## PWA 本身

- `public/backend/manifest.json`：`name`/`short_name` 為「小企鵝後台」，`start_url`/`scope` 都是 `/backend`，`display: standalone`，`theme_color` 是後台粉色 `#ec4899`，192/512 兩種圖示用現有的企鵝 logo（`public/backend/icons/`）。
- `public/backend/sw.js`：
  - `install`/`activate`：只負責讓新版 SW 盡快生效（`skipWaiting`/`clients.claim()`），沒有做任何 fetch 快取——後台要每次都抓最新資料。
  - `push`：解析伺服器送來的 JSON payload（`{type, title, body, url, tag}`），呼叫 `showNotification()`；依 `type` 決定震動模式（新訂單較長、取消較短），通知帶一個「查看訂單」action。
  - `notificationclick`：關掉通知，找現有的 `/backend` 分頁就 focus + `navigate()`，沒有就 `clients.openWindow()`。
- `lily-backend.html` 的 `<head>`：`<link rel="manifest">`、`theme-color`、apple-touch-icon，以及 SW 註冊（`navigator.serviceWorker.register('/backend/sw.js', { scope: '/backend' })`，只在 `location.pathname === '/backend'` 時執行）。
- **Scope 對齊**：`next.config.ts` 的 `headers()` 幫 `/backend/sw.js` 加上 `Service-Worker-Allowed: /backend`，跟註冊時明確傳入的 `scope: '/backend'` 對起來，不依賴「SW 預設 scope 是它所在目錄」這個規則本身是否剛好涵蓋沒有結尾斜線的 `/backend` 這個 URL。

## 後端

```
src/lib/push/
  config.ts              讀 VAPID_* 環境變數、設定 web-push
  subscriptions.ts        admin_push_subscriptions 表的 CRUD（service_role）
  send.ts                 sendAdminPush()：對所有訂閱發送，失效的刪掉，錯誤只記錄
  order-notifications.ts  sendAdminOrderCreatedPush() / sendAdminOrderCancelledPush()
                           負責把訂單資料組成通知文字（商品行、金額、付款方式）
```

- `sendAdminPush({type, title, body, url, tag})`：查 `admin_push_subscriptions` 全部訂閱，用 `web-push` 套件逐筆送出；單筆收到 404/410（訂閱已失效）就刪掉那筆、不算錯誤；其他錯誤只 `console.error`（不印 endpoint 或任何金鑰），整支函式永遠不會 throw。
- 三個呼叫點（新訂單、客人自助取消、後台取消）都是在原有的 Email/LINE 通知呼叫之後，直接 `await sendAdminOrderCreatedPush(...)` / `await sendAdminOrderCancelledPush(...)`，等它做完才回應——跟這個專案現有的 LINE/Email 通知同一個模式。這代表發送序列化在同一個 serverless function 執行期間完成，不需要額外用 `next/server` 的 `after()`；之所以選這個做法而不是 `after()`，是因為專案裡所有既有的通知函式（Email/LINE）全部都是這樣處理的，維持同一套模式比引入新機制更不容易出錯，也更容易維護。
- 通知內容只能放：訂單編號、商品名稱、規格、數量、金額、付款方式。絕對不要加姓名、手機、Email、地址、取貨門市——推播內容會經過瀏覽器廠商（例如 Google）的推播伺服器中轉，這些欄位洩漏的風險跟一般 API 不一樣。
- 新訂單內文最多列 8 項商品，超過的那些合併成最後一行「…還有 N 項」；這是因為 Android 通知展開後本身也有行數上限，不是為了精簡內容。

### API：`src/app/api/backend/push/route.ts`

跟 `src/app/api/backend/blacklist/route.ts` 同一套 `guardBackendRequest` + `backendRateLimit` 寫法。

- `GET`：回 `{ok, configured, vapidPublicKey, subscriptionCount}`。`configured=false` 代表 Vercel 環境還沒設 VAPID 金鑰。
- `POST`，`action`：
  - `subscribe`：存 `{endpoint, p256dh, auth, userAgent}`（`endpoint` unique，重複訂閱會 upsert 覆蓋）。
  - `unsubscribe`：依 `endpoint` 刪除。
  - `test`：呼叫 `sendAdminPush` 送一則固定內容的測試通知給所有訂閱，回傳實際送出/清除失效訂閱的筆數。

### 資料庫：`admin_push_subscriptions`

見 `supabase/manual-fixes/202611140002_admin_push_subscriptions.sql`。只有 `id`/`endpoint`(unique)/`p256dh`/`auth`/`user_agent`/`created_at`/`last_used_at`，已開 RLS、不建立任何 policy，只 grant `select/insert/update/delete` 給 `service_role`。不需要任何 SQL 函式（純粹的訂閱資料，沒有商業邏輯要在資料庫層保護）。

### 環境變數

`VAPID_PUBLIC_KEY`、`VAPID_PRIVATE_KEY`、`VAPID_SUBJECT`（`mailto:` 格式）。公鑰透過上面的 `GET /api/backend/push` 回給前端用（不是用 `NEXT_PUBLIC_*` 前綴——後台頁面是 `lily-backend.html` 這份靜態字串經 `src/app/backend/route.ts` 回傳的，不會經過 Next 的建置時 bundling/inlining，`NEXT_PUBLIC_*` 在這裡沒有意義，只能靠執行期的 API 呼叫把值帶過去）。私鑰只給伺服器端的 `web-push` 套件用，絕對不能出現在任何回應或記錄裡。Staging 跟 Production 必須是不同的兩組金鑰。

## 前端訂閱 UI

運營管理 > 網站功能開關頁最下面的「手機通知」卡片（`lily-backend.html`）：

- 「開啟手機通知」：讀 `GET /api/backend/push` 確認已設定 VAPID 金鑰 → `Notification.requestPermission()` → `registration.pushManager.subscribe({userVisibleOnly:true, applicationServerKey: urlBase64ToUint8Array(vapidPublicKey)})` → 把結果 `POST` 給後端存起來。
- 「傳送測試通知」：`POST {action:'test'}`，收到的 `sent`/`removed` 筆數會顯示在 toast 裡。
- 「關閉通知」：`subscription.unsubscribe()` 之後再通知後端刪掉那筆。
- 瀏覽器不支援 `serviceWorker`/`PushManager`/`Notification` 任一個 API（多數 iOS 瀏覽器）時，顯示一句說明文字並停用「開啟」按鈕，不會整頁壞掉。

## 深層連結（通知點擊後開到哪裡）

通知的 `url` 固定是 `/backend?order={訂單編號}`。`lily-backend.html` 的 `openOrderDeepLinkIfRequested()` 在 `DOMContentLoaded` 時讀這個查詢參數：切到「訂單管理」分頁、把搜尋框設成那個訂單編號、觸發查詢；查到之後自動展開該筆明細並捲動過去。因為「訂單管理」分頁原本切換時就會自動查詢（`activateTab` 內建），這支函式只是多做了「設定搜尋字」跟「查完之後展開明細」這兩件事，用簡單輪詢（最多 3 秒）等非同步查詢完成，沒有改動既有查詢流程本身。

## 已知限制 / 還沒驗證的部分

- Service Worker 的 scope 在真實 Android 手機、真實安裝成 PWA 之後是否真的生效（能不能收到 push、點通知是否正確開啟/聚焦分頁），需要使用者在手機上實測，開發環境沒有瀏覽器可以模擬完整的 Push/Notification 行為。
- 「包裹未取」通知完全沒有實作（等物流單階段）。
- 這一輪沒有把 LINE 新訂單通知關掉，兩套通知會同時存在一段時間，是刻意的（先確認推播真的用得動再決定要不要關 LINE）。
