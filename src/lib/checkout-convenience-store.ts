import "server-only";

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

// 7-11 選店結果的保存機制：簽章過的 httpOnly cookie，不是伺服器端暫存表。
//
// 為什麼選這個做法而不是開一張暫存表：
// - 綠界「電子地圖」API（https://developers.ecpay.com.tw/8795/）選完門市後是
//   以使用者的瀏覽器導回我們的 ServerReplyURL（不是 ECPay 伺服器對伺服器的
//   呼叫），所以這一步本來就必須靠瀏覽器自己的 cookie 在「去 ECPay 選店前」
//   跟「從 ECPay 回來後」兩個請求之間搭橋，開表也省不掉這個 cookie。
// - 簽章 cookie 跟這個專案 backend-auth.ts 的 BACKEND_SESSION_COOKIE 是同一套
//   HMAC-SHA256 模式（see sign()/verify()），不是新發明的機制。
// - 不用另外清理「過期暫存列」：cookie 本身帶 Max-Age，逾時瀏覽器自己丟掉。
//
// 「換購物車、登出、逾時要失效」怎麼做到：
// - 逾時：cookie 的 exp 欄位 + Max-Age，過期後 verify 直接失敗。
// - 換購物車：selected cookie 裡存了建立當時的 cartHash（現貨商品
//   id+數量算出來的 hash），/api/orders 送單時會拿「這次要送的購物車」
//   重新算一次 hash 比對，不符合就視為過期、要求重選；checkout 頁顯示
//   選店結果時也會做同樣比對，購物車一變畫面就會先掉回「尚未選擇」。
// - 登出：/api/auth/logout 會一併清掉這兩個 cookie（見該路由）。
//
// 風險揭露（這段沒有把握,列給使用者判斷):
// 綠界「電子地圖」這個 API 的 ServerReplyURL 回傳**完全沒有 CheckMacValue
// 或任何其他簽章**（官方文件沒有列出這類欄位），所以沒有辦法在我們的
// callback 路由裡用密碼學方式驗證「這真的是綠界送回來的」。這裡能做的
// 只是：(a) 要求 ECPay 原樣帶回的 ExtraData 等於我們自己發的一次性 nonce
// （比對這個 nonce 必須先知道我們自己簽過的 pending cookie 裡的值才會
// 吻合，等同不知道這個 cookie 內容就沒辦法偽造出一個會被接受的 callback）、
// (b) 要求 LogisticsSubType 剛好是 UNIMARTC2C、CVSStoreID 有值。這些加起來
// 能擋掉「隨便亂送一個 POST 過來」，但嚴格說不是「驗證來源是綠界」，是
// 「驗證這個請求知道我們這次 pending 的秘密值」。要更嚴謹的話需要綠界
// 官方提供某種簽章機制，目前（階段2用到的這個電子地圖 API）文件上沒有。

const PENDING_COOKIE = "__Host-pinkkkuin_cvs_pending";
const SELECTED_COOKIE = "__Host-pinkkkuin_cvs_store";

const PENDING_MAX_AGE_SECONDS = 10 * 60; // 去 ECPay 選店整個流程給 10 分鐘
const SELECTED_MAX_AGE_SECONDS = 30 * 60; // 選完門市後 30 分鐘內要完成結帳，否則要求重選

export type PendingSelection = {
  purpose: "pinkkkuin-cvs-pending";
  nonce: string;
  cartHash: string;
  iat: number;
  exp: number;
};

export type SelectedStore = {
  purpose: "pinkkkuin-cvs-store";
  storeId: string;
  storeName: string;
  storeAddress: string;
  cartHash: string;
  iat: number;
  exp: number;
};

function env(name: string) {
  return process.env[name]?.trim() || "";
}

// 跟 line/login.ts 的 LINE_LOGIN_STATE_SECRET 同一套 fallback 順序：
// 沒設專屬密鑰就退回後台 session 密鑰，再退回 Supabase anon key，
// 盡量讓這個功能不用使用者額外設一個新環境變數就能跑起來。
function getSigningSecret() {
  return env("CHECKOUT_SESSION_SECRET") || env("BACKEND_SESSION_SECRET") || env("SUPABASE_ANON_KEY");
}

function base64UrlEncode(value: Buffer | string) {
  return Buffer.from(value).toString("base64url");
}

function base64UrlDecode(value: string) {
  return Buffer.from(value, "base64url").toString("utf8");
}

function sign(value: string, secret: string) {
  return createHmac("sha256", secret).update(value).digest("base64url");
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function encodeToken(payload: object): string | null {
  const secret = getSigningSecret();
  if (!secret) return null;
  const body = base64UrlEncode(JSON.stringify(payload));
  return `${body}.${sign(body, secret)}`;
}

function decodeToken<T extends { purpose: string; exp: number }>(token: string | undefined, purpose: T["purpose"]): T | null {
  const secret = getSigningSecret();
  if (!secret || !token) return null;
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;
  if (!safeEqual(sign(body, secret), signature)) return null;

  try {
    const payload = JSON.parse(base64UrlDecode(body)) as T;
    const now = Math.floor(Date.now() / 1000);
    if (payload.purpose !== purpose || typeof payload.exp !== "number" || payload.exp <= now) return null;
    return payload;
  } catch {
    return null;
  }
}

// 現貨商品 id+數量排序後算 sha256，用來判斷「購物車有沒有換過」。只用在
// 現貨訂單（只有 convenience_store 這個配送方式會用到門市選擇），預購
// 商品不列入計算。
export function computeStockCartHash(items: Array<{ productId: string; quantity: number }>): string {
  const normalized = items
    .map((item) => ({ productId: String(item.productId || "").trim(), quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)) }))
    .filter((item) => item.productId)
    .sort((a, b) => a.productId.localeCompare(b.productId));
  return createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
}

export function createPendingSelectionToken(cartHash: string): { token: string; nonce: string } | null {
  const now = Math.floor(Date.now() / 1000);
  const nonce = randomBytes(12).toString("base64url").replace(/[^A-Za-z0-9]/g, "").slice(0, 16);
  const payload: PendingSelection = {
    purpose: "pinkkkuin-cvs-pending",
    nonce,
    cartHash,
    iat: now,
    exp: now + PENDING_MAX_AGE_SECONDS,
  };
  const token = encodeToken(payload);
  return token ? { token, nonce } : null;
}

export function verifyPendingSelectionToken(token: string | undefined): PendingSelection | null {
  return decodeToken<PendingSelection>(token, "pinkkkuin-cvs-pending");
}

export function createSelectedStoreToken(store: { storeId: string; storeName: string; storeAddress: string }, cartHash: string): string | null {
  const now = Math.floor(Date.now() / 1000);
  const payload: SelectedStore = {
    purpose: "pinkkkuin-cvs-store",
    storeId: store.storeId,
    storeName: store.storeName,
    storeAddress: store.storeAddress,
    cartHash,
    iat: now,
    exp: now + SELECTED_MAX_AGE_SECONDS,
  };
  return encodeToken(payload);
}

export function verifySelectedStoreToken(token: string | undefined): SelectedStore | null {
  return decodeToken<SelectedStore>(token, "pinkkkuin-cvs-store");
}

function isSecureRequest(request: NextRequest) {
  return request.nextUrl.protocol === "https:" || env("VERCEL_ENV") === "production" || process.env.NODE_ENV === "production";
}

function cookieHeader(name: string, value: string, request: NextRequest, maxAgeSeconds: number) {
  // 綠界地圖選完店後，是從 ecpay 網域用「跨站 POST」把使用者導回我們的
  // callback。SameSite=Lax 的 cookie 在跨站 POST 不會送出，callback 讀不到
  // pending cookie 就會判定「門市選擇失敗」；而且跨站 POST 回應也不能寫入
  // Lax cookie。所以 HTTPS 下用 SameSite=None（必須搭配 Secure）。
  const secure = isSecureRequest(request);
  const parts = [
    `${name}=${value}`,
    "Path=/",
    "HttpOnly",
    secure ? "SameSite=None" : "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
    secure ? "Secure" : "",
  ].filter(Boolean);
  return parts.join("; ");
}

export function setPendingSelectionCookie(response: NextResponse, request: NextRequest, token: string) {
  response.headers.append("Set-Cookie", cookieHeader(PENDING_COOKIE, token, request, PENDING_MAX_AGE_SECONDS));
}

export function clearPendingSelectionCookie(response: NextResponse, request: NextRequest) {
  response.headers.append("Set-Cookie", cookieHeader(PENDING_COOKIE, "", request, 0));
}

export function setSelectedStoreCookie(response: NextResponse, request: NextRequest, token: string) {
  response.headers.append("Set-Cookie", cookieHeader(SELECTED_COOKIE, token, request, SELECTED_MAX_AGE_SECONDS));
}

export function clearSelectedStoreCookie(response: NextResponse, request: NextRequest) {
  response.headers.append("Set-Cookie", cookieHeader(SELECTED_COOKIE, "", request, 0));
}

export function readPendingSelectionCookie(request: NextRequest) {
  return request.cookies.get(PENDING_COOKIE)?.value;
}

export function readSelectedStoreCookie(request: NextRequest) {
  return request.cookies.get(SELECTED_COOKIE)?.value;
}
