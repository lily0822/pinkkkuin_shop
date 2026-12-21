import "server-only";

import { NextRequest, NextResponse } from "next/server";
import { backendAuthJsonError, getBackendRuntime, isBackendSessionValid, isSameOriginMutation } from "@/lib/backend-auth";
import { officeEnvironment } from "./environment";
import { isInternalRequest } from "./jobs";

// AI 辦公室所有 API 共用的檢查。辦公室一定要登入後台帳號才能用——以前
// pinkkkuin-office.vercel.app 只靠 Vercel 登入保護就略過後台登入，這次拿掉。
// 唯一的例外是本機開發（npm run dev，連 Staging，從 localhost 開），方便測試；
// 連正式站時任何情況都要登入。連哪個環境看 environment.ts（APP_ENV／SUPABASE_ENV）。
export function isLocalStagingDev(request: NextRequest) {
  return process.env.NODE_ENV === "development" && getBackendRuntime() === "staging"
    && process.env.APP_ENV?.trim() === "staging" && process.env.SUPABASE_ENV?.trim() === "staging"
    && ["localhost", "127.0.0.1"].includes(new URL(request.url).hostname);
}

function fail(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function officeGuard(request: NextRequest, options: { mutation?: boolean; message?: string } = {}) {
  const { mutation = true } = options;
  // 伺服器自己叫自己（工作一段一段做）：用 service role key 衍生的簽章，不經過登入和同源檢查
  if (isInternalRequest(request)) return null;
  const environment = officeEnvironment();
  if (!environment.ok) return fail(environment.error, 503);
  // 共用的後台程式（backend-auth）判斷出來的環境也要一致，才不會一邊連 Staging、一邊連正式站
  if (getBackendRuntime() !== environment.environment) return fail("辦公室的環境設定不一致，請檢查 APP_ENV／SUPABASE_ENV。", 503);
  const local = environment.environment === "staging" && isLocalStagingDev(request);
  // Next dev 會把 API 網址正規化成 localhost，就算瀏覽器開的是 127.0.0.1。
  const localOrigin = local ? request.headers.get("host") : null;
  const sameLocalOrigin = localOrigin && /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(localOrigin)
    && request.headers.get("origin") === `http://${localOrigin}`;
  if (mutation && !isSameOriginMutation(request) && !sameLocalOrigin) return fail("請從 AI 辦公室頁面操作。", 403);
  if (!local && !(await isBackendSessionValid(request))) {
    return backendAuthJsonError(options.message ?? "請先登入後台帳號，再使用 AI 辦公室。");
  }
  return null;
}
