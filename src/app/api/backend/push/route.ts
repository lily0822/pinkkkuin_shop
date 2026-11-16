import { NextRequest, NextResponse } from "next/server";
import {
  backendAuthJsonError,
  getBackendRuntime,
  isBackendSessionValid,
  isSameOriginMutation,
  shouldRequireBackendAuth,
} from "@/lib/backend-auth";
import { backendRateLimit } from "@/lib/backend-security";
import { getVapidPublicKey } from "@/lib/push/config";
import { sendAdminPush } from "@/lib/push/send";
import {
  countAdminPushSubscriptions,
  removeAdminPushSubscriptionByEndpoint,
  saveAdminPushSubscription,
} from "@/lib/push/subscriptions";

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

  const rate = await backendRateLimit(request, "backend_push_get", 60);
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, error: "操作太頻繁，請稍後再試。" },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  const vapidPublicKey = getVapidPublicKey();
  if (!vapidPublicKey) {
    return NextResponse.json({ ok: true, configured: false, vapidPublicKey: "", subscriptionCount: 0 });
  }

  const subscriptionCount = await countAdminPushSubscriptions();
  return NextResponse.json({ ok: true, configured: true, vapidPublicKey, subscriptionCount });
}

type PushSubscriptionInput = {
  endpoint?: unknown;
  keys?: { p256dh?: unknown; auth?: unknown };
};

export async function POST(request: NextRequest) {
  const guard = await guardBackendRequest(request, true);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_push_post", 20);
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, error: "操作太頻繁，請稍後再試。" },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  let body: {
    action?: unknown;
    subscription?: PushSubscriptionInput;
    endpoint?: unknown;
    userAgent?: unknown;
    variant?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的請求資料。" }, { status: 400 });
  }

  try {
    if (body.action === "subscribe") {
      const endpoint = typeof body.subscription?.endpoint === "string" ? body.subscription.endpoint.trim() : "";
      const p256dh = typeof body.subscription?.keys?.p256dh === "string" ? body.subscription.keys.p256dh.trim() : "";
      const auth = typeof body.subscription?.keys?.auth === "string" ? body.subscription.keys.auth.trim() : "";
      if (!endpoint || !p256dh || !auth) {
        return NextResponse.json({ ok: false, error: "訂閱資料不完整。" }, { status: 400 });
      }
      const userAgent = typeof body.userAgent === "string" ? body.userAgent.slice(0, 300) : "";
      await saveAdminPushSubscription({ endpoint, p256dh, auth, userAgent });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "unsubscribe") {
      const endpoint =
        typeof body.endpoint === "string"
          ? body.endpoint.trim()
          : typeof body.subscription?.endpoint === "string"
            ? body.subscription.endpoint.trim()
            : "";
      if (!endpoint) return NextResponse.json({ ok: false, error: "缺少訂閱資訊。" }, { status: 400 });
      await removeAdminPushSubscriptionByEndpoint(endpoint);
      return NextResponse.json({ ok: true });
    }

    if (body.action === "test") {
      const result = await sendAdminPush({
        type: "test",
        title: "測試通知",
        body: "這是一則測試推播，收到代表設定成功。",
        url: "/backend",
        tag: "admin-test",
      });
      return NextResponse.json({ ok: true, ...result });
    }

    // 診斷用：三個變體，拆解「新訂單通知在手機上不顯示」可能是哪個因素
    // 造成（type=order_created 本身／長震動／多行 body），不寫入任何
    // 訂單資料。tag 都帶時間戳，每次按都是新通知，不會互相取代。
    //   A：跟真實新訂單完全同格式（type order_created、多行 body）
    //   B：同 A，但 type 改 order_cancelled（sw.js 用 type 判斷震動長短，
    //      這個變體會改成短震動，其餘格式不變，用來排除「長震動」本身
    //      是不是問題）
    //   C：同 A，但 body 只有一行（用來排除「多行 body」是不是問題）
    if (body.action === "test-order") {
      const variant = typeof body.variant === "string" ? body.variant.trim().toUpperCase() : "A";
      const timestamp = Date.now();
      const fullBody = "維尼楓葉（預設款） × 2\n花小兔 × 1\nNT$348　信用卡";
      const singleLineBody = "NT$120　信用卡";

      const payload =
        variant === "B"
          ? {
              type: "order_cancelled",
              title: "診斷B：新訂單（短震動）",
              body: fullBody,
              url: "/backend?order=DIAGB",
              tag: `order-cancelled-DIAG-B-${timestamp}`,
            }
          : variant === "C"
            ? {
                type: "order_created",
                title: "診斷C：新訂單（單行內容）",
                body: singleLineBody,
                url: "/backend?order=DIAGC",
                tag: `order-created-DIAG-C-${timestamp}`,
              }
            : {
                type: "order_created",
                title: "診斷A：新訂單（完整格式）",
                body: fullBody,
                url: "/backend?order=DIAGA",
                tag: `order-created-DIAG-A-${timestamp}`,
              };

      const result = await sendAdminPush(payload);
      return NextResponse.json({ ok: true, ...result });
    }

    return NextResponse.json({ ok: false, error: "未知的操作。" }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "操作失敗，請稍後再試。" },
      { status: 400 },
    );
  }
}
