# 綠界（ECPay）整合技術筆記

本文件整理綠界科技官方技術文件的重點，供金流物流階段 3（付款）與階段 4
（物流單）實作前參考，避免實作時用猜的。

**方法論與限制**：內容只讀官方文件（`developers.ecpay.com.tw` 的頁面與
`ecpay.com.tw/Content/files/*.pdf` 官方手冊），不使用第三方部落格/套件
文件當依據——文中如果引用了第三方資料（例如 GitHub 套件、鐵人賽文章），
一律明確標示「非官方」，只作為輔助參考，不能當成實作依據。官方頁面透過
網頁擷取工具讀取，有些頁面內容較長，擷取結果可能不是逐字全文，所以本文
盡量附原文關鍵句並標出來源網址，方便之後對照原文。凡是頁面沒有寫清楚、
或多個頁面彼此矛盾的地方，一律標註「**文件未明確，需向綠界客服確認**」
或「**文件前後矛盾**」並附原文，不自己猜測或下結論。

本文件不含任何金鑰、不含正式或測試環境的商店代號/卡號等實際測試資料值
（測試資料請查官方文件原文取得，這裡只標註「見官方文件」與頁面位置）。

---

## 目錄

- [A. 金流（全方位金流／導向綠界付款頁）](#a-金流全方位金流導向綠界付款頁)
  - [A1. 介接方式：如何讓本站不接觸卡號](#a1-介接方式如何讓本站不接觸卡號)
  - [A2. 建立交易參數與 MerchantTradeNo](#a2-建立交易參數與-merchanttradeno)
  - [A3. CheckMacValue 計算方式](#a3-checkmacvalue-計算方式)
  - [A4. 三種通知：ReturnURL／OrderResultURL／PaymentInfoURL](#a4-三種通知returnurlorderresulturlpaymentinfourl)
  - [A5. ATM 虛擬帳號繳費期限（ExpireDate）](#a5-atm-虛擬帳號繳費期限expiredate)
  - [A6. ATM 逾期後才轉帳的通知行為](#a6-atm-逾期後才轉帳的通知行為)
  - [A7. 信用卡退款（DoAction）](#a7-信用卡退款doaction)
  - [A8. ATM 付款是否有退款 API](#a8-atm-付款是否有退款-api)
  - [A9. 測試環境](#a9-測試環境)
  - [A10. 對帳與撥款](#a10-對帳與撥款)
- [B. 物流（超商取貨，7-11 店到店 C2C）](#b-物流超商取貨7-11-店到店-c2c)
  - [B1. 電子地圖 API](#b1-電子地圖-api)
  - [B2. 建立物流訂單 API](#b2-建立物流訂單-api)
  - [B3. 物流單標籤（列印託運單）](#b3-物流單標籤列印託運單)
  - [B4. 物流狀態通知（ServerReplyURL）與 RtnCode 對照表](#b4-物流狀態通知serverreplyurl與-rtncode-對照表)
  - [B5. 取消物流單](#b5-取消物流單)
  - [B6. 取貨期限、逾期退回流程與費用](#b6-取貨期限逾期退回流程與費用)
  - [B7. 運費收費模式與金鑰是否共用](#b7-運費收費模式與金鑰是否共用)
  - [B8. 物流測試環境](#b8-物流測試環境)
- [C. 我們這邊的串接重點](#c-我們這邊的串接重點)
  - [C1. 建議的環境變數名稱清單](#c1-建議的環境變數名稱清單)
  - [C2. 通知端點路由設計建議](#c2-通知端點路由設計建議)
  - [C3. 風險清單](#c3-風險清單)
- [文件未明確，需向綠界客服確認的項目清單](#文件未明確需向綠界客服確認的項目清單)

---

## A. 金流（全方位金流／導向綠界付款頁）

### A1. 介接方式：如何讓本站不接觸卡號

建議採用「全方位金流（AioCheckOut）」，由前端網頁以 `POST` /
`application/x-www-form-urlencoded` 將表單**導轉（Submit）**到綠界的
付款頁，由綠界自己的頁面收集卡號，本站完全不會接觸、也不會傳輸卡號本身。

- 介接網址：
  - 測試環境：`https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5`
  - 正式環境：`https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5`
- 來源：[全方位金流付款](https://developers.ecpay.com.tw/?p=2864)

理由：這是綠界官方唯一有完整文件、以「導轉到綠界頁面輸入卡號」為前提
設計的介接方式（相對於「信用卡卡號交易授權」[45958](https://developers.ecpay.com.tw/?p=45958)
這類需要商家自己的頁面直接收卡號再送到綠界授權的 API，那種方式會讓
本站成為 PCI DSS 範圍內系統，不符合「完全不接觸卡號」的需求，本文件
不建議採用）。

### A2. 建立交易參數與 MerchantTradeNo

必填參數（節錄，完整請見來源頁面）：

| 參數 | 型別/長度 | 說明 |
|---|---|---|
| MerchantID | String(10) | 特店編號 |
| MerchantTradeNo | String(20) | 特店訂單編號，**唯一值，不可重複使用** |
| MerchantTradeDate | String(20) | `yyyy/MM/dd HH:mm:ss` |
| PaymentType | String(20) | 固定填 `aio` |
| TotalAmount | Int | 整數，不可有小數點，僅限新台幣 |
| TradeDesc | String(200) | 交易描述，勿帶特殊字元 |
| ItemName | String(400) | 商品名稱，多筆以 `#` 分隔；**超過 400 字元會被截斷，截斷處容易產生亂碼並導致檢查碼錯誤、掉單** |
| ReturnURL | String(200) | 伺服器端通知網址 |
| ChoosePayment | String(20) | 頁面列出的值只有 `ALL`；另見 A5 的 `ATM` 值 |
| CheckMacValue | String | 檢查碼 |
| EncryptType | Int | 固定填 `1`（SHA256） |

- **MerchantTradeNo 規則**：String(20)，頁面未標示最小長度；格式為
  「英數字大小寫混合」；「特店訂單編號均為唯一值，不可重複使用」。
  頁面沒有寫明是否允許底線、連字號等符號——**文件未明確，需向綠界客服
  確認 MerchantTradeNo 是否只能英數字、還是也接受 `-`/`_` 等符號**。
  對應我們的 `order_no`：由於訂單編號不可重複使用，建議不要直接拿
  `order_no`（例如 `PKS2026111100001`）原樣當 `MerchantTradeNo`，而是
  在重新送出同一張待付款訂單的付款請求時（例如使用者付款失敗後重試）
  產生新的 `MerchantTradeNo`（例如 `order_no` + 短序號後綴），避免
  「同一張訂單第二次嘗試付款」被綠界判定成重複編號而失敗。
- ReturnURL 不可與 OrderResultURL 設定在相同位置（頁面明確要求）。
- 來源：[全方位金流付款](https://developers.ecpay.com.tw/?p=2864)

### A3. CheckMacValue 計算方式

綠界的 CheckMacValue 計算方式**有兩種版本，依使用的 API 而不同**，必須
先確認自己串的 API 屬於哪一種：

**版本一：傳統查詢字串版本（全方位金流 AioCheckOut 等多數舊版 API 使用）**

1. 把所有要送出的參數（排除空值/未傳送的非必填參數）依參數名稱英文字母
   A→Z 排序，用 `&` 串接成查詢字串（例如
   `MerchantID=xxx&MerchantTradeNo=xxx&...`）。
2. 字串前面加上 `HashKey=`，後面加上 `&HashIV=`。
3. 對整串做 URL encode，**encode 的結果必須符合綠界「.NET 編碼」規則**，
   跟各語言預設的 `urlencode()` 不完全一樣，常見的坑是：PHP 的
   `urlencode()` 會把 `!` 編成 `%21`，但綠界要求維持 `!`，需要再手動
   `str_replace` 換回來；其他類似需要還原的符號還包括 `-`、`_`、`.`、
   `*`、`(`、`)` 等。
4. URL encode 後的字串整個轉小寫。
5. 做 SHA256 雜湊。
6. 雜湊結果轉大寫，即為 `CheckMacValue`。
- 來源：[什麼是 CheckMacValue](https://support.ecpay.com.tw/?p=16800)、
  [Appendix / Checksum Mechanism](https://developers.ecpay.com.tw/?p=32236)

**版本二：新版 Data 欄位版本（部分新版 API，例如信用卡 DoAction 這類帶
`Data` 加密欄位的 API 使用）**

公式：`CheckMacValue = SHA256(URLEncode(HashKey + Data明文 + HashIV))`，
建議用 `Uri.EscapeDataString`（.NET）做轉換；頁面明確提醒「**這與全方位
金流（AIO）文件附錄的編碼方式不同**」。
- 來源：[Appendix / Checksum Mechanism](https://developers.ecpay.com.tw/?p=32236)

**物流 API 另有自己的 CheckMacValue 計算方式頁面**：
[物流整合 CheckMacValue 計算方式](https://developers.ecpay.com.tw/?p=7424)
（這次已補查這頁完整內容，詳見下方「物流版本」）。

**物流版本（補查結果，對應上方清單第 3 項）**：這頁的步驟跟版本一的
排序／URL encode／轉小寫／轉大寫四個步驟**完全一樣**：
1. 把要送出的參數依第一個英文字母 A→Z 排序（首字母相同時比第二個字母，
   依此類推），用 `&` 串接。
2. 字串前面加 `HashKey=`、後面加 `&HashIV=`。
3. 對整串做 URL encode，原文明確要求「請確認您的語言的 UrlEncode
   function 轉換後的結果符合附錄 URLENCODE 轉換表中的『.NET 編碼
   (ecpay)』欄位值」，不符的字元要用字元替換處理（例如 PHP 需把
   `%2d`/`%5f`/`%2e`/`%21`/`%2a`/`%28`/`%29` 還原成
   `-`/`_`/`.`/`!`/`*`/`(`/`)`）。
4. URL encode 後的字串整個轉小寫。

**唯一不同、而且是關鍵差異的一步**：**物流版本用 MD5，不是 SHA256**
（原文：「以 MD5 加密方式來產生雜湊值」），算完 MD5 再轉大寫產生
`CheckMacValue`；版本一（全方位金流 AioCheckOut）用的是 **SHA256**。
頁面本身沒有提到 AioCheckOut 或 SHA256，無法從這頁判斷官方是否認為
兩者「同一套算法」，但依步驟逐項比對，**排序/encode/大小寫轉換這四步
相同，雜湊演算法不同（物流=MD5，全方位金流=SHA256）**，這點在實作
物流通知（ServerReplyURL／電子地圖回傳）驗簽時必須用 MD5，不能直接
照抄金流那套用 SHA256 的程式碼，否則驗簽一定會失敗。
- 來源：[物流整合 CheckMacValue 計算方式](https://developers.ecpay.com.tw/?p=7424)

常見錯誤（來源同上）：
- 綠界只支援 UTF-8，亂碼會導致無法計算檢查碼。
- HashKey／HashIV 填反、多帶空白，或誤把金鑰本身當一般參數送出，都會
  造成 CheckMacValue Error。
- 參數沒有依 A–Z 排序也會失敗（版本一）。

**文件未明確，需向綠界客服確認**：版本一的參數排序規則文件沒有給出
完整的特殊字元 URL encode 對照表（只舉了 `!`、`-`、`_`、`.`、`*`、
`(`、`)` 幾個例子），實作時建議直接找官方 SDK（Node.js/PHP 皆有）參考
其內建的 encode 處理，不要自己從零刻這段字元替換邏輯。

### A4. 三種通知：ReturnURL／OrderResultURL／PaymentInfoURL

- **ReturnURL（伺服器背景通知）**：綠界在付款完成後，以伺服器對伺服器
  的方式 POST 到此網址，**收到後必須回應純文字 `1|OK`**（原文：「1|OK
  僅是廠商回應綠界是否收到通知，並不會改變付款狀態」，代表就算回
  `1|OK`，商家這邊仍要自己依內容判斷付款是否成功再更新訂單狀態，不是
  回了 `1|OK` 就代表付款成功）。頁面建議**以 ReturnURL 為付款結果的
  主要依據**，因為前端操作或網路問題可能導致 OrderResultURL 收不到
  通知。
- **OrderResultURL（前端導回）**：消費者付款完成後，綠界以瀏覽器端
  `POST` 把付款結果帶到這個網址，讓客人的瀏覽器導回我們的網站並顯示
  結果。限制：**銀聯卡及非即時交易（ATM、CVS、BARCODE）不支援此
  參數**（也就是說 ATM 付款不會觸發 OrderResultURL，前端不能依賴這個
  網址判斷 ATM 付款是否完成）。若同時設定 OrderResultURL 與
  ClientBackURL，以 OrderResultURL 為主。
- **PaymentInfoURL（ATM/CVS/BARCODE 取號結果通知）**：使用者選擇 ATM
  等非即時付款方式時，綠界會先產生繳費資訊（例如 ATM 虛擬帳號），再以
  伺服器對伺服器方式通知這個網址，商家收到後同樣要回應 `1|OK`。這次
  調查沒有單獨擷取到 PaymentInfoURL 專屬頁面的完整欄位表，實作時要
  另外查「付款方式 / 取號結果通知」（[2881](https://developers.ecpay.com.tw/?p=2881)）
  頁面的完整參數。
- 來源：[全方位金流付款](https://developers.ecpay.com.tw/?p=2864)、
  [取號結果通知](https://developers.ecpay.com.tw/?p=2881)

**重送機制與冪等**：這次調查在金流（付款）通知頁面沒有查到跟物流
ServerReplyURL 同樣明確的「每天重送 N 次」說明（物流的重送規則見
B4）。**文件未明確，需向綠界客服確認金流 ReturnURL/PaymentInfoURL
的重送次數與間隔**。但不論官方是否會重送，我們自己的路由都必須做到
冪等：收到 ReturnURL 通知時，先用 `MerchantTradeNo`／`TradeNo` 查
訂單目前狀態，如果已經是「已付款」就只回 `1|OK`、不要重複執行扣款後
續動作（寄通知信、觸發出貨等），避免同一筆通知被重送時被處理兩次。

### A5. ATM 虛擬帳號繳費期限（ExpireDate）

- **型別**：Int（整數，**以天為單位**，不是日期字串）。
- **範圍**：最短 1 天，最長 60 天。
- **預設值**：若不設定此參數，預設為 3 天。
- **可否由廠商指定天數**：可以，這個參數本身就是用來指定天數。
- **到期時間計算**：原文範例「以天為單位，例如 7/1 號訂單成立，有效
  天數設為 3 天，則到期日為 7/4 23:59 截止」——也就是「訂單成立日 +
  N 天」的那一天 23:59 截止，不是精確到秒的時間點。
- **「2 天」能不能做到**：**可以**，直接把 `ExpireDate=2` 送出即可，
  落在 1～60 天的允許範圍內。
- 來源：[ATM 虛擬帳號付款](https://developers.ecpay.com.tw/?p=2872)

另外要注意：查詢類 API（[查詢 ATM/CVS/BARCODE 取號結果](https://developers.ecpay.com.tw/?p=5615)）
的回應欄位裡，ATM 的 `ExpireDate` 在不同頁面有「只到日期」跟「含時間」
兩種不一致的格式描述（英文版查詢頁寫 `yyyy/MM/dd`，建立訂單時的
`ExpireDate` 卻是整數天數）——**這是兩個不同意義的欄位（建立時送整數
天數／查詢回應時收到的是算好的到期日字串），不是同一個欄位格式矛盾，
但命名相同容易搞混，實作時要特別注意別把「建立訂單要送的天數」跟
「查詢結果收到的到期日字串」搞混**。

### A6. ATM 逾期後才轉帳的通知行為

本次查詢沒有找到官方頁面明確、完整地說明「客人逾期後才轉帳，綠界會不
會通知、通知內容是什麼」這個情境。能找到的相關原文只有：取號結果通知
頁面提到「綠界無法阻擋客人延遲入帳、金額不符或重複入帳」（[取號結果
通知](https://developers.ecpay.com.tw/?p=2881)）這類概念性說明，但沒
有具體描述逾期入帳時 PaymentInfoURL／ReturnURL 會不會再收到一次付款
完成通知、或者逾期入帳的款項要怎麼處理。

**文件未明確，需向綠界客服確認**：
1. ATM 繳費期限（`ExpireDate`）過期之後，如果客人還是把錢轉進那組
   虛擬帳號，綠界是否仍會送出一次「付款完成」的 ReturnURL 通知？
2. 如果會通知，通知裡有沒有欄位可以讓我們分辨「這是準時入帳」還是
   「逾期入帳」？
3. 如果不會再通知，這筆錢的處理流程是什麼（退還給客人？需要商家主動
   聯繫綠界？）？

系統設計上的因應建議（在確認官方答案前的保守做法）：訂單到了
`ExpireDate` 那天 23:59 還沒收到 ReturnURL 通知，就先把訂單狀態標成
「逾期未付款」並釋放庫存（階段 3 才實作逾期取消邏輯，這裡先記錄
設計方向）；但程式仍要保留「逾期之後如果真的收到一筆遲到的 ReturnURL
通知，該怎麼處理」這條分支的設計空間，不要寫死成「只要過了期限就完全
不再處理任何同筆訂單的付款通知」，否則萬一客服確認會補通知，會變成
收到錢但訂單狀態對不上。

### A7. 信用卡退款（DoAction）

- **正式環境網址**：`https://ecpayment.ecpay.com.tw/1.0.0/Credit/DoAction`
  （HTTP POST，`Content-Type: application/json`）。
- **測試環境**：頁面本文寫「測試環境：因無法提供實際授權，故無法使用
  此 API」。
- 來源：[信用卡請退款功能](https://developers.ecpay.com.tw/?p=45919)

四種 `Action` 值：

| Action | 名稱 | 適用時機（原文關鍵句） |
|---|---|---|
| `C` | 關帳 | 「如果此筆訂單要送至銀行請款，須執行[關帳](Action=C)」 |
| `R` | 退刷 | 「在系統關帳或自行關帳後，可修改訂單金額」 |
| `E` | 取消 | 「可用於取消關帳，訂單將會回復到前一個的狀態」 |
| `N` | 放棄 | 「適用在關帳前放棄此筆交易，不做請款」 |

必填參數（節錄）：外層 `MerchantID`、`RqHeader`（內含 `Timestamp`，
驗證時間區間 10 分鐘內有效）、`Data`（加密資料，內含 `MerchantID`、
`MerchantTradeNo`、`TradeNo`、`TotalAmount`；`Action` 欄位文件未標示
「必填」但範例都有帶）。

**部分金額退刷是否可行——這是先前查到文件互相矛盾的地方，明確標示如
下**：
- 「退刷」段落原文：「**一般授權才能作部份金額退刷**」。
- 但同時又寫：「**分期的交易一定得全額退刷**」、「**紅利折抵交易須
  全額退刷，僅一般交易才可退刷部分金額**」。
- 「放棄」（Action=N）段落原文：「**一律會以訂單全額進行退款**」，
  代表 `N` 這個動作本身不支援部分退款。
- 結論：部分金額退刷**只在「一般授權、非分期、非紅利折抵」交易、且
  走 `R`（退刷）這個 Action 時才可行**；`N`（放棄）無論如何都是全額。
  這不是文件自相矛盾，而是「`R` 可以部分退款，但 `R` 只對特定交易類型
  開放部分退款；`N` 則完全不支援部分退款」——兩段規則適用的 Action
  不同，合起來理解才不會誤判。

**退刷期限**：**文件未明確，需向綠界客服確認**。本次查到的唯一跟
「天數」有關的規定，是「關帳」本身的期限（關閉每日自動關帳後，訂單
需在 21 天內完成關帳；第 80 天未關帳會發通知；超過 90 天系統會放棄
未關帳訂單），這是「要不要關帳」的期限，不是「已經關帳的交易，之後
還能退刷多少天」的期限，兩者不能混用。

**其他發現的文件不一致之處（供實作時留意，不是這次要解決的問題，先
記錄）**：
- 「要關帳」階段的全額退款流程要求先執行 `E`（取消關帳），但「取消」
  段落的注意事項又寫「銀聯卡交易在『要關帳』狀態時不可執行取消關帳」，
  文件沒有說明銀聯卡這種情況下該怎麼處理退款。
- 退款流程步驟提到要讀「`close_data` 中最後一筆 `amout`」的金額，但
  `amout` 疑似是 `amount` 的拼字誤植，且文件沒有定義 `close_data`
  這個欄位的完整結構。

### A8. ATM 付款是否有退款 API

**沒有**，確認如預期。DoAction 退款 API（A7）的介接對象是信用卡
（`Credit/DoAction`），本次調查沒有找到任何「ATM 虛擬帳號付款」對應
的退款 API 頁面；取號結果通知頁面（[2881](https://developers.ecpay.com.tw/?p=2881)）
也只描述「取號」與「付款完成通知」，沒有退款相關端點。**這代表 ATM
付款的退款（例如階段 5 的退款流程）只能走人工匯款退還，不能透過
API 自動退款**，實作退款流程時要特別處理「付款方式是 ATM」跟「付款
方式是信用卡」這兩條完全不同的分支。

### A9. 測試環境

- **測試付款網址**：`https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5`
- **測試信用卡號**：見官方頁面
  [Stage Environment(Test Mode)](https://developers.ecpay.com.tw/?p=22696)
  的「測試資訊」章節，不同卡號對應不同測試情境（一般交易 / 彈性
  分期），請直接查該頁，本文件不貼卡號值。
  - 有效期限要填「晚於當下日期」的月年，否則交易會失敗（原文大意）。
  - 測試環境**不支援海外信用卡**。
  - 銀聯卡付款在測試環境由綠界提供「模擬結帳頁面」，不是真實頁面，
    頁面提醒不要輸入真實銀聯卡號。
- **如何在測試環境模擬 ATM 付款完成**：**文件未明確，需向綠界客服
  確認**。這次調查只查到「測試環境在付款結果通知時，系統會向特店的
  ReturnURL 發送模擬付款通知」這種概念性描述，沒有查到 ATM 這類
  「先取號、等待入帳」情境下，測試環境具體怎麼觸發「模擬入帳成功」
  這個動作（例如是否要登入特店測試後台手動觸發、或是否有專屬的
  模擬入帳 API）。這點會直接影響階段 3 的測試能不能跑完整流程，
  建議優先跟客服確認。
- 來源：[Stage Environment(Test Mode)](https://developers.ecpay.com.tw/?p=22696)

### A10. 對帳與撥款

- **信用卡撥款對帳 API**：廠商以 POST 把查詢條件送到綠界，綠界檢核
  後回傳 CSV 檔供下載，內容包含請款與退款紀錄的付款資訊。
  - 查詢日期類別分三種：依交易款項結算日、依關帳日、依撥款入帳日。
  - 「結算日期」＝交易款項結算至信託專戶的日期，為關帳後次一個
    工作日。
  - 「撥款入帳日期」＝結算日期加上撥款天期，即款項實際撥入綠界帳戶
    （應為商家收款帳戶）的日期。
  - 限制：需先在後台設定介接 IP；同一 IP 一分鐘內只能下載一個對帳
    資料檔；官方建議每日查詢一次。查詢時間限制：搜尋日期必須為銀行
    上班日 14:00 之後才查得到資料。
  - **測試環境無法使用此 API**。
  - 來源：[信用卡撥款對帳](https://developers.ecpay.com.tw/?p=2898)、
    CSV 欄位說明（[16604](https://developers.ecpay.com.tw/?p=16604)）
- **一般撥款週期（確切天數）**：**文件未明確，需向綠界客服確認**。
  這次調查沒有查到「信用卡請款後第幾個工作天撥款」「ATM 入帳後第幾個
  工作天撥款」這類明確天數的官方頁面，只查到「關帳」本身的時間點
  （每日 20:00 系統自動關帳，來源為較舊的
  [ecpay_012.pdf](https://www.ecpay.com.tw/Content/files/ecpay_012.pdf)
  手冊，可能已過時，請以官網現行頁面為準，不建議直接引用這份 PDF
  的具體天數）。

---

## B. 物流（超商取貨，7-11 店到店 C2C）

### B1. 電子地圖 API

- **測試環境**：`https://logistics-stage.ecpay.com.tw/Express/map`
- **正式環境**：`https://logistics.ecpay.com.tw/Express/map`
- 傳輸方式：HTTP POST，`application/x-www-form-urlencoded`。
- 來源：[Creating orders(B2C/C2C)](https://developers.ecpay.com.tw/?p=22409)

**請求參數**：

| 欄位 | 型別/長度 | 必填 | 說明 |
|---|---|---|---|
| MerchantID | String(10) | 必填 | 特店編號 |
| MerchantTradeNo | String(20) | 文件未標示必填 | 僅限英數字，需唯一不可重複使用 |
| LogisticsType | String(20) | 必填 | 目前文件只列 `CVS`（超商取貨） |
| LogisticsSubType | String(20) | 必填 | 見下方可用值；注意參數名稱是 `LogisticsSubType`，**不是**使用者指示裡寫的 `ChooseLogisticsSubType`，實作時以官方欄位名 `LogisticsSubType` 為準 |
| IsCollection | String(1) | 必填 | `N`：不代收；`Y`：代收貨款 |
| ServerReplyURL | String(200) | 必填 | 選店結果回傳網址 |
| ExtraData | String(20) | 文件未標示必填 | 附加資料，綠界原值回傳，可用來帶我們自己的關聯 id |
| Device | Int | 文件未標示必填 | 見下方說明 |

- **`LogisticsSubType` 可用值**：B2C 僅能填 `FAMI`／`UNIMART`／
  `UNIMARTFREEZE`／`HILIFE`；C2C 僅能填 `FAMIC2C`／`UNIMARTC2C`／
  `HILIFEC2C`。我們這次只做 7-11 店到店 C2C，應填
  `LogisticsType=CVS`、`LogisticsSubType=UNIMARTC2C`。若
  `MerchantID` 與 `LogisticsSubType` 不匹配（例如用了沒申請的物流
  子類型），會收到「Encryption key not found」錯誤。
- **`Device`**：`0`＝PC（預設）、`1`＝行動裝置。7-ELEVEN 若未指定此
  參數，由綠界系統自動判斷裝置；全家的電子地圖已整合 PC/行動版，
  頁面建議一律用預設值 `Device=0`。

**回傳到 `ServerReplyURL` 的欄位**：

| 欄位 | 型別/長度 | 說明 |
|---|---|---|
| MerchantID | String(10) | 特店編號 |
| MerchantTradeNo | String(20) | 交易編號 |
| LogisticsSubType | String(20) | 物流子類型 |
| CVSStoreID | String(9) | 門市代號（店號） |
| CVSStoreName | String(10) | 門市名稱 |
| CVSAddress | String(60) | 門市地址 |
| CVSTelephone | String(20) | 門市電話（**UNIMART／UNIMARTC2C 不回傳此欄位**） |
| CVSOutSide | String(1) | `0`＝本島，`1`＝離島（**UNIMART／UNIMARTC2C／FAMI／FAMIC2C 不回傳此欄位**） |
| ExtraData | String(20) | 原值回傳 |

回傳格式是「選店後以 HTML 格式回傳 payload」（原文：「After selecting
pickup point/convenience store, the result of payload will be
returned in HTML format.」），不是單純的 JSON API 回應，實作時注意
這個端點收到的是一個會在瀏覽器裡渲染的 HTML 回傳頁（內含自動
submit 回我們網站的表單），不是後端對後端的純資料 API。

**安全性驗證**：電子地圖這頁本身沒有說明 `CheckMacValue` 計算方式，
也沒有在請求/回傳欄位表裡列出 `CheckMacValue` 這個欄位。計算規則參考
物流專屬的 Checksum 頁面（[物流整合 CheckMacValue 計算方式](https://developers.ecpay.com.tw/?p=7424)，
已於 A3 補查完整內容）：排序/URL encode/轉小寫/轉大寫四個步驟跟全方位
金流版本一相同，**但雜湊演算法是 MD5，不是金流用的 SHA256**，實作時
不能直接套用金流那套 SHA256 的驗簽程式碼。不過，電子地圖回傳的 HTML
payload 本身**是否真的帶 `CheckMacValue` 欄位、要不要驗證**，這頁仍然
沒有明講（上面 B1 的回傳欄位表裡也沒有列出 `CheckMacValue`），**文件
未明確，需在實作前直接拿測試環境實際跑一次電子地圖流程，確認回傳
payload 裡到底有沒有這個欄位**，實作時要特別小心不要漏掉驗簽這一步
（見 C3 風險清單）。

- 其他環境限制：行動裝置呼叫電子地圖時瀏覽器須允許 HTTP Cookie；
  不可在 in-app 的 iframe 裡呼叫電子地圖 API。
- 來源：[Creating orders(B2C/C2C)](https://developers.ecpay.com.tw/?p=22409)

### B2. 建立物流訂單 API

- **測試環境**：`https://logistics-stage.ecpay.com.tw/Express/Create`
- **正式環境**：`https://logistics.ecpay.com.tw/Express/Create`
- 傳輸方式：HTTP POST，`application/x-www-form-urlencoded`。
- 測試門市代碼（見官方頁面，不貼值於此以外的場合）：頁面列出
  7-ELEVEN、7-ELEVEN 會員取件門市、全家各一組測試店號，實作測試時
  直接查
  [Creating orders(B2C/C2C)](https://developers.ecpay.com.tw/?p=22414)
  頁面取得。
- 來源：[Creating orders(B2C/C2C) / Create store logistics order](https://developers.ecpay.com.tw/?p=22414)

**寄件人／收件人姓名與手機格式限制**：

| 欄位 | 型別/長度 | 必填 | 規則 |
|---|---|---|---|
| SenderName | String(10) | 必填 | 「字元限制為 4～10 字（中文 2～5 字，英文 4～10 字）」，只允許中英文，不可含數字、特殊符號或空白 |
| SenderCellPhone | String(10) | 條件必填 | 只允許 09 開頭的 10 碼數字字串；子類型若為 `UNIMARTC2C`／`HILIFEC2C` 不可留空；`FAMIC2C` 留空時需至後台補填 |
| SenderPhone | String(20) | 文件未標示必填 | — |
| ReceiverName | String(10) | 必填 | 規則同 SenderName |
| ReceiverCellPhone | String(10) | 必填 | 規則同 SenderCellPhone，須 09 開頭 10 碼數字 |
| ReceiverPhone | String(20) | 選填 | 允許數字與部分符號 `()-#` |

**文件未明確，需向綠界客服確認**：
1. 姓名長度「4～10 字」是以字元數還是 byte 數計算——`GoodsName`
   段落另外註明中文以 2 bytes 計，但姓名欄位沒有套用同樣的說明。
2. 請求欄位 `ReceiverName` 標示 String(10)，但同頁的回應欄位
   `ReceiverName` 卻標示 String(60)，兩處長度不一致，不確定是文件
   誤植還是請求/回應真的允許不同長度。

因此，前端收件人姓名欄位的驗證建議先採保守值：中文 2～5 字、英文
4～10 字、只允許中英文（不含數字/符號/空白），手機號碼只接受 09
開頭 10 碼數字；但上線前建議直接拿真實姓名測試邊界情況（例如 5 個
中文字剛好卡在上限），並以客服確認為準再調整。

**商品金額、尺寸、重量限制**：
- `GoodsAmount`：必填整數，「商品金額範圍為 1 至 20,000 元」，超出
  會建單失敗並回傳錯誤碼 `10500040`。
- 尺寸、重量：這頁本身沒有提供任何限制數字，只說依物流子類型有商品
  金額上限，其他運送資訊要參考文件附錄 5「Shipping Notes」。

**補查結果（對應上方清單第 12 項）——仍是文件未明確**：這次針對
「Shipping Notes」附錄頁面本身又找了一輪，確認官方文件的 Appendix
目錄（跟 Checksum、Error Codes、Shipment Status 並列，見 B4 補查時
取得的完整導覽列）裡確實列著「Shipping Notes」這個項目，`Create
store logistics order(B2C/C2C)` 頁面本文也明確寫「For other shipping
information, please refer to Appendix 5. Shipping Notes.」（其他運送
資訊請參考附錄5「Shipping Notes」），代表這頁**確實存在**，但這次
調查沒有查到它的實際網址/頁面 ID（嘗試了鄰近的頁面編號與多次關鍵字
搜尋都只查到別處提及它的引文，沒有查到頁面本體），所以**無法確認
7-11 店到店 C2C 的包裹尺寸/重量上限數字**——這點跟 B4 的 Shipment
Status 不同：那個是「找到了頁面但內容是圖片讀不到」，這個是「連
頁面本身都沒找到」。另外補充查到的資訊僅供參考、**不是 7-11 C2C 的
官方規格，不能直接引用**：`GoodsAmount` 已確認範圍是 1～20,000 元
（見上方）；物流 Error Codes 附錄（B5 補查時讀過）裡有一條
`10500066`「Maximum goods weight is 20kg and must be greater than
0kg」（商品重量上限 20 公斤，且須大於 0 公斤）——但這條錯誤碼沒有
標明只適用於哪個物流子類型，不確定是否就是 7-11 C2C 店到店適用的
重量上限，**需要向客服確認這條 20 公斤的限制是否適用於我們要用的
`UNIMARTC2C`**，不要未經確認就直接拿來當結帳頁的提示文案依據。

**是否支援「不取貨付款」（代收貨款）**：
- `IsCollection`：`Y`＝使用代收、`N`＝不使用，預設 `N`。
- `CollectionAmount`：若使用代收，金額必須等於商品金額（原文：
  「Then the Collection Amount must be equal to the Product
  Amount」），適用於 `UNIMARTC2C`／`UNIMART`／`UNIMARTFREEZE`。
- **文件未明確**：頁面沒有說明 `FAMI`／`HILIFE`／`FAMIC2C`／
  `HILIFEC2C` 是否支援代收，只講了 7-ELEVEN 相關子類型的規則；
  `CollectionAmount` 本身是否為必填也沒標示。頁面用詞是 "Cash on
  Delivery"，沒有直接出現「不取貨付款」這個詞，是否完全等同需另外
  確認。我們這次的結帳頁文案已經寫明「不提供取貨付款」，也就是一律
  `IsCollection=N`，不受這個不確定性影響，但如果之後要做「取貨付款」
  功能，要先把這幾個不確定點問清楚。

**CheckMacValue**：這頁只寫「Checksum, Please refer to the appendix
for more information on checksum mechanism」，連結到附錄頁，本頁
沒有列出計算細節——跟 B1 電子地圖一樣，實作前要直接查
[物流整合 CheckMacValue 計算方式](https://developers.ecpay.com.tw/?p=7424)
頁面核對。

### B3. 物流單標籤（列印託運單）

**已補查完整內容**（對應上方清單第 14 項）。

- **API 網址**：
  - 測試環境：`https://logistics-stage.ecpay.com.tw/Express/PrintUniMartC2COrderInfo`
  - 正式環境：`https://logistics.ecpay.com.tw/Express/PrintUniMartC2COrderInfo`
  - 方法：HTTP POST，`Content-Type: application/x-www-form-urlencoded`，
    `Accept: text/html`。
- **必填參數**：`MerchantID`、`AllPayLogisticsID`（物流單號）、
  `CVSPaymentNo`（託運號碼）、`CVSValidationNo`（驗證碼，對 7-ELEVEN
  而言是「門市間寄貨編號」的末 4 碼）、`CheckMacValue`。另有
  `PlatformID`，文件未標示必填，原文「General merchant should set
  this to null.」（一般商家請設為 `null`）。
- **回傳格式**：頁面只標示請求時 `Accept: text/html`，**沒有**明確
  寫出回應內容本身是 HTML 列印頁、PDF 連結還是別的格式——**文件未
  明確，需在實作前直接呼叫這支 API 實測回應內容的 Content-Type 與
  內容**，不要只靠請求標頭推測。
- **7-ELEVEN 寄件流程**：原文「merchants could go to an IBON kiosk to
  print it, or by calling this API to do so」（商家可以到 IBON 機台
  列印，或呼叫這支 API 自行列印）；另外提醒「please avoid using
  iframe to prevent blocking issues at convenience stores that may
  cause the process to fail」（請避免用 iframe 呼叫，以免超商端擋下
  造成流程失敗）；批次列印時「Consignment notes/labels will batch
  print 2 – 4 orders onto 1 single piece of A4 paper」（託運單/標籤
  會把 2～4 筆訂單批次印在同一張 A4 紙上）。頁面**沒有**進一步說明
  印出來的紙本要怎麼交給 7-ELEVEN 門市人員（例如是否需要門市另外
  掃碼、紙本本身是否已含完整條碼），這部分**文件未明確**，實作時
  建議對照 7-ELEVEN 交貨便官方手冊（PDF，例如
  `ecpay_070.pdf`/`ecpay_068.pdf` 這類寄件取貨服務手冊）或直接問
  客服確認寄件現場流程。
- 來源：[Printing shipping labels / 7-ELEVEN (C2C)](https://developers.ecpay.com.tw/?p=22421)

### B4. 物流狀態通知（ServerReplyURL）與 RtnCode 對照表

- 來源：[Callbacks of Shipment Orders](https://developers.ecpay.com.tw/?p=22526)

**RtnCode 對照表**（原文為英文狀態描述，以下為中文整理，代碼依原文）：

| 物流狀態 | 7-11 B2C | 7-11 C2C | FAMI B2C | FAMI C2C | Hi-Life B2C | Hi-Life C2C | OK C2C |
|---|---|---|---|---|---|---|---|
| 商品已到物流中心 | 2030 | 2030 | 3024 | 3024 | 2030 / 3024 | 2030 / 3024 | 2030 |
| 商品已配送到店 | 2063 | 2073 | 3018 | 3018 | 2063 / 3018 | 2063 / 3018 | 2073 |
| 顧客已成功取貨 | 2067 | 2067 | 3022 | 3022 | 2067 / 3022 | 2067 / 3022 | 3022 |
| 七天內未取貨 | 2074 | 2074 | 3020 | 3020 | 2074 / 3020 | 2074 / 3020 | 2074 |
| 重新配送至取件門市 | 2098 | 2098 | – | – | – | – | – |
| 重新配送至寄件人 | – | 2099 | – | – | – | – | – |

依使用者要求的分類整理：
- **已寄出**：這份表格裡**沒有獨立的「已寄出」代碼**，最接近的狀態是
  「商品已到物流中心」（`2030`／`3024`）。
- **到店**：`2063`、`2073`、`3018`（Hi-Life 另外同時有 `2063`/`3018`）。
- **取貨完成**：`2067`、`3022`。
- **取貨逾期未取／退回**：逾期未取是 `2074`／`3020`；**這份表格沒有
  獨立的「退回」代碼**，`2098`/`2099` 是「重新配送」，不是明確的
  「退回原寄件店」代碼。
- **商品遺失或異常**：**這份表格完全沒有列出對應代碼**。頁面只說明
  `GoodsAmount` 可作為遺失商品的理賠金額依據，並提到物流過程若發生
  問題，狀態可能不會照常更新，細節要查附錄「Shipment Status」頁面
  （這次調查沒有擷取到這個附錄的完整內容）。
- **取消**：**這份表格沒有列出取消相關代碼**。

**補查結果（對應上方清單第 15 項）——結論仍然是「文件未明確」，但原因
不是沒找夠，而是找到了官方確實有一份獨立附錄，只是內容是圖片**：

1. 官方文件的導覽列（Appendix）裡確實有一個獨立的附錄頁
   [Shipment Status](https://developers.ecpay.com.tw/22549/)，頁面
   本文也指向同一個連結稱其為「logistics status code list」，照
   位置判斷這應該就是「已寄出」「退回」「商品遺失或異常」「取消」
   這四類狀態代碼的完整來源。**但實際打開後，這頁的狀態對照表是以
   一張圖片（`ShipmentStatus.jpg`）呈現，不是文字/HTML 表格**，這次
   調查用的網頁擷取工具只能把頁面轉成文字，**無法讀取圖片裡的文字
   內容**，所以沒辦法把這張圖轉成逐字的代碼表。這跟前面其他項目
   「官方文件完全沒寫」的情況不一樣——這裡是「官方文件確實有完整
   答案，但這次調查的工具技術上讀不到」，需要用瀏覽器直接開啟
   https://developers.ecpay.com.tw/22549/ 用眼睛看那張圖，或是照
   頁面另一段提示「To view more codes of status, please follow the
   path: Merchant's admin portal > Logistics management > batch
   upload shipping code」，登入廠商後台的「物流管理 > 批次上傳
   託運單」路徑下載對照表檔案（頁面註明這份檔案是中文、且會不定期
   更新）。
2. 另外查了物流「Error Codes」附錄（[22544](https://developers.ecpay.com.tw/?p=22544)，
   約 60 筆錯誤代碼，例如 `10500040` 商品金額超出範圍、`10500066`
   商品重量超過 20 公斤），確認這份錯誤代碼表跟 ServerReplyURL 的
   RtnCode 狀態表是兩個完全不同的體系：Error Codes 是「API 呼叫
   當下參數錯誤」用的，不包含「已寄出」「取消」「商品遺失或異常」
   這類物流進度狀態，所以也查不到這四類狀態的代碼。
3. 也查了「Callbacks of Return Orders」（退貨單回呼，
   [22531](https://developers.ecpay.com.tw/?p=22531)/[22526](https://developers.ecpay.com.tw/22526/)）
   這兩頁，確認退貨單回呼跟出貨單回呼（B4 主文）是兩個不同的
   callback，但一樣都只定義「有 `RtnCode` 這個欄位、代表目前物流
   狀態」，沒有在頁面本文列出代碼對照表，都是指向同一個圖片附錄。
4. 這份表格橫跨 7-11/全家/萊爾富/OK 四家超商，但我們只做 7-11
   （`UNIMARTC2C`），之後若要正確處理，應該只需要鎖定「7-11 C2C」
   這一欄位的代碼（`2030`／`2073`／`2067`／`2074`／`2098`／`2099`），
   實作時注意不要誤判其他超商欄位的代碼。

**結論：這四類狀態代碼的文字版本，這次調查無法取得，需要使用者直接
用瀏覽器打開 https://developers.ecpay.com.tw/22549/ 讀圖，或登入廠商
後台下載批次上傳託運單對照表**，不是「官方沒寫」，請不要因為上面主表
已經列出 6 種狀態就誤以為那就是全部。

**通知重送機制**：
- 物流中心的 RtnCode 會先送到綠界，再由排程任務發送給商家，**不會
  立即回傳**（也就是說狀態變更後，我們收到通知會有延遲）。
- 若商家沒有正確回應 `1|OK`，**綠界每天最多重送 3 次，持續到狀態
  變更後 3 天**。
- 若長時間沒收到更新，可呼叫查詢 API
  （`https://logistics.ecpay.com.tw/Helper/QueryLogisticsTradeInfo/V2`）
  主動確認狀態。
- **測試環境的後台不提供「手動觸發狀態變更」的測試功能，官方文件
  指出要在正式環境建立真實託運單才能測試完整的狀態流轉**——這點
  對階段 4 的測試計畫影響很大，等於 ServerReplyURL 的完整狀態流程
  沒辦法只靠 Staging 測試環境跑完，需要先跟使用者確認怎麼安排（例如
  用正式環境建一張真實的最小金額測試單，測完再手動處理掉）。

**回應 `1|OK` 的要求**：收到通知後，先驗證 `CheckMacValue`，確認
對應訂單已正確處理，驗證成功後以純文字回傳 `1|OK`；回應內容不得
包含 HTML 標籤、空白或其他特殊字元；若要回報錯誤，格式是
`0|ErrorMessage`，綠界會視為失敗並依上面的規則重送。

### B5. 取消物流單

- **API**：（C2C）7-ELEVEN 取消訂單
  - 測試環境：`https://logistics-stage.ecpay.com.tw/Express/CancelC2COrder`
  - 正式環境：`https://logistics.ecpay.com.tw/Express/CancelC2COrder`
  - 傳輸方式：HTTP POST，`application/x-www-form-urlencoded`。
  - 來源：[22493](https://developers.ecpay.com.tw/?p=22493)
- **必填參數**：`MerchantID`、`AllPayLogisticsID`（建立物流訂單時
  拿到的物流交易編號）、`CVSPaymentNo`（託運單號）、
  `CVSValidationNo`（驗證碼）、`CheckMacValue`。一般商家的
  `PlatformID` 填 `null`。
- **可取消的時點限制**：**補查後仍是文件未明確，需向綠界客服確認**。
  這次重新完整讀過這頁全文，頁面只有一句用途說明「Merchants can
  cancel shipment orders of 7-ELEVEN (C2C) by calling this API.」
  （商家可透過呼叫此 API 取消 7-ELEVEN(C2C) 的物流訂單），完全沒有
  提到任何時點限制，也沒有說明客人已經在超商掃碼取件後是否還能取消
  ——確認過不是沒找夠，是這頁本文真的只有這一句用途說明跟參數表，
  沒有額外的業務規則段落。
- **回應格式／完整代碼表**：補查後確認——這頁本身**只定義成功/失敗
  兩種結果**（原文：「Success if value returns 1|OK」、「Failure if
  value returned is not 1|OK」），**沒有**列出任何失敗原因或細分
  代碼。頁面導覽列有連到物流「Error Codes」附錄
  （[22544](https://developers.ecpay.com.tw/?p=22544)），這次已經
  完整讀過這份約 60 筆的錯誤代碼表，裡面找到跟物流單號/退貨相關的
  代碼（例如 `10500032` 物流訂單編號為空、`10500033` 退貨訂單編號
  為空），但**沒有找到任何一筆是「取消失敗」專屬的代碼**，一般性的
  參數缺失/格式錯誤代碼理論上也適用於呼叫這支取消 API 時，但沒有
  找到針對「取消」這個動作本身的專屬錯誤碼（例如「已經取消過」
  「狀態不允許取消」這類）。**結論：取消 API 的時點限制與取消失敗
  的具體原因代碼，官方文件確實沒有寫，不是找得不夠**，需要向客服
  確認或是直接在測試環境對一筆已經到店/已取貨的訂單呼叫這支 API
  實測會收到什麼回應。
- 容易混淆的另一支 API：[22480](https://developers.ecpay.com.tw/?p=22480)
  實際上是「**更新物流訂單資訊**」（超商停業/轉店時換取貨門市用），
  不是取消 API，兩支 API 不要搞混。更新物流訂單資訊的規則（備用
  參考）：7-ELEVEN 收到 `RtnCode=2037` 後須在第 3 天上午 10 點前
  完成變更；萊爾富/全家則是物流狀態為 `7011` 時要變更，同樣要在
  第 3 天上午 10 點前完成，逾期會依「未更新門市退貨流程」處理。

### B6. 取貨期限、逾期退回流程與費用

- **取貨期限**：依 B4 的 RtnCode 表，「七天內未取貨」對應 `2074`
  （7-11 C2C）。
- **逾期退回流程、退回後賣家是否需要額外付費**：**文件未明確，需向
  綠界客服確認**。這次調查沒有在官方頁面或可公開存取的官方 PDF
  手冊裡找到「7-11 C2C 買家逾期未取貨，退回原寄件店後賣家是否需要
  額外付費」這個問題的明確文字條款。搜尋到的相關資訊只有：
  - 第三方平台（露天市集，非綠界官方）的賣家說明頁寫「買家須在
    七天內取貨，逾期的商品會退回賣家原寄件門市，賣家不需支付退貨
    費用」，但這是露天市集（可能是萊爾富寄倉情境）自己的賣家服務
    條款，**不是綠界官方文件**，不能直接套用到我們跟綠界的合約。
  - 綠界官方手冊（例如《7-ELEVEN 交貨便寄件取貨服務》
    `ecpay_070.pdf`/`ecpay_068.pdf` 等物流進退貨規範手冊）的目錄裡
    確實列有「買家未取件處理流程」「寄件及退貨須知」章節，但本次
    調查只取得到目錄層級，沒有取得章節內文，無法確認具體費用條款。
  - 使用者原本提供的引文「買家未取件，退件寄回原寄件店，賣家不需
    再負擔額外費用」這次沒有在可公開存取的頁面裡找到完全一致的
    原文可供引用確認，**需要使用者協助提供原始出處（例如後台登入
    後才看得到的合約頁面或手冊 PDF），或直接找綠界客服確認這句話
    的準確性與適用範圍（例如是否所有超商都一樣、是否有例外情況）**。

這一項直接影響階段 5 退款流程的設計（逾期退回是否要退運費、是否要
請款原物流費用），建議排進跟綠界客服確認的優先清單。

### B7. 運費收費模式與金鑰是否共用

- **運費收費模式（預付或結算）**：**文件未明確，需向綠界客服確認**。
  本次調查沒有找到官方頁面明確說明超商取貨物流費是「建單時預先從
  商家帳戶扣款」還是「月結/週結後一次請款」。
- **物流金鑰是否與金流共用**：**文件未明確，需向綠界客服確認**。
  本次調查確認「物流整合採用跟金流相同的 CheckMacValue 計算機制
  （HashKey/HashIV 用途相同），並有獨立的計算方式說明頁」，但沒有
  查到「物流的 `MerchantID`/`HashKey`/`HashIV` 是否跟金流用同一組」
  的直接說明；官方 FAQ（[15659](https://support.ecpay.com.tw/?p=15659)）
  提到登入廠商後台「系統開發管理 → 系統介接設定」可以取得介接金鑰，
  但該頁描述的是金流與 ECTicket 的情境，沒有提到物流。舊版物流
  SDK 範例是另外單獨設定 `MerchantID`/`HashKey`/`HashIV`，不代表
  跟金流一定不同，只是沒有在範例裡明說是否相同。
  **這題直接影響環境變數設計（C1）：如果物流跟金流共用同一組金鑰，
  `ECPAY_LOGISTICS_*` 系列環境變數可能根本不需要獨立設定，應該在
  跟客服確認後再決定是否要精簡**。目前先假設兩者可能不同、各自
  設一組環境變數，上線前務必跟客服或廠商後台核對一次。

### B8. 物流測試環境

- 測試環境網址：`https://logistics-stage.ecpay.com.tw/Express/...`
  （各支 API 見上方各節）。
- 測試特店/測試門市代碼：見官方頁面
  [Creating orders(B2C/C2C)](https://developers.ecpay.com.tw/?p=22414)
  列出的測試店號，不在本文件貼值。
- **如何模擬各種物流狀態**：**文件未明確，需向綠界客服確認**——
  如 B4 所述，官方文件明講「測試環境後台不提供狀態變更測試功能」，
  並建議在正式環境建立真實託運單測試完整狀態流轉。這對階段 4 的
  測試計畫是個結構性限制，需要跟使用者討論怎麼安排（例如正式環境
  建一張最小金額/最小重量的真實測試單，測完再處理掉；或者先確認
  客服是否真的完全沒有測試環境模擬狀態的方式）。

---

## C. 我們這邊的串接重點

### C1. 建議的環境變數名稱清單

只列名稱，不涉及值：

**金流（階段 3 用）**
- `ECPAY_MERCHANT_ID`
- `ECPAY_HASH_KEY`
- `ECPAY_HASH_IV`
- `ECPAY_PAYMENT_ENV`（`staging`／`production`，決定走測試或正式
  端點）
- `ECPAY_RETURN_URL`（可選，若不想寫死在程式碼裡，由環境變數決定
  完整網址，方便 Staging/Production 分開設定）
- `ECPAY_ORDER_RESULT_URL`（同上）

**物流（階段 2 已約定，階段 4 會繼續用）**
- `ECPAY_LOGISTICS_MERCHANT_ID`
- `ECPAY_LOGISTICS_HASH_KEY`
- `ECPAY_LOGISTICS_HASH_IV`
- `ECPAY_LOGISTICS_ENV`（`staging`／`production`）

如果 B7 確認物流與金流共用同一組金鑰，上面物流那組可以直接改成
重用金流那組變數，屆時再調整，這次先各自列一組，不綁死。

### C2. 每個通知端點的路由設計建議

- **`/api/ecpay/payment/notify`**（對應 ReturnURL）：伺服器對伺服器
  接收，驗證 `CheckMacValue`（A3 版本一或版本二，依實際串的 API
  版本決定）→ 用 `MerchantTradeNo` 查對應訂單 → 若訂單目前狀態已經
  是「已付款」就直接回 `1|OK`（冪等，見下方風險清單）→ 否則依通知
  內容更新訂單付款狀態 → 回 `1|OK`。這支路由**不能**依賴使用者的
  瀏覽器 session（綠界是伺服器直接打過來，沒有客人的 cookie），要
  完全靠 `CheckMacValue` 驗證來源合法性。
- **`/api/ecpay/payment/result`**（對應 OrderResultURL，前端導回，
  ATM/CVS/BARCODE 不會觸發）：單純接收並導向到我們的 order-success
  頁面，付款結果仍以 ReturnURL 的伺服器通知為準，這支路由不應該是
  更新訂單狀態的唯一依據。
- **`/api/ecpay/payment/info`**（對應 PaymentInfoURL，ATM 取號結果）：
  同樣要驗證 `CheckMacValue`，把取得的虛擬帳號資訊（銀行代碼、帳號、
  到期日）寫回訂單，讓結帳成功頁與訂單查詢頁能顯示轉帳資訊，回
  `1|OK`。
- **`/api/ecpay/logistics/map-callback`**（對應電子地圖
  ServerReplyURL，B1）：這支收到的是 HTML payload 形式的回傳（不是
  單純 JSON），要解析其中的門市欄位，依 C.4（階段2已實作）的設計，
  用簽章 cookie 或短期伺服器暫存保存選店結果，不信任客人瀏覽器之後
  自己回填的門市資料。
- **`/api/ecpay/logistics/status-callback`**（對應物流狀態通知
  ServerReplyURL，B4）：驗證 `CheckMacValue`（**用物流版算法，MD5，
  見 A3「物流版本」**，不是金流的 SHA256）→ 用 `MerchantTradeNo`/
  `AllPayLogisticsID` 查對應訂單 → 依 RtnCode 更新物流狀態（只處理
  7-11 C2C 那一欄的代碼）→ 回 `1|OK`。這支要做好冪等（同一個
  RtnCode 收到兩次不要重複寄通知信給客人）。

每一支通知端點都建議：
1. 先驗證 `CheckMacValue`，驗證失敗直接記錄並回傳失敗格式（金流回
   `0|CheckMacValue Error` 之類，物流依 B4 的 `0|ErrorMessage`
   格式），不要往下處理業務邏輯。
2. 用「找得到對應訂單」當作第二道防線——`CheckMacValue` 驗證過也要
   再確認 `MerchantTradeNo` 真的對應到我們資料庫裡一筆存在的訂單，
   避免驗簽邏輯本身被繞過時造成資料污染。
3. 所有狀態更新都要寫 log（至少記錄收到的原始通知內容、驗簽結果、
   更新前後的訂單狀態），方便之後對帳或排查「物流與付款狀態不同步」
   這類問題。

### C3. 風險清單

- **重送造成重複處理**：金流 ReturnURL 的重送次數文件未明確（A4），
  物流 ServerReplyURL 明確會重送（最多 3 天、每天 3 次，B4）。兩者
  都必須在業務邏輯層面做到冪等（先查目前狀態再決定要不要處理），
  不能假設「收到通知 = 第一次收到」。
- **時序錯亂**：電子地圖回傳（選店）、物流狀態通知、付款通知三者是
  各自獨立的非同步流程，理論上可能發生「物流狀態通知比付款通知先
  到」「客人換了購物車但舊的選店 callback 還在路上」這類時序問題。
  階段2已經用簽章 cookie／短期伺服器暫存 + 換購物車/登出/逾時即
  失效的方式降低選店這段的風險，但付款與物流狀態通知之間目前還沒
  有明確的時序保護設計，階段3/4要特別注意「物流單只能在付款成功後
  才建立」這個前後順序要在程式邏輯裡強制，不能依賴綠界通知的到達
  順序。
- **金額不符**：建單時送出的 `TotalAmount`/`GoodsAmount` 必須與伺服器
  端重新計算的金額一致（延續階段1「伺服器端重新計算、不信任前端」的
  原則），且要留意 A2 提到的 `ItemName` 400 字元截斷問題可能間接
  影響到檢查碼/金額對應。
- **逾期入帳**：A6 已詳述，官方文件對「ATM 逾期後才轉帳」的通知行為
  不明確，是這次調查裡優先度較高的待確認項目，直接影響階段3的逾期
  取消/退款設計。
- **物流與付款狀態不同步**：例如付款失敗但客人已經選好門市、或付款
  成功但物流建單失敗（例如超商停業剛好卡到），需要設計明確的訂單
  狀態機（例如「待付款」「已付款待建物流單」「已建物流單」「已到店」
  「已取貨」「逾期退回」「已取消」），避免兩條非同步流程各自更新
  同一張訂單時互相覆蓋或卡住，這部分建議在階段3/4的實作文字裡明確
  列出狀態機設計，而不是邊做邊加狀態值。
- **測試環境的物流狀態流轉無法完整模擬**（B4/B8）：會影響階段4的
  測試計畫，需要在階段4開工前先跟使用者確認測試安排。

---

## 文件未明確，需向綠界客服確認的項目清單

1. `MerchantTradeNo` 除了英數字，是否也接受 `-`／`_` 等符號（A2）。
2. 版本一 CheckMacValue 的完整 URL encode 特殊字元對照表，文件只舉了
   少數例子（A3）。
3. **已補齊**：物流專屬 CheckMacValue 計算方式（[7424](https://developers.ecpay.com.tw/?p=7424)）
   排序/URL encode/轉小寫/轉大寫四步跟金流版本一相同，但雜湊演算法是
   **MD5**，金流版本一是 **SHA256**，兩者不是同一套算法（A3）。殘留
   的不確定點：電子地圖（B1）回傳的 HTML payload 本身是否真的帶
   `CheckMacValue` 欄位、要不要驗證，官方頁面沒有明講，這點**仍是
   文件未明確**，需要實測確認（B1）。
4. 金流 ReturnURL／PaymentInfoURL 的通知重送次數與間隔（A4）。
5. ATM 逾期後客人才轉帳，綠界是否仍會通知、通知內容為何、款項如何
   處理（A6，優先度較高）。
6. 信用卡退刷（Action=R）的退刷期限天數（A7）。
7. 銀聯卡在「要關帳」狀態下不可取消關帳時，該筆交易的退款該怎麼走
   （A7，文件前後矛盾的衍生問題）。
8. `close_data` 欄位的完整結構定義（A7 退款流程引用到但未定義）。
9. 測試環境如何模擬 ATM 付款完成（A9，影響階段3測試計畫，優先度
   較高）。
10. 一般撥款週期的確切天數（信用卡/ATM 請款後第幾個工作天撥款）
    （A10）。
11. 收件人／寄件人姓名「4～10 字」是以字元數還是 byte 數計算；
    `ReceiverName` 請求 String(10) 與回應 String(60) 長度不一致的
    原因（B2）。
12. **仍未明確**：超商取貨包裹的尺寸／重量上限。已確認官方文件確實
    有一份附錄 5「Shipping Notes」（`Create store logistics order`
    頁面本文直接引用這個名稱），但這次兩輪調查都沒有查到這份附錄
    頁面本身的網址/內容，只查到物流 Error Codes 附錄裡有一條疑似
    相關但未標明適用子類型的 20 公斤重量上限（`10500066`），**不能
    確認是否適用於 7-11 C2C**（B2）。
13. `FAMI`／`HILIFE`／`FAMIC2C`／`HILIFEC2C` 是否支援代收貨款
    （IsCollection=Y）（B2，我們這次不用代收，優先度低）。
14. **已大致補齊，殘留一個小缺口**：物流單標籤（列印託運單）的 API
    網址、必填參數、7-ELEVEN 寄件流程（IBON 機台/呼叫 API 自印、
    批次 2～4 筆印在一張 A4）都已查到。殘留未明確的只有：回應內容
    本身是 HTML 列印頁、PDF 連結還是別的格式，官方頁面只標了請求的
    `Accept: text/html`，沒有明講回應格式；以及印出來的紙本要怎麼
    跟門市交接的現場細節（B3）。
15. **仍未明確，但確認原因是技術限制不是文件缺漏**：ServerReplyURL
    的完整 RtnCode 對照表（「已寄出」「退回」「商品遺失或異常」
    「取消」）。已確認官方有一份獨立附錄頁
    [Shipment Status](https://developers.ecpay.com.tw/22549/)，但
    內容是一張圖片（`ShipmentStatus.jpg`），這次調查使用的網頁擷取
    工具讀不出圖片裡的文字，需要用瀏覽器直接看圖，或登入廠商後台
    「物流管理 > 批次上傳託運單」路徑下載對照表檔案（B4，優先度
    較高，直接影響階段4物流狀態機設計）。
16. **仍未明確**：取消物流單（CancelC2COrder）的可取消時點限制，以及
    完整回應代碼表。這次重新完整讀過該頁，確認頁面本文真的只有一句
    用途說明跟成功/失敗兩種結果，沒有時點限制段落；物流 Error Codes
    附錄（22544）裡也沒有找到「取消失敗」專屬的代碼（B5）。
17. 7-11 C2C 買家逾期未取貨、退回原寄件店後，賣家是否需要額外付費
    的官方原文（B6，優先度較高，直接影響階段5退款流程設計，使用者
    先前提供的引文這次沒有在公開頁面找到完全一致的原文可引用，需要
    使用者協助提供出處或另外詢問客服）。
18. 超商取貨物流費的收費模式：預付還是結算（B7）。
19. 物流金鑰（MerchantID/HashKey/HashIV）是否與金流共用同一組
    （B7，優先度較高，直接影響環境變數設計）。
20. 測試環境是否真的完全無法模擬物流狀態變更，或是否有其他測試
    方式（B8，優先度較高，影響階段4測試計畫安排）。

---

**本文件完全基於官方文件的網頁擷取結果整理，過程中沒有呼叫任何綠界
API、沒有撰寫或修改任何程式碼、沒有碰任何既有程式或資料庫。**
