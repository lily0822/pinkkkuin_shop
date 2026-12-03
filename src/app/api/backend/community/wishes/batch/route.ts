import { v2 as cloudinary } from "cloudinary";
import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import {
  backendAuthJsonError,
  getBackendRuntime,
  isBackendSessionValid,
  isSameOriginMutation,
  shouldRequireBackendAuth,
} from "@/lib/backend-auth";
import { backendRateLimit } from "@/lib/backend-security";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BATCH_SIZE = 100;

async function guardBackendRequest(request: NextRequest) {
  if (getBackendRuntime() === "unknown") {
    return new NextResponse("Not found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  if (!shouldRequireBackendAuth()) return null;
  if (!(await isBackendSessionValid(request))) return backendAuthJsonError();
  if (!isSameOriginMutation(request)) return backendAuthJsonError("請從後台頁面操作。", 403);
  return null;
}

function requiredEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not configured.`);
  return value;
}

function configureCloudinary() {
  cloudinary.config({
    cloud_name: requiredEnv("CLOUDINARY_CLOUD_NAME"),
    api_key: requiredEnv("CLOUDINARY_API_KEY"),
    api_secret: requiredEnv("CLOUDINARY_API_SECRET"),
    secure: true,
  });
}

type WishImageRow = { id: string; image_public_id: string | null };

// 批次刪除——後台「全選＋刪除已選」用。跟單筆刪除（[id]/route.ts）走
// 同一套清理邏輯（community_wish_likes 靠 on delete cascade 自動清掉，
// Cloudinary 圖片盡力刪、失敗不影響願望本身已刪除的結果），不是另外
// 繞出一套簡化版。先查出這批 id 裡實際存在的那些，一次 DELETE 全部
// 刪掉（同一個 SQL 陳述式，不是迴圈一筆一筆刪，不會有「刪到一半中斷」
// 的中間狀態），再逐筆清 Cloudinary 圖片。result 裡沒找到的 id（可能
// 已經被刪過或打錯 id）回 ok:false，前端據此知道哪些要維持勾選狀態。
export async function DELETE(request: NextRequest) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_community_wishes_batch_delete", 20);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  let body: { ids?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的願望 id 清單。" }, { status: 400 });
  }

  const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map((id) => String(id).trim()).filter(Boolean))] : [];
  if (!ids.length) {
    return NextResponse.json({ ok: false, error: "請至少提供一筆願望 id。" }, { status: 400 });
  }
  if (ids.length > MAX_BATCH_SIZE) {
    return NextResponse.json({ ok: false, error: `單次最多只能刪除 ${MAX_BATCH_SIZE} 筆，請分批刪除。` }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { data: rows, error: fetchError } = await supabase
      .from("community_wishes")
      .select("id, image_public_id")
      .in("id", ids);
    if (fetchError) throw fetchError;

    const foundRows = (rows as WishImageRow[] | null) || [];
    const foundIds = new Set(foundRows.map((row) => row.id));

    if (foundIds.size) {
      const { error: deleteError } = await supabase.from("community_wishes").delete().in("id", [...foundIds]);
      if (deleteError) throw deleteError;

      const imagePublicIds = foundRows.map((row) => row.image_public_id).filter((value): value is string => Boolean(value));
      if (imagePublicIds.length) {
        configureCloudinary();
        await Promise.all(
          imagePublicIds.map((publicId) =>
            cloudinary.uploader.destroy(publicId, { resource_type: "image" }).catch(() => {
              // 同單筆刪除邏輯：圖片刪除失敗不影響願望本身已經刪除的結果。
            }),
          ),
        );
      }
    }

    const results = ids.map((id) => ({
      id,
      ok: foundIds.has(id),
      error: foundIds.has(id) ? undefined : "找不到這筆願望（可能已經被刪除過）。",
    }));

    return NextResponse.json({ ok: true, results });
  } catch {
    return NextResponse.json({ ok: false, error: "批次刪除失敗，請稍後再試。" }, { status: 500 });
  }
}
