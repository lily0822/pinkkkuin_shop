import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { getBatch } from "@/lib/office/batches";
import { addChatMessage } from "@/lib/office/chat-store";

// AI 辦公室：工作（莓莓採集、糯糯上架、箱箱填集運單）在伺服器一段一段做。
// 瀏覽器只負責顯示和下指令（建立、停止、繼續），重新整理、關網頁都不影響。
//
// - 每件工作是 office_jobs 的一筆；同一隻企鵝同時只做一件，其他排隊（queued）。
// - 一段（segment）＝一次函式執行（最多約 4 分鐘）：做完一小步就更新進度，時間快到就把鎖放掉，
//   自己叫自己做下一段（after()＋內部呼叫），不靠 Cron、不靠瀏覽器。
// - 鎖：lock_until。同一件工作同時只有一段在做；鎖過期（函式被砍）就可以被接手，從 progress 斷掉的地方接著做。
// - 沒有人會自動叫醒「被砍掉的」工作：打開辦公室的畫面會呼叫 GET /api/ai-office/jobs，順便把過期的工作接起來。

export type JobKind = "collect" | "publish" | "fill";
export type JobStatus = "queued" | "running" | "waiting" | "done" | "stopped" | "failed";
export type Station = "strawberry" | "glasses" | "matcha";

export type JobRow = {
  id: string;
  station: Station;
  kind: JobKind;
  title: string;
  status: JobStatus;
  batch_id: string | null;
  payload: Record<string, unknown>;
  progress: { done?: number; total?: number; label?: string };
  result: Record<string, unknown>;
  error: string;
  stop_requested: boolean;
  lock_until: string | null;
  search_text: string;
  queued_at: string;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
};

export const JOB_COLUMNS = "id,station,kind,title,status,batch_id,payload,progress,result,error,stop_requested,lock_until,search_text,queued_at,started_at,finished_at,created_at,updated_at";
const KIND_STATION: Record<JobKind, Station> = { collect: "strawberry", publish: "glasses", fill: "matcha" };
// 一段最多做這麼久（函式上限 300 秒，留餘裕給最後一步）
const SEGMENT_MS = 200_000;
// 鎖的有效時間：比單一步驟（最久約 75 秒）長
const LOCK_MS = 120_000;
const db = () => createSupabaseServiceClient();
const iso = (ms = 0) => new Date(Date.now() + ms).toISOString();

// ---------- 內部呼叫的簽章（不需要新的環境變數：用 service role key 衍生） ----------

function internalSecret() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  return key ? createHmac("sha256", key).update("pinkkkuin-office-internal-v1").digest("hex") : "";
}

export function internalHeaders() {
  const headers: Record<string, string> = { "x-office-internal": internalSecret(), "content-type": "application/json" };
  // 辦公室開著 Vercel 登入保護：伺服器打自己要帶 Automation Bypass（Vercel 自動提供；本機沒有就不加）
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (bypass) headers["x-vercel-protection-bypass"] = bypass;
  return headers;
}

export function isInternalRequest(request: Request) {
  const given = request.headers.get("x-office-internal") ?? "";
  const expected = internalSecret();
  if (!given || !expected || given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

// ---------- 讀寫 ----------

export async function getJob(id: string) {
  const { data, error } = await db().from("office_jobs").select(JOB_COLUMNS).eq("id", id).maybeSingle<JobRow>();
  if (error) throw error;
  return data;
}

export async function patchJob(id: string, changes: Record<string, unknown>) {
  const { data, error } = await db().from("office_jobs").update(changes).eq("id", id).select(JOB_COLUMNS).maybeSingle<JobRow>();
  if (error) throw error;
  return data;
}

export async function activeJobs() {
  const { data, error } = await db().from("office_jobs").select(JOB_COLUMNS)
    .in("status", ["queued", "running", "waiting", "stopped"]).order("queued_at", { ascending: true }).limit(100).returns<JobRow[]>();
  if (error) throw error;
  // 停止後使用者已按「不做了」的（held=false）不算進行中
  return (data ?? []).filter((job) => !(job.status === "stopped" && job.result.held === false));
}

export async function recentDone(station: Station, limit: number) {
  const { data, error } = await db().from("office_jobs").select(JOB_COLUMNS)
    .eq("station", station).in("status", ["done", "failed"]).order("finished_at", { ascending: false }).limit(limit).returns<JobRow[]>();
  if (error) throw error;
  return data ?? [];
}

/** 歷史紀錄：已完成（含失敗、已停止且丟掉剩下的）。before＝上一頁最後一筆的 finished_at。 */
export async function historyJobs(station: Station, options: { limit: number; before?: string; q?: string }) {
  let query = db().from("office_jobs").select(JOB_COLUMNS).eq("station", station)
    .or("status.in.(done,failed),and(status.eq.stopped,result->>held.eq.false)")
    .order("finished_at", { ascending: false, nullsFirst: false }).limit(options.limit + 1);
  if (options.before) query = query.lt("finished_at", options.before);
  const q = (options.q ?? "").trim().replace(/[%,()]/g, " ").slice(0, 60);
  if (q) query = query.or(`title.ilike.%${q}%,search_text.ilike.%${q}%`);
  const { data, error } = await query.returns<JobRow[]>();
  if (error) throw error;
  const rows = data ?? [];
  return { jobs: rows.slice(0, options.limit), more: rows.length > options.limit };
}

const clip = (value: string, max: number) => value.length > max ? `${value.slice(0, max - 1)}…` : value;

/** 新增一件工作。這隻企鵝沒有別的工作在做就馬上開始，不然排隊。front＝插到最前面（停掉舊的先做新的）。 */
export async function createJob(input: {
  kind: JobKind; title: string; batchId?: string | null; payload?: Record<string, unknown>; searchText?: string;
  total?: number; front?: boolean;
}) {
  const station = KIND_STATION[input.kind];
  const queuedAt = input.front ? iso(-24 * 3_600_000) : iso();
  const { data, error } = await db().from("office_jobs").insert({
    station, kind: input.kind, title: clip(input.title, 200), status: "queued", batch_id: input.batchId ?? null,
    payload: input.payload ?? {}, progress: { done: 0, total: input.total ?? 0, label: "排隊中" },
    search_text: clip(input.searchText ?? "", 1500), queued_at: queuedAt,
  }).select(JOB_COLUMNS).single<JobRow>();
  if (error) throw error;
  return data;
}

/** 自我檢查：三張工作表都讀得到嗎？回傳讀不到的表名。 */
export async function missingTables() {
  const missing: string[] = [];
  for (const table of ["office_jobs", "office_chat_messages", "office_memories"]) {
    const { error } = await db().from(table).select("*", { head: true, count: "exact" }).limit(1);
    if (error) missing.push(table);
  }
  return missing;
}

/** 卡住偵測：進行中但鎖過期沒人接手，或超過 5 分鐘沒有任何更新。回傳原因；沒卡住回傳空字串。 */
export function stuckReason(job: Pick<JobRow, "status" | "lock_until" | "updated_at" | "started_at">) {
  if (job.status !== "running") return "";
  const now = Date.now();
  const lock = job.lock_until ? Date.parse(job.lock_until) : 0;
  const touched = Date.parse(job.updated_at) || Date.parse(job.started_at ?? "") || now;
  if (now - touched > 5 * 60_000) return "超過 5 分鐘沒有任何進度";
  if (now - touched > 60_000 && lock < now - 30_000) return "沒有人在做這件工作（上一段中斷了）";
  return "";
}

/** 同一個批次單已經有進行中／排隊中的同類工作就不要再開。 */
export async function existingJobFor(kind: JobKind, batchId: string) {
  const { data, error } = await db().from("office_jobs").select(JOB_COLUMNS).eq("kind", kind).eq("batch_id", batchId)
    .in("status", ["queued", "running", "waiting", "stopped"]).limit(1).returns<JobRow[]>();
  if (error) throw error;
  return (data ?? []).find((job) => !(job.status === "stopped" && job.result.held === false)) ?? null;
}

// ---------- 排隊與叫醒 ----------

/** 這隻企鵝沒有進行中／等驗證碼／停住（等使用者決定）的工作時，讓排最前面的那件開始。 */
export async function promote(station: Station, origin: string) {
  const { data } = await db().from("office_jobs").select("id,status,result").eq("station", station)
    .in("status", ["queued", "running", "waiting", "stopped"]).order("queued_at", { ascending: true }).limit(50);
  const rows = (data ?? []).filter((job) => !(job.status === "stopped" && (job.result as Record<string, unknown>).held === false));
  if (!rows.length) return;
  if (rows.some((job) => job.status !== "queued")) return;
  const next = rows[0];
  const { data: started } = await db().from("office_jobs").update({ status: "running", started_at: iso() })
    .eq("id", next.id).eq("status", "queued").select("id").maybeSingle();
  if (started) await kick(next.id, origin);
}

/** 叫醒一段：內部呼叫 run，run 馬上回 202，實際工作在它自己的 after() 裡做。 */
export async function kick(id: string, origin: string) {
  let reason = "";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(`${origin}/api/ai-office/jobs`, {
        method: "POST", headers: internalHeaders(), body: JSON.stringify({ action: "run", id }), signal: AbortSignal.timeout(15_000),
      });
      if (response.ok) return true;
      reason = response.status === 401 || response.status === 403
        ? `伺服器叫不動自己（HTTP ${response.status}，可能是登入保護沒放行）`
        : `伺服器叫不動自己（HTTP ${response.status}）`;
    } catch (error) {
      reason = `伺服器叫不動自己（${error instanceof Error ? error.message.slice(0, 80) : "連線失敗"}）`;
    }
  }
  // 叫不到不能默默吞掉：標成失敗，畫面上看得到原因
  console.error("office job kick failed", reason);
  const job = await getJob(id).catch(() => null);
  if (job && job.status === "running") {
    await patchJob(id, { status: "failed", lock_until: null, error: reason, finished_at: iso(), stop_requested: false }).catch(() => undefined);
    await addChatMessage(job.station, "assistant", `工作中斷：${reason}`, {}).catch(() => undefined);
  }
  return false;
}

/** 打開辦公室時呼叫：進行中但鎖已經過期（上一段被砍掉）的工作接起來，排隊中的叫起來。 */
export async function resumeStale(origin: string) {
  const now = iso();
  const { data } = await db().from("office_jobs").select("id,station,lock_until,stop_requested,result")
    .eq("status", "running").or(`lock_until.is.null,lock_until.lt.${now}`).limit(10);
  for (const job of data ?? []) {
    if (job.stop_requested) {
      // 要停的，但沒有任何一段在跑：直接停，不等一個不會來的段落
      await patchJob(job.id, { status: "stopped", stop_requested: false, lock_until: null, result: { ...(job.result as Record<string, unknown>), held: !(job.result as Record<string, unknown>).noHold } });
      continue;
    }
    await kick(job.id, origin);
  }
  for (const station of ["strawberry", "glasses", "matcha"] as Station[]) await promote(station, origin);
}

async function claim(id: string) {
  const { data } = await db().from("office_jobs").update({ lock_until: iso(LOCK_MS) })
    .eq("id", id).eq("status", "running").or(`lock_until.is.null,lock_until.lt.${iso()}`).select(JOB_COLUMNS).maybeSingle<JobRow>();
  return data;
}

async function renew(id: string, progress?: Record<string, unknown>) {
  await db().from("office_jobs").update({ lock_until: iso(LOCK_MS), ...(progress ? { progress } : {}) }).eq("id", id);
}

// ---------- 做事 ----------

type Ctx = { origin: string };
type Step = { next: "more" | "done" | "stopped" | "waiting" | "failed"; message?: string };

async function internal(origin: string, path: string, body: Record<string, unknown>, timeoutMs: number) {
  const response = await fetch(`${origin}${path}`, {
    method: "POST", headers: internalHeaders(), body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs),
  });
  const json = await response.json().catch(() => null) as Record<string, unknown> | null;
  if (response.status === 401 || response.status === 403) throw new Error(`內部呼叫被擋下（HTTP ${response.status}，登入保護沒放行）`);
  if (response.status >= 500 && !json) throw new Error(`內部呼叫失敗（HTTP ${response.status}）`);
  return { ok: response.ok && json?.ok !== false, status: response.status, json: json ?? {} };
}

const batchCall = (origin: string, body: Record<string, unknown>, timeoutMs = 280_000) => internal(origin, "/api/ai-office/batches", body, timeoutMs);

function shortUrl(url: string) {
  try {
    const parsed = new URL(url);
    const path = decodeURIComponent(parsed.pathname + parsed.search).replace(/\/$/, "");
    return `${parsed.hostname.replace(/^www\./, "")}${path.length > 42 ? `${path.slice(0, 40)}…` : path}`;
  } catch {
    return url;
  }
}

function left(items: string[], limit = 6) {
  const shown = items.slice(0, limit).map((item) => `・${item}`).join("\n");
  return items.length > limit ? `${shown}\n・等 ${items.length - limit} 個` : shown;
}

/** 莓莓：抓下一個還沒抓的網址；沒有了就翻譯、整理批次單、交給糯糯。 */
async function collectStep(job: JobRow, ctx: Ctx): Promise<Step> {
  let batch = await getBatch(job.batch_id ?? "");
  const pending = batch.sources.filter((source) => source.status === "pending");
  const total = batch.sources.length;
  if (job.stop_requested && pending.length) {
    const done = total - pending.length;
    return {
      next: "stopped",
      message: `批次 #${batch.batchNo} 已停止：抓完 ${done} 個網址（${batch.products.length} 件商品），還有 ${pending.length} 個網址沒抓：\n${left(pending.map((source) => shortUrl(source.url)))}\n在上面的批次單按「繼續」接著抓，或按「不做了」把已抓到的商品交給糯糯。`,
    };
  }
  if (pending.length) {
    await renew(job.id, { done: total - pending.length, total, label: `採集中 ${total - pending.length + 1}／${total}：${shortUrl(pending[0].url)}`, url: pending[0].url });
    const out = await batchCall(ctx.origin, { action: "extract", id: batch.id, url: pending[0].url });
    // 單一網址失敗時，批次路由會把該網址標成 failed 並回 ok；真的連不上才重試（下一段再接）
    if (!out.ok && out.status >= 500) return { next: "failed", message: String(out.json.error ?? "採集時伺服器沒有回應。") };
    return { next: "more" };
  }
  await renew(job.id, { done: total, total, label: "翻譯品名、整理批次單…" });
  if (batch.status === "collecting") {
    const out = await batchCall(ctx.origin, { action: "finish", id: batch.id });
    if (!out.ok) return { next: "failed", message: String(out.json.error ?? "整理批次單失敗。") };
    batch = await getBatch(batch.id);
  }
  const failed = batch.sources.filter((source) => source.status === "failed").length;
  await patchJob(job.id, { title: clip(`採集 ${shortUrl(batch.sourceUrls[0] ?? "")}（${batch.products.length} 件）`, 200) });
  if (batch.status === "ready" && batch.products.length) {
    await addChatMessage("glasses", "assistant", `莓莓交來 批次 #${batch.batchNo}：${batch.products.length} 件商品。點上面的批次單開始設定。`, {});
  }
  // 分類頁超過一批上限：問要不要再開一批（確認卡，她按了才開）
  for (const source of batch.sources) {
    if (!source.more) continue;
    await addChatMessage("strawberry", "assistant", `這個分類頁還有 ${source.more.count} 件${source.more.atLeast ? "以上" : ""}沒抓（一批最多 80 件）。要再開一批抓剩下的嗎？`,
      { proposal: { kind: "collect", urls: [source.more.nextUrl] } });
  }
  return {
    next: "done",
    message: batch.status === "ready"
      ? `採集完成：批次 #${batch.batchNo}，${batch.products.length} 件商品${failed ? `，${failed} 個網址沒抓到` : ""}，已交給糯糯。`
      : `批次 #${batch.batchNo} 採集結束，沒有抓到商品${batch.error ? `：${batch.error}` : "。"}`,
  };
}

/** 糯糯：一次上架一件，最後整理結果。要上架的清單在開始時就固定（payload.ids），失敗的不會無限重試。 */
async function publishStep(job: JobRow, ctx: Ctx): Promise<Step> {
  const batch = await getBatch(job.batch_id ?? "");
  const ids = (Array.isArray(job.payload.ids) ? job.payload.ids : []) as string[];
  const cursor = Math.max(0, Number(job.progress.done) || 0);
  const base = Number(job.payload.alreadyDone) || 0;
  const total = base + ids.length;
  const names = new Map((batch.publish?.items ?? []).map((item) => [item.productId, item.name]));
  if (job.stop_requested && cursor < ids.length) {
    const rest = ids.slice(cursor).map((id) => names.get(id) ?? id);
    return {
      next: "stopped",
      message: `批次 #${batch.batchNo} 已停止：這次上架了 ${cursor} 件，還有 ${rest.length} 件沒上架：\n${left(rest)}\n按「繼續」接著上架剩下的，或按「不做了」丟掉剩下的。`,
    };
  }
  if (cursor < ids.length) {
    const id = ids[cursor];
    await renew(job.id, { done: cursor, total: ids.length, label: `上架中 ${base + cursor + 1}／${total}：${names.get(id) ?? ""}` });
    const out = await batchCall(ctx.origin, { action: "publish-item", id: batch.id, productId: id });
    // 單一商品失敗會記在批次單的 results（路由回 ok）；整支路由壞掉才算中斷
    if (!out.ok && out.status >= 500) return { next: "failed", message: `上架中斷：${String(out.json.error ?? "伺服器沒有回應")}` };
    await renew(job.id, { done: cursor + 1, total: ids.length, label: "" });
    return { next: "more" };
  }
  await renew(job.id, { done: ids.length, total: ids.length, label: "整理結果…" });
  const out = await batchCall(ctx.origin, { action: "publish-finish", id: batch.id });
  if (!out.ok) return { next: "failed", message: `整理上架結果失敗：${String(out.json.error ?? "")}` };
  const latest = await getBatch(batch.id);
  const all = latest.publish?.items ?? [];
  const okCount = all.filter((item) => latest.publish?.results[item.productId]?.ok).length;
  return {
    next: "done",
    message: `批次 #${batch.batchNo} 上架結果：成功 ${okCount} 筆，失敗 ${all.length - okCount} 筆。${all.length - okCount ? "失敗的可以修改後再按「確認上架」重試。" : ""}`,
  };
}

type FillParcel = { id: string; tracking: string; company: string; note: string; items: { name: string; url: string; price: string; qty: string }[] };
type FillResult = { parcelId: string; tracking: string; status: string; reason: string; log: string[]; shot?: string };

/** 箱箱：一次填一個包裹（只有辦公室網站有 /matcha/fill）。登入失效就停在「等驗證碼」。 */
async function fillStep(job: JobRow, ctx: Ctx): Promise<Step> {
  const parcels = (Array.isArray(job.payload.parcels) ? job.payload.parcels : []) as FillParcel[];
  const tryOnly = job.payload.tryOnly !== false;
  const results = (Array.isArray(job.result.parcels) ? job.result.parcels : []) as FillResult[];
  const cursor = results.length;
  const mode = tryOnly ? "試填" : "填寫";
  if (job.stop_requested && cursor < parcels.length) {
    return {
      next: "stopped",
      message: `集運單${mode}已停止：這次做完 ${cursor} 個包裹，還有 ${parcels.length - cursor} 個沒填：\n${left(parcels.slice(cursor).map((parcel) => parcel.tracking || "（沒有單號）"))}\n在確認表按「繼續」接著填，或按「不做了」丟掉剩下的。`,
    };
  }
  if (cursor < parcels.length) {
    const parcel = parcels[cursor];
    await renew(job.id, { done: cursor, total: parcels.length, label: `${mode}中 ${cursor + 1}／${parcels.length}：${parcel.tracking}` });
    const out = await internal(ctx.origin, "/api/ai-office/matcha/fill", {
      action: "fill", tryOnly,
      parcel: { company: parcel.company, tracking: parcel.tracking, note: parcel.note, items: parcel.items },
    }, 90_000).catch(() => null);
    const reply = out?.json as { status?: string; reason?: string; log?: string[]; error?: string; debugUrl?: string } | undefined;
    if (reply?.status === "expired") {
      await patchJob(job.id, { result: { ...job.result, parcels: results } });
      return { next: "waiting", message: `好購運的登入失效了。請打開辦公室的「好購運登入」輸入驗證碼，登入後我會接著填剩下的 ${parcels.length - cursor} 個包裹。` };
    }
    const entry: FillResult = out?.ok && reply?.status
      ? { parcelId: parcel.id, tracking: parcel.tracking, status: reply.status, reason: reply.reason ?? "", log: (reply.log ?? []).slice(0, 30), ...(reply.debugUrl && /^https:\/\/res\.cloudinary\.com\//.test(reply.debugUrl) ? { shot: reply.debugUrl } : {}) }
      : { parcelId: parcel.id, tracking: parcel.tracking, status: "failed", reason: reply?.error || "連不上辦公室伺服器（或等太久），可以再試一次。", log: [] };
    const next = [...results, entry];
    await patchJob(job.id, { result: { ...job.result, parcels: next }, progress: { done: next.length, total: parcels.length, label: "" }, lock_until: iso(LOCK_MS) });
    return { next: "more" };
  }
  const count = (status: string) => results.filter((result) => result.status === status).length;
  const summary = [
    count("success") && `成功 ${count("success")}`, count("tried") && `試填 ${count("tried")}`, count("skipped") && `跳過 ${count("skipped")}`,
    count("notfound") && `找不到單號 ${count("notfound")}`, count("failed") && `失敗 ${count("failed")}`,
  ].filter(Boolean).join("、");
  await internal(ctx.origin, "/api/ai-office/matcha/fill", {
    action: "notify", success: count("success"), tried: count("tried"), skipped: count("skipped"), notfound: count("notfound"), failed: count("failed"),
  }, 20_000).catch(() => null);
  return { next: "done", message: `集運單${mode}完成：${summary || "沒有包裹"}。每個包裹的結果在工作框的明細裡。` };
}

const STEPS: Record<JobKind, (job: JobRow, ctx: Ctx) => Promise<Step>> = { collect: collectStep, publish: publishStep, fill: fillStep };

const END: Record<"done" | "stopped" | "waiting" | "failed", JobStatus> = { done: "done", stopped: "stopped", waiting: "waiting", failed: "failed" };

/** 做一段：搶到鎖才做；時間用完就把下一段叫起來。 */
export async function runSegment(id: string, origin: string) {
  let job = await claim(id);
  if (!job) return;
  const started = Date.now();
  const ctx = { origin };
  try {
    for (;;) {
      const step = await STEPS[job.kind](job, ctx);
      if (step.next === "more") {
        job = (await getJob(id)) ?? job;
        if (job.status !== "running") return;
        if (Date.now() - started > SEGMENT_MS) {
          // 時間到：放掉鎖，叫下一段
          await patchJob(id, { lock_until: null });
          await kick(id, origin);
          return;
        }
        continue;
      }
      const status = END[step.next];
      const finished = status === "done" || status === "failed";
      const current = (await getJob(id)) ?? job;
      await patchJob(id, {
        status, lock_until: null, error: status === "failed" ? (step.message ?? "") : "",
        finished_at: finished ? iso() : null, stop_requested: false,
        result: { ...current.result, ...(status === "stopped" ? { held: !current.result.noHold } : {}), message: step.message ?? "" },
        ...(finished && status === "done" ? { progress: { ...current.progress, done: current.progress.total ?? current.progress.done, label: "" } } : {}),
      });
      if (step.message) await addChatMessage(job.station, "assistant", step.message, job.kind === "fill" ? { kind: "fill" } : {});
      if (finished) await promote(job.station, origin);
      return;
    }
  } catch (error) {
    // 沒有預期的錯誤：標成失敗（不留下鎖），畫面上看得到原因
    const message = error instanceof Error ? error.message.slice(0, 200) : "未知錯誤";
    console.error("office job failed", job.kind, message);
    await patchJob(id, { status: "failed", lock_until: null, error: message, finished_at: iso() }).catch(() => undefined);
    await addChatMessage(job.station, "assistant", `工作中斷：${message}`, {}).catch(() => undefined);
    await promote(job.station, origin).catch(() => undefined);
  }
}

export { END as JOB_END };
