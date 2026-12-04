import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { createLivestreamMagicLink, verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { buildLiveLiffUrl } from "@/lib/line/liff-url";
import { getLineUserBindingLabel } from "@/lib/line/live-bindings";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";
import { formatPreorderDeadlineDisplay, isPreorderDeadlinePassed } from "@/lib/preorder-deadline";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type ProductRow = {
  id: string;
  legacy_id: string | null;
  name: string | null;
  image_url: string | null;
  base_price: number | null;
  preorder_quota: number | null;
  preorder_limit_quantity: number | null;
  deadline: string | null;
  series_id: string | null;
  product_variants: { id: string; spec: string | null; price: number | null; stock_quantity: number | null; status: string | null }[] | null;
};

// 預購視窗的開窗資料：綁定狀態／我的訂單數量徽章／系列＋商品目錄一次
//給齊（跟連線下單視窗不同——那邊「場次」是即時變動的，這裡的系列/
// 商品目錄相對靜態，一次查完比較合理，我的訂單/匯款分頁各自有自己的
// API，跟下單視窗同一套分頁各自延遲載入的做法）。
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
    return NextResponse.json({ ok: false, error: "連結已過期，請回到 LINE 重新輸入「我要預購」。" }, { status: 401 });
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

    const [{ data: seriesRows }, { data: productRows }, { data: memberLink }] = await Promise.all([
      supabase.from("product_series").select("id,name,cover_image_url,sort_order").order("sort_order", { ascending: true }),
      supabase
        .from("products")
        .select(
          "id,legacy_id,name,image_url,base_price,preorder_quota,preorder_limit_quantity,deadline,series_id,product_variants(id,spec,price,stock_quantity,status)",
        )
        .eq("product_type", "preorder")
        .eq("status", "active")
        .order("created_at", { ascending: false }),
      supabase.from("member_line_accounts").select("user_id").eq("line_user_id", viewerId).maybeSingle(),
    ]);

    const products = (productRows || []) as ProductRow[];
    const productsBySeriesId = new Map<string, ProductRow[]>();
    products.forEach((product) => {
      if (!product.series_id) return;
      const list = productsBySeriesId.get(product.series_id) || [];
      list.push(product);
      productsBySeriesId.set(product.series_id, list);
    });

    const series = (seriesRows || []).map((row) => {
      const seriesProducts = productsBySeriesId.get(row.id) || [];
      const deadlines = seriesProducts.map((p) => p.deadline).filter((d): d is string => Boolean(d));
      const earliestDeadline = deadlines.length ? deadlines.sort()[0] : null;
      // 系列沒設主圖時的備援：改用這個系列第一個「有圖」的商品圖——
      // seriesProducts 的順序跟商品牌面顯示順序一致（都來自同一份
      // products 查詢，created_at 新到舊），不是另外重排。兩個都沒有
      // 才是真的空白（前端會顯示淡色預設小圖示，不是壞掉的空色塊）。
      const fallbackCoverImageUrl = seriesProducts.find((p) => p.image_url)?.image_url || "";
      return {
        id: row.id as string,
        name: (row.name as string) || "",
        coverImageUrl: (row.cover_image_url as string) || fallbackCoverImageUrl,
        deadline: earliestDeadline,
        deadlineDisplay: earliestDeadline ? formatPreorderDeadlineDisplay(earliestDeadline) : "",
        closed: earliestDeadline ? isPreorderDeadlinePassed(earliestDeadline) : false,
        productCount: seriesProducts.length,
      };
    });

    // 限購商品要知道「這個客人目前已經累計登記多少」才能正確顯示
    // 「限購N已滿」——只查有設限購、而且這個客人已經有會員對照關係的
    // 商品，不是整批撈。
    const limitedProductIds = products.filter((p) => p.preorder_limit_quantity != null).map((p) => p.id);
    const registeredByProductId = new Map<string, number>();
    if (memberLink?.user_id && limitedProductIds.length) {
      const { data: registeredRows } = await supabase
        .from("order_items")
        .select("product_id,quantity,orders!inner(user_id,order_type,status),preorder_item_fulfillments(status)")
        .in("product_id", limitedProductIds)
        .eq("orders.user_id", memberLink.user_id)
        .eq("orders.order_type", "preorder")
        .neq("orders.status", "cancelled");
      type RegisteredRow = {
        product_id: string | null;
        quantity: number;
        preorder_item_fulfillments: { status: string } | { status: string }[] | null;
      };
      ((registeredRows as unknown as RegisteredRow[] | null) || []).forEach((row) => {
        if (!row.product_id) return;
        const fulfillment = Array.isArray(row.preorder_item_fulfillments) ? row.preorder_item_fulfillments[0] : row.preorder_item_fulfillments;
        if ((fulfillment?.status || "pending") === "cancelled") return;
        registeredByProductId.set(row.product_id, (registeredByProductId.get(row.product_id) || 0) + Number(row.quantity || 0));
      });
    }

    const productList = products
      .filter((product) => product.series_id)
      .map((product) => {
        const variants = (product.product_variants || []).filter((v) => v.status === "active");
        const hasVariants = variants.length > 0;
        return {
          id: product.id,
          seriesId: product.series_id as string,
          name: product.name || "",
          imageUrl: product.image_url || "",
          price: hasVariants ? null : Number(product.base_price || 0),
          priceRange: hasVariants
            ? (() => {
                const prices = variants.map((v) => Number(v.price || 0));
                const min = Math.min(...prices);
                const max = Math.max(...prices);
                return min === max ? String(min) : `${min}~${max}`;
              })()
            : null,
          quota: hasVariants ? null : Number(product.preorder_quota || 0),
          limitQuantity: product.preorder_limit_quantity != null ? Number(product.preorder_limit_quantity) : null,
          myRegisteredQuantity: registeredByProductId.get(product.id) || 0,
          deadline: product.deadline,
          closed: isPreorderDeadlinePassed(product.deadline),
          variants: variants.map((v) => ({
            id: v.id,
            spec: v.spec || "預設款",
            price: Number(v.price || 0),
            stock: Number(v.stock_quantity || 0),
          })),
        };
      });

    // 徽章數字是「項目」數量（跟我的訂單分頁的清單一一對應，一列一個
    // order_item），不是「訂單」數量——送出一次預購可能包含好幾個商品，
    // 客人直覺上看到的是逐項清單，徽章跟清單對不起來會讓人以為少算了。
    let myItemCount = 0;
    if (memberLink?.user_id) {
      const { count } = await supabase
        .from("order_items")
        .select("id, orders!inner(user_id,order_type)", { count: "exact", head: true })
        .eq("orders.order_type", "preorder")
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
    });
  } catch {
    return NextResponse.json({ ok: false, error: "視窗讀取失敗，請稍後再試。" }, { status: 500 });
  }
}
