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

    // 診斷用：拆解「新訂單通知在手機上不顯示（只靜靜躺在通知列）」可能是
    // 哪個因素造成，不寫入任何訂單資料。tag 都帶時間戳，每次按都是新
    // 通知，不會互相取代。
    //   A：跟真實新訂單完全同格式（type order_created、多行 body）—— 會彈出
    //   B：同 A，但 type 改 order_cancelled（短震動）—— 會彈出
    //   C：同 A，但 body 只有一行 —— 會彈出
    //   D：標題改成跟真實新訂單完全一樣的格式「新訂單 {訂單編號}」
    //      （用不存在的假單號） —— 不會彈出（只靜靜躺在通知列）
    //   E：標題改成不含訂單編號的「新訂單」，其餘同 A（D 的對照組）
    //      —— 也不會彈出，所以問題縮小到「標題」本身，不是訂單編號
    //   F/G/H：E 不會彈出之後，懷疑是標題以「新訂單」開頭被手機系統
    //      判斷成低優先/靜音通知，這三個變體換不同的標題字樣（開頭字、
    //      符號、順序）測試，其餘（type/長震動/多行body）都跟 A 一樣：
    //        F「訂單通知 {訂單編號}」——换開頭詞
    //        G「【新訂單】{訂單編號}」——加符號
    //        H「{訂單編號} 新訂單」——「新訂單」放到後面
    if (body.action === "test-order") {
      const variant = typeof body.variant === "string" ? body.variant.trim().toUpperCase() : "A";
      const timestamp = Date.now();
      const fullBody = "維尼楓葉（預設款） × 2\n花小兔 × 1\nNT$348　信用卡";
      const singleLineBody = "NT$120　信用卡";
      const fakeOrderNo = "PKS26119999001";

      const variantPayloads: Record<string, { type: string; title: string; body: string; url: string; tag: string }> = {
        A: {
          type: "order_created",
          title: "診斷A：新訂單（完整格式）",
          body: fullBody,
          url: "/backend?order=DIAGA",
          tag: `order-created-DIAG-A-${timestamp}`,
        },
        B: {
          type: "order_cancelled",
          title: "診斷B：新訂單（短震動）",
          body: fullBody,
          url: "/backend?order=DIAGB",
          tag: `order-cancelled-DIAG-B-${timestamp}`,
        },
        C: {
          type: "order_created",
          title: "診斷C：新訂單（單行內容）",
          body: singleLineBody,
          url: "/backend?order=DIAGC",
          tag: `order-created-DIAG-C-${timestamp}`,
        },
        D: {
          type: "order_created",
          title: `新訂單 ${fakeOrderNo}`,
          body: fullBody,
          url: `/backend?order=${fakeOrderNo}`,
          tag: `order-created-${fakeOrderNo}-${timestamp}`,
        },
        E: {
          type: "order_created",
          title: "新訂單",
          body: fullBody,
          url: "/backend?order=DIAGE",
          tag: `order-created-DIAG-E-${timestamp}`,
        },
        F: {
          type: "order_created",
          title: `訂單通知 ${fakeOrderNo}`,
          body: fullBody,
          url: "/backend?order=DIAGF",
          tag: `order-created-DIAG-F-${timestamp}`,
        },
        G: {
          type: "order_created",
          title: `【新訂單】${fakeOrderNo}`,
          body: fullBody,
          url: "/backend?order=DIAGG",
          tag: `order-created-DIAG-G-${timestamp}`,
        },
        H: {
          type: "order_created",
          title: `${fakeOrderNo} 新訂單`,
          body: fullBody,
          url: "/backend?order=DIAGH",
          tag: `order-created-DIAG-H-${timestamp}`,
        },
      };

      const payload = variantPayloads[variant] || variantPayloads.A;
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
