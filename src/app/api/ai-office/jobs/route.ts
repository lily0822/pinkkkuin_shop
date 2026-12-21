import { after, NextRequest, NextResponse } from "next/server";
import { officeGuard } from "@/lib/office/guard";
import { getBatch } from "@/lib/office/batches";
import {
  activeJobs, createJob, existingJobFor, getJob, historyJobs, isInternalRequest, kick, patchJob, promote, recentDone,
  resumeStale, runSegment, stuckReason, type JobKind, type JobRow, type Station,
} from "@/lib/office/jobs";

// AI 辦公室工作：建立、停止、繼續、查現況／歷史。實際工作在伺服器一段一段做（lib/office/jobs.ts）。

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const STATIONS = new Set(["strawberry", "glasses", "matcha"]);
const ID = /^[0-9a-f-]{36}$/i;

function fail(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

/** 給畫面的樣子：fill 的包裹內容（商品、網址）不回傳，只回結果明細。 */
function view(job: JobRow, detail = false) {
  const parcels = Array.isArray(job.payload.parcels) ? job.payload.parcels as { id?: string; tracking?: string }[] : [];
  return {
    id: job.id, station: job.station, kind: job.kind, title: job.title, status: job.status, batchId: job.batch_id,
    progress: job.progress, error: job.error, stopRequested: job.stop_requested, queuedAt: job.queued_at,
    startedAt: job.started_at, finishedAt: job.finished_at, createdAt: job.created_at, updatedAt: job.updated_at,
    stuck: stuckReason(job),
    held: job.status === "stopped" && job.result.held !== false,
    message: typeof job.result.message === "string" ? job.result.message : "",
    tryOnly: job.payload.tryOnly !== false,
    parcelIds: parcels.map((parcel) => parcel.id ?? ""),
    parcelCount: parcels.length,
    ...(detail || job.kind === "fill" ? { parcelResults: Array.isArray(job.result.parcels) ? job.result.parcels : [] } : {}),
  };
}

const clean = (value: unknown, max: number) => typeof value === "string" ? value.replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, max) : "";

export async function GET(request: NextRequest) {
  const blocked = await officeGuard(request, { mutation: false });
  if (blocked) return blocked;
  const url = new URL(request.url);
  try {
    const station = url.searchParams.get("station") ?? "";
    // 歷史紀錄
    if (url.searchParams.get("history") === "1") {
      if (!STATIONS.has(station)) return fail("請指定企鵝。");
      const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit")) || 20));
      const out = await historyJobs(station as Station, { limit, before: url.searchParams.get("before") || undefined, q: url.searchParams.get("q") || undefined });
      return NextResponse.json({ ok: true, jobs: out.jobs.map((job) => view(job, true)), more: out.more });
    }
    // 單一件的詳細（填集運單的每個包裹明細）
    const id = url.searchParams.get("id") ?? "";
    if (id) {
      const job = ID.test(id) ? await getJob(id) : null;
      return job ? NextResponse.json({ ok: true, job: view(job, true) }) : fail("找不到這件工作。", 404);
    }
    // 現況：順便把被砍掉的段落接起來、讓排隊的開始
    const origin = new URL(request.url).origin;
    after(() => resumeStale(origin));
    const active = await activeJobs();
    const done = (await Promise.all((["strawberry", "glasses", "matcha"] as Station[]).map((name) => recentDone(name, 2)))).flat();
    return NextResponse.json({ ok: true, active: active.map((job) => view(job)), recent: done.map((job) => view(job)) });
  } catch {
    return fail("工作紀錄暫時讀不到。請確認這個環境的資料庫已套用 office_jobs migration（202612210001）。", 502);
  }
}

export async function POST(request: NextRequest) {
  const blocked = await officeGuard(request);
  if (blocked) return blocked;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const action = typeof body?.action === "string" ? body.action : "";
  const origin = new URL(request.url).origin;
  try {
    // 自我檢查用：內部呼叫打得到自己就回 ok
    if (action === "ping") {
      if (!isInternalRequest(request)) return fail("不支援的操作。", 403);
      return NextResponse.json({ ok: true });
    }

    // 內部呼叫：做一段。馬上回 202，實際的工作放在 after()
    if (action === "run") {
      if (!isInternalRequest(request)) return fail("不支援的操作。", 403);
      const id = clean(body?.id, 40);
      if (!ID.test(id)) return fail("找不到這件工作。");
      after(() => runSegment(id, origin));
      return NextResponse.json({ ok: true }, { status: 202 });
    }

    if (action === "create") {
      const kind = clean(body?.kind, 12) as JobKind;
      const front = body?.front === true;
      if (kind === "collect" || kind === "publish") {
        const batchId = clean(body?.batchId, 40);
        if (!ID.test(batchId)) return fail("找不到這張批次單。");
        const batch = await getBatch(batchId);
        const dup = await existingJobFor(kind, batchId);
        if (dup) {
          // 停下來等「繼續」的同一張批次單：再按一次開始＝繼續
          if (dup.status === "stopped") {
            const resumed = await patchJob(dup.id, { status: "running", stop_requested: false, lock_until: null, result: { ...dup.result, held: undefined } });
            await kick(dup.id, origin);
            return NextResponse.json({ ok: true, job: view(resumed ?? dup) });
          }
          return NextResponse.json({ ok: true, job: view(dup) });
        }
        if (kind === "collect") {
          const pending = batch.sources.filter((source) => source.status === "pending").length;
          if (!pending && batch.status !== "collecting") return fail("這張批次單沒有要抓的網址了。");
          const job = await createJob({
            kind, batchId, front, title: `採集 批次 #${batch.batchNo}（${batch.sources.length} 個網址）`, total: batch.sources.length,
            searchText: [`批次 #${batch.batchNo}`, `#${batch.batchNo}`, ...batch.sourceUrls].join(" "),
          });
          await promote("strawberry", origin);
          return NextResponse.json({ ok: true, job: view((await getJob(job.id)) ?? job) });
        }
        const items = batch.publish?.items ?? [];
        const ids = items.filter((item) => !batch.publish?.results[item.productId]?.ok).map((item) => item.productId);
        if (!ids.length) return fail("這張批次單沒有要上架的商品。");
        const job = await createJob({
          kind, batchId, front, title: `上架 批次 #${batch.batchNo}（${items.length} 件）`, total: ids.length,
          payload: { ids, alreadyDone: items.length - ids.length }, searchText: `批次 #${batch.batchNo} #${batch.batchNo}`,
        });
        await promote("glasses", origin);
        return NextResponse.json({ ok: true, job: view((await getJob(job.id)) ?? job) });
      }
      if (kind === "fill") {
        const parcels = (Array.isArray(body?.parcels) ? body.parcels : []).slice(0, 60).map((raw) => {
          const parcel = (raw ?? {}) as Record<string, unknown>;
          const items = (Array.isArray(parcel.items) ? parcel.items : []).slice(0, 40).map((entry) => {
            const item = (entry ?? {}) as Record<string, unknown>;
            return { name: clean(item.name, 200), url: clean(item.url, 500), price: clean(item.price, 20), qty: clean(item.qty, 10) };
          });
          return { id: clean(parcel.id, 60), tracking: clean(parcel.tracking, 40), company: clean(parcel.company, 60), note: clean(parcel.note, 200), items };
        }).filter((parcel) => parcel.id && parcel.items.length);
        if (!parcels.length) return fail("沒有要填的包裹。");
        const title = clean(body?.title, 160) || `填集運單（${parcels.length} 個包裹）`;
        const orderNos = (Array.isArray(body?.orderNos) ? body.orderNos : []).map((value) => clean(value, 40)).filter(Boolean).slice(0, 10);
        const job = await createJob({
          kind, front, title, total: parcels.length, payload: { parcels, tryOnly: body?.tryOnly !== false, orderNos },
          searchText: [...orderNos, ...parcels.map((parcel) => parcel.tracking)].join(" "),
        });
        await promote("matcha", origin);
        return NextResponse.json({ ok: true, job: view((await getJob(job.id)) ?? job) });
      }
      return fail("不支援的工作。");
    }

    const id = clean(body?.id, 40);
    const job = ID.test(id) ? await getJob(id) : null;
    if (!job) return fail("找不到這件工作。", 404);

    // 停止：排隊中的直接取消；進行中的做完手上那一件就停；等驗證碼的直接停
    if (action === "stop") {
      if (job.status === "queued") {
        await patchJob(id, { status: "stopped", finished_at: new Date().toISOString(), result: { ...job.result, held: false, message: "已取消（還沒開始）。" } });
      } else if (job.status === "waiting") {
        await patchJob(id, { status: "stopped", result: { ...job.result, held: true } });
      } else if (job.status === "running" && (!job.lock_until || new Date(job.lock_until).getTime() < Date.now() || stuckReason(job))) {
        // 沒有任何一段在跑（沒有鎖、鎖已過期、或卡住了）：直接停
        await patchJob(id, { status: "stopped", stop_requested: false, lock_until: null, result: { ...job.result, held: body?.hold !== false } });
      } else if (job.status === "running") {
        // hold=false（「停掉舊的，先做新的」）：停下來後不擋住排隊的工作
        await patchJob(id, { stop_requested: true, result: { ...job.result, noHold: body?.hold === false } });
      }
      return NextResponse.json({ ok: true, job: view((await getJob(id)) ?? job) });
    }

    // 重試：卡住的或失敗的，從斷掉的地方接著做
    if (action === "retry") {
      if (job.status !== "running" && job.status !== "failed") return fail("這件工作不需要重試。");
      const updated = await patchJob(id, { status: "running", stop_requested: false, lock_until: null, error: "", finished_at: null, result: { ...job.result, held: undefined } });
      await kick(id, origin);
      return NextResponse.json({ ok: true, job: updated ? view(updated) : view(job) });
    }

    // 繼續：停住的（使用者按停止）或等驗證碼的（登入後）接著做
    if (action === "resume") {
      if (job.status !== "stopped" && job.status !== "waiting") return NextResponse.json({ ok: true, job: view(job) });
      const updated = await patchJob(id, { status: "running", stop_requested: false, lock_until: null, result: { ...job.result, held: undefined } });
      await kick(id, origin);
      return NextResponse.json({ ok: true, job: updated ? view(updated) : view(job) });
    }

    // 不做了：停住的工作丟掉剩下的（排隊的接著做）
    if (action === "drop") {
      if (job.status !== "stopped" && job.status !== "waiting") return NextResponse.json({ ok: true, job: view(job) });
      const updated = await patchJob(id, {
        status: job.status === "waiting" ? "done" : "stopped", finished_at: new Date().toISOString(), lock_until: null,
        result: { ...job.result, held: false, message: clean(body?.message, 300) || "剩下的不做了。" },
      });
      await promote(job.station, origin);
      return NextResponse.json({ ok: true, job: updated ? view(updated) : view(job) });
    }
    return fail("不支援的操作。");
  } catch (error) {
    console.error("office jobs failed", error instanceof Error ? error.message : "unknown");
    return fail("工作操作失敗，請稍後再試。", 502);
  }
}
