import { NextRequest, NextResponse } from "next/server";
import { officeGuard } from "@/lib/office/guard";
import { gatewayToken } from "@/lib/office/ai";
import { internalHeaders, missingTables } from "@/lib/office/jobs";

// 辦公室自我檢查：伺服器能不能叫到自己（跟工作接力用同一套 header）、工作資料表在不在、AI 額度還能不能用。
// 要登入辦公室才看得到；預覽網址一樣能回答（同樣帶登入保護放行 header）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

async function selfCall(origin: string) {
  try {
    const response = await fetch(`${origin}/api/ai-office/jobs`, {
      method: "POST", headers: internalHeaders(), body: JSON.stringify({ action: "ping" }), signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return { ok: true, reason: "" };
    if (response.status === 401 || response.status === 403) {
      return { ok: false, reason: `HTTP ${response.status}（登入保護沒放行，請確認 Protection Bypass for Automation 已開、VERCEL_AUTOMATION_BYPASS_SECRET 存在）` };
    }
    return { ok: false, reason: `HTTP ${response.status}` };
  } catch (error) {
    const timeout = error instanceof Error && /timeout|abort/i.test(`${error.name} ${error.message}`);
    return { ok: false, reason: timeout ? "逾時（10 秒沒回應）" : `連線失敗（${error instanceof Error ? error.message.slice(0, 60) : "未知"}）` };
  }
}

async function aiQuota(request: NextRequest) {
  const token = gatewayToken(request);
  if (!token) return { ok: false, reason: "沒有 AI Gateway 金鑰" };
  try {
    const response = await fetch("https://ai-gateway.vercel.sh/v1/credits", { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8_000) });
    if (response.status === 401 || response.status === 403) return { ok: false, reason: `AI Gateway 不接受金鑰（HTTP ${response.status}）` };
    if (response.status === 402) return { ok: false, reason: "AI 額度用完了" };
    // 其他狀況（這個金鑰沒有額度查詢權限等）不當作失敗
    return { ok: true, reason: "" };
  } catch {
    return { ok: true, reason: "" };
  }
}

export async function GET(request: NextRequest) {
  const blocked = await officeGuard(request, { mutation: false });
  if (blocked) return blocked;
  const origin = new URL(request.url).origin;
  const [self, tables, ai] = await Promise.all([selfCall(origin), missingTables().catch(() => ["office_jobs"]), aiQuota(request)]);
  const problems = [
    ...(self.ok ? [] : [`伺服器連不到自己：${self.reason}`]),
    ...(tables.length ? [`資料表讀不到：${tables.join("、")}（請確認 migration 202612210001 已套用）`] : []),
    ...(ai.ok ? [] : [`AI 不能用：${ai.reason}`]),
  ];
  return NextResponse.json({
    ok: problems.length === 0, selfCall: self, tables: { ok: tables.length === 0, missing: tables }, ai, problems,
  });
}
