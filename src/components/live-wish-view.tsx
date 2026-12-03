"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Wish = {
  id: string;
  content: string;
  imageUrl: string | null;
  isMine: boolean;
  likeCount: number;
  likedByMe: boolean;
  wisherName: string;
};

type WishSession = { id: string; name: string };
type SortMode = "new" | "likes";

type ComposerRow = {
  key: string;
  content: string;
  imageFile: File | null;
};

type UploadedImage = { imageUrl: string; imagePublicId: string };

const MAX_CONTENT_LENGTH = 20;
const MAX_ROWS = 5;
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

function newRowKey(): string {
  return Math.random().toString(36).slice(2);
}

function emptyRow(): ComposerRow {
  return { key: newRowKey(), content: "", imageFile: null };
}

function ComposerImagePreview({ file }: { file: File }) {
  const attachPreview = useCallback((image: HTMLImageElement | null) => {
    if (!image) return;
    const previewUrl = URL.createObjectURL(file);
    image.src = previewUrl;
    return () => URL.revokeObjectURL(previewUrl);
  }, [file]);

  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={attachPreview} alt="" className="h-full w-full object-cover" />;
}

async function uploadWishImage(token: string, file: File): Promise<UploadedImage> {
  const form = new FormData();
  form.append("token", token);
  form.append("file", file);
  const response = await fetch("/api/live/wish/upload", { method: "POST", body: form });
  const result = (await response.json().catch(() => null)) as
    | { ok?: boolean; error?: string; imageUrl?: string; imagePublicId?: string }
    | null;
  if (!response.ok || !result?.ok || !result.imageUrl || !result.imagePublicId) {
    throw new Error(result?.error || "圖片上傳失敗，請稍後再試。");
  }
  return { imageUrl: result.imageUrl, imagePublicId: result.imagePublicId };
}

function PersonIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <circle cx="12" cy="8" r="4" fill="currentColor" />
      <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z" fill="currentColor" />
    </svg>
  );
}

function WishTile({ wish, onOpen }: { wish: Wish; onOpen: (wish: Wish) => void }) {
  const mineRing = wish.isMine ? "ring-2 ring-amber-400" : "";
  return (
    <button
      type="button"
      onClick={() => onOpen(wish)}
      aria-label={wish.content ? undefined : "查看願望圖片"}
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
    </button>
  );
}

export function LiveWishView({ token, autoOpenComposer }: { token: string; autoOpenComposer?: boolean }) {
  const [session, setSession] = useState<WishSession | "none" | null>(null);
  const [bindingLoaded, setBindingLoaded] = useState(false);
  const [myBindingName, setMyBindingName] = useState<string | null>(null);
  const [bindUrl, setBindUrl] = useState("");

  const [composerOpen, setComposerOpen] = useState(false);
  const [showBindPrompt, setShowBindPrompt] = useState(false);
  const [rows, setRows] = useState<ComposerRow[]>(() => [emptyRow()]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const pendingRowKeyRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadedImagesRef = useRef(new WeakMap<File, UploadedImage>());
  const didAutoOpenRef = useRef(false);

  const [wishes, setWishes] = useState<Wish[]>([]);
  const [sort, setSort] = useState<SortMode>("new");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [poolError, setPoolError] = useState("");

  const [lightboxWish, setLightboxWish] = useState<Wish | null>(null);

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
          | {
              ok?: boolean;
              error?: string;
              session?: WishSession | null;
              wishes?: Wish[];
              hasMore?: boolean;
              myBindingName?: string | null;
              bindUrl?: string;
            }
          | null;
        if (!response.ok || !result?.ok) throw new Error(result?.error || "許願池讀取失敗，請稍後再試。");
        setSession(result.session || "none");
        setWishes((prev) => (append ? [...prev, ...(result.wishes || [])] : result.wishes || []));
        setHasMore(Boolean(result.hasMore));
        setMyBindingName(result.myBindingName ?? null);
        setBindUrl(result.bindUrl || "");
        setBindingLoaded(true);

        // 從綁定頁導回來（openForm=1）而且確認已經綁定過了，自動展開輸入
        // 區，不用客人自己再按一次「＋ 我要許願」。只在第一次成功載入時
        // 做一次（didAutoOpenRef 防止切換排序/翻頁時又重新展開）。
        if (!append && autoOpenComposer && !didAutoOpenRef.current && result.myBindingName) {
          didAutoOpenRef.current = true;
          setComposerOpen(true);
        }
      } catch (error) {
        setPoolError(error instanceof Error ? error.message : "許願池讀取失敗，請稍後再試。");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [token, autoOpenComposer],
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

  function handleOpenComposerClick() {
    if (!bindingLoaded) return;
    if (!myBindingName) {
      setShowBindPrompt(true);
      return;
    }
    setComposerOpen(true);
  }

  function handleGoBind() {
    if (bindUrl) window.location.href = bindUrl;
  }

  function updateRow(key: string, patch: Partial<ComposerRow>) {
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function handleAddRow() {
    setRows((prev) => (prev.length >= MAX_ROWS ? prev : [...prev, emptyRow()]));
  }

  function handleEraseRow(key: string) {
    updateRow(key, { content: "", imageFile: null });
  }

  function handleRemoveRow(key: string) {
    setRows((prev) => (prev.length > 1 ? prev.filter((row) => row.key !== key) : prev));
  }

  function handlePickImageClick(key: string) {
    pendingRowKeyRef.current = key;
    fileInputRef.current?.click();
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []);
    const key = pendingRowKeyRef.current;
    event.target.value = "";
    pendingRowKeyRef.current = null;
    if (!files.length || !key || submitting) return;
    if (files.some((file) => !ALLOWED_IMAGE_TYPES.includes(file.type))) {
      setFormError("圖片格式只接受 JPG、PNG、WebP。");
      return;
    }
    if (files.some((file) => file.size > MAX_IMAGE_BYTES)) {
      setFormError("圖片大小不能超過 5MB。");
      return;
    }
    const availableRows = files.length === 1
      ? rows
      : rows.filter((row) => row.key === key || row.content.trim() || row.imageFile);
    const index = availableRows.findIndex((row) => row.key === key);
    if (index < 0) return;
    if (availableRows.length + files.length - 1 > MAX_ROWS) {
      setFormError(`一次最多只能許 ${MAX_ROWS} 個願望，請減少選取的圖片。`);
      return;
    }

    const [firstImage, ...additionalImages] = files;
    setRows([
      ...availableRows.slice(0, index),
      { ...availableRows[index], imageFile: firstImage },
      ...additionalImages.map((imageFile) => ({ ...emptyRow(), imageFile })),
      ...availableRows.slice(index + 1),
    ]);
    setFormError("");
  }

  function handleRemoveRowImage(key: string) {
    updateRow(key, { imageFile: null });
  }

  function closeComposer() {
    setComposerOpen(false);
    setFormError("");
    setRows([emptyRow()]);
  }

  async function handleSubmit() {
    if (submitting) return;
    setFormError("");
    const filledRows = rows
      .map((row) => ({ ...row, content: row.content.trim() }))
      .filter((row) => row.content || row.imageFile);
    if (!filledRows.length) {
      setFormError("請至少填寫一個願望或選擇一張圖片。");
      return;
    }

    setSubmitting(true);
    try {
      const uploads = await Promise.allSettled(
        filledRows.map(async ({ content, imageFile }) => {
          if (!imageFile) return { content, imageUrl: null, imagePublicId: null };
          const cachedImage = uploadedImagesRef.current.get(imageFile);
          if (cachedImage) return { content, ...cachedImage };
          const image = await uploadWishImage(token, imageFile);
          uploadedImagesRef.current.set(imageFile, image);
          return { content, ...image };
        }),
      );
      const items = uploads.map((upload) => {
        if (upload.status === "rejected") throw upload.reason;
        return upload.value;
      });

      const response = await fetch("/api/live/wish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, items }),
      });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string; wishes?: Wish[] } | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "送出失敗，請稍後再試。");

      setRows([emptyRow()]);
      setComposerOpen(false);
      if (sort === "new" && result.wishes) {
        setWishes((prev) => [...result.wishes!, ...prev]);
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
      <div className="mx-auto w-full max-w-md space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h1 className="truncate text-base font-black text-penguin-gray">{pageTitle}</h1>
          <span className="flex max-w-[112px] shrink-0 items-center gap-1 text-xs font-bold text-penguin-gray">
            <PersonIcon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{bindingLoaded ? myBindingName || "未綁定" : "..."}</span>
          </span>
        </div>

        {sessionBlocked ? (
          <section className="rounded-2xl border-2 border-penguin-peach bg-white p-4 text-center">
            <p className="text-sm font-bold text-penguin-gray">目前沒有開放許願的連線</p>
          </section>
        ) : (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={submitting}
              className="hidden"
              onChange={handleFileChange}
            />

            {showBindPrompt ? (
              <section className="rounded-2xl border-2 border-penguin-pink-dark bg-penguin-pink-light p-4">
                <h2 className="text-sm font-black text-penguin-gray">請先綁定社群帳號</h2>
                <p className="mt-1 text-xs font-bold text-penguin-gray">綁定一次就好，許願池上會顯示你的社群暱稱。</p>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleGoBind}
                    className="h-[30px] rounded-full bg-penguin-pink-dark px-4 text-xs font-black text-white"
                  >
                    前往綁定
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBindPrompt(false)}
                    className="h-[30px] rounded-full border-2 border-penguin-peach px-4 text-xs font-bold text-penguin-gray"
                  >
                    取消
                  </button>
                </div>
              </section>
            ) : !composerOpen ? (
              <button
                type="button"
                onClick={handleOpenComposerClick}
                className="h-11 w-full rounded-full bg-penguin-pink-dark text-sm font-black text-white shadow-md"
              >
                ＋ 我要許願
              </button>
            ) : (
              <fieldset disabled={submitting} aria-label="填寫願望" className="min-w-0 rounded-2xl border-2 border-penguin-peach bg-white p-3">
                <div className="grid grid-cols-[56px_1fr_26px] gap-2 px-0.5 text-xs font-bold text-penguin-gray">
                  <span className="text-center">商品圖片</span>
                  <span>商品描述（有圖可留空）</span>
                  <span />
                </div>

                <div className="mt-2 space-y-3">
                  {rows.map((row) => (
                    <div key={row.key} className="grid grid-cols-[56px_1fr_26px] items-stretch gap-2">
                      <div className="relative h-14 w-14">
                        <button
                          type="button"
                          onClick={() => handlePickImageClick(row.key)}
                          aria-label="選擇圖片，可一次選多張"
                          className="h-full w-full overflow-hidden rounded-xl border-2 border-dashed border-penguin-pink-dark bg-penguin-pink-light"
                        >
                          {row.imageFile ? (
                            <ComposerImagePreview file={row.imageFile} />
                          ) : (
                            <span className="flex h-full w-full items-center justify-center text-2xl font-normal leading-none text-penguin-pink-dark">
                              +
                            </span>
                          )}
                        </button>
                        {row.imageFile ? (
                          <button
                            type="button"
                            aria-label="移除這張圖片"
                            onClick={() => handleRemoveRowImage(row.key)}
                            className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-[10px] font-black text-white"
                          >
                            ✕
                          </button>
                        ) : null}
                      </div>

                      <textarea
                        value={row.content}
                        onChange={(event) => updateRow(row.key, { content: event.target.value.slice(0, MAX_CONTENT_LENGTH) })}
                        maxLength={MAX_CONTENT_LENGTH}
                        placeholder="最多輸入 20 個字（非必填）"
                        className="h-14 resize-none rounded-xl border-2 border-penguin-peach px-2.5 py-1.5 text-sm font-bold text-penguin-gray outline-none focus:border-penguin-pink"
                      />

                      <div className="flex flex-col justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => handleEraseRow(row.key)}
                          aria-label="清空這一列的文字與圖片"
                          title="清空這一列的文字與圖片"
                          className="flex h-[26px] w-[26px] items-center justify-center rounded-lg border border-[#bfe3cc] bg-[#e4f4ea] text-[#1f7a45]"
                        >
                          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                            <path d="M16.2 3.6l4.2 4.2a1.6 1.6 0 010 2.3L11 19.5H6.2l-2.6-2.6a1.6 1.6 0 010-2.3L13.9 3.6a1.6 1.6 0 012.3 0zM9.3 19.5h11.2v1.5H9.3z" fill="currentColor" />
                          </svg>
                        </button>
                        {rows.length > 1 ? (
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(row.key)}
                            aria-label="刪除這一個願望"
                            title="刪除這一個願望"
                            className="flex h-[26px] w-[26px] items-center justify-center rounded-lg border border-[#f4c4c4] bg-[#fde8e8] text-[#b3302f]"
                          >
                            <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                              <path d="M9 3h6l1 2h4v2H4V5h4zM6 9h12l-1 12H7z" fill="currentColor" />
                            </svg>
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>

                {formError ? <p className="mt-2 text-xs font-bold text-red-500">{formError}</p> : null}

                <div className="mt-3 flex items-center gap-2">
                  {rows.length < MAX_ROWS ? (
                    <button
                      type="button"
                      onClick={handleAddRow}
                      className="h-[30px] shrink-0 rounded-lg border border-dashed border-penguin-pink-dark px-3 text-xs font-bold text-penguin-pink-dark"
                    >
                      + 一個願望
                    </button>
                  ) : null}
                  <div className="ml-auto flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSubmit}
                      disabled={submitting}
                      className="h-[30px] shrink-0 rounded-lg bg-penguin-pink-dark px-4 text-xs font-black text-white disabled:cursor-wait disabled:opacity-60"
                    >
                      {submitting ? "送出中..." : "許願"}
                    </button>
                    <button
                      type="button"
                      onClick={closeComposer}
                      className="h-[30px] shrink-0 rounded-lg border-2 border-penguin-peach px-4 text-xs font-bold text-penguin-gray"
                    >
                      收起
                    </button>
                  </div>
                </div>
              </fieldset>
            )}

            <section>
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black text-penguin-gray">大家的願望</h2>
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
                        <div className="flex items-center justify-center gap-1 text-[11px] font-bold text-penguin-gray">
                          <PersonIcon className="h-3 w-3 shrink-0" />
                          <span className="truncate">{wish.wisherName}</span>
                        </div>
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
            {lightboxWish.content ? (
              <p className="mt-3 text-sm font-bold leading-6 text-penguin-gray">{lightboxWish.content}</p>
            ) : null}
            <p className="mt-2 text-xs font-bold text-gray-500">許願者：{lightboxWish.wisherName}</p>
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
