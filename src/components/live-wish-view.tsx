"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Wish = {
  id: string;
  content: string;
  imageUrl: string | null;
  isMine: boolean;
  isHidden: boolean;
  likeCount: number;
  likedByMe: boolean;
  wisherName: string;
};

type SortMode = "new" | "likes";

type WishSession = { id: string; name: string };

const MAX_CONTENT_LENGTH = 200;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

// 沒附圖片的願望用純色塊顯示——顏色用願望 id 做簡單 hash 取其中一種
// 粉彩色，不是使用者可選的設定，純粹讓色塊之間有點變化、不要每一個都
// 長一樣。
const PASTEL_COLORS = ["#fde2e4", "#e2ece9", "#fff1d6", "#e2d7f5", "#d8eef7", "#fde8d0"];

function colorForWish(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return PASTEL_COLORS[hash % PASTEL_COLORS.length];
}

function WishTile({ wish, onOpen }: { wish: Wish; onOpen: (wish: Wish) => void }) {
  const mineRing = wish.isMine ? "ring-2 ring-amber-400" : "";
  return (
    <button
      type="button"
      onClick={() => onOpen(wish)}
      className={`relative aspect-square w-full overflow-hidden rounded-xl border border-penguin-peach text-left ${mineRing}`}
    >
      {wish.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={wish.imageUrl} alt="" className="h-full w-full object-cover" />
      ) : (
        <div
          className="flex h-full w-full items-center justify-center overflow-hidden p-2"
          style={{ backgroundColor: colorForWish(wish.id) }}
        >
          <p className="line-clamp-4 text-center text-xs font-bold text-penguin-gray">{wish.content}</p>
        </div>
      )}
      {wish.isHidden ? (
        <span className="absolute left-1 top-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white">
          審核中／已隱藏
        </span>
      ) : null}
    </button>
  );
}

export function LiveWishView({ token }: { token: string }) {
  const [content, setContent] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState("");
  const [myDisplayName, setMyDisplayName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  const [wishes, setWishes] = useState<Wish[]>([]);
  const [sort, setSort] = useState<SortMode>("new");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [poolError, setPoolError] = useState("");
  // null＝還在載入中／讀取失敗；{id, name}＝目前這場；"none"＝API 確認
  // 過沒有任何可歸屬的場次（既沒連線中也沒即將到來）——這三種狀態要
  // 分清楚，不能用同一個 null 代表「還沒載入」跟「確定沒有場次」，不然
  // 畫面會在載入中那一瞬間就誤顯示「目前沒有開放許願的連線」。
  const [session, setSession] = useState<WishSession | "none" | null>(null);

  const [lightboxWish, setLightboxWish] = useState<Wish | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadPool = useCallback(
    async (targetPage: number, targetSort: SortMode, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setPoolError("");
      try {
        const response = await fetch(
          `/api/live/wish?token=${encodeURIComponent(token)}&sort=${targetSort}&page=${targetPage}`,
          { cache: "no-store" },
        );
        const result = (await response.json().catch(() => null)) as
          | { ok?: boolean; error?: string; session?: WishSession | null; wishes?: Wish[]; hasMore?: boolean; myDisplayName?: string }
          | null;
        if (!response.ok || !result?.ok) throw new Error(result?.error || "許願池讀取失敗，請稍後再試。");
        setSession(result.session || "none");
        setWishes((prev) => (append ? [...prev, ...(result.wishes || [])] : result.wishes || []));
        setHasMore(Boolean(result.hasMore));
        setMyDisplayName(result.myDisplayName || "匿名");
      } catch (error) {
        setPoolError(error instanceof Error ? error.message : "許願池讀取失敗，請稍後再試。");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [token],
  );

  useEffect(() => {
    loadPool(1, sort, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在首次掛載跑一次，切換排序另外處理
  }, []);

  function handleSortChange(next: SortMode) {
    if (next === sort) return;
    setSort(next);
    setPage(1);
    loadPool(1, next, false);
  }

  function handleLoadMore() {
    const nextPage = page + 1;
    setPage(nextPage);
    loadPool(nextPage, sort, true);
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setFormError("圖片格式只接受 JPG、PNG、WebP。");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setFormError("圖片大小不能超過 5MB。");
      return;
    }
    setFormError("");
    setImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
  }

  function handleRemoveImage() {
    setImageFile(null);
    setImagePreviewUrl("");
  }

  async function handleSubmit() {
    setFormError("");
    const trimmed = content.trim();
    if (!trimmed) {
      setFormError("請輸入願望內容。");
      return;
    }
    if (trimmed.length > MAX_CONTENT_LENGTH) {
      setFormError(`願望內容請在 ${MAX_CONTENT_LENGTH} 字以內。`);
      return;
    }

    setSubmitting(true);
    try {
      let imageUrl: string | null = null;
      let imagePublicId: string | null = null;
      if (imageFile) {
        const uploadForm = new FormData();
        uploadForm.append("token", token);
        uploadForm.append("file", imageFile);
        const uploadResponse = await fetch("/api/live/wish/upload", { method: "POST", body: uploadForm });
        const uploadResult = (await uploadResponse.json().catch(() => null)) as
          | { ok?: boolean; error?: string; imageUrl?: string; imagePublicId?: string }
          | null;
        if (!uploadResponse.ok || !uploadResult?.ok) throw new Error(uploadResult?.error || "圖片上傳失敗，請稍後再試。");
        imageUrl = uploadResult.imageUrl || null;
        imagePublicId = uploadResult.imagePublicId || null;
      }

      const response = await fetch("/api/live/wish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, content: trimmed, imageUrl, imagePublicId }),
      });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string; wish?: Wish } | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "送出失敗，請稍後再試。");

      setContent("");
      handleRemoveImage();
      if (sort === "new" && result.wish) {
        setWishes((prev) => [result.wish as Wish, ...prev]);
      } else {
        loadPool(1, sort, false);
        setPage(1);
      }
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "送出失敗，請稍後再試。");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleLike(wish: Wish) {
    if (wish.isMine) return;
    const nextLiked = !wish.likedByMe;
    const nextCount = wish.likeCount + (nextLiked ? 1 : -1);
    const patchWish = (list: Wish[]) =>
      list.map((item) => (item.id === wish.id ? { ...item, likedByMe: nextLiked, likeCount: nextCount } : item));
    setWishes((prev) => patchWish(prev));
    setLightboxWish((prev) => (prev && prev.id === wish.id ? { ...prev, likedByMe: nextLiked, likeCount: nextCount } : prev));
    try {
      const response = await fetch(`/api/live/wish/${wish.id}/like`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const result = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string; likedByMe?: boolean; likeCount?: number }
        | null;
      if (!response.ok || !result?.ok) throw new Error();
      const confirmed = (list: Wish[]) =>
        list.map((item) => (item.id === wish.id ? { ...item, likedByMe: Boolean(result.likedByMe), likeCount: result.likeCount || 0 } : item));
      setWishes((prev) => confirmed(prev));
      setLightboxWish((prev) =>
        prev && prev.id === wish.id ? { ...prev, likedByMe: Boolean(result.likedByMe), likeCount: result.likeCount || 0 } : prev,
      );
    } catch {
      // 失敗就把樂觀更新復原，不另外彈錯誤訊息打斷體驗——按個讚失敗重按
      // 一次就好。
      setWishes((prev) => prev.map((item) => (item.id === wish.id ? wish : item)));
      setLightboxWish((prev) => (prev && prev.id === wish.id ? wish : prev));
    }
  }

  async function handleDelete(wish: Wish) {
    if (!window.confirm("確定要刪除這個願望嗎？此操作無法復原。")) return;
    try {
      const response = await fetch(`/api/live/wish/${wish.id}?token=${encodeURIComponent(token)}`, { method: "DELETE" });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "刪除失敗，請稍後再試。");
      setWishes((prev) => prev.filter((item) => item.id !== wish.id));
      setLightboxWish((prev) => (prev && prev.id === wish.id ? null : prev));
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "刪除失敗，請稍後再試。");
    }
  }

  useEffect(() => {
    if (!lightboxWish) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setLightboxWish(null);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [lightboxWish]);

  const sessionBlocked = session === "none";
  const pageTitle = session && session !== "none" ? `${session.name}-許願池` : "許願池";

  return (
    <main className="px-4 pb-10 pt-3">
      <div className="mx-auto w-full max-w-md space-y-5">
        <h1 className="text-lg font-black text-penguin-gray">{pageTitle}</h1>

        {sessionBlocked ? (
          <section className="rounded-2xl border-2 border-penguin-peach bg-white p-4 text-center">
            <p className="text-sm font-bold text-penguin-gray">目前沒有開放許願的連線</p>
          </section>
        ) : (
          <>
        <section className="rounded-2xl border-2 border-penguin-peach bg-white p-4">
          <div className="mt-3">
            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value.slice(0, MAX_CONTENT_LENGTH))}
              rows={3}
              placeholder="想要什麼都可以說說看..."
              className="w-full rounded-xl border-2 border-penguin-peach px-3 py-2 text-sm font-bold text-penguin-gray outline-none focus:border-penguin-pink"
            />
            <div className="mt-1 text-right text-xs font-bold text-gray-400">
              {content.length} / {MAX_CONTENT_LENGTH}
            </div>
          </div>

          {imagePreviewUrl ? (
            <div className="mt-2 flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imagePreviewUrl} alt="預覽圖片" className="h-16 w-16 rounded-lg object-cover" />
              <button type="button" onClick={handleRemoveImage} className="text-xs font-bold text-penguin-pink-dark underline">
                移除
              </button>
            </div>
          ) : (
            <div className="mt-2">
              <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleFileChange} />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-9 items-center rounded-full border-2 border-penguin-peach px-3 text-xs font-bold text-penguin-gray"
              >
                + 加一張圖片（選填）
              </button>
            </div>
          )}

          <p className="mt-3 text-xs font-bold leading-5 text-penguin-gray">
            會顯示你綁定的社群暱稱：{myDisplayName}（沒綁定會顯示「匿名」）
          </p>

          {formError ? <p className="mt-2 text-xs font-bold text-red-500">{formError}</p> : null}

          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting}
            className="mt-3 h-11 w-full rounded-full bg-penguin-pink-dark text-sm font-black text-white shadow-md transition disabled:cursor-wait disabled:opacity-60"
          >
            {submitting ? "送出中..." : "送出願望"}
          </button>
        </section>

        <section>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-penguin-gray">許願池</h2>
            <div className="flex gap-1.5">
              <button
                type="button"
                aria-pressed={sort === "new"}
                onClick={() => handleSortChange("new")}
                className={`rounded-full px-3 py-1 text-xs font-bold ${sort === "new" ? "bg-penguin-pink-dark text-white" : "border border-penguin-peach text-penguin-gray"}`}
              >
                最新
              </button>
              <button
                type="button"
                aria-pressed={sort === "likes"}
                onClick={() => handleSortChange("likes")}
                className={`rounded-full px-3 py-1 text-xs font-bold ${sort === "likes" ? "bg-penguin-pink-dark text-white" : "border border-penguin-peach text-penguin-gray"}`}
              >
                最多人想要
              </button>
            </div>
          </div>

          {loading ? (
            <p className="mt-4 text-center text-xs font-bold text-gray-400">載入中...</p>
          ) : poolError ? (
            <p className="mt-4 text-center text-xs font-bold text-red-500">{poolError}</p>
          ) : wishes.length === 0 ? (
            <p className="mt-4 text-center text-xs font-bold text-gray-400">還沒有人許願，當第一個吧！</p>
          ) : (
            <>
              <div className="mt-3 grid grid-cols-3 gap-2 max-[340px]:grid-cols-2">
                {wishes.map((wish) => (
                  <div key={wish.id} className="space-y-1">
                    <div className="relative">
                      <WishTile wish={wish} onOpen={setLightboxWish} />
                      {wish.isMine ? (
                        <button
                          type="button"
                          onClick={() => handleDelete(wish)}
                          aria-label="刪除這個願望"
                          className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-xs font-black text-white"
                        >
                          ✕
                        </button>
                      ) : null}
                    </div>
                    <p className="truncate text-center text-[11px] font-bold text-penguin-gray">
                      許願者：{wish.wisherName}
                      {wish.isMine ? "（我）" : ""}
                    </p>
                    <button
                      type="button"
                      disabled={wish.isMine}
                      onClick={() => handleToggleLike(wish)}
                      className={`flex w-full items-center justify-center gap-1 rounded-full border px-2 py-1 text-xs font-bold ${
                        wish.isMine
                          ? "cursor-not-allowed border-gray-200 text-gray-300"
                          : wish.likedByMe
                            ? "border-penguin-pink-dark bg-penguin-pink-light text-penguin-pink-dark"
                            : "border-penguin-peach text-penguin-gray"
                      }`}
                    >
                      <span>{wish.likedByMe ? "♥" : "♡"}</span>
                      <span>我也要 {wish.likeCount}</span>
                    </button>
                  </div>
                ))}
              </div>

              {hasMore ? (
                <button
                  type="button"
                  onClick={handleLoadMore}
                  disabled={loadingMore}
                  className="mt-4 h-10 w-full rounded-full border-2 border-penguin-peach text-xs font-bold text-penguin-gray disabled:opacity-60"
                >
                  {loadingMore ? "載入中..." : "載入更多"}
                </button>
              ) : null}
            </>
          )}
        </section>
          </>
        )}
      </div>

      {lightboxWish ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) setLightboxWish(null);
          }}
        >
          <div className="w-full max-w-xs rounded-2xl bg-white p-4">
            {lightboxWish.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={lightboxWish.imageUrl} alt="" className="w-full rounded-xl object-cover" />
            ) : (
              <div
                className="flex aspect-square w-full items-center justify-center rounded-xl p-4"
                style={{ backgroundColor: colorForWish(lightboxWish.id) }}
              >
                <p className="text-center text-sm font-bold text-penguin-gray">{lightboxWish.content}</p>
              </div>
            )}
            <p className="mt-3 text-sm font-bold leading-6 text-penguin-gray">{lightboxWish.content}</p>
            <p className="mt-2 text-xs font-bold text-gray-500">
              許願者：{lightboxWish.wisherName}
              {lightboxWish.isMine ? "（我）" : ""}
            </p>
            <div className="mt-3 flex items-center justify-between">
              <button
                type="button"
                disabled={lightboxWish.isMine}
                onClick={() => handleToggleLike(lightboxWish)}
                className={`flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-bold ${
                  lightboxWish.isMine
                    ? "cursor-not-allowed border-gray-200 text-gray-300"
                    : lightboxWish.likedByMe
                      ? "border-penguin-pink-dark bg-penguin-pink-light text-penguin-pink-dark"
                      : "border-penguin-peach text-penguin-gray"
                }`}
              >
                <span>{lightboxWish.likedByMe ? "♥" : "♡"}</span>
                <span>我也要 {lightboxWish.likeCount}</span>
              </button>
              <button
                type="button"
                onClick={() => setLightboxWish(null)}
                className="rounded-full bg-penguin-pink-dark px-4 py-1.5 text-xs font-black text-white"
              >
                關閉
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
