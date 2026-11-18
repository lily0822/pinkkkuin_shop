import "server-only";

import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

// 跟 src/app/api/community/orders/route.ts、src/lib/backend-security.ts
// 同一套作法：直接呼叫既有的 backend_hit_rate_limit RPC（這支函式本身是
// 通用的滑動視窗限流，不是 backend-only，只是 backend-security.ts 的
// 包裝函式把 bucket key 跟後台 session cookie 綁在一起）。這裡給
// 公開的驗證碼寄送/比對端點（註冊、忘記密碼）共用，不要各自重寫一套。
export function clientIpKey(request: NextRequest) {
  const forwardedFor = request.headers.get("x-forwarded-for") || "";
  const ip = forwardedFor.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
  return createHash("sha256").update(ip).digest("hex");
}

export function emailKey(email: string) {
  return createHash("sha256").update(email).digest("hex");
}

export type RateLimitResult = { allowed: boolean; retryAfterSeconds: number };

export async function checkRateLimit(
  scope: string,
  bucketKey: string,
  limit: number,
  windowSeconds = 600,
): Promise<RateLimitResult> {
  try {
    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase.rpc("backend_hit_rate_limit", {
      p_scope: scope,
      p_bucket_key: bucketKey,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    // RPC 本身失敗時不要擋住正常使用者，失敗開放（retryAfterSeconds 沒有
    // 意義，固定回 0）。
    if (error) return { allowed: true, retryAfterSeconds: 0 };
    const row = Array.isArray(data) ? data[0] : data;
    return {
      allowed: Boolean(row?.allowed),
      retryAfterSeconds: Math.max(0, Number(row?.retry_after_seconds || 0)),
    };
  } catch {
    return { allowed: true, retryAfterSeconds: 0 };
  }
}
