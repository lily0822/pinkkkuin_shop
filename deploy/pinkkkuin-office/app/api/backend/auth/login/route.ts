import { NextRequest, NextResponse } from "next/server";
import {
  createBackendSessionToken, fetchBackendCredential, getBackendRuntime, isBackendAuthConfigured,
  isSameOriginMutation, setBackendSessionCookie, verifyBackendPassword,
} from "@/lib/backend-auth";
import { backendRateLimit } from "@/lib/backend-security";
import { officeEnvironment } from "@/lib/office/environment";

export const runtime = "nodejs";

// 辦公室登入：用連線環境（Staging／正式站）後台的同一組密碼
// （backend_admin_credentials，跟後台同一套驗證）。
export async function POST(request: NextRequest) {
  const environment = officeEnvironment();
  if (!environment.ok) return NextResponse.json({ ok: false, error: environment.error }, { status: 503 });
  const production = environment.environment === "production";
  const site = production ? "正式站" : "測試站";
  if (getBackendRuntime() !== environment.environment || !isBackendAuthConfigured()) {
    return NextResponse.json({ ok: false, error: `${site}後台登入尚未設定。` }, { status: 503 });
  }
  if (!isSameOriginMutation(request)) return NextResponse.json({ ok: false }, { status: 403 });
  const rate = await backendRateLimit(request, "office_catalog_login", 8, 300);
  if (!rate.ok) return NextResponse.json({ ok: false, error: "請稍後再試。" }, { status: 429 });
  const body = await request.json().catch(() => null);
  if (typeof body?.password !== "string" || body.password.length > 512) {
    return NextResponse.json({ ok: false, error: `請輸入${site}後台密碼。` }, { status: 400 });
  }
  try {
    // 正式站只認後台已經建立的那組密碼：資料庫還沒有密碼時不用 BACKEND_ADMIN_PASSWORD 另外建一組
    if (production && !(await fetchBackendCredential())) {
      return NextResponse.json({ ok: false, error: "正式站後台還沒有建立密碼，請先到正式站後台登入一次。" }, { status: 503 });
    }
    const credential = await verifyBackendPassword(body.password, { allowEnvBootstrap: !production });
    if (!credential) return NextResponse.json({ ok: false, error: `${site}後台密碼不正確。` }, { status: 401 });
    const response = NextResponse.json({ ok: true });
    setBackendSessionCookie(response, request, createBackendSessionToken(credential.password_version));
    return response;
  } catch {
    return NextResponse.json({ ok: false, error: `暫時無法登入${site}後台。` }, { status: 503 });
  }
}
