import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import {
  backendAuthJsonError,
  getBackendRuntime,
  isBackendSessionValid,
  isSameOriginMutation,
  shouldRequireBackendAuth,
} from "@/lib/backend-auth";
import { backendRateLimit } from "@/lib/backend-security";
import {
  addManualBlacklistEntry,
  getBlacklistThresholds,
  listBlacklistEntries,
  resetBlacklistEntry,
  saveBlacklistThresholds,
} from "@/lib/blacklist";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function guardBackendRequest(request: NextRequest, mutation = false) {
  if (getBackendRuntime() === "unknown") {
    return new NextResponse("Not found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  if (!shouldRequireBackendAuth()) return null;
  if (!(await isBackendSessionValid(request))) return backendAuthJsonError();
  if (mutation && !isSameOriginMutation(request)) return backendAuthJsonError("請從後台頁面操作。", 403);
  return null;
}

export async function GET(request: NextRequest) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_blacklist_get", 60);
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, error: "操作太頻繁，請稍後再試。" },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  try {
    const [entries, thresholds] = await Promise.all([listBlacklistEntries(), getBlacklistThresholds()]);
    return NextResponse.json({ ok: true, entries, thresholds });
  } catch {
    return NextResponse.json({ ok: false, error: "黑名單讀取失敗，請稍後再試。" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const guard = await guardBackendRequest(request, true);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_blacklist_post", 20);
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, error: "操作太頻繁，請稍後再試。" },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  let body: {
    action?: unknown;
    id?: unknown;
    name?: unknown;
    phone?: unknown;
    email?: unknown;
    reason?: unknown;
    atmExpiredThreshold?: unknown;
    pickupFailedThreshold?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的請求資料。" }, { status: 400 });
  }

  try {
    if (body.action === "reset") {
      await resetBlacklistEntry(String(body.id || ""));
      return NextResponse.json({ ok: true });
    }
    if (body.action === "add-manual") {
      await addManualBlacklistEntry({ name: body.name, phone: body.phone, email: body.email, reason: body.reason });
      return NextResponse.json({ ok: true });
    }
    if (body.action === "save-thresholds") {
      const saved = await saveBlacklistThresholds(body);
      revalidateTag("blacklist-thresholds", "max");
      return NextResponse.json({ ok: true, thresholds: saved });
    }
    return NextResponse.json({ ok: false, error: "未知的操作。" }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "操作失敗，請稍後再試。" },
      { status: 400 },
    );
  }
}
