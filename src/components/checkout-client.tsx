"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AlertCircle, ArrowLeft, ShoppingBasket } from "lucide-react";
import { useCart } from "@/components/cart-provider";
import {
  CREDIT_CARD_DATA_ERROR,
  CheckoutForm,
  PaymentMethod,
  ShippingMethod,
  computeStockCartHashClient,
  containsCreditCardNumber,
  createCheckoutDraft,
  validateEcpayReceiverName,
  validateEcpayReceiverPhone,
} from "@/lib/checkout";
import { formatPrice } from "@/lib/products";
import { computeShippingFee, type ShippingSettings } from "@/lib/shipping-fee";

const initialForm: CheckoutForm = {
  customerName: "",
  customerPhone: "",
  customerEmail: "",
  sameAsCustomer: true,
  recipientName: "",
  recipientPhone: "",
  shippingMethod: "",
  postalCode: "",
  shippingAddress: "",
  meetupConfirmed: false,
  paymentMethod: "pending",
  shoppingNoticeAgreed: false,
  note: "",
};

function buildInitialForm(initialCustomer?: { name: string; phone: string; email: string }): CheckoutForm {
  if (!initialCustomer) return initialForm;
  return {
    ...initialForm,
    customerName: initialCustomer.name || "",
    customerPhone: initialCustomer.phone || "",
    customerEmail: initialCustomer.email || "",
    // 預設勾「同聯絡人」，收件人一併帶入。
    recipientName: initialCustomer.name || "",
    recipientPhone: initialCustomer.phone || "",
  };
}

const CHECKOUT_DRAFT_KEY = "pinkkkuin_checkout_draft";

type SelectedStoreInfo ={ storeId: string; storeName: string; storeAddress: string };

function isTaiwanMobile(value: string) {
  return /^09\d{8}$/.test(value.trim());
}

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p data-field-error="true" role="alert" className="mt-1 text-xs font-bold text-red-500">
      {message}
    </p>
  );
}

function Separator() {
  return <div className="mx-2 border-t-2 border-dashed border-penguin-pink/35" aria-hidden="true" />;
}

function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-black text-penguin-gray">{title}</h2>
      {children}
    </section>
  );
}

function TextInput({
  label,
  value,
  onChange,
  error,
  type = "text",
  placeholder,
  locked = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  type?: string;
  placeholder?: string;
  locked?: boolean;
}) {
  return (
    <label className="block text-sm font-black text-penguin-gray">
      {label}{locked ? <span className="ml-2 text-xs font-bold text-gray-400">（會員資料，無法修改）</span> : null}
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        readOnly={locked}
        onChange={(event) => onChange(event.target.value)}
        className={`mt-2 h-12 w-full rounded-2xl border-2 ${locked ? "cursor-not-allowed bg-gray-100 text-gray-500" : "bg-white"} px-4 text-sm font-bold text-penguin-gray outline-none transition placeholder:text-gray-300 ${
          error ? "border-red-300 focus:border-red-400" : "border-penguin-peach focus:border-penguin-pink"
        }`}
      />
      <FieldError message={error} />
    </label>
  );
}

export function CheckoutClient({
  shippingSettings,
  initialCustomer,
}: {
  shippingSettings: ShippingSettings;
  initialCustomer?: { name: string; phone: string; email: string };
}) {
  const router = useRouter();
  const { items, selectedItems, selectedLineCount, clearSelectedItems } = useCart();
  const [form, setForm] = useState<CheckoutForm>(() => buildInitialForm(initialCustomer));
  // 會員資料裡已有的欄位鎖定不可改；會員資料缺的欄位（例如 LINE 登入沒有 Email）才開放自己填。
  const lockName = Boolean(initialCustomer?.name);
  const lockPhone = Boolean(initialCustomer?.phone);
  const lockEmail = Boolean(initialCustomer?.email);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // 階段2留的 UI 佔位，階段A（黑名單）接上：伺服器判斷帳號/手機達到黑名單
  // 門檻時回 403 + blocked:true，顯示在這裡而不是走下面一般的 submitError。
  const [blockedMessage, setBlockedMessage] = useState("");

  // 運費只套用在「現貨」那一張單（拆單後預購不受影響），所以門檻判斷只
  // 看購物車裡現貨商品的小計，不含預購商品金額。這裡算出來的只是給
  // 使用者看的預覽，伺服器送單時會自己重新算一次、不會信任這個數字。
  const stockSelectedItems = useMemo(() => selectedItems.filter((item) => item.productTypeKey === "stock"), [selectedItems]);
  const stockSubtotal = useMemo(
    () => stockSelectedItems.reduce((sum, item) => sum + Math.round(Number(item.unitPrice || 0)) * Math.max(1, Math.floor(Number(item.quantity || 1))), 0),
    [stockSelectedItems],
  );
  const estimatedShippingFee = stockSelectedItems.length ? computeShippingFee(stockSubtotal, shippingSettings) : 0;
  const amountUntilFreeShipping = Math.max(0, shippingSettings.freeShippingThreshold - stockSubtotal);
  const showFreeShippingHint =
    stockSelectedItems.length > 0 && shippingSettings.freeShippingEnabled && amountUntilFreeShipping > 0;

  const draft = useMemo(
    () => createCheckoutDraft(form, selectedItems, estimatedShippingFee),
    [form, selectedItems, estimatedShippingFee],
  );
  const selectedHasPreorder = selectedItems.some((item) => item.productTypeKey === "preorder");
  const selectedHasStock = stockSelectedItems.length > 0;
  // 面交只給預購：購物車裡只要有任何現貨商品，面交就不能選。
  const meetupAvailable = selectedLineCount > 0 && selectedHasPreorder && !selectedHasStock;
  // 現貨與預購不能同一次結帳送出，要回購物車分開選。
  const hasMixedCart = selectedHasStock && selectedHasPreorder;
  // 現貨購物車這階段走全新改版的結帳頁（取貨方式/付款方式/購物須知）；
  // 預購購物車維持階段1補修後的行為（只有面交），完全不動。
  const isStockCart = selectedHasStock && !hasMixedCart;

  // 現貨目前只有信用卡一種付款方式，直接預設選好。
  useEffect(() => {
    if (isStockCart) setForm((prev) => (prev.paymentMethod === "credit_card" ? prev : { ...prev, paymentMethod: "credit_card" }));
  }, [isStockCart]);

  // 7-11 選店結果：只存在伺服器端簽章 cookie 裡，這裡的 store 只是「畫面
  // 要顯示什麼」的鏡像，不是權威資料——送單時伺服器會自己重新讀 cookie，
  // 不採用這裡的值。cartHash 用來偵測「購物車換過了」，見 checkout.ts 的
  // computeStockCartHashClient() 跟伺服器端同一套算法。
  const [store, setStore] = useState<SelectedStoreInfo | null>(null);
  const [stockCartHash, setStockCartHash] = useState("");
  const [storeChecked, setStoreChecked] = useState(false);
  const [storeSelectionError, setStoreSelectionError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function run() {
      if (!stockSelectedItems.length) {
        if (!cancelled) {
          setStore(null);
          setStockCartHash("");
          setStoreChecked(true);
        }
        return;
      }
      const hash = await computeStockCartHashClient(
        stockSelectedItems.map((item) => ({ productId: item.productId, quantity: item.quantity })),
      );
      if (cancelled) return;
      setStockCartHash(hash);
      try {
        const response = await fetch(`/api/checkout/convenience-store/selection?cartHash=${encodeURIComponent(hash)}`, {
          cache: "no-store",
        });
        const result = await response.json().catch(() => null) as { ok?: boolean; store?: SelectedStoreInfo | null } | null;
        if (!cancelled) setStore(result?.store || null);
      } catch {
        if (!cancelled) setStore(null);
      } finally {
        if (!cancelled) setStoreChecked(true);
      }
    }
    run();
    return () => {
      cancelled = true;
    };
    // stockSelectedItems 是 useMemo 算出來的陣列，內容（商品/數量）變了
    // 才會換參照，拿它當依賴跟拿「序列化後的字串」效果一樣、但不用每次
    // render 都重新序列化。
  }, [stockSelectedItems]);

  // 從 ECPay 選店流程導回來時，callback 路由會在失敗時帶上
  // ?storeSelectionError=1；成功時不會帶任何旗標（直接重新整理頁面，
  // 上面那個 effect 會自己重新打一次 selection API 拿到新門市）。
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("storeSelectionError") === "1") {
      setStoreSelectionError(true);
      url.searchParams.delete("storeSelectionError");
      router.replace(url.pathname + (url.searchParams.toString() ? `?${url.searchParams.toString()}` : ""), { scroll: false });
    }
  }, [router]);

  // 按送出但欄位有問題時，自動捲到畫面上第一個錯誤訊息（由上到下），
  // 並把游標放到該欄位的輸入框，客人第一時間就知道哪裡要修正。
  const [scrollToErrorTick, setScrollToErrorTick] = useState(0);
  useEffect(() => {
    if (!scrollToErrorTick) return;
    const frame = window.requestAnimationFrame(() => {
      const firstError = document.querySelector<HTMLElement>("[data-field-error]");
      if (!firstError) return;
      firstError.scrollIntoView({ behavior: "smooth", block: "center" });
      // 只有「文字輸入欄」的錯誤才聚焦（錯誤訊息和輸入框在同一個 label 裡）；
      // 選店、付款方式、勾選同意這類只捲動到位置，不亂聚焦別的欄位。
      const field = firstError.closest("label")?.querySelector<HTMLElement>("input:not([type=checkbox]):not([type=radio]), textarea");
      if (field) field.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [scrollToErrorTick]);

  // 從選店頁回來時，把導走前暫存的表單資料還原（只還原一次）。
  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(CHECKOUT_DRAFT_KEY);
      if (!raw) return;
      window.sessionStorage.removeItem(CHECKOUT_DRAFT_KEY);
      const saved = JSON.parse(raw) as Partial<CheckoutForm>;
      if (saved && typeof saved === "object") {
        setForm((current) => ({
          ...current,
          ...saved,
          ...(initialCustomer?.name ? { customerName: initialCustomer.name } : {}),
          ...(initialCustomer?.phone ? { customerPhone: initialCustomer.phone } : {}),
          ...(initialCustomer?.email ? { customerEmail: initialCustomer.email } : {}),
        }));
      }
    } catch {
      // 讀不到就維持空白表單
    }
  }, []);

  useEffect(() => {
    if (!meetupAvailable && form.shippingMethod === "meetup") {
      setForm((current) => ({
        ...current,
        shippingMethod: "",
        meetupConfirmed: false,
      }));
      setErrors((current) => ({
        ...current,
        shippingMethod: "",
        meetupConfirmed: "",
      }));
    }
  }, [form.shippingMethod, meetupAvailable]);

  function update<K extends keyof CheckoutForm>(key: K, value: CheckoutForm[K]) {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if ((key === "customerName" || key === "customerPhone" || key === "sameAsCustomer") && next.sameAsCustomer) {
        next.recipientName = next.customerName;
        next.recipientPhone = next.customerPhone;
      }
      return next;
    });
    setSubmitError("");
    setErrors((current) => ({ ...current, [key]: "" }));
  }

  function selectShippingMethod(method: ShippingMethod) {
    if (method === "meetup" && !meetupAvailable) return;
    setForm((current) => ({
      ...current,
      shippingMethod: method,
      meetupConfirmed: method === "meetup" ? current.meetupConfirmed : false,
    }));
    setSubmitError("");
    setErrors((current) => ({
      ...current,
      shippingMethod: "",
      shippingAddress: "",
      meetupConfirmed: "",
    }));
  }

  function selectPaymentMethod(method: PaymentMethod) {
    update("paymentMethod", method);
  }

  function handleSelectStore() {
    if (!stockCartHash) return;
    // 選店會整頁導去綠界再導回來，頁面重新載入會讓表單清空，所以導走前
    // 先把已填的資料暫存在這個分頁的 sessionStorage（回來後讀取並立刻
    // 刪除）。疑似信用卡號的欄位一律不存（安全規則 1）。
    try {
      const safe = (value: string) => (containsCreditCardNumber(value) ? "" : value);
      const draftToSave: CheckoutForm = {
        ...form,
        customerName: safe(form.customerName),
        customerEmail: safe(form.customerEmail),
        recipientName: safe(form.recipientName),
        postalCode: safe(form.postalCode),
        shippingAddress: safe(form.shippingAddress),
        note: safe(form.note),
        shippingMethod: "convenience_store",
      };
      window.sessionStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify(draftToSave));
    } catch {
      // 無痕模式等情況存不了就算了，只是回來要重填
    }
    window.location.href = `/api/checkout/convenience-store/start?cartHash=${encodeURIComponent(stockCartHash)}`;
  }

  async function handleChangeStore() {
    try {
      await fetch("/api/checkout/convenience-store/selection", { method: "DELETE" });
    } finally {
      setStore(null);
    }
  }

  function validate() {
    const nextErrors: Record<string, string> = {};
    if (containsCreditCardNumber(form.note)) nextErrors.note = CREDIT_CARD_DATA_ERROR;
    if (!selectedLineCount) nextErrors.cart = "請至少選擇一件要結帳的商品。";
    if (!form.customerName.trim()) nextErrors.customerName = "請填寫姓名";
    if (!isTaiwanMobile(form.customerPhone)) nextErrors.customerPhone = "請填寫 09 開頭的 10 碼手機";
    if (!isEmail(form.customerEmail)) nextErrors.customerEmail = "請填寫正確 Email";
    if (hasMixedCart) nextErrors.cart = "現貨與預購請分開結帳，請回購物車只選取其中一種。";

    if (isStockCart) {
      const nameError = validateEcpayReceiverName(form.recipientName);
      if (nameError) nextErrors.recipientName = nameError;
      const phoneError = validateEcpayReceiverPhone(form.recipientPhone);
      if (phoneError) nextErrors.recipientPhone = phoneError;
      if (!store) nextErrors.store = "請先選擇 7-11 門市";
      if (form.paymentMethod !== "credit_card") nextErrors.paymentMethod = "請選擇付款方式";
      if (!form.shoppingNoticeAgreed) nextErrors.shoppingNotice = "請先閱讀並勾選同意購物須知";
    } else {
      if (!form.recipientName.trim()) nextErrors.recipientName = "請填寫收件人姓名";
      if (!isTaiwanMobile(form.recipientPhone)) nextErrors.recipientPhone = "請填寫 09 開頭的 10 碼手機";
      if (!form.shippingMethod) nextErrors.shippingMethod = "請選擇配送方式";
      if (form.shippingMethod === "convenience_store") nextErrors.shippingMethod = "門市選擇功能尚未啟用，暫時不能送出 7-11 訂單";
      if (form.shippingMethod === "meetup" && !form.meetupConfirmed) nextErrors.meetupConfirmed = "請先確認 LINE 面交，再勾選確認。";
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError("");
    setBlockedMessage("");
    if (!validate()) {
      // 驗證沒過：等錯誤訊息畫出來後，自動捲到第一個有問題的欄位
      setScrollToErrorTick((tick) => tick + 1);
      return;
    }
    if (submitting) return;

    setSubmitting(true);
    try {
      const submitDraft = isStockCart ? { ...draft, shipping: { ...draft.shipping, method: "convenience_store" as ShippingMethod } } : draft;
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(submitDraft),
      });
      const result = await response.json().catch(() => null) as {
        ok?: boolean;
        error?: string;
        blocked?: boolean;
        checkoutGroupId?: string | null;
        orders?: Array<{ orderNo?: string; orderType?: string; total?: number; shippingFee?: number; paymentStatus?: string; shippingStatus?: string }>;
        order?: { orderNo?: string; orderType?: string; total?: number; shippingFee?: number; paymentStatus?: string; shippingStatus?: string };
      } | null;

      // 未登入（session 在填表期間過期等情況）：導去登入頁，登入後回結帳頁；
      // 購物車放在 localStorage，不受這次請求失敗影響。
      if (response.status === 401) {
        window.location.href = `/login?next=${encodeURIComponent("/checkout")}`;
        return;
      }
      // 黑名單擋單：顯示在表單上方的專用提示，不是一般的送出失敗訊息。
      if (response.status === 403 && result?.blocked) {
        setBlockedMessage(result.error || "此訂單無法成立，請聯繫客服。");
        setSubmitting(false);
        return;
      }

      const createdOrders = Array.isArray(result?.orders) && result.orders.length
        ? result.orders
        : result?.order
          ? [result.order]
          : [];
      if (!response.ok || !result?.ok || !createdOrders.some((order) => order.orderNo)) {
        throw new Error(result?.error || "訂單建立失敗，請稍後再試。");
      }

      clearSelectedItems();

      // 信用卡：建單後直接導去綠界付款頁（卡號只會輸入在綠界的頁面，
      // 本站完全不接觸）。導走後的狀態與重新付款都在訂單成功頁。
      const firstOrderNo = createdOrders[0]?.orderNo || "";
      if (
        isStockCart &&
        form.paymentMethod === "credit_card" &&
        firstOrderNo &&
        result.checkoutGroupId
      ) {
        window.location.href = `/api/payments/ecpay/start?orderNo=${encodeURIComponent(firstOrderNo)}&group=${encodeURIComponent(result.checkoutGroupId)}`;
        return;
      }

      const totalAmount = createdOrders.reduce((sum, order) => sum + Number(order.total || 0), 0);
      const shippingFeeAmount = createdOrders.reduce((sum, order) => sum + Number(order.shippingFee || 0), 0);
      const params = new URLSearchParams({
        orderNos: createdOrders.map((order) => order.orderNo).filter(Boolean).join(","),
        orders: JSON.stringify(createdOrders.map((order) => ({
          orderNo: order.orderNo || "",
          orderType: order.orderType || "",
          total: Number(order.total || 0),
        }))),
        total: String(totalAmount || draft.amounts.totalAmount),
        shippingFee: String(shippingFeeAmount || draft.amounts.shippingFee || 0),
        paymentStatus: createdOrders[0]?.paymentStatus || "pending",
        shippingStatus: createdOrders[0]?.shippingStatus || "pending",
        shippingMethod: submitDraft.shipping.method,
      });
      if (result.checkoutGroupId) params.set("checkoutGroupId", result.checkoutGroupId);
      if (isStockCart && store) {
        params.set("storeName", store.storeName);
        params.set("storeId", store.storeId);
        params.set("storeAddress", store.storeAddress);
      }
      router.push(`/order-success?${params.toString()}`);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "訂單建立失敗，請稍後再試。");
      setSubmitting(false);
    }
  }

  if (!items.length || !selectedLineCount) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <section className="rounded-3xl border-2 border-penguin-peach bg-white p-8 text-center shadow-sm">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-penguin-pink-light text-penguin-pink-dark">
            <ShoppingBasket size={26} />
          </div>
          <h1 className="mt-5 text-2xl font-black text-penguin-gray">{items.length ? "尚未選擇結帳商品" : "購物車是空的"}</h1>
          <p className="mt-2 text-sm font-bold text-gray-500">{items.length ? "請回到購物車勾選這次要結帳的商品。" : "請先挑選商品，再回來填寫結帳資料。"}</p>
          <Link href={items.length ? "/cart" : "/category/in_stock"} className="mt-6 inline-flex h-11 items-center rounded-full bg-penguin-pink-dark px-6 text-sm font-black text-white shadow-md">
            {items.length ? "返回購物車" : "前往商品列表"}
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6">
        <p className="text-xs font-black text-penguin-pink-dark">結帳流程</p>
        <h1 className="mt-1 text-3xl font-black text-penguin-gray sm:text-4xl">結帳</h1>
        <p className="mt-2 text-sm font-bold text-gray-500">目前為測試結帳，不會串接正式付款或物流。</p>
        <Link href="/cart" className="mt-3 inline-flex items-center gap-1.5 text-sm font-black text-penguin-pink-dark transition hover:text-penguin-pink">
          <ArrowLeft size={15} />
          返回購物車
        </Link>
      </div>

      {blockedMessage ? (
        <div className="mb-6 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold leading-6 text-red-600">
          <AlertCircle className="mt-0.5 shrink-0" size={16} />
          {blockedMessage}
        </div>
      ) : null}

      {hasMixedCart ? (
        <div className="mb-6 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold leading-6 text-red-600">
          <AlertCircle className="mt-0.5 shrink-0" size={16} />
          現貨與預購請分開結帳，請回購物車只選取其中一種。
        </div>
      ) : null}

      {isStockCart && storeSelectionError ? (
        <div className="mb-6 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold leading-6 text-red-600">
          <AlertCircle className="mt-0.5 shrink-0" size={16} />
          門市選擇失敗，請重新選擇一次。
        </div>
      ) : null}

      <form className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]" onSubmit={handleSubmit}>
        <section className="space-y-6 rounded-3xl border-2 border-penguin-peach bg-white/95 p-5 shadow-sm sm:p-7">
          <FormSection title="聯絡資料">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput label="姓名" value={form.customerName} onChange={(value) => update("customerName", value)} error={errors.customerName} placeholder="請輸入姓名" locked={lockName} />
              <TextInput label="手機" value={form.customerPhone} onChange={(value) => update("customerPhone", value)} error={errors.customerPhone} placeholder="0912345678" locked={lockPhone} />
              <div className="sm:col-span-2">
                <TextInput label="Email" type="email" value={form.customerEmail} onChange={(value) => update("customerEmail", value)} error={errors.customerEmail} placeholder="hello@example.com" locked={lockEmail} />
              </div>
            </div>
          </FormSection>

          <Separator />

          <FormSection title="收件資料">
            <div className="flex justify-end">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-penguin-pink-light px-3 py-1.5 text-xs font-black text-penguin-gray">
                <input
                  type="checkbox"
                  checked={form.sameAsCustomer}
                  onChange={(event) => update("sameAsCustomer", event.target.checked)}
                  className="h-4 w-4 accent-penguin-pink-dark"
                />
                同聯絡人
              </label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput label="收件人姓名" value={form.recipientName} onChange={(value) => update("recipientName", value)} error={errors.recipientName} />
              <TextInput label="收件人手機" value={form.recipientPhone} onChange={(value) => update("recipientPhone", value)} error={errors.recipientPhone} />
            </div>
            {isStockCart ? (
              <p className="text-xs font-bold leading-5 text-gray-400">取貨時超商會核對收件人姓名，請填寫與證件相同的姓名。</p>
            ) : null}
          </FormSection>

          <Separator />

          {isStockCart ? (
            <FormSection title="取貨方式">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border-2 border-penguin-pink-dark bg-penguin-pink-light p-4">
                  <span className="block text-sm font-black text-penguin-gray">7-11 超商取貨</span>
                  <span className="mt-1 block text-xs font-bold text-gray-500">店到店，寄到你選的 7-11 門市。不提供取貨付款。</span>
                </div>
                <div className="rounded-2xl border-2 border-penguin-peach bg-white p-4">
                  {store ? (
                    <>
                      <span className="block text-sm font-black text-penguin-gray">7-ELEVEN｜{store.storeName}（{store.storeId}）</span>
                      <span className="mt-1 block text-xs font-bold text-gray-500">{store.storeAddress}</span>
                      <button
                        type="button"
                        onClick={handleChangeStore}
                        className="mt-3 inline-flex h-9 items-center rounded-full border-2 border-penguin-pink px-4 text-xs font-black text-penguin-pink-dark transition hover:bg-penguin-pink-light"
                      >
                        更換門市
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="block text-sm font-black text-gray-400">尚未選擇 7-11 門市</span>
                      <button
                        type="button"
                        disabled={!storeChecked || !stockCartHash}
                        onClick={handleSelectStore}
                        className="mt-3 inline-flex h-9 items-center rounded-full bg-penguin-pink-dark px-4 text-xs font-black text-white transition hover:bg-penguin-pink disabled:cursor-wait disabled:bg-gray-300"
                      >
                        選擇門市（開啟地圖）
                      </button>
                    </>
                  )}
                </div>
              </div>
              <FieldError message={errors.store} />
              <p className="text-xs font-bold leading-5 text-gray-400">
                包裹到店後，超商會以簡訊或 App 通知取貨，取貨期限以超商通知為準。逾期未取，包裹會退回。
              </p>
            </FormSection>
          ) : (
            <FormSection title="配送方式">
              <div className="grid gap-3">
                {[
                  { value: "convenience_store", label: "7-11 超商取貨", note: "門市選擇功能尚未啟用" },
                  {
                    value: "meetup",
                    label: "面交",
                    note: meetupAvailable ? "請先透過 LINE 確認面交時間與地點" : "現貨商品不提供面交。",
                    disabled: !meetupAvailable,
                  },
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    disabled={option.disabled}
                    onClick={() => selectShippingMethod(option.value as ShippingMethod)}
                    className={`rounded-2xl border-2 p-4 text-left transition ${
                      form.shippingMethod === option.value
                        ? "border-penguin-pink-dark bg-penguin-pink-light"
                        : option.disabled
                          ? "cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400 opacity-70"
                          : "border-penguin-peach bg-white hover:border-penguin-pink"
                    }`}
                  >
                    <span className={`block text-sm font-black ${option.disabled ? "text-gray-400" : "text-penguin-gray"}`}>{option.label}</span>
                    <span className={`mt-1 block text-xs font-bold ${option.disabled ? "text-gray-400" : "text-gray-500"}`}>{option.note}</span>
                  </button>
                ))}
              </div>
              <FieldError message={errors.shippingMethod} />

              {form.shippingMethod === "convenience_store" ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold leading-6 text-amber-700">
                  門市選擇功能尚未啟用。下一階段串接物流前，不會建立正式超商取貨訂單。
                </div>
              ) : null}

              {form.shippingMethod === "meetup" ? (
                <div className="space-y-3 rounded-2xl border border-penguin-pink/40 bg-penguin-pink-light/60 p-4 text-sm font-bold leading-6 text-penguin-gray">
                  <p>面交不會自動預約地點或時間，請先透過 LINE 與小企鵝確認後再送出訂單。</p>
                  <label className="inline-flex cursor-pointer items-start gap-2 text-sm font-black text-penguin-gray">
                    <input
                      type="checkbox"
                      checked={form.meetupConfirmed}
                      onChange={(event) => update("meetupConfirmed", event.target.checked)}
                      className="mt-1 h-4 w-4 shrink-0 accent-penguin-pink-dark"
                    />
                    我已經透過 LINE 確認面交方式
                  </label>
                  <FieldError message={errors.meetupConfirmed} />
                </div>
              ) : null}
            </FormSection>
          )}

          <Separator />

          {isStockCart ? (
            <FormSection title="付款方式">
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  { value: "credit_card" as PaymentMethod, label: "信用卡", note: "Visa、MasterCard、JCB。不加收刷卡手續費。" },
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => selectPaymentMethod(option.value)}
                    className={`rounded-2xl border-2 p-4 text-left transition ${
                      form.paymentMethod === option.value
                        ? "border-penguin-pink-dark bg-penguin-pink-light"
                        : "border-penguin-peach bg-white hover:border-penguin-pink"
                    }`}
                  >
                    <span className="block text-sm font-black text-penguin-gray">{option.label}</span>
                    <span className="mt-1 block text-xs font-bold text-gray-500">{option.note}</span>
                  </button>
                ))}
              </div>
              <FieldError message={errors.paymentMethod} />

              {form.paymentMethod === "credit_card" ? (
                <div className="rounded-2xl border border-penguin-pink/40 bg-penguin-pink-light/60 p-4 text-sm font-bold leading-6 text-penguin-gray">
                  按「前往付款」後會進入綠界科技的付款頁，在那裡輸入卡號。本站不會儲存你的信用卡資料。
                </div>
              ) : null}
            </FormSection>
          ) : (
            <FormSection title="付款方式">
              <div className="rounded-2xl border border-penguin-peach bg-penguin-cream/70 p-4 text-sm font-bold leading-6 text-gray-600">
                測試階段，尚未啟用付款。信用卡與 LINE Pay 將於正式上線前串接。
              </div>
            </FormSection>
          )}

          <Separator />

          <FormSection title="備註">
            <textarea
              value={form.note}
              onChange={(event) => update("note", event.target.value)}
              rows={4}
              className="w-full rounded-2xl border-2 border-penguin-peach bg-white px-4 py-3 text-sm font-bold text-penguin-gray outline-none transition focus:border-penguin-pink"
              placeholder="有需要提醒小企鵝的事情可以寫在這裡"
            />
            <FieldError message={errors.note} />
            <p className="text-xs font-bold text-gray-400">請勿填寫信用卡資料。</p>
          </FormSection>

          {isStockCart ? (
            <>
              <Separator />
              <FormSection title="購物須知">
                <div className="space-y-2 rounded-2xl border border-penguin-peach bg-penguin-cream/70 p-4 text-sm font-bold leading-6 text-gray-600">
                  <p>付款完成後，我們會盡快安排出貨。</p>
                  <p>商品如有瑕疵或寄錯，由本店負責處理。</p>
                  <p>
                    依法享有七天鑑賞期，退貨運費由買家負擔。
                    <Link href="/returns" target="_blank" className="font-bold text-penguin-pink-dark underline">
                      詳見退換貨說明
                    </Link>
                  </p>
                  <p>超商取貨逾期未取，包裹退回後會全額退款，約 2～3 週入帳。</p>
                  <p>逾期未取貨累計 3 次者，本店得停止其購物。</p>
                </div>
                <label className="inline-flex cursor-pointer items-start gap-2 text-sm font-black text-penguin-gray">
                  <input
                    type="checkbox"
                    checked={form.shoppingNoticeAgreed}
                    onChange={(event) => update("shoppingNoticeAgreed", event.target.checked)}
                    className="mt-1 h-4 w-4 shrink-0 accent-penguin-pink-dark"
                  />
                  我已閱讀並同意以上購物須知。
                </label>
                <FieldError message={errors.shoppingNotice} />
              </FormSection>
            </>
          ) : null}
        </section>

        <aside className="lg:sticky lg:top-28 lg:self-start">
          <div className="rounded-3xl border-2 border-penguin-peach bg-white p-5 shadow-xl">
            <h2 className="text-lg font-black text-penguin-gray">訂單摘要</h2>
            <div className="mt-4 space-y-4">
              {draft.items.map((item) => (
                <div key={`${item.productId}:${item.variantId || "base"}`} className="flex gap-3 border-b border-penguin-peach/70 pb-4 last:border-b-0">
                  <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl bg-penguin-pink-light text-xl font-black text-penguin-pink-dark">
                    {item.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.image} alt={item.productName} className="h-full w-full object-cover" />
                    ) : "P"}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-black leading-5 text-penguin-gray">{item.productName}</p>
                    {item.variantSpec ? <p className="mt-1 text-xs font-black text-penguin-pink-dark">規格：{item.variantSpec}</p> : null}
                    <p className="mt-1 text-xs font-bold text-gray-500">{formatPrice(item.unitPrice)} × {item.quantity}</p>
                  </div>
                  <p className="shrink-0 text-sm font-black text-penguin-gray">{formatPrice(item.subtotal)}</p>
                </div>
              ))}
            </div>

            <div className="mt-5 space-y-2 border-t border-penguin-peach pt-4 text-sm font-bold text-gray-500">
              <div className="flex justify-between gap-4">
                <span>商品小計</span>
                <span>{formatPrice(draft.amounts.subtotal)}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span>運費</span>
                <span>{formatPrice(draft.amounts.shippingFee)}</span>
              </div>
              {showFreeShippingHint ? (
                <p className="text-xs font-bold text-penguin-pink-dark">
                  再買 {formatPrice(amountUntilFreeShipping)} 即可免運
                </p>
              ) : null}
              <div className="flex justify-between gap-4">
                <span>優惠</span>
                <span>-{formatPrice(draft.amounts.discountAmount)}</span>
              </div>
              <div className="flex justify-between gap-4 border-t border-penguin-peach pt-3 text-lg font-black text-penguin-gray">
                <span>總計</span>
                <span className="text-penguin-pink-dark">{formatPrice(draft.amounts.totalAmount)}</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || hasMixedCart}
              className="mt-5 h-12 w-full rounded-full bg-penguin-pink-dark px-5 text-sm font-black text-white shadow-md transition hover:bg-penguin-pink disabled:cursor-wait disabled:bg-gray-300"
            >
              {submitting
                ? "建立訂單中..."
                : isStockCart
                  ? "前往付款"
                  : "送出訂單"}
            </button>
            <Link
              href="/cart"
              className="mt-3 flex h-11 w-full items-center justify-center rounded-full border-2 border-penguin-pink bg-white px-5 text-sm font-black text-penguin-pink-dark transition hover:bg-penguin-pink-light"
            >
              返回購物車
            </Link>
            <p className="mt-3 text-center text-xs font-bold text-gray-400">
              送出訂單即表示同意
              <Link href="/returns" target="_blank" className="font-bold text-penguin-pink-dark underline">
                退換貨說明
              </Link>
              與
              <Link href="/privacy" target="_blank" className="font-bold text-penguin-pink-dark underline">
                隱私權政策
              </Link>
            </p>
            {errors.cart ? <FieldError message={errors.cart} /> : null}
            {submitError ? (
              <p className="mt-3 rounded-2xl bg-red-50 px-3 py-2 text-xs font-black leading-5 text-red-600">{submitError}</p>
            ) : isStockCart ? (
              <p className="mt-3 flex items-start gap-2 text-xs font-bold leading-5 text-gray-400">
                <AlertCircle className="mt-0.5 shrink-0" size={14} />
                送出訂單即表示你同意購物須知。付款與金流由綠界科技處理。
              </p>
            ) : (
              <p className="mt-3 flex items-start gap-2 text-xs font-bold leading-5 text-gray-400">
                <AlertCircle className="mt-0.5 shrink-0" size={14} />
                付款與物流仍是測試階段。送出後會建立待付款訂單。
              </p>
            )}
          </div>
        </aside>
      </form>
    </main>
  );
}
