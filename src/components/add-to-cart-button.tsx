"use client";

import { ClipboardList, ShoppingBasket } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useCart } from "@/components/cart-provider";
import { useAddToPreorderList } from "@/components/use-add-to-preorder-list";
import { formatPrice, Product, ProductVariant } from "@/lib/products";

type AddToCartButtonProps = {
  product: Product;
  // 選中的規格變了就通知外層（products/[id]/page.tsx 透過
  // ProductDetailInteractive 拿去同步 ProductGallery 要不要自動切圖）。
  // 不是必填——這個元件本身不依賴它，單純商品詳情頁以外如果有別的地方
  // 重用這個按鈕，不傳也完全正常運作。
  onVariantChange?: (variantId: string | undefined) => void;
};

function isVariantAvailable(variant: ProductVariant, isPreorder: boolean) {
  return variant.status === "active" && ((isPreorder && variant.stockQuantity === null) || Number(variant.stockQuantity ?? 0) > 0);
}

function variantDisplayPrice(product: Product, variant: ProductVariant | null) {
  return Number(variant?.price ?? product.price ?? 0);
}

// 還沒選規格時，單一代表價格不準——改顯示「這個商品全部規格」的價格
// 範圍，故意納入售完的規格一起算（讓客人看到完整區間，不是只看現在
// 買得到的那幾個），不是用 pickDisplayVariant 那種「挑一個代表規格」
// 的邏輯。
function variantPriceRange(variants: ProductVariant[]) {
  if (!variants.length) return null;
  const prices = variants.map((variant) => Number(variant.price ?? 0));
  return { min: Math.min(...prices), max: Math.max(...prices) };
}

function maxPurchasableQuantity(product: Product, variant: ProductVariant | null) {
  const value = variant ? variant.stockQuantity : product.stock_quantity;
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : null;
}

export function AddToCartButton({ product, onVariantChange }: AddToCartButtonProps) {
  const { addProduct, openCart } = useCart();
  const { addToPreorderList, submitting } = useAddToPreorderList();
  const isPreorder = product.productType === "preorder";
  const variants = useMemo(() => (product.variants || []).slice().sort((a, b) => a.sortOrder - b.sortOrder), [product.variants]);
  const purchasableVariants = variants.filter((variant) => isVariantAvailable(variant, isPreorder));
  const hasMultipleVariants = variants.length > 1;
  const onlyVariant = variants.length === 1 ? variants[0] : null;
  const [selectedVariantId, setSelectedVariantId] = useState<string>(onlyVariant?.id || "");
  const [quantity, setQuantity] = useState(1);
  const [message, setMessage] = useState("");
  const selectedVariant = variants.find((variant) => variant.id === selectedVariantId) || onlyVariant;
  const disabledProduct = product.status === "sold_out" || product.status === "hidden";
  const selectedUnavailable = selectedVariant ? !isVariantAvailable(selectedVariant, isPreorder) : false;
  const needsVariant = hasMultipleVariants && !selectedVariant;
  const price = variantDisplayPrice(product, selectedVariant || null);
  // 特價現在看的是「使用者目前選中的規格」有沒有填原價，不是商品層級
  // 的 product.original_price——同一個商品不同規格的特價可能不一樣。
  const displayOriginalPrice = selectedVariant ? selectedVariant.originalPrice : product.original_price;
  // 預購商品一律不顯示劃線原價（Part E3）：就算舊資料還留著
  // original_price，也不當作特價呈現，只有現貨商品會顯示。
  const hasSalePrice = !isPreorder && typeof displayOriginalPrice === "number" && displayOriginalPrice > price;
  // 還沒選規格、且各規格價格不一樣時顯示「NT$最低 ~ 最高」；剛好同價
  // 就不顯示範圍（退回上面單一價格的顯示），劃線原價在顯示範圍時刻意
  // 不顯示——不同規格的原價/特價可能不一樣，選定規格後才正常顯示。
  const priceRange = needsVariant ? variantPriceRange(variants) : null;
  const showPriceRange = !!priceRange && priceRange.min !== priceRange.max;
  const maxQuantity = maxPurchasableQuantity(product, selectedVariant || null);
  // 規格切換後 maxQuantity 可能變小，store 裡的 quantity 不會自己跟著
  // 變——改成在 render 時算出「真正能用的數量」，不要另外開一個 effect
  // 去把 clamp 後的值寫回 state（那樣會多一輪不必要的重新渲染）。
  const effectiveQuantity = maxQuantity === null ? quantity : Math.min(quantity, Math.max(1, maxQuantity));
  const canIncreaseQuantity = !disabledProduct && !selectedUnavailable && !needsVariant && (maxQuantity === null || effectiveQuantity < maxQuantity);
  const canDecreaseQuantity = effectiveQuantity > 1;

  useEffect(() => {
    onVariantChange?.(selectedVariant?.id);
  }, [selectedVariant?.id, onVariantChange]);

  function updateQuantity(nextQuantity: number) {
    const normalized = Math.max(1, Math.floor(nextQuantity));
    setQuantity(maxQuantity === null ? normalized : Math.min(normalized, Math.max(1, maxQuantity)));
    setMessage("");
  }

  async function handleAdd() {
    if (disabledProduct) return;
    if (needsVariant) {
      setMessage("請先選擇規格");
      return;
    }
    if (selectedUnavailable) {
      setMessage("這個規格已售完");
      return;
    }
    if (isPreorder) {
      const result = await addToPreorderList({
        productId: product.supabaseId,
        variantId: selectedVariant?.id || null,
        quantity: effectiveQuantity,
      });
      setMessage(result.ok ? "" : result.message);
      return;
    }
    const added = addProduct(product, selectedVariant || null, effectiveQuantity);
    setMessage(added ? "" : "已達可購買數量上限");
    if (added) openCart();
  }

  return (
    <div className="space-y-4 rounded-3xl border-2 border-penguin-peach bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-black text-penguin-pink-dark">價格</p>
          <div className="mt-1 flex flex-wrap items-baseline gap-2">
            {showPriceRange && priceRange ? (
              <p className="text-3xl font-black text-[#ec4899]">{formatPrice(priceRange.min)} ~ {formatPrice(priceRange.max)}</p>
            ) : (
              <>
                <p className="text-3xl font-black text-[#ec4899]">{formatPrice(price)}</p>
                {hasSalePrice ? (
                  <p className="text-base font-bold text-gray-400 line-through">{formatPrice(displayOriginalPrice as number)}</p>
                ) : null}
              </>
            )}
          </div>
        </div>
        {selectedVariant?.stockQuantity != null ? (
          <p className="rounded-full bg-penguin-cream px-3 py-1 text-xs font-black text-gray-500">
            庫存：{selectedVariant.stockQuantity}
          </p>
        ) : null}
      </div>

      {variants.length ? (
        <div>
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 className="text-sm font-black text-penguin-gray">規格</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {variants.map((variant) => {
              const selected = selectedVariantId === variant.id || (!selectedVariantId && onlyVariant?.id === variant.id);
              const available = isVariantAvailable(variant, isPreorder);
              return (
                <button
                  key={variant.id}
                  type="button"
                  disabled={!available}
                  onClick={() => {
                    setSelectedVariantId(variant.id);
                    setMessage("");
                  }}
                  className={`inline-flex min-h-11 items-center justify-center rounded-full border-2 px-4 py-2 text-sm font-black transition ${
                    selected
                      ? "border-penguin-pink-dark bg-penguin-pink text-penguin-gray shadow-sm"
                      : "border-penguin-peach bg-white text-penguin-gray hover:border-penguin-pink"
                  } disabled:cursor-not-allowed disabled:border-stone-200 disabled:bg-stone-100 disabled:text-stone-400`}
                >
                  {variant.spec}
                  {!available ? <span className="ml-2 text-[11px]">售完</span> : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 className="text-sm font-black text-penguin-gray">數量</h2>
        </div>
        <div className="inline-flex h-11 items-center overflow-hidden rounded-full border-2 border-penguin-pink bg-white shadow-sm">
          <button
            type="button"
            disabled={!canDecreaseQuantity || disabledProduct || selectedUnavailable || needsVariant}
            className="grid h-full w-11 place-items-center text-lg font-black text-penguin-pink-dark transition hover:bg-penguin-pink-light disabled:cursor-not-allowed disabled:text-gray-300"
            onClick={() => updateQuantity(quantity - 1)}
            aria-label="減少數量"
          >
            -
          </button>
          <span className="min-w-12 px-3 text-center text-sm font-black text-penguin-gray">{effectiveQuantity}</span>
          <button
            type="button"
            disabled={!canIncreaseQuantity}
            className="grid h-full w-11 place-items-center text-lg font-black text-penguin-pink-dark transition hover:bg-penguin-pink-light disabled:cursor-not-allowed disabled:text-gray-300"
            onClick={() => updateQuantity(quantity + 1)}
            aria-label="增加數量"
          >
            +
          </button>
        </div>
      </div>

      <button
        type="button"
        disabled={disabledProduct || selectedUnavailable || needsVariant || submitting || (!purchasableVariants.length && variants.length > 0)}
        onClick={handleAdd}
        className={
          isPreorder
            ? "inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border-2 border-[#e8cc5c] bg-[#fff9df] px-5 text-sm font-black text-penguin-gray shadow-md transition hover:bg-[#fef3c0] disabled:cursor-not-allowed disabled:border-gray-200 disabled:bg-gray-100 disabled:text-gray-400"
            : "inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-penguin-pink-dark px-5 text-sm font-black text-white shadow-md transition hover:bg-penguin-pink disabled:cursor-not-allowed disabled:bg-gray-300"
        }
      >
        {isPreorder ? <ClipboardList size={17} /> : <ShoppingBasket size={17} />}
        {disabledProduct || selectedUnavailable || (!purchasableVariants.length && variants.length > 0)
          ? "暫時無法購買"
          : needsVariant
            ? "請先選擇規格"
            : isPreorder
              ? "加入預購清單"
              : "加入購物車"}
      </button>

      {message ? <p className="text-center text-xs font-black text-penguin-pink-dark">{message}</p> : null}
    </div>
  );
}
