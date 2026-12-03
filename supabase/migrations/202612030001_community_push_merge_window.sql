-- 連線下單視窗送出訂單/匯款的管理者推播通知——「同一位客人 1 分鐘內
-- 連續送出多次，只送一次（合併顯示合計），不要每次都響/震」。
--
-- Web Push 的 tag 機制只能讓裝置「畫面顯示」新通知蓋掉舊通知，不保證
-- 裝置本身不會每次送達都響鈴/震動一次（那是瀏覽器/作業系統層的行為，
-- 不是伺服器端能控制的）——所以改成伺服器端真的判斷「要不要送這次
-- push」，不是只靠 tag。
--
-- 這裡選擇「加兩個欄位」而不是另外開一張快取表／塞進
-- schedule_settings 那種單列 KV（理由：schedule_settings 是『一個
-- type 一整列 JSON』的設計，如果拿來存『每個客人最後推播時間』這種
-- 高頻、逐客人更新的資料，每次送出訂單/匯款都要整列讀出來、改一個
-- key、整列寫回去，不同客人同時送出時互相覆蓋對方剛寫的時間戳的風險
-- 比這裡高很多；community_line_bot_states 本來就是「一個客人一列」，
-- 天然沒有這個互相覆蓋的問題，也跟這張表現有的其他暫存欄位
-- (awaiting_nickname 等) 性質一致，所以選擇加欄位在這張表上）。
--
-- 用法（見 src/lib/line/livestream-admin-push.ts）：送出訂單/匯款時，
-- 先看這個欄位上次寫入距離現在是否 >= 60 秒：
--   是（或從來沒有）→ 真的發送 push（內容用「從上次發送到現在」這段
--     期間全部訂單/匯款的合計，不會漏掉任何一筆——即使上一筆因為下面
--     這條規則被跳過沒發送，內容還是會在這次一起算進去），然後把這個
--     欄位更新成 now()。
--   否（60 秒內已經發過）→ 不發送這次的 push，也不更新這個欄位（讓
--     下一次真正發送時的「合計區間」往回推到原本那個時間點，確保這段
--     期間的訂單/匯款不會完全不見，只是會跟下一次一起顯示，不是被
--     平白丟掉）。
--
-- ⚠️ 已知限制（老實寫在這裡，不要假裝做得到）：這個專案的推播發送
-- 全部是「跟下單/匯款流程同步處理」，沒有任何排程/背景任務機制
-- （沒有 pg_cron 或類似的東西負責這件事）。如果客人在 60 秒視窗內的
-- 最後一次送出之後，沒有任何人再送出下一筆動作，這段被「跳過」的
-- 內容就不會自動在 60 秒後補送一則 push——只有在下一次有人（不限
-- 這個客人，但這裡的邏輯是逐客人判斷，所以通常是同一個客人）觸發
-- 送出訂單/匯款這個動作時，才會把累積的內容一起送出去。這是「同一
-- 客人短時間內連續送出不要洗通知」這個需求下、在沒有排程基礎設施
-- 的前提下可以做到的版本；如果需要「保證最終一定會補送一則」，需要
-- 額外的排程機制，這輪沒有做。
alter table public.community_line_bot_states
  add column if not exists order_push_last_sent_at timestamptz,
  add column if not exists remittance_push_last_sent_at timestamptz;

-- 連線下單視窗上線、舊的「聊天室直接傳照片」下單方式停用後：客人傳
-- 照片一律回覆「下單改用視窗」提示卡，這個欄位記上次回覆這張卡片的
-- 時間，同一位客人 10 分鐘內只回覆一次，避免連續傳多張照片時洗版。
-- 見 src/lib/line/livestream-orders.ts 的 handleImageMessage。
alter table public.community_line_bot_states
  add column if not exists legacy_photo_notice_sent_at timestamptz;

-- 驗證：確認三個欄位都加上去了。
select column_name, data_type
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'community_line_bot_states'
   and column_name in ('order_push_last_sent_at', 'remittance_push_last_sent_at', 'legacy_photo_notice_sent_at');
