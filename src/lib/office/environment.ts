import "server-only";

import type { OfficeEnvironment } from "@/app/ai-office/office-environment";

// AI 辦公室連哪個環境，只看環境變數 APP_ENV 和 SUPABASE_ENV：
//   兩個都是 staging    → 連 Staging（測試站資料庫、測試站後台）
//   兩個都是 production → 連正式站，但只有獨立的辦公室專案（pinkkkuin-office，
//                         NEXT_PUBLIC_OFFICE_STANDALONE=true）可以；主站裡的
//                         /ai-office 一律只接 Staging
//   其他（沒設定、不一致、別的值）→ 一律擋下，不會「沒設定就連正式站」
// 正式站一定要登入後台才能用（officeGuard 只有本機連 Staging 時才略過登入）。

const read = (name: string) => process.env[name]?.trim().toLowerCase() || "";

export type OfficeEnvironmentResult = { ok: true; environment: OfficeEnvironment } | { ok: false; error: string };

export function officeEnvironment(): OfficeEnvironmentResult {
  const app = read("APP_ENV");
  const supabase = read("SUPABASE_ENV");
  if (app === "staging" && supabase === "staging") return { ok: true, environment: "staging" };
  if (app === "production" && supabase === "production") {
    if (process.env.NEXT_PUBLIC_OFFICE_STANDALONE === "true") return { ok: true, environment: "production" };
    return { ok: false, error: "主站的 AI 辦公室只接 Staging；要連正式站請用 pinkkkuin-office。" };
  }
  return {
    ok: false,
    error: `辦公室的環境設定不正確：APP_ENV（${app || "沒有設定"}）和 SUPABASE_ENV（${supabase || "沒有設定"}）要一起設成 staging 或 production。`,
  };
}
