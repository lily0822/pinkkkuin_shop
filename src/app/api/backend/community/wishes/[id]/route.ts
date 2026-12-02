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

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_community_wishes_update", 60);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  const { id } = await params;
  let body: { status?: unknown; hidden?: unknown; adminNote?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "請提供正確的資料。" }, { status: 400 });
  }

  const patch: Record<string, unknown> = {};
  if (body.status === "new" || body.status === "done") patch.status = body.status;
  if (typeof body.hidden === "boolean") patch.hidden = body.hidden;
  if (typeof body.adminNote === "string") patch.admin_note = body.adminNote.trim().slice(0, 500) || null;

  if (!Object.keys(patch).length) {
    return NextResponse.json({ ok: false, error: "沒有要更新的欄位。" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { error } = await supabase.from("community_wishes").update(patch).eq("id", id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "更新失敗，請稍後再試。" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await guardBackendRequest(request);
  if (guard) return guard;

  const rate = await backendRateLimit(request, "backend_community_wishes_delete", 30);
  if (!rate.ok) {
    return NextResponse.json({ ok: false, error: "操作太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  const { id } = await params;

  try {
    const supabase = createSupabaseServiceClient();
    const { data: wish, error: fetchError } = await supabase
      .from("community_wishes")
      .select("id, image_public_id")
      .eq("id", id)
      .maybeSingle();
    if (fetchError) throw fetchError;
    if (!wish) return NextResponse.json({ ok: false, error: "找不到這個願望。" }, { status: 404 });

    const { error: deleteError } = await supabase.from("community_wishes").delete().eq("id", id);
    if (deleteError) throw deleteError;

    const imagePublicId = (wish as { image_public_id: string | null }).image_public_id;
    if (imagePublicId) {
      try {
        configureCloudinary();
        await cloudinary.uploader.destroy(imagePublicId, { resource_type: "image" });
      } catch {
        // 同客人端刪除邏輯：圖片刪除失敗不影響願望本身已經刪除的結果。
      }
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "刪除失敗，請稍後再試。" }, { status: 500 });
  }
}
