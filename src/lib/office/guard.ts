import "server-only";

import { NextRequest, NextResponse } from "next/server";
import { backendAuthJsonError, getBackendRuntime, isBackendSessionValid, isSameOriginMutation } from "@/lib/backend-auth";

// AI 辦公室所有 API 共用的檢查。辦公室一定要登入後台帳號才能用——以前
// pinkkkuin-office.vercel.app 只靠 Vercel 登入保護就略過後台登入，這次拿掉。
// 唯一的例外是本機開發（npm run dev，連 Staging，從 localhost 開），方便測試。
export function isLocalStagingDev(request: NextRequest) {
  return process.env.NODE_ENV === "development" && getBackendRuntime() === "staging"
    && process.env.APP_ENV?.trim() === "staging" && process.env.SUPABASE_ENV?.trim() === "staging"
    && ["localhost", "127.0.0.1"].includes(new URL(request.url).hostname);
}

function fail(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function officeGuard(request: NextRequest, options: { mutation?: boolean; stagingOnly?: boolean; message?: string } = {}) {
  const { mutation = true, stagingOnly = false } = options;
  const mode = getBackendRuntime();
  if (process.env.NEXT_PUBLIC_OFFICE_STANDALONE === "true" && (process.env.APP_ENV !== "staging" || process.env.SUPABASE_ENV !== "staging")) {
    return fail("辦公室尚未連接測試商品後台。", 503);
  }
  if (mode === "unknown") return fail("此環境未設定商品後台。", 404);
  if (stagingOnly && mode !== "staging") return fail("AI 辦公室的採集與上架只接測試站。", 403);
  const local = isLocalStagingDev(request);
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
