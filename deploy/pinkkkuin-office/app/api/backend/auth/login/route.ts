import { NextRequest, NextResponse } from "next/server";
import {
  createBackendSessionToken, getBackendRuntime, isBackendAuthConfigured,
  isSameOriginMutation, setBackendSessionCookie, verifyBackendPassword,
} from "@/lib/backend-auth";
import { backendRateLimit } from "@/lib/backend-security";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (getBackendRuntime() !== "staging" || !isBackendAuthConfigured()) {
    return NextResponse.json({ ok: false, error: "測試後台登入尚未設定。" }, { status: 503 });
  }
  if (!isSameOriginMutation(request)) return NextResponse.json({ ok: false }, { status: 403 });
  const rate = await backendRateLimit(request, "office_catalog_login", 8, 300);
  if (!rate.ok) return NextResponse.json({ ok: false, error: "請稍後再試。" }, { status: 429 });
  const body = await request.json().catch(() => null);
  if (typeof body?.password !== "string" || body.password.length > 512) {
    return NextResponse.json({ ok: false, error: "請輸入測試後台密碼。" }, { status: 400 });
  }
  try {
    const credential = await verifyBackendPassword(body.password);
    if (!credential) return NextResponse.json({ ok: false, error: "測試後台密碼不正確。" }, { status: 401 });
    const response = NextResponse.json({ ok: true });
    setBackendSessionCookie(response, request, createBackendSessionToken(credential.password_version));
    return response;
  } catch {
    return NextResponse.json({ ok: false, error: "暫時無法登入測試後台。" }, { status: 503 });
  }
}
