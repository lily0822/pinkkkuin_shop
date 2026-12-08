import { NextRequest, NextResponse } from "next/server";
import { PREORDER_EXPIRED_MESSAGE } from "@/lib/line/preorder-expired-message";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { createLivestreamMagicLink, verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { buildLiveLiffUrl } from "@/lib/line/liff-url";
import { getLineUserBindingLabel } from "@/lib/line/live-bindings";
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

// 預購視窗的開窗資料：綁定狀態／我的訂單數量徽章／未截止系列＋商品目錄
// 一次給齊（跟連線下單視窗不同——那邊「場次」是即時變動的，這裡的系列/
// 商品目錄相對靜態，一次查完比較合理，我的訂單/匯款分頁各自有自己的
// API，跟下單視窗同一套分頁各自延遲載入的做法）。
//
// B 項：這裡只回傳「未截止」的系列跟它們底下 status='active' 的商品——
// 已截止的系列另外開 GET /api/live/preorder/closed 分頁載入（截止超過
// PREORDER_CLOSED_VISIBLE_DAYS 天的系列，客人端完全看不到，見該路由的
// 說明）。closedCount 是「截止但還沒超過可見天數」的系列數量，給視窗
// 最下面「已截止（N）」展開區的標題用，不含超過天數的那些。
//
// 這裡刻意不呼叫 findOrCreateMemberForLineUser()——只是打開視窗看一看
// 不應該就建立會員帳號，只有真的送出預購/匯款才需要（見 submit 路由），
// 跟舊的「官方LINE預購流程」一樣只在真正互動時才建帳號。myItemCount
// 查不到對應會員時直接是 0，不是錯誤。
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") || "";
  const payload = verifyLivestreamMagicLink(token, "preorder-window");
  if (!payload) {
    return NextResponse.json({ ok: false, error: PREORDER_EXPIRED_MESSAGE }, { status: 401 });
  }
  const viewerId = payload.lineUserId;

  const rate = await checkRateLimit("live_preorder_window_bootstrap", clientIpKey(request), 120, 300);
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "請求太頻繁，請稍後再試。" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }

  try {
    const supabase = createSupabaseServiceClient();

    const myBinding = await getLineUserBindingLabel(viewerId);
    const bindToken = createLivestreamMagicLink(viewerId, "bind");
    const bindUrl = buildLiveLiffUrl("bind", bindToken, { next: "preorder-window", preorderToken: token });

    const seriesRows = await fetchAllPreorderSeriesRows(supabase);
    const effectiveDeadlineById = await computeSeriesEffectiveDeadlines(supabase, seriesRows);

    // 分類：未截止的留在這個開窗 API 用；已截止但還沒超過可見天數的只算
    // 數量（closedCount）；超過可見天數的兩邊都不算、不回傳。
    const openSeriesRows = seriesRows.filter((row) => {
      const deadline = effectiveDeadlineById.get(row.id) || null;
      return !(deadline && isPreorderDeadlinePassed(deadline));
    });
    let closedCount = 0;
    seriesRows.forEach((row) => {
      const deadline = effectiveDeadlineById.get(row.id) || null;
      if (deadline && isPreorderDeadlinePassed(deadline) && !isPreorderClosedBeyondVisibleWindow(deadline)) {
        closedCount += 1;
      }
    });

    const openSeriesIds = openSeriesRows.map((row) => row.id);
    const [productRows, memberLinkResult] = await Promise.all([
      fetchActivePreorderProductsBySeriesIds(supabase, openSeriesIds),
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

    const series = openSeriesRows.map((row) => {
      const seriesProducts = productsBySeriesId.get(row.id) || [];
      const fallbackCoverImageUrl = seriesProducts.find((p) => p.image_url)?.image_url || "";
      return mapSeriesForCustomer(row, effectiveDeadlineById.get(row.id) || null, seriesProducts.length, fallbackCoverImageUrl);
    });

    const limitedProductIds = productRows.filter((p) => p.preorder_limit_quantity != null).map((p) => p.id);
    const registeredByProductId = await computeRegisteredQuantities(supabase, memberLink?.user_id, limitedProductIds);

    const productList = productRows
      .filter((product) => product.series_id)
      .map((product) =>
        mapProductForCustomer(
          product,
          effectiveDeadlineById.get(product.series_id as string) || null,
          registeredByProductId.get(product.id) || 0,
        ),
      );

    // 徽章數字是「項目」數量（跟我的訂單分頁的清單一一對應，一列一個
    // order_item），不是「訂單」數量——送出一次預購可能包含好幾個商品，
    // 客人直覺上看到的是逐項清單，徽章跟清單對不起來會讓人以為少算了。
    let myItemCount = 0;
    if (memberLink?.user_id) {
      const { count } = await supabase
        .from("order_items")
        .select("id, orders!inner(user_id,order_type)", { count: "exact", head: true })
        .eq("orders.order_type", "preorder")
        .is("orders.preorder_deleted_at", null)
        .eq("orders.user_id", memberLink.user_id);
      myItemCount = count || 0;
    }

    return NextResponse.json({
      ok: true,
      myBindingName: myBinding?.value?.trim() || null,
      bindUrl,
      series,
      products: productList,
      myItemCount,
      closedCount,
    });
  } catch {
    return NextResponse.json({ ok: false, error: "視窗讀取失敗，請稍後再試。" }, { status: 500 });
  }
}
