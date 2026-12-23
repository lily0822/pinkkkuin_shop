"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Tab = "preorder" | "mine" | "pay";

type SeriesItem = {
  id: string;
  name: string;
  coverImageUrl: string;
  deadline: string | null;
  deadlineDisplay: string;
  closed: boolean;
};

type ProductVariant = { id: string; spec: string; price: number; stock: number | null };

type ProductItem = {
  id: string;
  seriesId: string;
  name: string;
  imageUrl: string;
  price: number | null;
  quota: number | null;
  limitQuantity: number | null;
  myRegisteredQuantity: number;
  deadline: string | null;
  closed: boolean;
  variants: ProductVariant[];
};

type PayStatus = "unpaid" | "review" | "paid";

type MineItem = {
  id: string;
  status: string;
  statusLabel: string;
  statusTone: string;
  payStatus: PayStatus | null;
  productName: string;
  variantSpec: string | null;
  seriesName: string;
  imageUrl: string;
  quantity: number;
  unitPrice: number;
  cancellable: boolean;
};

// 匯款分頁改成以系列為單位（第13輪後的新一輪改版）：客人勾的是一整個
// 系列，不是單一商品——同一個客人在同一個系列底下的商品（可能跨好幾張
// 訂單）合併成一張系列卡；沒有系列的商品歸到一張「未分類系列」卡。
type PaySeriesState = "wait" | "unpaid" | "review" | "paid";

type PaySeriesItem = {
  id: string;
  orderNo: string;
  name: string;
  spec: string | null;
  imageUrl: string;
  unitPrice: number;
  quantity: number;
  status: string;
  dim: boolean;
};

type PaySeries = {
  id: string;
  name: string;
  items: PaySeriesItem[];
  pendingCount: number;
  subtotal: number;
  deduction: number;
  payable: number;
  state: PaySeriesState;
};

// 我的訂單／匯款這兩個分頁的金額一律顯示成「530$」（數字在前、$ 在
// 後），不要出現 NT/NT$——跟共用的 money() 不一樣，money() 是給預購
// 分頁用的既有格式，這次改版沒有動預購分頁，所以另外切一個格式化
// 函式，不去動 money() 本身影響到預購分頁的既有顯示。
function moneyDollar(n: number): string {
  return `${Math.round(n).toLocaleString("zh-TW")}$`;
}

// 匯款分頁退件要求照模板一律把 $ 放在數字前面（$1,470），跟「我的
// 訂單」分頁既有的「530$」格式不是同一套，所以另外切一個格式化函式，
// 只給匯款分頁用，不去動 moneyDollar() 本身，避免動到「我的訂單」分頁
// 既有的顯示。
function moneyFront(n: number): string {
  return `$${Math.round(n).toLocaleString("zh-TW")}`;
}

const MINE_STATUS_LABELS = ["搶購中", "搶購成功", "搶購失敗", "取消"] as const;
const PAY_FILTER_LABELS: Record<"all" | PayStatus, string> = { all: "全部", unpaid: "尚未匯款", review: "匯款核對中", paid: "已匯款" };
// 照模板 template-a.html 的 cards 設定：尚未匯款紅、核對中橘、已匯款綠。
const PAY_FILTER_COLORS: Record<"all" | PayStatus, string> = { all: "#374151", unpaid: "#c2410c", review: "#a16207", paid: "#15803d" };
const PAY_STATE_LABELS: Record<PaySeriesState, string> = { wait: "還不能匯款", unpaid: "尚未匯款", review: "匯款核對中", paid: "已匯款" };
const UNASSIGNED_SERIES_ID = "__unassigned__";

type Bank = { key: string; label: string; code: string; account: string };

type Selection = { productId: string; variantId: string | null; quantity: number };
const MAX_VARIANT_QUANTITY = 99;

function preorderCards(products: ProductItem[]) {
  return products.flatMap((product) => {
    const variants = product.variants.length ? product.variants : [null];
    return variants.map((variant) => ({
      key: `${product.id}:${variant?.id || ""}`,
      product,
      variant,
      stock: variant ? variant.stock : product.quota,
      unitPrice: variant?.price ?? product.price ?? 0,
    }));
  });
}

function selectedProductQuantity(selections: Record<string, Selection>, productId: string) {
  return Object.values(selections).reduce((total, line) => total + (line.productId === productId ? line.quantity : 0), 0);
}

const STATUS_TONE_STYLE: Record<string, { background: string; borderColor: string; color: string }> = {
  pending: { background: "#eef0f4", borderColor: "#d7dbe3", color: "#6b7280" },
  done: { background: "#e9f8ef", borderColor: "#8fd3ae", color: "#2f6b48" },
  cancelled: { background: "#ffe9e9", borderColor: "#f0a5a5", color: "#b3443f" },
};

function money(n: number): string {
  return `NT$ ${Math.round(n).toLocaleString("zh-TW")}`;
}

// C 項：系列主圖／商品圖目前都是直接載入原圖（可能是手機拍的大檔），
// 手機上一次要畫一整排縮圖時明顯拖慢捲動。如果網址是 Cloudinary 的
// /image/upload/ 路徑，在那段後面插入轉換參數，讓 Cloudinary 直接回傳
// 縮圖大小、自動選格式/品質；不是 Cloudinary 網址（例如舊資料殘留的
// 其他圖床連結）原樣使用，不做任何改動。
function optimizeCloudinaryUrl(url: string, size: number): string {
  if (!url) return url;
  const marker = "/image/upload/";
  const index = url.indexOf(marker);
  if (index === -1 || !url.includes("res.cloudinary.com")) return url;
  const insertAt = index + marker.length;
  return `${url.slice(0, insertAt)}c_fill,w_${size},h_${size},f_auto,q_auto/${url.slice(insertAt)}`;
}

type PhotoPreview = { url: string; name: string };

function PreorderPhoto({ url, name, className, size, onPreview }: PhotoPreview & {
  className: string;
  size: number;
  onPreview: (photo: PhotoPreview) => void;
}) {
  const thumbnail = (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url ? optimizeCloudinaryUrl(url, size) : "/assets/product-default.png"} alt="" loading="lazy" decoding="async"
      width={size} height={size} className="block h-full w-full object-cover" />
  );
  if (!url) return <span className={`block ${className}`}>{thumbnail}</span>;
  return (
    <button type="button" aria-label={`放大查看「${name}」圖片`} onClick={() => onPreview({ url, name })}
      className={`block cursor-zoom-in ${className}`}>
      {thumbnail}
    </button>
  );
}

function PreorderPhotoDialog({ photo, onClose }: { photo: PhotoPreview; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog ref={dialogRef} aria-label={photo.name} onClose={onClose}
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none bg-transparent p-4 backdrop:bg-black/80"
      onClick={(event) => { if (event.currentTarget === event.target) event.currentTarget.close(); }}>
      <button type="button" aria-label="關閉圖片" onClick={() => dialogRef.current?.close()}
        className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white text-lg font-black text-penguin-gray">
        ✕
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.url} alt={photo.name} className="absolute inset-0 m-auto max-h-[85dvh] max-w-[calc(100%_-_2rem)] rounded-xl object-contain" />
    </dialog>
  );
}

// 近期/長期只是後台自己的分類，客人端不分（A 項決策）——預設選中清單
// 裡第一個未截止的系列，都截止了（或沒有系列）就是 null（畫面顯示
// 「目前沒有開放預購的系列」）。
function pickDefaultSeriesId(seriesList: SeriesItem[]): string | null {
  return seriesList.find((s) => !s.closed)?.id || null;
}

function ChipBadge({ label, tone }: { label: string; tone: string }) {
  const style = STATUS_TONE_STYLE[tone] || STATUS_TONE_STYLE.pending;
  return (
    <span
      className="inline-block whitespace-nowrap rounded-full px-0.5 text-[10px] font-bold leading-[14px]"
      style={{ background: style.background, border: `1px solid ${style.borderColor}`, color: style.color }}
    >
      {label}
    </span>
  );
}

const TAB_LABELS: Record<Tab, string> = { preorder: "預購", mine: "我的訂單", pay: "匯款" };

export function LivePreorderView({ token, initialTab }: { token: string; initialTab: Tab }) {
  const [bindingLoaded, setBindingLoaded] = useState(false);
  const [myBindingName, setMyBindingName] = useState<string | null>(null);
  const [bindUrl, setBindUrl] = useState("");
  const [showBindPrompt, setShowBindPrompt] = useState(false);
  const [myItemCount, setMyItemCount] = useState(0);

  const [series, setSeries] = useState<SeriesItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [selectedSeriesId, setSelectedSeriesId] = useState<string | null>(null);
  const [selections, setSelections] = useState<Record<string, Selection>>({});

  // ----- B 項：已截止系列的分級展開區（預設收合、點開才呼叫 API） -----
  const [closedCount, setClosedCount] = useState(0);
  const [closedSectionOpen, setClosedSectionOpen] = useState(false);
  const [closedSeries, setClosedSeries] = useState<SeriesItem[]>([]);
  const [closedProducts, setClosedProducts] = useState<ProductItem[]>([]);
  const [closedLoaded, setClosedLoaded] = useState(false);
  const [closedLoading, setClosedLoading] = useState(false);
  const [closedHasMore, setClosedHasMore] = useState(false);
  const [closedNextPage, setClosedNextPage] = useState(1);
  const [selectedClosedSeriesId, setSelectedClosedSeriesId] = useState<string | null>(null);

  const [tab, setTab] = useState<Tab>(initialTab);
  const [toast, setToast] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  // ----- 我的訂單分頁 -----
  const [mineItems, setMineItems] = useState<MineItem[]>([]);
  const [mineLoading, setMineLoading] = useState(false);
  const [mineError, setMineError] = useState("");
  const mineRequest = useRef(0);
  const [mineFilter, setMineFilter] = useState("");
  const [cancelTarget, setCancelTarget] = useState<MineItem | null>(null);

  // ----- 匯款分頁（以系列為單位）-----
  const [payLoaded, setPayLoaded] = useState(false);
  const [payLoading, setPayLoading] = useState(false);
  const [paySeries, setPaySeries] = useState<PaySeries[]>([]);
  const [deductionAmount, setDeductionAmount] = useState(20);
  const [payFilter, setPayFilter] = useState<"all" | PayStatus>("unpaid");
  // 'select'＝第一步勾系列；'form'＝第二步填匯款資料（獨立畫面，不是
  // 彈窗），回上一步只是切回 'select'，不清空已勾選的系列。
  const [payStep, setPayStep] = useState<"select" | "form">("select");
  const [payLoadError, setPayLoadError] = useState(false);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [selectedBankKey, setSelectedBankKey] = useState("");
  const [bankCopied, setBankCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [checkedSeriesIds, setCheckedSeriesIds] = useState<Set<string>>(new Set());
  // 系列卡預設展開，這裡只記錄「被收合」的那些，比記錄「被展開」的更省事
  // ——新載入的系列不用額外補進一個預設展開清單。
  const [closedSeriesIds, setClosedSeriesIds] = useState<Set<string>>(new Set());
  const [payAmount, setPayAmount] = useState("");
  const [payLast5, setPayLast5] = useState("");
  const [payError, setPayError] = useState("");
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [payDoneMessage, setPayDoneMessage] = useState("");
  const [mismatchConfirm, setMismatchConfirm] = useState<{ filled: number; expected: number } | null>(null);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const [photoPreview, setPhotoPreview] = useState<PhotoPreview | null>(null);
  const dragRef = useRef<{ startX: number; scrollLeft: number; moved: boolean } | null>(null);

  function showToast(text: string) {
    setToast(text);
    window.setTimeout(() => setToast((current) => (current === text ? "" : current)), 2400);
  }

  const loadBootstrap = useCallback(async () => {
    try {
      const response = await fetch(`/api/live/preorder?token=${encodeURIComponent(token)}`, { cache: "no-store" });
      const result = (await response.json().catch(() => null)) as
        | {
            ok?: boolean;
            error?: string;
            myBindingName?: string | null;
            bindUrl?: string;
            myItemCount?: number;
            series?: SeriesItem[];
            products?: ProductItem[];
            closedCount?: number;
          }
        | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "視窗讀取失敗，請稍後再試。");
      setMyBindingName(result.myBindingName ?? null);
      setBindUrl(result.bindUrl || "");
      setMyItemCount(result.myItemCount || 0);
      const seriesList = result.series || [];
      setSeries(seriesList);
      const productList = result.products || [];
      setProducts(productList);
      const availableCards = new Set(preorderCards(productList).map((card) => card.key));
      setSelections((current) => Object.fromEntries(Object.entries(current).filter(([key]) => availableCards.has(key))));
      setClosedCount(result.closedCount || 0);
      // 只在「目前還沒選過系列」時才套用預設值（current || ...）——第一次
      // 載入時 selectedSeriesId 是 null，會選中第一個未截止的系列；之後
      // 客人手動選過系列、或這支函式被重新呼叫（送出/取消後重新整理資料），
      // 都不會覆蓋客人目前的選擇。
      const defaultId = pickDefaultSeriesId(seriesList);
      setSelectedSeriesId((current) => current || defaultId);
      setBindingLoaded(true);
    } catch {
      setBindingLoaded(true);
    }
  }, [token]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  // B 項：已截止系列分頁載入——page 從 1 開始，每次把回來的系列/商品
  // 疊加（append）到既有清單後面，不是取代，這樣「載入更多」才會越疊
  // 越多而不是每次都只顯示最新一頁。
  const loadClosedSeries = useCallback(
    async (page: number) => {
      setClosedLoading(true);
      try {
        const response = await fetch(`/api/live/preorder/closed?token=${encodeURIComponent(token)}&page=${page}`, { cache: "no-store" });
        const result = (await response.json().catch(() => null)) as
          | { ok?: boolean; error?: string; series?: SeriesItem[]; products?: ProductItem[]; hasMore?: boolean }
          | null;
        if (!response.ok || !result?.ok) throw new Error(result?.error || "讀取失敗，請稍後再試。");
        setClosedSeries((prev) => (page === 1 ? result.series || [] : [...prev, ...(result.series || [])]));
        setClosedProducts((prev) => (page === 1 ? result.products || [] : [...prev, ...(result.products || [])]));
        setClosedHasMore(Boolean(result.hasMore));
        setClosedNextPage(page + 1);
        setClosedLoaded(true);
      } catch {
        setClosedLoaded(true);
      } finally {
        setClosedLoading(false);
      }
    },
    [token],
  );

  function toggleClosedSection() {
    const next = !closedSectionOpen;
    setClosedSectionOpen(next);
    if (next && !closedLoaded) loadClosedSeries(1);
  }

  const loadMine = useCallback(async () => {
    const request = ++mineRequest.current;
    setMineLoading(true);
    setMineError("");
    try {
      const response = await fetch(`/api/live/preorder/items?token=${encodeURIComponent(token)}`, { cache: "no-store" });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string; items?: MineItem[] } | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "訂單讀取失敗，請稍後再試。");
      if (request === mineRequest.current) setMineItems(result.items || []);
    } catch (error) {
      if (request === mineRequest.current) setMineError(error instanceof Error ? error.message : "訂單讀取失敗，請稍後再試。");
    } finally {
      if (request === mineRequest.current) setMineLoading(false);
    }
  }, [token]);

  const loadPay = useCallback(async () => {
    // 已經有資料時（payLoaded）是背景重新整理，不要整頁蓋上「載入中」；
    // 只有第一次完全沒資料時才顯示讀取中畫面。
    setPayLoading(true);
    try {
      const response = await fetch(`/api/live/preorder/remittance?token=${encodeURIComponent(token)}`, { cache: "no-store" });
      const result = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string; series?: PaySeries[]; banks?: Bank[]; deductionAmount?: number }
        | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "匯款資料讀取失敗，請稍後再試。");
      const nextSeries = result.series || [];
      setPaySeries(nextSeries);
      setBanks(result.banks || []);
      setDeductionAmount(result.deductionAmount ?? 20);
      // 重新讀完之後，已勾選的系列如果不再是「尚未匯款」就自動取消勾選
      // （核對中/已匯款/還不能匯款/被刪掉都算），還是尚未匯款的保留勾選狀態。
      setCheckedSeriesIds((prev) => {
        const stillUnpaid = new Set(nextSeries.filter((series) => series.state === "unpaid").map((series) => series.id));
        const next = new Set([...prev].filter((id) => stillUnpaid.has(id)));
        return next.size === prev.size ? prev : next;
      });
      setPayLoadError(false);
      setPayLoaded(true);
    } catch {
      setPayLoadError(true);
    } finally {
      setPayLoading(false);
    }
  }, [token]);

  function switchTab(next: Tab) {
    setTab(next);
    if (next === "mine") loadMine();
    if (next === "pay") loadPay();
    // 離開匯款分頁才清掉成功提示——loadPay 本身故意不清，避免剛送出
    // 成功後如果又被呼叫到會把剛設好的提示洗掉。
    if (tab === "pay" && next !== "pay") setPayDoneMessage("");
  }

  useEffect(() => {
    if (tab !== "mine") return;
    function refreshVisibleOrders() {
      if (document.visibilityState === "visible") void loadMine();
    }
    document.addEventListener("visibilitychange", refreshVisibleOrders);
    return () => document.removeEventListener("visibilitychange", refreshVisibleOrders);
  }, [tab, loadMine]);

  useEffect(() => {
    if (tab !== "pay") return;
    function refreshVisiblePay() {
      if (document.visibilityState === "visible") void loadPay();
    }
    document.addEventListener("visibilitychange", refreshVisiblePay);
    return () => document.removeEventListener("visibilitychange", refreshVisiblePay);
  }, [tab, loadPay]);

  useEffect(() => {
    if (initialTab === "mine") loadMine();
    if (initialTab === "pay") loadPay();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在首次掛載依初始分頁預載一次
  }, []);

  function handleOpenComposerGate(): boolean {
    if (!bindingLoaded) return false;
    if (!myBindingName) {
      setShowBindPrompt(true);
      return false;
    }
    return true;
  }

  // ----- 系列橫向滑動（C 項）-----
  // 觸控（手指/觸控筆）完全交給瀏覽器原生橫向捲動——原來這裡用 JS
  // pointermove 手動改 scrollLeft，手機上沒有原生慣性、又同時設了
  // scroll-snap，兩者互相拉扯造成卡頓。現在手動拖曳只保留給滑鼠
  // （pointerType === "mouse"，電腦網頁版測試用），觸控/觸控筆事件直接
  // 不處理，不呼叫 setPointerCapture、不改 scrollLeft，容器本身的
  // overflow-x:auto + touch-action 讓瀏覽器自己接手。
  function handleScrollerPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse") return;
    const el = scrollerRef.current;
    if (!el) return;
    el.setPointerCapture?.(event.pointerId);
    dragRef.current = { startX: event.clientX, scrollLeft: el.scrollLeft, moved: false };
  }
  function handleScrollerPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse") return;
    const el = scrollerRef.current;
    const drag = dragRef.current;
    if (!el || !drag) return;
    const delta = event.clientX - drag.startX;
    if (Math.abs(delta) > 4) drag.moved = true;
    if (drag.moved) el.scrollLeft = drag.scrollLeft - delta;
  }
  function handleScrollerPointerUp() {
    dragRef.current = null;
  }
  function handleSelectSeries(seriesId: string) {
    if (dragRef.current?.moved) return;
    setSelectedSeriesId(seriesId);
  }

  function changeQuantity({ key, product, variant, stock }: ReturnType<typeof preorderCards>[number], delta: 1 | -1) {
    if (submitting || !handleOpenComposerGate()) return;
    if (delta > 0 && selectedSeriesIds.size && !selectedSeriesIds.has(product.seriesId)) {
      showToast("每筆預購只能選一個系列，請先送出或清空目前的商品。");
      return;
    }
    setSelections((current) => {
      const quantity = Math.max(0, (current[key]?.quantity || 0) + delta);
      if (delta > 0 && (product.closed || quantity > MAX_VARIANT_QUANTITY || (stock != null && quantity > stock))) return current;
      if (delta > 0 && product.limitQuantity != null && product.myRegisteredQuantity + selectedProductQuantity(current, product.id) >= product.limitQuantity) return current;
      const next = { ...current };
      if (quantity === 0) delete next[key];
      else next[key] = { productId: product.id, variantId: variant?.id || null, quantity };
      return next;
    });
  }

  const cards = preorderCards(products);
  const selectedCards = cards.filter(({ key }) => Boolean(selections[key]));
  const selectedEntries = selectedCards.map(({ key }) => selections[key]);
  const selectedSeriesIds = new Set(selectedCards.map(({ product }) => product.seriesId));
  const totalQuantity = selectedEntries.reduce((sum, selection) => sum + selection.quantity, 0);
  const totalAmount = selectedCards.reduce((sum, { key, unitPrice }) => sum + unitPrice * selections[key].quantity, 0);

  async function handleSubmitPreorder() {
    if (submitting || !handleOpenComposerGate()) return;
    setSubmitError("");
    if (!selectedEntries.length) return;
    if (selectedSeriesIds.size !== 1) {
      setSubmitError("每筆預購只能選一個系列，請清空後重新選擇。");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/live/preorder/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, items: selectedEntries }),
      });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string; orderNo?: string } | null;
      if (!response.ok || !result?.ok) {
        setSubmitError(result?.error || "送出失敗，請稍後再試一次。");
        return;
      }
      setSelections({});
      showToast(`預購已送出（${result.orderNo || ""}）`);
      switchTab("mine");
      loadBootstrap();
    } catch {
      setSubmitError("送出失敗，請稍後再試一次。");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmCancel() {
    if (!cancelTarget) return;
    const target = cancelTarget;
    setCancelTarget(null);
    try {
      const response = await fetch(`/api/live/preorder/${encodeURIComponent(target.id)}?token=${encodeURIComponent(token)}`, { method: "DELETE" });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "取消失敗，請稍後再試。");
      setMineItems((prev) => prev.filter((item) => item.id !== target.id));
      showToast(`已取消「${target.productName}」`);
      loadBootstrap();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "取消失敗，請稍後再試。");
    }
  }

  function toggleSeriesChecked(id: string) {
    setPayDoneMessage("");
    setCheckedSeriesIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSeriesOpen(id: string) {
    setClosedSeriesIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const hasUnpaid = paySeries.some((series) => series.state === "unpaid");
  const checkedTotal = paySeries
    .filter((series) => series.state === "unpaid" && checkedSeriesIds.has(series.id))
    .reduce((sum, series) => sum + series.payable, 0);
  // 「還不能匯款」的系列應匯金額還是待定，不計入任何分類的總額。
  const payBucketTotal = (status: "all" | PayStatus) =>
    paySeries
      .filter((series) => series.state !== "wait" && (status === "all" || series.state === status))
      .reduce((sum, series) => sum + series.payable, 0);

  function goToPayForm() {
    if (checkedTotal <= 0) return;
    // 進第二步自動帶入這次勾選系列的應匯總金額，客人可以自己改掉。
    setPayAmount(String(checkedTotal));
    setPayStep("form");
  }

  function selectBank(key: string) {
    setSelectedBankKey(key);
    setBankCopied(false);
    setCopyFailed(false);
  }

  async function copyBankAccount(account: string) {
    try {
      await navigator.clipboard.writeText(account);
      setBankCopied(true);
      setCopyFailed(false);
    } catch {
      // LINE 內建瀏覽器部分手機不允許網頁複製剪貼簿，失敗時改提示手動長按。
      setCopyFailed(true);
    }
  }

  function handleSubmitRemittance() {
    setPayError("");
    if (!checkedSeriesIds.size) {
      setPayError("請先勾選要匯款的系列。");
      return;
    }
    if (!selectedBankKey) {
      setPayError("請選擇匯款銀行。");
      return;
    }
    if (!/^\d{5}$/.test(payLast5)) {
      setPayError("轉帳帳號末五碼要是 5 位數字。");
      return;
    }
    if (!/^\d+$/.test(payAmount.trim()) || Number(payAmount) <= 0) {
      setPayError("請輸入你實際匯款的正整數金額。");
      return;
    }
    // 格式都對了，才輪到「填的金額跟應匯總金額是否一致」的確認——金額
    // 不一樣先跳確認視窗，等客人按「確定送出」才真的送出。
    if (Number(payAmount) !== checkedTotal) {
      setMismatchConfirm({ filled: Number(payAmount), expected: checkedTotal });
      return;
    }
    performSubmitRemittance();
  }

  async function performSubmitRemittance() {
    setPaySubmitting(true);
    try {
      const submittedIds = new Set(checkedSeriesIds);
      const response = await fetch("/api/live/preorder/remittance/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, seriesIds: [...submittedIds], bankKey: selectedBankKey, amount: Number(payAmount), last5: payLast5 }),
      });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "匯款申報失敗，請稍後再試一次。");
      const submittedTotal = paySeries
        .filter((series) => submittedIds.has(series.id))
        .reduce((sum, series) => sum + series.payable, 0);
      // 送出成功後用本地樂觀更新改狀態，不重打 loadPay()——loadPay 會把
      // 整個匯款分頁蓋上讀取中畫面，剛送出就整頁閃一次很突兀。
      setPaySeries((prev) => prev.map((series) => (submittedIds.has(series.id) ? { ...series, state: "review" } : series)));
      setCheckedSeriesIds(new Set());
      setSelectedBankKey("");
      setBankCopied(false);
      setPayAmount("");
      setPayLast5("");
      setPayStep("select");
      setPayDoneMessage(`已收到你的匯款 ${moneyFront(submittedTotal)}，我們會盡快核對，謝謝你！`);
    } catch (error) {
      setPayError(error instanceof Error ? error.message : "匯款申報失敗，請稍後再試一次。");
    } finally {
      setPaySubmitting(false);
    }
  }

  useEffect(() => {
    if (!cancelTarget) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setCancelTarget(null);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [cancelTarget]);

  useEffect(() => {
    if (!mismatchConfirm) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMismatchConfirm(null);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [mismatchConfirm]);

  const mineFiltered = mineFilter ? mineItems.filter((item) => item.statusLabel === mineFilter) : mineItems;
  // 跟模板一樣：「尚未匯款」篩選框要把「還不能匯款」（系列裡還有搶購中商品）
  // 的系列也一起列出來（只是不能勾、應匯顯示待定），客人才看得到這個系列、
  // 知道還在等採購，不是篩選掉就讓系列整個消失、以為自己沒有這張單。
  const payFiltered = paySeries.filter(
    (series) => payFilter === "all" || series.state === payFilter || (payFilter === "unpaid" && series.state === "wait"),
  );
  const seriesCards = cards.filter(({ product }) => product.seriesId === selectedSeriesId);

  return (
    <main className={`max-w-full overflow-x-hidden px-4 pt-3 ${tab === "preorder" ? "pb-28" : "pb-10"}`}>
      <div className="mx-auto w-full max-w-md space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h1 className="truncate text-base font-black text-penguin-gray">{TAB_LABELS[tab]}</h1>
          <span className="max-w-[112px] shrink-0 truncate text-xs font-bold text-penguin-gray">
            {bindingLoaded ? myBindingName || "未綁定" : "..."}
          </span>
        </div>

        {showBindPrompt ? (
          <section className="rounded-2xl border-2 border-penguin-pink-dark bg-penguin-pink-light p-4">
            <h2 className="text-sm font-black text-penguin-gray">請先綁定社群帳號</h2>
            <p className="mt-1 text-xs font-bold text-penguin-gray">綁定一次就好，賣家才認得出你是誰。</p>
            <div className="mt-3 flex items-center gap-2">
              <button type="button" onClick={() => bindUrl && (window.location.href = bindUrl)} className="h-[30px] rounded-full bg-penguin-pink-dark px-4 text-xs font-black text-white">
                前往綁定
              </button>
              <button type="button" onClick={() => setShowBindPrompt(false)} className="h-[30px] rounded-full border-2 border-penguin-peach px-4 text-xs font-bold text-penguin-gray">
                取消
              </button>
            </div>
          </section>
        ) : (
          <>
            <div className="grid grid-cols-3 rounded-full border-2 border-penguin-peach bg-white p-1 text-xs font-bold text-penguin-gray">
              <button type="button" onClick={() => switchTab("preorder")} className={`rounded-full py-1.5 ${tab === "preorder" ? "bg-penguin-pink-dark text-white" : ""}`}>
                預購
              </button>
              <button type="button" onClick={() => switchTab("mine")} className={`relative rounded-full py-1.5 ${tab === "mine" ? "bg-penguin-pink-dark text-white" : ""}`}>
                我的訂單
                {myItemCount > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                    {myItemCount}
                  </span>
                ) : null}
              </button>
              <button type="button" onClick={() => switchTab("pay")} className={`rounded-full py-1.5 ${tab === "pay" ? "bg-penguin-pink-dark text-white" : ""}`}>
                匯款
              </button>
            </div>

            {tab === "preorder" ? (
              <section className="space-y-3">
                {!series.length ? (
                  <p className="py-6 text-center text-xs font-bold text-gray-400">目前沒有開放預購的系列</p>
                ) : (
                  <>
                    <div
                      ref={scrollerRef}
                      className="hide-scrollbar flex gap-2 overflow-x-auto pb-1"
                      style={{ touchAction: "pan-x pan-y", overscrollBehaviorX: "contain", WebkitOverflowScrolling: "touch" }}
                      onPointerDown={handleScrollerPointerDown}
                      onPointerMove={handleScrollerPointerMove}
                      onPointerUp={handleScrollerPointerUp}
                      onPointerCancel={handleScrollerPointerUp}
                    >
                      {series.map((item) => {
                        const selected = selectedSeriesId === item.id;
                        // 邊框優先序：選中(深粉粗框) > 已截止(灰框) > 一般
                        // (淡粉細框)，三種都用 inset box-shadow（畫在圖片
                        // 裡面），不會被橫向捲動容器的裁切裁到。
                        const borderShadow = selected
                          ? "inset 0 0 0 3px var(--pink-dark)"
                          : item.closed
                            ? "inset 0 0 0 1.5px #9ca3af"
                            : "inset 0 0 0 1.5px #f7c9df";
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelectSeries(item.id)}
                            className={`shrink-0 text-left ${item.closed ? "preorder-closed-dim" : ""}`}
                            // 跟下方商品牌面「一行三個」的正方形同一套欄寬
                            // 算法：容器寬度減掉兩個 gap-2(共1rem)後三等分。
                            // 比嚴格的三等分再略窄一點（除以 3.15 不是 3），
                            // 讓第四張系列會自然露出一點點提示可以往右滑，
                            // 視覺上跟商品格幾乎一樣大，不是另外寫死尺寸。
                            // C 項：移除 scroll-snap（跟手動 JS 改 scrollLeft
                            // 互相拉扯是卡頓原因之一），改交給瀏覽器原生
                            // 橫向捲動的慣性捲動。
                            style={{ width: "calc((100% - 1rem) / 3.15)" }}
                          >
                            <div
                              className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl bg-penguin-pink-light"
                            >
                              {item.coverImageUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={optimizeCloudinaryUrl(item.coverImageUrl, 320)}
                                  alt=""
                                  loading="lazy"
                                  decoding="async"
                                  width={320}
                                  height={320}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true" className="text-penguin-pink-dark/30">
                                  <path
                                    d="M12 2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 14.4 7.2 16.9l.9-5.4-3.9-3.8 5.4-.8z"
                                    fill="currentColor"
                                  />
                                </svg>
                              )}
                              {/* inset box-shadow 畫在獨立的蓋頂層：直接畫在容器 div 上
                                  會被 <img> 蓋住看不見，見這次的手機版修正。 */}
                              <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-xl" style={{ boxShadow: borderShadow }} />
                              {item.closed ? (
                                <span className="absolute left-1 top-1 z-10 rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">已截止</span>
                              ) : null}
                            </div>
                            <p className="mt-1 line-clamp-2 text-xs font-bold text-penguin-gray">{item.name}</p>
                            <p className="text-[10px] font-bold text-gray-400">
                              結單時間：{item.deadlineDisplay || "未定"}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                  </>
                )}

                {series.length ? (
                <div className="grid grid-cols-3 gap-2">
                  {seriesCards.map((card) => {
                    const { key, product, variant, stock, unitPrice } = card;
                    const quantity = selections[key]?.quantity || 0;
                    const limitFull = product.limitQuantity != null && product.myRegisteredQuantity + selectedProductQuantity(selections, product.id) >= product.limitQuantity;
                    const spec = variant?.spec === "預設款" ? "" : variant?.spec;
                    const cardName = spec ? `${product.name}｜${spec}` : product.name;
                    return (
                      <div key={key} className="rounded-xl border border-penguin-peach bg-white p-1.5">
                        <div className="relative aspect-square overflow-hidden rounded-lg bg-penguin-pink-light" style={quantity > 0 ? { outline: "2px solid var(--pink-dark)" } : undefined}>
                          {product.imageUrl ? (
                            <PreorderPhoto url={product.imageUrl} name={cardName} size={320} className="h-full w-full" onPreview={setPhotoPreview} />
                          ) : null}
                          {product.limitQuantity != null ? (
                            <span className="pointer-events-none absolute left-1 top-1 rounded-md bg-amber-500 px-1 py-0.5 text-[9px] font-bold text-white">
                              限購 {product.limitQuantity}
                              {limitFull ? " 已滿" : ""}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] font-bold leading-tight text-penguin-gray">{product.name}</p>
                        <div className="mt-1 flex items-center justify-between gap-1">
                          <span className="shrink-0 text-xs font-black text-penguin-pink-dark">{money(unitPrice).replace("NT$ ", "$")}</span>
                          {spec ? <span className="min-w-0 text-right text-[11px] font-black text-penguin-gray [overflow-wrap:anywhere]">{spec}</span> : null}
                        </div>
                        <div className="mt-1.5 flex items-center justify-center gap-1">
                          <button
                            type="button"
                            aria-label={`減少「${cardName}」數量`}
                            disabled={submitting || quantity <= 0}
                            onClick={() => changeQuantity(card, -1)}
                            className="flex h-6 w-6 items-center justify-center rounded-full border border-penguin-peach text-xs font-bold text-penguin-pink-dark disabled:opacity-40"
                          >
                            －
                          </button>
                          <b className="w-5 text-center text-xs font-bold text-penguin-gray">{quantity}</b>
                          <button
                            type="button"
                            aria-label={`增加「${cardName}」數量`}
                            disabled={submitting || product.closed || quantity >= MAX_VARIANT_QUANTITY || (stock != null && quantity >= stock) || limitFull}
                            onClick={() => changeQuantity(card, 1)}
                            className="flex h-6 w-6 items-center justify-center rounded-full border border-penguin-peach text-xs font-bold text-penguin-pink-dark disabled:opacity-40"
                          >
                            ＋
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {!seriesCards.length ? <p className="col-span-3 py-6 text-center text-xs font-bold text-gray-400">這個系列目前沒有商品</p> : null}
                </div>
                ) : null}

                {submitError ? <p className="text-xs font-bold text-red-500">{submitError}</p> : null}

                {closedCount > 0 ? (
                  <div className="border-t border-penguin-peach/60 pt-3">
                    <button type="button" onClick={toggleClosedSection} className="flex w-full items-center justify-between text-xs font-bold text-penguin-gray">
                      <span>已截止（{closedCount}）</span>
                      <span className={`inline-block transition-transform ${closedSectionOpen ? "rotate-180" : ""}`}>▼</span>
                    </button>
                    {closedSectionOpen ? (
                      <div className="mt-2 space-y-3">
                        {closedLoading && !closedSeries.length ? (
                          <p className="py-4 text-center text-xs font-bold text-gray-400">載入中...</p>
                        ) : !closedSeries.length ? (
                          <p className="py-4 text-center text-xs font-bold text-gray-400">沒有可顯示的已截止系列</p>
                        ) : (
                          <>
                            <div className="grid grid-cols-3 gap-2">
                              {closedSeries.map((item) => {
                                const selected = selectedClosedSeriesId === item.id;
                                return (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => setSelectedClosedSeriesId(item.id)}
                                    className="shrink-0 text-left"
                                  >
                                    <div
                                      className="preorder-closed-dim relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl bg-penguin-pink-light"
                                    >
                                      {item.coverImageUrl ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                          src={optimizeCloudinaryUrl(item.coverImageUrl, 320)}
                                          alt=""
                                          loading="lazy"
                                          decoding="async"
                                          width={320}
                                          height={320}
                                          className="h-full w-full object-cover"
                                        />
                                      ) : null}
                                      {/* inset box-shadow 畫在獨立的蓋頂層：直接畫在容器 div 上
                                          會被 <img> 蓋住看不見，見這次的手機版修正。 */}
                                      <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-xl" style={{ boxShadow: selected ? "inset 0 0 0 3px var(--pink-dark)" : "inset 0 0 0 1.5px #9ca3af" }} />
                                      <span className="absolute left-1 top-1 z-10 rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">已截止</span>
                                    </div>
                                    <p className="mt-1 line-clamp-2 text-xs font-bold text-penguin-gray">{item.name}</p>
                                    <p className="text-[10px] font-bold text-gray-400">結單時間：{item.deadlineDisplay || "未定"}</p>
                                  </button>
                                );
                              })}
                            </div>

                            {closedHasMore ? (
                              <button
                                type="button"
                                onClick={() => loadClosedSeries(closedNextPage)}
                                disabled={closedLoading}
                                className="w-full rounded-full border-2 border-penguin-peach py-2 text-xs font-bold text-penguin-gray disabled:opacity-60"
                              >
                                {closedLoading ? "載入中..." : "載入更多"}
                              </button>
                            ) : null}

                            {selectedClosedSeriesId ? (
                              <div className="grid grid-cols-3 gap-2">
                                {preorderCards(closedProducts.filter((product) => product.seriesId === selectedClosedSeriesId))
                                  .map(({ key, product, variant, unitPrice }) => {
                                    const spec = variant?.spec === "預設款" ? "" : variant?.spec;
                                    return (
                                      <div key={key} className="rounded-xl border border-penguin-peach bg-white p-1.5 opacity-70">
                                        <div className="relative aspect-square overflow-hidden rounded-lg bg-penguin-pink-light">
                                          {product.imageUrl ? (
                                            <PreorderPhoto url={product.imageUrl} name={product.name} size={320} className="h-full w-full" onPreview={setPhotoPreview} />
                                          ) : null}
                                          {product.limitQuantity != null ? (
                                            <span className="pointer-events-none absolute left-1 top-1 rounded-md bg-amber-500 px-1 py-0.5 text-[9px] font-bold text-white">
                                              限購 {product.limitQuantity}
                                            </span>
                                          ) : null}
                                        </div>
                                        <p className="mt-1 line-clamp-2 text-[11px] font-bold leading-tight text-penguin-gray">{product.name}</p>
                                        <div className="mt-1 flex items-center justify-between gap-1">
                                          <span className="shrink-0 text-xs font-black text-penguin-pink-dark">{money(unitPrice).replace("NT$ ", "$")}</span>
                                          {spec ? <span className="min-w-0 text-right text-[11px] font-black text-penguin-gray [overflow-wrap:anywhere]">{spec}</span> : null}
                                        </div>
                                      </div>
                                    );
                                  })}
                                {!closedProducts.some((product) => product.seriesId === selectedClosedSeriesId) ? (
                                  <p className="col-span-3 py-4 text-center text-xs font-bold text-gray-400">這個系列目前沒有商品</p>
                                ) : null}
                              </div>
                            ) : null}
                          </>
                        )}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </section>
            ) : null}

            {tab === "mine" ? (
              <section className="space-y-3">
                <div className="grid grid-cols-4 gap-1.5">
                  {MINE_STATUS_LABELS.map((label) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setMineFilter((current) => (current === label ? "" : label))}
                      className={`min-w-0 rounded-xl border-2 bg-white px-1 py-2 text-center ${mineFilter === label ? "border-penguin-pink-dark" : "border-penguin-peach"}`}
                    >
                      <p className="truncate text-[10px] font-bold text-gray-400">{label}</p>
                      <p className="truncate text-sm font-black text-penguin-gray">{mineItems.filter((item) => item.statusLabel === label).length} 件</p>
                    </button>
                  ))}
                </div>

                <p className="text-xs font-bold text-amber-800">請勿任意取消訂單，取消請先告知老闆娘。</p>

                <div className="flex items-center gap-2">
                  <select
                    value={mineFilter}
                    onChange={(event) => setMineFilter(event.target.value)}
                    className="h-8 rounded-lg border border-penguin-peach bg-white px-2 text-xs font-bold text-penguin-gray"
                    aria-label="訂單狀態"
                  >
                    <option value="">全部</option>
                    {MINE_STATUS_LABELS.map((label) => (
                      <option key={label} value={label}>{label}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setMineFilter("")}
                    className={`ml-auto shrink-0 rounded-full px-3 py-1 text-xs font-bold ${mineFilter ? "bg-gray-100 text-gray-400" : "bg-penguin-pink-light text-penguin-pink-dark"}`}
                  >
                    全部訂單
                  </button>
                </div>

                {mineLoading ? (
                  <p className="py-6 text-center text-xs font-bold text-gray-400">載入中...</p>
                ) : mineError ? (
                  <p role="alert" className="py-6 text-center text-xs font-bold text-red-600">{mineError}</p>
                ) : !mineFiltered.length ? (
                  <p className="py-6 text-center text-xs font-bold text-gray-400">沒有符合的商品</p>
                ) : (
                  <div className="divide-y divide-penguin-peach/40 rounded-2xl border border-penguin-peach bg-white">
                    {mineFiltered.map((item) => {
                      const dimmed = item.statusLabel === "搶購失敗" || item.statusLabel === "取消";
                      return (
                        <div key={item.id} className={`grid h-24 grid-cols-[56px_minmax(0,1fr)] grid-rows-[20px_minmax(0,1fr)] items-center gap-x-2 px-2 py-1 text-xs text-penguin-gray min-[361px]:grid-cols-[68px_minmax(0,1fr)] min-[361px]:gap-x-2.5 min-[361px]:px-3 ${dimmed ? "opacity-50" : ""}`}>
                          <div className="flex justify-center"><ChipBadge label={item.statusLabel} tone={item.statusTone} /></div>
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="mr-auto min-w-0 truncate font-bold" title={item.seriesName}>{item.seriesName || "未分類系列"}</span>
                            {item.payStatus === "review" ? (
                              <span className="shrink-0 rounded-lg bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">匯款核對中</span>
                            ) : item.payStatus === "paid" ? (
                              <span className="shrink-0 rounded-lg bg-green-100 px-1.5 py-0.5 text-[10px] font-bold text-green-700">已匯款</span>
                            ) : null}
                            {item.cancellable ? (
                              <button
                                type="button"
                                onClick={() => setCancelTarget(item)}
                                className="shrink-0 rounded-lg border border-[#f4c4c4] bg-[#fde8e8] px-1.5 py-0.5 text-[10px] font-bold text-[#b3302f]"
                              >
                                取消
                              </button>
                            ) : null}
                          </div>
                          <PreorderPhoto url={item.imageUrl} name={item.productName} size={160} onPreview={setPhotoPreview}
                            className="aspect-square w-full overflow-hidden rounded-lg bg-penguin-pink-light" />
                          <div className="grid min-w-0 gap-0.5">
                            <div className="flex min-w-0 items-baseline font-black leading-[14px]">
                              <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]" title={item.productName}>{item.productName}</span>
                              {item.variantSpec ? <span className="max-w-[45%] shrink-0 truncate" title={item.variantSpec}>：{item.variantSpec}</span> : null}
                            </div>
                            <div className="flex min-w-0 items-center justify-between gap-1 leading-4">
                              <span className="shrink-0 whitespace-nowrap text-[11px] tabular-nums text-gray-600">{moneyDollar(item.unitPrice)} × {item.quantity}</span>
                              <span className="ml-auto shrink-0 whitespace-nowrap text-[11px] font-bold tabular-nums" aria-label={`總金額 ${moneyDollar(item.unitPrice * item.quantity)}`}>
                                {moneyDollar(item.unitPrice * item.quantity)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : null}

            {tab === "pay" ? (
              <section className="space-y-3">
                {!payLoaded && payLoading ? (
                  <p className="py-6 text-center text-xs font-bold text-gray-400">載入中...</p>
                ) : payStep === "form" ? (
                  (() => {
                    const checkedSeries = paySeries.filter((series) => series.state === "unpaid" && checkedSeriesIds.has(series.id));
                    const formTotal = checkedSeries.reduce((sum, series) => sum + series.payable, 0);
                    const selectedBank = banks.find((b) => b.key === selectedBankKey) || null;
                    return (
                      <>
                        <button type="button" onClick={() => setPayStep("select")} className="text-xs font-bold text-penguin-gray">
                          ← 回上一步
                        </button>

                        <div className="space-y-2">
                          {checkedSeries.map((series) => (
                            <div key={series.id} className="rounded-2xl border border-penguin-peach bg-white p-2.5 text-xs text-penguin-gray">
                              <p className="truncate font-black" title={series.name}>{series.name}</p>
                              <div className="mt-1 flex items-center justify-between gap-2">
                                <span className="text-gray-500">商品小計 {moneyFront(series.subtotal)}</span>
                                <span className="text-gray-500">賣貨便預留 −{moneyFront(series.deduction)}</span>
                                <span className="shrink-0 font-bold tabular-nums text-penguin-pink-dark">{moneyFront(series.payable)}</span>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="rounded-2xl border border-penguin-peach bg-white p-3">
                          <p className="text-xs font-bold text-gray-400">應匯總金額</p>
                          <p className="text-lg font-black text-penguin-pink-dark">{moneyFront(formTotal)}</p>
                        </div>

                        {banks.length ? (
                          <div>
                            <p className="mb-1.5 text-xs font-bold text-penguin-gray">匯到哪一家銀行？</p>
                            <div className="grid grid-cols-3 gap-2">
                              {banks.map((bank) => (
                                <button
                                  key={bank.key}
                                  type="button"
                                  onClick={() => selectBank(bank.key)}
                                  className={`min-w-0 truncate rounded-xl border-2 py-2 text-sm font-bold ${selectedBankKey === bank.key ? "border-penguin-pink-dark bg-penguin-pink-light text-penguin-pink-dark" : "border-penguin-peach text-penguin-gray"}`}
                                >
                                  {bank.label}
                                </button>
                              ))}
                            </div>
                            {selectedBank ? (
                              <div className="mt-2 rounded-xl border border-dashed border-penguin-peach px-3 py-2 text-sm font-bold text-penguin-gray">
                                <p className="text-xs font-bold text-gray-400">{selectedBank.label}（{selectedBank.code}）</p>
                                <div className="mt-1 flex items-center gap-2">
                                  <span className="min-w-0 flex-1 select-text break-all">{selectedBank.account}</span>
                                  <button
                                    type="button"
                                    onClick={() => copyBankAccount(selectedBank.account)}
                                    className={`ml-auto shrink-0 rounded-lg border px-2 py-1 text-xs font-bold ${bankCopied ? "border-green-300 bg-green-50 text-green-600" : "border-penguin-peach text-penguin-pink-dark"}`}
                                  >
                                    {bankCopied ? "已複製" : "複製帳號"}
                                  </button>
                                </div>
                                {copyFailed ? (
                                  <p className="mt-1 text-[11px] font-bold text-amber-600">這支手機不能自動複製，請長按帳號複製。</p>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        ) : null}

                        <div className="flex min-w-0 items-start gap-2">
                          <div className="min-w-0 flex-1">
                            <label className="mb-1 block text-xs font-bold text-penguin-gray">你匯的金額</label>
                            <input
                              type="text"
                              inputMode="numeric"
                              placeholder="實際匯款金額"
                              value={payAmount}
                              onChange={(event) => setPayAmount(event.target.value.replace(/\D/g, ""))}
                              className="h-10 w-full min-w-0 rounded-xl border-2 border-penguin-peach px-3 text-base font-bold text-penguin-gray outline-none"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <label className="mb-1 block text-xs font-bold text-penguin-gray">帳號末五碼</label>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={5}
                              placeholder="例如 31201"
                              value={payLast5}
                              onChange={(event) => setPayLast5(event.target.value.replace(/\D/g, "").slice(0, 5))}
                              className="h-10 w-full min-w-0 rounded-xl border-2 border-penguin-peach px-3 text-base font-bold text-penguin-gray outline-none"
                            />
                          </div>
                        </div>

                        {payError ? <p className="text-xs font-bold text-red-500">{payError}</p> : null}

                        <button
                          type="button"
                          onClick={handleSubmitRemittance}
                          disabled={paySubmitting}
                          className="h-11 w-full rounded-full bg-penguin-pink-dark text-sm font-black text-white shadow-md disabled:cursor-wait disabled:opacity-60"
                        >
                          {paySubmitting ? "送出中..." : "我已匯款"}
                        </button>
                      </>
                    );
                  })()
                ) : payLoadError ? (
                  <div className="rounded-2xl border-2 border-red-200 bg-red-50 p-4 text-center">
                    <h2 className="text-sm font-black text-red-600">匯款資料讀取失敗</h2>
                    <p className="mt-1 text-xs font-bold text-red-500">可能是網路不穩，請再試一次。</p>
                    <button
                      type="button"
                      onClick={() => loadPay()}
                      className="mt-3 h-9 rounded-full bg-penguin-pink-dark px-5 text-xs font-black text-white"
                    >
                      重新讀取
                    </button>
                  </div>
                ) : (
                  <>
                    {payDoneMessage ? (
                      <div className="rounded-2xl border border-green-200 bg-green-50 p-3 text-center text-xs font-bold text-green-700">
                        {payDoneMessage}
                      </div>
                    ) : null}

                    <div className="grid grid-cols-4 gap-1.5">
                      {(["all", "unpaid", "review", "paid"] as const).map((status) => (
                        <button
                          key={status}
                          type="button"
                          onClick={() => setPayFilter(status)}
                          className={`min-w-0 rounded-xl border-2 bg-white px-1 py-2 text-center ${payFilter === status ? "border-penguin-pink-dark" : "border-penguin-peach"}`}
                        >
                          <p className="truncate text-[10px] font-bold text-gray-400">{PAY_FILTER_LABELS[status]}</p>
                          <p className="truncate text-sm font-black" style={{ color: PAY_FILTER_COLORS[status] }}>{moneyFront(payBucketTotal(status))}</p>
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={payFilter}
                        onChange={(event) => setPayFilter(event.target.value as "all" | PayStatus)}
                        className="h-8 rounded-lg border border-penguin-peach bg-white px-2 text-xs font-bold text-penguin-gray"
                        aria-label="匯款狀態"
                      >
                        {(["all", "unpaid", "review", "paid"] as const).map((status) => (
                          <option key={status} value={status}>{PAY_FILTER_LABELS[status]}</option>
                        ))}
                      </select>
                      {(payFilter === "all" || payFilter === "unpaid") && payFiltered.some((s) => s.state === "unpaid") ? (
                        <label className="ml-auto flex shrink-0 items-center gap-1.5 text-xs font-bold text-penguin-gray">
                          勾選你要匯款的系列
                          <input
                            type="checkbox"
                            checked={payFiltered.filter((s) => s.state === "unpaid").every((s) => checkedSeriesIds.has(s.id))}
                            onChange={(event) => {
                              // 全選/全部取消只作用在「目前畫面上顯示的」尚未匯款系列，
                              // 不動畫面上看不到的那些。
                              const idsInView = payFiltered.filter((s) => s.state === "unpaid").map((s) => s.id);
                              setPayDoneMessage("");
                              setCheckedSeriesIds((prev) => {
                                const next = new Set(prev);
                                if (event.target.checked) idsInView.forEach((id) => next.add(id));
                                else idsInView.forEach((id) => next.delete(id));
                                return next;
                              });
                            }}
                            className="h-4 w-4"
                          />
                        </label>
                      ) : null}
                    </div>

                    {(() => {
                      if (!payFiltered.length) return <p className="py-6 text-center text-xs font-bold text-gray-400">目前沒有符合的系列</p>;
                      return (
                        <div className="space-y-2">
                          {payFiltered.map((series) => {
                            const isOpen = !closedSeriesIds.has(series.id);
                            // 照模板 template-a.html 的 .r-wait/.r-review/.r-paid：還不能
                            // 匯款是灰色，不是紅色；尚未匯款（可勾選）的系列不顯示任何標籤。
                            const stateTone =
                              series.state === "wait"
                                ? "bg-gray-100 text-gray-500"
                                : series.state === "review"
                                  ? "bg-amber-100 text-amber-700"
                                  : "bg-green-100 text-green-700";
                            const liveCount = series.items.filter((item) => !item.dim).length;
                            return (
                              <div key={series.id} className="overflow-hidden rounded-2xl border border-penguin-peach bg-white">
                                <div className="flex items-center gap-2 px-3 py-2.5">
                                  {series.state === "unpaid" ? (
                                    <input
                                      type="checkbox"
                                      checked={checkedSeriesIds.has(series.id)}
                                      onChange={() => toggleSeriesChecked(series.id)}
                                      className="h-4 w-4 shrink-0"
                                    />
                                  ) : null}
                                  <p className="min-w-0 flex-1 truncate text-sm font-black text-penguin-gray" title={series.name}>
                                    {series.name}
                                  </p>
                                  {series.state !== "unpaid" ? (
                                    <span className={`shrink-0 rounded-lg px-1.5 py-0.5 text-[10px] font-bold ${stateTone}`}>
                                      {PAY_STATE_LABELS[series.state]}
                                    </span>
                                  ) : null}
                                  <button
                                    type="button"
                                    onClick={() => toggleSeriesOpen(series.id)}
                                    className="shrink-0 p-1 text-xs text-penguin-gray"
                                    aria-label={isOpen ? "收合" : "展開"}
                                  >
                                    <span className={`inline-block transition-transform ${isOpen ? "rotate-180" : ""}`}>▼</span>
                                  </button>
                                </div>

                                {isOpen ? (
                                  <div className="divide-y divide-penguin-peach/40 border-t border-penguin-peach/60">
                                    {series.items.map((item) => (
                                      <div key={item.id} className="flex items-center gap-2 px-3 py-2 text-xs text-penguin-gray">
                                        <PreorderPhoto url={item.imageUrl} name={item.name} size={120} onPreview={setPhotoPreview}
                                          className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-penguin-pink-light" />
                                        <p className={`min-w-0 flex-1 truncate font-bold ${item.dim ? "text-gray-400 line-through" : ""}`} title={item.name}>
                                          {item.name}
                                          {item.spec ? `：${item.spec}` : ""}
                                        </p>
                                        {item.status === "pending" ? (
                                          <span className="shrink-0 rounded-full border border-gray-300 px-1.5 py-0.5 text-[10px] font-bold text-gray-600">搶購中</span>
                                        ) : item.status === "cancelled" ? (
                                          <span className="shrink-0 rounded-full bg-gray-200 px-1.5 py-0.5 text-[10px] font-bold text-gray-500">取消</span>
                                        ) : item.dim ? (
                                          <span className="shrink-0 rounded-full border border-red-300 px-1.5 py-0.5 text-[10px] font-bold text-red-700">搶購失敗</span>
                                        ) : null}
                                        <span className="shrink-0 whitespace-nowrap text-[11px] tabular-nums text-gray-500">
                                          {moneyFront(item.unitPrice)}×{item.quantity}
                                        </span>
                                        <b className="shrink-0 whitespace-nowrap text-xs font-black text-penguin-gray">
                                          {item.dim ? "—" : moneyFront(item.unitPrice * item.quantity)}
                                        </b>
                                      </div>
                                    ))}
                                  </div>
                                ) : null}

                                {series.state === "wait" ? (
                                  <div className="border-t border-penguin-peach/60 bg-gray-50 px-3 py-2 text-[11px] font-bold text-gray-500">
                                    還有 {series.pendingCount} 件搶購中，全部確定後才能匯款
                                  </div>
                                ) : (
                                  <div className="grid gap-0.5 border-t border-penguin-peach/60 bg-penguin-pink-light/30 px-3 py-2 text-[11px] font-bold text-penguin-gray">
                                    <div className="flex items-center justify-between gap-2 text-gray-500">
                                      <span>商品小計（{liveCount} 件）</span>
                                      <span>{moneyFront(series.subtotal)}</span>
                                    </div>
                                    <div className="flex items-center justify-between gap-2 text-amber-700">
                                      <span>賣貨便預留</span>
                                      <span>−{moneyFront(series.deduction)}</span>
                                    </div>
                                    <div className="flex items-center justify-between gap-2 text-sm text-penguin-gray">
                                      <span>{series.state === "unpaid" ? "應匯" : "已申報金額"}</span>
                                      <b className="text-penguin-pink-dark">{moneyFront(series.payable)}</b>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}

                    {hasUnpaid ? (
                      <>
                        <div className="flex items-center justify-between rounded-2xl border border-penguin-peach bg-white p-3">
                          <p className="text-xs font-bold text-gray-400">已勾選 {checkedSeriesIds.size} 個系列，應匯</p>
                          <p className="text-lg font-black text-penguin-pink-dark">{moneyFront(checkedTotal)}</p>
                        </div>

                        <button
                          type="button"
                          onClick={goToPayForm}
                          disabled={checkedTotal <= 0}
                          className="h-11 w-full rounded-full bg-penguin-pink-dark text-sm font-black text-white shadow-md disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400"
                        >
                          下一步 → 匯款去
                        </button>
                      </>
                    ) : null}
                  </>
                )}
              </section>
            ) : null}
          </>
        )}
      </div>

      {tab === "preorder" && !showBindPrompt ? (
        <div
          className="fixed inset-x-0 bottom-0 z-40 border-t border-[#eee] bg-white px-4 py-2.5"
          style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
        >
          <div className="mx-auto flex max-w-md items-center gap-3">
            <span className="shrink-0 text-xs font-bold text-penguin-gray">
              共 {totalQuantity} 件／合計 {money(totalAmount)}
            </span>
            <button
              type="button"
              disabled={submitting}
              onClick={() => { setSelections({}); setSubmitError(""); }}
              className="shrink-0 px-1 text-xs font-bold text-penguin-pink-dark disabled:opacity-40"
            >
              清空
            </button>
            <button
              type="button"
              onClick={handleSubmitPreorder}
              disabled={submitting || !selectedEntries.length}
              className="h-11 flex-1 rounded-full bg-penguin-pink-dark text-sm font-black text-white shadow-md disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting ? "送出中..." : "送出預購"}
            </button>
          </div>
        </div>
      ) : null}

      {photoPreview ? <PreorderPhotoDialog photo={photoPreview} onClose={() => setPhotoPreview(null)} /> : null}

      {cancelTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4" onClick={(event) => event.target === event.currentTarget && setCancelTarget(null)}>
          <div className="w-full max-w-xs rounded-2xl bg-white p-4">
            <h2 className="text-sm font-black text-penguin-gray">確定要取消「{cancelTarget.productName}」嗎？</h2>
            <p className="mt-2 text-xs font-bold text-gray-400">取消後這個商品會從訂單裡拿掉，無法復原。</p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => setCancelTarget(null)} className="h-9 flex-1 rounded-full border-2 border-penguin-peach text-xs font-bold text-penguin-gray">
                不取消
              </button>
              <button type="button" onClick={handleConfirmCancel} className="h-9 flex-1 rounded-full bg-red-500 text-xs font-black text-white">
                確定取消
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {mismatchConfirm ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4" onClick={(event) => event.target === event.currentTarget && setMismatchConfirm(null)}>
          <div className="w-full max-w-xs rounded-2xl bg-white p-4">
            <h2 className="text-sm font-black text-penguin-gray">金額跟應匯不一樣</h2>
            <p className="mt-2 text-xs font-bold text-gray-400">
              你填的是 <span className="text-amber-600">{moneyFront(mismatchConfirm.filled)}</span>，應匯總金額是{" "}
              <span className="text-penguin-pink-dark">{moneyFront(mismatchConfirm.expected)}</span>。確定要送出嗎？
            </p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => setMismatchConfirm(null)} className="h-9 flex-1 rounded-full border-2 border-penguin-peach text-xs font-bold text-penguin-gray">
                回去修改
              </button>
              <button
                type="button"
                onClick={() => {
                  setMismatchConfirm(null);
                  performSubmitRemittance();
                }}
                className="h-9 flex-1 rounded-full bg-penguin-pink-dark text-xs font-black text-white"
              >
                確定送出
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div className="fixed inset-x-4 bottom-20 z-50 mx-auto max-w-xs rounded-xl bg-penguin-gray px-4 py-2.5 text-center text-xs font-bold text-white shadow-lg">{toast}</div>
      ) : null}
    </main>
  );

  function handleOpenComposerGateCheck(): boolean {
    return bindingLoaded && Boolean(myBindingName);
  }
}
