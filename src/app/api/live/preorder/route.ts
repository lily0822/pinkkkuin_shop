import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { createLivestreamMagicLink, verifyLivestreamMagicLink } from "@/lib/line/livestream-magic-link";
import { buildLiveLiffUrl } from "@/lib/line/liff-url";
import { getLineUserBindingLabel } from "@/lib/line/live-bindings";
import { checkRateLimit, clientIpKey } from "@/lib/auth/rate-limit";
import { formatJapanShipDisplay, formatPreorderDeadlineDisplay, isPreorderDeadlinePassed } from "@/lib/preorder-deadline";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type SeriesRow = {
  id: string;
  name: string | null;
  cover_image_url: string | null;
  sort_order: number | null;
  deadline?: string | null;
  japan_ship_year?: number | null;
  japan_ship_month?: number | null;
  japan_ship_period?: string | null;
};

// ⚠️ 絕對不要把 discount_rate（原 discount_percent，202612050001 改名/
// 改語意為「折數」）加進這個 select——那是後台專用欄位，
// 客人端 API 完全不能帶出去（見使用者這輪「折扣只有後台看得到」的
// 硬性要求）。新增這個 select 時如果要補欄位，務必比對
// src/lib/backend/product-series-sync.ts 的 BackendSeries 型別，拿掉
// discountRate 對應的那一欄再抄。preorder_type（近期/長期）是後台自己
// 分類用的欄位，客人端不分近期/長期（A 項決策），這裡故意不選這一欄，
// 回應裡也不會有這個欄位。
const SERIES_SELECT_WITH_NEW_FIELDS = "id,name,cover_image_url,sort_order,deadline,japan_ship_year,japan_ship_month,japan_ship_period";
const SERIES_SELECT_LEGACY = "id,name,cover_image_url,sort_order";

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

    let seriesRows: SeriesRow[] = [];
    {
      const withNewFields = await supabase
        .from("product_series")
        .select(SERIES_SELECT_WITH_NEW_FIELDS)
        .order("sort_order", { ascending: true });
      if (!withNewFields.error) {
        seriesRows = (withNewFields.data || []) as SeriesRow[];
      } else {
        const legacy = await supabase.from("product_series").select(SERIES_SELECT_LEGACY).order("sort_order", { ascending: true });
        seriesRows = (legacy.data || []) as SeriesRow[];
      }
    }

    const [{ data: productRows }, { data: memberLink }] = await Promise.all([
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

    // 單一來源：系列的截止時間以 product_series.deadline 為準（這輪
    // 「預購系列管理」新增的系列層級欄位）；舊系列這個欄位還是 null時
    // （或 migration 還沒套用，select 退回沒有這個欄位的版本），沿用
    // 原本「該系列商品裡最早的截止時間」這個推算，不要讓舊系列突然
    // 變成「截止時間未定」——跟 storefront-preorder.ts 的既有邏輯一致。
    const seriesEffectiveDeadlineById = new Map<string, string | null>();
    const series = (seriesRows || [])
      .map((row) => {
        const seriesProducts = productsBySeriesId.get(row.id) || [];
        const deadlines = seriesProducts.map((p) => p.deadline).filter((d): d is string => Boolean(d));
        const earliestProductDeadline = deadlines.length ? deadlines.sort()[0] : null;
        const effectiveDeadline = row.deadline || earliestProductDeadline;
        seriesEffectiveDeadlineById.set(row.id, effectiveDeadline);
        // 系列沒設主圖時的備援：改用這個系列第一個「有圖」的商品圖——
        // seriesProducts 的順序跟商品牌面顯示順序一致（都來自同一份
        // products 查詢，created_at 新到舊），不是另外重排。兩個都沒有
        // 才是真的空白（前端會顯示淡色預設小圖示，不是壞掉的空色塊）。
        const fallbackCoverImageUrl = seriesProducts.find((p) => p.image_url)?.image_url || "";
        return {
          id: row.id as string,
          name: (row.name as string) || "",
          coverImageUrl: (row.cover_image_url as string) || fallbackCoverImageUrl,
          deadline: effectiveDeadline,
          deadlineDisplay: effectiveDeadline ? formatPreorderDeadlineDisplay(effectiveDeadline) : "",
          closed: effectiveDeadline ? isPreorderDeadlinePassed(effectiveDeadline) : false,
          productCount: seriesProducts.length,
          japanShipDisplay: formatJapanShipDisplay(row.japan_ship_year, row.japan_ship_month, row.japan_ship_period),
        };
      })
      // A 項：未截止的在前，已截止的排後面——Array.prototype.sort 是穩定
      //排序，只比 closed 這一個欄位就能在「組內維持原本 sort_order 順序」
      // 的前提下把已截止的往後挪，不用另外再比 sort_order。
      .sort((a, b) => Number(a.closed) - Number(b.closed));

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
          // preorder_quota 是 null 代表「不限名額」（後台批量新增預購
          // 商品的既有設計），不能用 Number(x || 0) 轉成 0——那會讓不限
          // 名額的商品看起來「0 件」被當成額滿。null 直接原樣傳給前端，
          // 前端 stockLeftFor() 會把 null 當成無上限處理。
          quota: hasVariants ? null : product.preorder_quota == null ? null : Number(product.preorder_quota),
          limitQuantity: product.preorder_limit_quantity != null ? Number(product.preorder_limit_quantity) : null,
          myRegisteredQuantity: registeredByProductId.get(product.id) || 0,
          // 商品是否已截止以所屬系列為準（單一來源），不是看商品自己的
          // deadline 欄位——那欄位這輪開始只是系列值的鏡像，不是獨立
          // 判斷依據，直接讀系列的值比對兩者是否同步更不會出錯。
          deadline: (product.series_id && seriesEffectiveDeadlineById.get(product.series_id)) || product.deadline,
          closed: isPreorderDeadlinePassed((product.series_id && seriesEffectiveDeadlineById.get(product.series_id)) || product.deadline),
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
