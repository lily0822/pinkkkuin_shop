import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";
import { isPreorderClosedBeyondVisibleWindow, isPreorderDeadlinePassed } from "@/lib/preorder-deadline";
import {
  computeRegisteredQuantities,
  computeSeriesEffectiveDeadlines,
  fetchActivePreorderProductsBySeriesIds,
  fetchAllPreorderSeriesRows,
  mapProductForCustomer,
  mapSeriesForCustomer,
} from "@/lib/live-preorder-catalog";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// B 項：視窗最下面「已截止（N）」展開區，點開才呼叫這支，一次回傳
// PAGE_SIZE 個已截止系列（依截止時間新到舊排序），附上這些系列底下
// status='active' 的商品（唯讀顯示用）。截止超過
// PREORDER_CLOSED_VISIBLE_DAYS 天的系列不在這支 API 的範圍內——不是
// 「分頁分到後面」，是完全不回傳（資料庫/後台仍然保留）。
const PAGE_SIZE = 6;

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") || "";
  const payload = verifyLivestreamMagicLink(token, "preorder-window");
  if (!payload) {
    return NextResponse.json({ ok: false, error: "連結已過期，請回到 LINE 重新輸入「我要預購」。" }, { status: 401 });
  }
  const viewerId = payload.lineUserId;

  const page = Math.max(1, Math.floor(Number(url.searchParams.get("page")) || 1));

  const rate = await checkRateLimit("live_preorder_window_closed", clientIpKey(request), 120, 300);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "請求太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  try {
    const supabase = createSupabaseServiceClient();

    const seriesRows = await fetchAllPreorderSeriesRows(supabase);
    const effectiveDeadlineById = await computeSeriesEffectiveDeadlines(supabase, seriesRows);

    const closedRows = seriesRows
      .map((row) => ({ row, deadline: effectiveDeadlineById.get(row.id) || null }))
      .filter(({ deadline }) => deadline && isPreorderDeadlinePassed(deadline) && !isPreorderClosedBeyondVisibleWindow(deadline))
      // 新到舊：截止時間字串都是帶時區的 ISO 格式，可以直接字串比大小。
      .sort((a, b) => (b.deadline as string).localeCompare(a.deadline as string));

    const start = (page - 1) * PAGE_SIZE;
    const pageRows = closedRows.slice(start, start + PAGE_SIZE);
    const hasMore = start + PAGE_SIZE < closedRows.length;

    const pageSeriesIds = pageRows.map(({ row }) => row.id);
    const [productRows, memberLinkResult] = await Promise.all([
      fetchActivePreorderProductsBySeriesIds(supabase, pageSeriesIds),
      supabase.from("member_line_accounts").select("user_id").eq("line_user_id", viewerId).maybeSingle(),
    ]);
    const memberLink = memberLinkResult.data;

    const productsBySeriesId = new Map<string, typeof productRows>();
    productRows.forEach((product) => {
      if (!product.series_id) return;
      const list = productsBySeriesId.get(product.series_id) || [];
      list.push(product);
      productsBySeriesId.set(product.series_id, list);
    });

    const series = pageRows.map(({ row, deadline }) => {
      const seriesProducts = productsBySeriesId.get(row.id) || [];
      const fallbackCoverImageUrl = seriesProducts.find((p) => p.image_url)?.image_url || "";
      return mapSeriesForCustomer(row, deadline, seriesProducts.length, fallbackCoverImageUrl);
    });

    const limitedProductIds = productRows.filter((p) => p.preorder_limit_quantity != null).map((p) => p.id);
    const registeredByProductId = await computeRegisteredQuantities(supabase, memberLink?.user_id, limitedProductIds);

    const products = productRows
      .filter((product) => product.series_id)
      .map((product) =>
        mapProductForCustomer(
          product,
          effectiveDeadlineById.get(product.series_id as string) || null,
          registeredByProductId.get(product.id) || 0,
        ),
      );

    return NextResponse.json({ ok: true, series, products, hasMore });
  } catch {
    return NextResponse.json({ ok: false, error: "讀取失敗，請稍後再試。" }, { status: 500 });
  }
}
