import { NextRequest, NextResponse } from "next/server";
import {
  backendAuthJsonError,
  getBackendRuntime,
  isBackendSessionValid,
  shouldRequireBackendAuth,
} from "@/lib/backend-auth";
import { backendRateLimit } from "@/lib/backend-security";
import { loadDashboardOverview } from "@/lib/backend/dashboard-overview";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function guardBackendRequest(request: NextRequest) {
  if (getBackendRuntime() === "unknown") {
    return new NextResponse("Not found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  if (!shouldRequireBackendAuth()) return null;
  if (!(await isBackendSessionValid(request))) return backendAuthJsonError();
  return null;
}

// 後台「數據總覽」：只讀，不寫任何資料。統計口徑見 dashboard-overview-core.ts。
export async function GET(request: NextRequest) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_dashboard_overview_get", 40);
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, error: "操作太頻繁，請稍後再試。" },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  try {
    return NextResponse.json({ ok: true, ...(await loadDashboardOverview()) }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("backend dashboard-overview GET failed", error);
    return NextResponse.json({ ok: false, error: "數據總覽讀取失敗，請稍後再試。" }, { status: 500 });
  }
}
