import { NextRequest, NextResponse } from "next/server";
import { verifyLiffIdToken } from "@/lib/line/liff-id-token";
import { createLivestreamMagicLink, type LivestreamMagicLinkPurpose } from "@/lib/line/livestream-magic-link";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// 固定網址（liff.line.me/{LIFF_ID}/order 之類，不帶簽章連結 token）
// 打開視窗時，客人端用 liff.getIDToken() 拿到 ID token、送來這支換成
// 一支一般的簽章連結 token——換到的 token 跟手動輸入關鍵字拿到的
// token 走的是完全同一套（livestream-magic-link.ts），之後整個客人
// 端頁面/API 完全不用知道「這個客人是從固定網址 LIFF 認人進來的還是
// 從 LINE 卡片按鈕進來的」，所有既有的身分驗證/寫入 API 都不用改。
// purpose 限定在客人端視窗實際會用到的三種，不接受任意字串（避免被
// 拿去換出 order-confirm/order-edit 這種舊流程專用、語意不同的 token）。
const ALLOWED_PURPOSES: LivestreamMagicLinkPurpose[] = ["order-window", "wish", "bind", "preorder-window"];

export async function POST(request: NextRequest) {
  const rate = await checkRateLimit("live_liff_auth", clientIpKey(request), 30, 300);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "請求太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  let body: { idToken?: unknown; purpose?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  const idToken = typeof body.idToken === "string" ? body.idToken : "";
  const purpose = typeof body.purpose === "string" ? (body.purpose as LivestreamMagicLinkPurpose) : null;
  if (!idToken || !purpose || !ALLOWED_PURPOSES.includes(purpose)) {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  const verified = await verifyLiffIdToken(idToken);
  if (!verified) {
    return NextResponse.json({ ok: false, error: "LIFF 驗證失敗，請從 LINE 重新開啟。" }, { status: 401 });
  }

  const token = createLivestreamMagicLink(verified.lineUserId, purpose);
  return NextResponse.json({ ok: true, token });
}
