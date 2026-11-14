import "server-only";

import * as webpush from "web-push";

// VAPID 金鑰只讀環境變數，絕對不印出來（連錯誤訊息都不能帶值）。
// Staging 用的是這次新產生的一組；Production 的金鑰由使用者自己在上線時設定，
// 兩邊金鑰本來就該不一樣，這支檔案本身不分環境、只負責讀目前執行環境的變數。
function env(name: string) {
  return process.env[name]?.trim() || "";
}

export function getVapidPublicKey(): string {
  return env("VAPID_PUBLIC_KEY");
}

export function isPushConfigured(): boolean {
  return Boolean(env("VAPID_PUBLIC_KEY") && env("VAPID_PRIVATE_KEY") && env("VAPID_SUBJECT"));
}

let configured = false;

// web-push 的 setVapidDetails 只需要呼叫一次（同一個 serverless function
// 實例內可能處理多次請求，用模組層級的旗標避免重複設定）。
export function ensureWebPushConfigured(): boolean {
  if (configured) return true;
  if (!isPushConfigured()) return false;
  webpush.setVapidDetails(env("VAPID_SUBJECT"), env("VAPID_PUBLIC_KEY"), env("VAPID_PRIVATE_KEY"));
  configured = true;
  return true;
}

export { webpush };
