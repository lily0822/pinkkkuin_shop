"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Tab = "order" | "mine" | "pay";

// 圈選的筆畫資料——每一筆是一串座標點，x/y 都是相對原圖（canvas 800×800
// 那個固定座標系）的 0~1 比例，不是螢幕像素，重新打開圈選視窗時不管
// 視窗/螢幕大小不同，重畫出來的位置都不會跑掉。
type Stroke = { x: number; y: number }[];

type OrderRow = {
  key: string;
  stagedId: string | null;
  imageFile: File | null;
  circledFile: File | null;
  uploadedFile: File | null;
  quantity: number;
  unitPrice: string;
  gacha: boolean;
  strokes: Stroke[];
};

type MineItem = {
  id: string;
  orderNumber: string | null;
  photoUrl: string | null;
  gachaResultImageUrl: string | null;
  quantity: number;
  unitPrice: number | null;
  purchaseChip: { label: string; tone: "pending" | "done" | "out" | "partial" };
  paymentChip: { label: string; tone: "pending" | "paid" | "attention" | "confirming" };
  cancellable: boolean;
  createdAt: string;
};

type PayItem = {
  id: string;
  orderNumber: string | null;
  photoUrl: string | null;
  quantity: number;
  unitPrice: number | null;
  purchaseChip: { label: string; tone: string };
  paymentChip: { label: string; tone: string };
  owed: number;
  paidAmount: number;
  isShortage: boolean;
};

type Bank = { key: string; label: string; code: string; account: string };

const MAX_ROWS = 20;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const CANVAS_SIZE = 800;
const PHOTO_UPLOAD_CONCURRENCY = 3;

function emptyRow(): OrderRow {
  return {
    key: crypto.randomUUID(),
    stagedId: null,
    imageFile: null,
    circledFile: null,
    uploadedFile: null,
    quantity: 1,
    unitPrice: "",
    gacha: false,
    strokes: [],
  };
}

function DraftOrderPhoto({ file }: { file: File }) {
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  // eslint-disable-next-line @next/next/no-img-element
  return preview ? <img src={preview} alt="" className="h-full w-full object-cover" /> : null;
}

function money(n: number): string {
  return `NT$ ${Math.round(n).toLocaleString("zh-TW")}`;
}

function formatOrderTime(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// 跟 live-orders-view.tsx（舊查詢頁）同一組色票，不另外發明新顏色——
// 兩邊顯示的是同一套 purchaseChip/paymentChip tone，應該長一樣。
// confirming（已申報核對中）使用者指定跟 attention 一樣的淺橘色。
const CHIP_TONE_STYLE: Record<string, { background: string; borderColor: string; color: string }> = {
  pending: { background: "#eef0f4", borderColor: "#d7dbe3", color: "#6b7280" },
  done: { background: "#e9f8ef", borderColor: "#8fd3ae", color: "#2f6b48" },
  out: { background: "#ffe9e9", borderColor: "#f0a5a5", color: "#b3443f" },
  partial: { background: "#fff9df", borderColor: "#f0dc8f", color: "#8a6d1f" },
  paid: { background: "#ffebf1", borderColor: "#ff8fb3", color: "#a84b6c" },
  attention: { background: "#fff4e6", borderColor: "#f3c08a", color: "#9a5b1f" },
  confirming: { background: "#fff4e6", borderColor: "#f3c08a", color: "#9a5b1f" },
};

function ChipBadge({ chip }: { chip: { label: string; tone: string } }) {
  const style = CHIP_TONE_STYLE[chip.tone] || CHIP_TONE_STYLE.pending;
  return (
    <span
      className="rounded-full px-2 py-0.5 text-[10px] font-bold"
      style={{ background: style.background, border: `1px solid ${style.borderColor}`, color: style.color }}
    >
      {chip.label}
    </span>
  );
}

function PersonIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <circle cx="12" cy="8" r="4" fill="currentColor" />
      <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z" fill="currentColor" />
    </svg>
  );
}

// 圈選想要的商品——canvas 畫面就是最終合成圖本身（照片先畫上去當底，
// 紅圈直接畫在上面，不是分離的覆蓋層），「完成」時直接把這個 canvas
// 轉成 Blob 留在表單，送出訂單時才上傳。畫布內容來源用客人本機選的
// 原始檔案（而不是伺服器簽章網址）——避免 canvas cross-origin tainted
// 的風險（本機 blob URL 一定同源），也不用多一趟網路來回才能開始畫。
function CircleEditorModal({
  file,
  initialStrokes,
  onClose,
  onDone,
}: {
  file: File;
  initialStrokes: Stroke[];
  onClose: () => void;
  onDone: (blob: Blob | null, strokes: Stroke[]) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const changedRef = useRef(false);
  const encodingRef = useRef(false);
  const [isEncoding, setIsEncoding] = useState(false);
  const [photoReady, setPhotoReady] = useState(false);
  const [encodingError, setEncodingError] = useState("");
  // 進來時先把既有筆畫複製一份當工作副本——「清除重畫」清的是這份，不
  // 是傳進來的 initialStrokes 本身；沒按「完成」直接關閉視窗的話，這份
  // 工作副本整個丟棄，row.strokes 不會被動到。
  const strokesRef = useRef<Stroke[]>(initialStrokes.map((stroke) => stroke.map((p) => ({ ...p }))));
  const currentStrokeRef = useRef<Stroke | null>(null);

  const redrawAll = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imageRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    ctx.drawImage(img, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
    ctx.strokeStyle = "#e11d48";
    ctx.lineWidth = CANVAS_SIZE / 75;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    strokesRef.current.forEach((stroke) => {
      if (stroke.length < 2) return;
      ctx.beginPath();
      ctx.moveTo(stroke[0].x * CANVAS_SIZE, stroke[0].y * CANVAS_SIZE);
      stroke.slice(1).forEach((p) => ctx.lineTo(p.x * CANVAS_SIZE, p.y * CANVAS_SIZE));
      ctx.stroke();
    });
  }, []);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      imageRef.current = img;
      // 用原始照片當底圖重新畫一次，再把上面存的筆畫（上次圈過的圈）
      // 疊回去——這是修「再次打開變回原圖、圈不見了」這個問題的關鍵，
      // 底圖永遠是客人原始選的那張照片（file 這個 prop 本身就是原始
      // 照片，從來沒有被圈選後的合成圖覆蓋過，見 handleCircleDone 說明）。
      redrawAll();
      setPhotoReady(true);
    };
    img.onerror = () => setEncodingError("無法開啟這張照片，請重新選擇。");
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file, redrawAll]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    function point(event: PointerEvent): [number, number] {
      const rect = canvas!.getBoundingClientRect();
      return [((event.clientX - rect.left) * CANVAS_SIZE) / rect.width, ((event.clientY - rect.top) * CANVAS_SIZE) / rect.height];
    }

    function handlePointerDown(event: PointerEvent) {
      if (!imageRef.current || encodingRef.current) return;
      const ctx = canvas!.getContext("2d");
      if (!ctx) return;
      drawingRef.current = true;
      canvas!.setPointerCapture(event.pointerId);
      const [x, y] = point(event);
      ctx.strokeStyle = "#e11d48";
      ctx.lineWidth = CANVAS_SIZE / 75;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(x, y);
      // 座標存成相對 CANVAS_SIZE 的 0~1 比例（不是螢幕像素），之後不管
      // 用多大的視窗重畫，位置都是同一個比例，不會跑掉。
      currentStrokeRef.current = [{ x: x / CANVAS_SIZE, y: y / CANVAS_SIZE }];
    }
    function handlePointerMove(event: PointerEvent) {
      if (!drawingRef.current) return;
      const ctx = canvas!.getContext("2d");
      if (!ctx) return;
      const [x, y] = point(event);
      ctx.lineTo(x, y);
      ctx.stroke();
      currentStrokeRef.current?.push({ x: x / CANVAS_SIZE, y: y / CANVAS_SIZE });
    }
    function handlePointerUp() {
      drawingRef.current = false;
      // 只有真的畫出一條線（至少2個點）才算一筆，單純點一下不會留下
      // 看不見的筆畫記錄。
      if (currentStrokeRef.current && currentStrokeRef.current.length > 1) {
        strokesRef.current = [...strokesRef.current, currentStrokeRef.current];
        changedRef.current = true;
      }
      currentStrokeRef.current = null;
    }

    canvas.addEventListener("pointerdown", handlePointerDown);
    canvas.addEventListener("pointermove", handlePointerMove);
    canvas.addEventListener("pointerup", handlePointerUp);
    canvas.addEventListener("pointercancel", handlePointerUp);
    return () => {
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerup", handlePointerUp);
      canvas.removeEventListener("pointercancel", handlePointerUp);
    };
  }, []);

  function handleClear() {
    changedRef.current = changedRef.current || strokesRef.current.length > 0;
    strokesRef.current = [];
    redrawAll();
  }

  function handleDone() {
    if (encodingRef.current) return;
    if (!changedRef.current) {
      onClose();
      return;
    }
    const canvas = canvasRef.current;
    const strokes = strokesRef.current;
    if (!strokes.length) {
      onDone(null, []);
      return;
    }
    if (!canvas || !imageRef.current) return;
    encodingRef.current = true;
    setIsEncoding(true);
    setEncodingError("");
    canvas.toBlob((blob) => {
      encodingRef.current = false;
      if (blob) onDone(blob, strokes);
      else {
        setIsEncoding(false);
        setEncodingError("無法儲存圈選，請再按一次完成。");
      }
    }, "image/jpeg", 0.9);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4" onClick={(event) => !encodingRef.current && event.target === event.currentTarget && onClose()}>
      <div className="w-full max-w-xs rounded-2xl bg-white p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-black text-penguin-gray">圈選想要的商品</h2>
          <button type="button" disabled={isEncoding} onClick={onClose} aria-label="關閉" className="flex h-7 w-7 items-center justify-center rounded-full border border-penguin-peach text-xs text-penguin-gray">
            ✕
          </button>
        </div>
        <canvas
          ref={canvasRef}
          width={CANVAS_SIZE}
          height={CANVAS_SIZE}
          className="mt-3 aspect-square w-full touch-none rounded-xl border border-penguin-peach"
          style={{ cursor: "crosshair" }}
          aria-label="照片，可用手指或滑鼠畫圈"
        />
        <p className="mt-2 text-xs font-bold text-gray-400">用手指把想要的商品圈起來，可以畫多個圈。</p>
        {encodingError ? <p role="alert" className="mt-2 text-xs font-bold text-red-600">{encodingError}</p> : null}
        <div className="mt-3 flex gap-2">
          <button type="button" disabled={!photoReady || isEncoding} onClick={handleClear} className="h-9 flex-1 rounded-full border-2 border-penguin-peach text-xs font-bold text-penguin-gray disabled:opacity-50">
            清除重畫
          </button>
          <button type="button" disabled={!photoReady || isEncoding} onClick={handleDone} className="h-9 flex-1 rounded-full bg-penguin-pink-dark text-xs font-black text-white disabled:opacity-50">
            {isEncoding ? "儲存圈選中…" : "完成"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function LiveOrderView({ token, initialTab }: { token: string; initialTab: Tab }) {
  const [session, setSession] = useState<{ id: string; name: string } | "none" | null>(null);
  const [isLive, setIsLive] = useState(false);
  const [bindingLoaded, setBindingLoaded] = useState(false);
  const [myBindingName, setMyBindingName] = useState<string | null>(null);
  const [bindUrl, setBindUrl] = useState("");
  const [showBindPrompt, setShowBindPrompt] = useState(false);
  const [myItemCount, setMyItemCount] = useState(0);

  const [tab, setTab] = useState<Tab>(initialTab);
  const [toast, setToast] = useState("");

  // ----- 下單分頁 -----
  const [rows, setRows] = useState<OrderRow[]>(() => [emptyRow()]);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [submitError, setSubmitError] = useState("");
  const [showPriceErrors, setShowPriceErrors] = useState(false);
  const [circleEditorKey, setCircleEditorKey] = useState<string | null>(null);
  const pendingRowKeyRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ----- 我的訂單分頁 -----
  const [mineItems, setMineItems] = useState<MineItem[]>([]);
  const [mineLoading, setMineLoading] = useState(false);
  const [mineLoaded, setMineLoaded] = useState(false);
  const [mineFilter, setMineFilter] = useState("");
  const [cancelTarget, setCancelTarget] = useState<MineItem | null>(null);
  const [gachaPreviewUrl, setGachaPreviewUrl] = useState<string | null>(null);
  const [minePreview, setMinePreview] = useState<{ url: string; orderNumber: string | null } | null>(null);

  // ----- 匯款分頁 -----
  const [payLoaded, setPayLoaded] = useState(false);
  const [payLoading, setPayLoading] = useState(false);
  const [unpaidItems, setUnpaidItems] = useState<PayItem[]>([]);
  const [paidItems, setPaidItems] = useState<PayItem[]>([]);
  const [unpaidTotal, setUnpaidTotal] = useState(0);
  const [deductionAmount, setDeductionAmount] = useState(0);
  const [paidTotal, setPaidTotal] = useState(0);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [selectedBankKey, setSelectedBankKey] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payLast5, setPayLast5] = useState("");
  const [payError, setPayError] = useState("");
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [payDone, setPayDone] = useState(false);
  const [peekList, setPeekList] = useState<"unpaid" | "paid" | null>(null);

  function showToast(text: string) {
    setToast(text);
    window.setTimeout(() => setToast((current) => (current === text ? "" : current)), 2400);
  }

  const loadBootstrap = useCallback(async () => {
    try {
      const response = await fetch(`/api/live/order?token=${encodeURIComponent(token)}`, { cache: "no-store" });
      const result = (await response.json().catch(() => null)) as
        | {
            ok?: boolean;
            error?: string;
            session?: { id: string; name: string } | null;
            isLive?: boolean;
            myBindingName?: string | null;
            bindUrl?: string;
            myItemCount?: number;
          }
        | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "視窗讀取失敗，請稍後再試。");
      setSession(result.session || "none");
      setIsLive(Boolean(result.isLive));
      setMyBindingName(result.myBindingName ?? null);
      setBindUrl(result.bindUrl || "");
      setMyItemCount(result.myItemCount || 0);
      setBindingLoaded(true);
    } catch {
      setBindingLoaded(true);
    }
  }, [token]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  const loadMine = useCallback(async () => {
    setMineLoading(true);
    try {
      const response = await fetch(`/api/live/order/items?token=${encodeURIComponent(token)}`, { cache: "no-store" });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string; items?: MineItem[] } | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "訂單讀取失敗，請稍後再試。");
      setMineItems(result.items || []);
      setMineLoaded(true);
    } catch {
      setMineLoaded(true);
    } finally {
      setMineLoading(false);
    }
  }, [token]);

  const loadPay = useCallback(async () => {
    setPayLoading(true);
    try {
      const response = await fetch(`/api/live/order/remittance?token=${encodeURIComponent(token)}`, { cache: "no-store" });
      const result = (await response.json().catch(() => null)) as
        | {
            ok?: boolean;
            error?: string;
            unpaidItems?: PayItem[];
            paidItems?: PayItem[];
            unpaidTotal?: number;
            deductionAmount?: number;
            paidTotal?: number;
            banks?: Bank[];
          }
        | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "匯款資料讀取失敗，請稍後再試。");
      setUnpaidItems(result.unpaidItems || []);
      setPaidItems(result.paidItems || []);
      setUnpaidTotal(result.unpaidTotal || 0);
      setDeductionAmount(result.deductionAmount || 0);
      setPaidTotal(result.paidTotal || 0);
      setBanks(result.banks || []);
      setPayLoaded(true);
    } catch {
      setPayLoaded(true);
    } finally {
      setPayLoading(false);
    }
  }, [token]);

  function switchTab(next: Tab) {
    setTab(next);
    if (next === "mine" && !mineLoaded) loadMine();
    if (next === "pay" && !payLoaded) loadPay();
  }

  useEffect(() => {
    if (initialTab === "mine") loadMine();
    if (initialTab === "pay") loadPay();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在首次掛載依初始分頁預載一次
  }, []);

  function handleOpenComposerGate() {
    if (!bindingLoaded) return false;
    if (!myBindingName) {
      setShowBindPrompt(true);
      return false;
    }
    return true;
  }

  function updateRow(key: string, patch: Partial<OrderRow>) {
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  async function uploadRowPhoto(key: string, file: File) {
    // Keep the client-generated staged ID even when the network response is lost.
    updateRow(key, { stagedId: key });
    const form = new FormData();
    form.append("token", token);
    form.append("file", file);
    form.append("draftId", key);
    form.append("preview", "none");
    const response = await fetch("/api/live/order/photo", { method: "POST", body: form });
    const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string; id?: string } | null;
    if (!response.ok || !result?.ok || result.id !== key) throw new Error(result?.error || "照片上傳失敗，請稍後再試。");
    updateRow(key, { uploadedFile: file });
    setUploadProgress((progress) => progress && { ...progress, done: progress.done + 1 });
  }

  function handlePickImageClick(key: string) {
    if (!handleOpenComposerGate()) return;
    pendingRowKeyRef.current = key;
    fileInputRef.current?.click();
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []);
    const key = pendingRowKeyRef.current;
    event.target.value = "";
    pendingRowKeyRef.current = null;
    if (!files.length || !key || submittingRef.current) return;

    // 逐張檢查格式/大小，壞的那幾張點名原因＋檔名，不是整批一次拒絕
    // ——否則使用者選了一堆照片、其中一張格式不對，會搞不清楚是哪張
    // 的問題、以為整個功能壞了。好的照片照樣加入，不會被壞的那張拖累。
    const invalidNotes: string[] = [];
    const validFiles: File[] = [];
    files.forEach((file) => {
      if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        invalidNotes.push(`「${file.name}」格式不支援`);
      } else if (file.size > MAX_IMAGE_BYTES) {
        invalidNotes.push(`「${file.name}」超過5MB`);
      } else {
        validFiles.push(file);
      }
    });

    if (!validFiles.length) {
      setSubmitError(`${invalidNotes.join("、")}，沒有加入。圖片格式只接受 JPG、PNG、WebP，大小不能超過 5MB。`);
      return;
    }

    const [firstFile, ...restFiles] = validFiles;
    const availableSlots = Math.max(0, MAX_ROWS - rows.length);
    const extraCount = Math.min(restFiles.length, availableSlots);
    const overflowCount = restFiles.length - extraCount;

    const noticeParts: string[] = [];
    if (invalidNotes.length) noticeParts.push(`${invalidNotes.join("、")}格式或大小不符，沒有加入`);
    if (overflowCount > 0) noticeParts.push(`最多 ${MAX_ROWS} 個商品，多的 ${overflowCount} 張照片沒有加入`);
    setSubmitError(noticeParts.length ? `${noticeParts.join("；")}。` : "");

    setRows((prev) => {
      const index = prev.findIndex((row) => row.key === key);
      if (index < 0) return prev;
      const newRows = restFiles
        .slice(0, extraCount)
        .map((file) => ({ ...emptyRow(), imageFile: file }));
      const next = [...prev];
      next[index] = { ...next[index], imageFile: firstFile, circledFile: null, strokes: [] };
      next.splice(index + 1, 0, ...newRows);
      return next;
    });

  }

  function removeStagedPhoto(key: string) {
    const stagedId = rows.find((row) => row.key === key)?.stagedId;
    if (stagedId) fetch(`/api/live/order/photo?token=${encodeURIComponent(token)}&id=${encodeURIComponent(stagedId)}`, { method: "DELETE" }).catch(() => {});
  }

  function handleEraseRow(key: string) {
    removeStagedPhoto(key);
    const cleared = emptyRow();
    setRows((prev) => prev.map((row) => row.key === key ? cleared : row));
  }

  function handleRemoveRow(key: string) {
    if (rows.length <= 1) return;
    removeStagedPhoto(key);
    setRows((prev) => prev.filter((r) => r.key !== key));
  }

  function handleAddRow() {
    if (!handleOpenComposerGate()) return;
    setRows((prev) => (prev.length >= MAX_ROWS ? prev : [...prev, emptyRow()]));
  }

  function handleCircleDone(blob: Blob | null, strokes: Stroke[]) {
    const key = circleEditorKey;
    setCircleEditorKey(null);
    if (!key) return;
    const circledFile = blob ? new File([blob], "circled.jpg", { type: "image/jpeg" }) : null;
    updateRow(key, { circledFile, strokes });
  }

  const totalQuantity = rows.reduce((sum, row) => sum + row.quantity, 0);
  const totalAmount = rows.reduce((sum, row) => sum + row.quantity * (Number(row.unitPrice) || 0), 0);
  const missingPriceCount = rows.filter((row) => !Number(row.unitPrice)).length;

  async function handleSubmitOrder() {
    if (submittingRef.current) return;
    setShowPriceErrors(true);
    setSubmitError("");
    if (missingPriceCount > 0) return;
    if (!isLive) {
      setSubmitError("連線還沒開始，開始後才能送出訂單。");
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const uploads = rows.flatMap((row, index) => {
        const photo = row.circledFile || row.imageFile;
        return photo && (photo !== row.uploadedFile || !row.stagedId) ? [{ key: row.key, photo, index }] : [];
      });
      if (uploads.length) setUploadProgress({ done: 0, total: uploads.length });
      for (let index = 0; index < uploads.length; index += PHOTO_UPLOAD_CONCURRENCY) {
        const group = uploads.slice(index, index + PHOTO_UPLOAD_CONCURRENCY);
        const results = await Promise.allSettled(group.map(({ key, photo }) => uploadRowPhoto(key, photo)));
        const failed = results.findIndex((result) => result.status === "rejected");
        if (failed !== -1) {
          const result = results[failed] as PromiseRejectedResult;
          const message = result.reason instanceof Error ? result.reason.message : "上傳失敗，請重新送出。";
          setSubmitError(`第 ${group[failed].index + 1} 張照片：${message}`);
          return;
        }
      }
      setUploadProgress(null);
      const items = rows.map((row) => ({
        id: row.imageFile ? row.key : null,
        quantity: row.quantity,
        unitPrice: Number(row.unitPrice) || 0,
        category: row.gacha ? "gacha" : "general",
      }));
      const response = await fetch("/api/live/order/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, items }),
      });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) {
        if (result?.error === "session_not_active") {
          setSubmitError("連線還沒開始，開始後才能送出訂單。");
        } else {
          setSubmitError(result?.error || "送出失敗，請稍後再試一次。");
        }
        return;
      }

      setRows([emptyRow()]);
      setShowPriceErrors(false);
      showToast("訂單已送出");
      switchTab("mine");
      loadMine();
      loadBootstrap();
    } catch {
      setSubmitError("送出失敗，請稍後再試一次。");
    } finally {
      submittingRef.current = false;
      setUploadProgress(null);
      setSubmitting(false);
    }
  }

  async function handleConfirmCancel() {
    if (!cancelTarget) return;
    const target = cancelTarget;
    setCancelTarget(null);
    try {
      const response = await fetch(`/api/live/order/${encodeURIComponent(target.id)}?token=${encodeURIComponent(token)}`, { method: "DELETE" });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "取消失敗，請稍後再試。");
      setMineItems((prev) => prev.filter((item) => item.id !== target.id));
      showToast(`已取消 #${target.orderNumber || ""}`);
      loadBootstrap();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "取消失敗，請稍後再試。");
    }
  }

  function selectBank(bank: Bank) {
    setSelectedBankKey(bank.key);
  }

  async function handleCopyAccount(bank: Bank) {
    try {
      await navigator.clipboard.writeText(bank.account);
      showToast("已複製帳號");
    } catch {
      showToast("複製失敗，請手動選取帳號文字");
    }
  }

  async function handleSubmitRemittance() {
    setPayError("");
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

    setPaySubmitting(true);
    try {
      const response = await fetch("/api/live/order/remittance/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, bankKey: selectedBankKey, amount: Number(payAmount), last5: payLast5 }),
      });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "匯款申報失敗，請稍後再試一次。");
      setPayDone(true);
      loadPay();
      loadBootstrap();
    } catch (error) {
      setPayError(error instanceof Error ? error.message : "匯款申報失敗，請稍後再試一次。");
    } finally {
      setPaySubmitting(false);
    }
  }

  const mineFiltered = mineFilter
    ? mineItems.filter((item) => {
        if (mineFilter === "買到了") return item.purchaseChip.tone === "done" || item.purchaseChip.tone === "partial";
        if (mineFilter === "缺貨") return item.purchaseChip.tone === "out";
        if (mineFilter === "待採買") return item.purchaseChip.tone === "pending";
        return true;
      })
    : mineItems;

  useEffect(() => {
    if (!cancelTarget && !gachaPreviewUrl && !circleEditorKey && !peekList && !minePreview) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setCancelTarget(null);
      setGachaPreviewUrl(null);
      setPeekList(null);
      setMinePreview(null);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [cancelTarget, gachaPreviewUrl, circleEditorKey, peekList, minePreview]);

  const sessionBlocked = session === "none";
  const pageTitle = session && session !== "none" ? `${session.name}-下單` : "連線下單";
  const circleEditorRow = circleEditorKey ? rows.find((row) => row.key === circleEditorKey) : null;
  const peekItems = peekList === "unpaid" ? unpaidItems.filter((item) => !item.isShortage) : paidItems;
  const peekShortage = peekList === "unpaid" ? unpaidItems.filter((item) => item.isShortage) : [];
  const peekTotal = peekList === "unpaid" ? unpaidTotal : paidTotal;

  return (
    <main className="max-w-full overflow-x-hidden px-4 pb-10 pt-3">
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
            <p className="text-sm font-bold text-penguin-gray">目前沒有開放下單的連線</p>
          </section>
        ) : (
          <>
            <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={handleFileChange} />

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
                  <button type="button" onClick={() => switchTab("order")} className={`rounded-full py-1.5 ${tab === "order" ? "bg-penguin-pink-dark text-white" : ""}`}>
                    下單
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

                {tab === "order" ? (
                  <fieldset disabled={submitting} aria-label="連線下單" className="min-w-0 space-y-3">
                    <div className="space-y-1 rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold leading-relaxed text-amber-700">
                      <p>1. 可一次上傳多張照片</p>
                      <p>2. 點鉛筆可以編輯照片，圈選要的商品</p>
                      <p>
                        3. 是扭蛋的請一定記得打勾<span className="font-black text-red-600">【扭蛋】</span>
                      </p>
                    </div>

                    <div className="space-y-3">
                      {rows.map((row) => {
                        const priceMissing = showPriceErrors && !Number(row.unitPrice);
                        const photo = row.circledFile || row.imageFile;
                        return (
                          <div key={row.key} className="grid grid-cols-[56px_1fr_26px] items-start gap-2 rounded-2xl border-2 border-penguin-peach bg-white p-2">
                            <div className="relative h-14 w-14">
                              <button
                                type="button"
                                onClick={() => (photo ? setCircleEditorKey(row.key) : handlePickImageClick(row.key))}
                                aria-label={photo ? "圈選想要的商品" : "選擇照片，可一次選多張"}
                                className="h-full w-full overflow-hidden rounded-xl border-2 border-dashed border-penguin-pink-dark bg-penguin-pink-light"
                              >
                                {photo ? (
                                  <DraftOrderPhoto file={photo} />
                                ) : (
                                  <span className="flex h-full w-full items-center justify-center text-2xl font-normal leading-none text-penguin-pink-dark">+</span>
                                )}
                              </button>
                              {photo ? (
                                <span
                                  className={`pointer-events-none absolute right-0.5 bottom-0.5 flex h-4 w-4 items-center justify-center rounded-full text-[9px] text-white ${row.circledFile ? "bg-red-500" : "bg-green-500"}`}
                                >
                                  ✎
                                </span>
                              ) : null}
                            </div>

                            <div className="min-w-0 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center overflow-hidden rounded-lg border border-penguin-peach">
                                  <button
                                    type="button"
                                    disabled={row.quantity <= 1}
                                    onClick={() => updateRow(row.key, { quantity: Math.max(1, row.quantity - 1) })}
                                    className="h-7 w-7 text-sm font-bold text-penguin-pink-dark disabled:opacity-40"
                                  >
                                    －
                                  </button>
                                  <b className="w-7 text-center text-xs font-bold text-penguin-gray">{row.quantity}</b>
                                  <button
                                    type="button"
                                    onClick={() => updateRow(row.key, { quantity: Math.min(99, row.quantity + 1) })}
                                    className="h-7 w-7 text-sm font-bold text-penguin-pink-dark"
                                  >
                                    ＋
                                  </button>
                                </span>
                                <span className="inline-flex items-center gap-1 text-xs text-penguin-gray">
                                  NT$
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    placeholder="單價"
                                    value={row.unitPrice}
                                    onChange={(event) => updateRow(row.key, { unitPrice: event.target.value.replace(/\D/g, "").slice(0, 7) })}
                                    className={`h-7 w-16 rounded-lg border-2 px-1.5 text-right text-xs font-bold text-penguin-gray outline-none ${priceMissing ? "border-red-500" : "border-penguin-peach"}`}
                                  />
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <label className="flex items-center gap-1 text-xs font-bold text-penguin-gray">
                                  <input type="checkbox" checked={row.gacha} onChange={(event) => updateRow(row.key, { gacha: event.target.checked })} className="h-3.5 w-3.5" />
                                  扭蛋
                                </label>
                                <span className="ml-auto text-xs font-bold text-gray-400">小計 {money(row.quantity * (Number(row.unitPrice) || 0))}</span>
                              </div>
                            </div>

                            <div className="flex flex-col gap-1">
                              <button
                                type="button"
                                onClick={() => handleEraseRow(row.key)}
                                aria-label="清空這一列"
                                title="清空這一列"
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
                                  aria-label="刪除這一列"
                                  title="刪除這一列"
                                  className="flex h-[26px] w-[26px] items-center justify-center rounded-lg border border-[#f4c4c4] bg-[#fde8e8] text-[#b3302f]"
                                >
                                  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                    <path d="M9 3h6l1 2h4v2H4V5h4zM6 9h12l-1 12H7z" fill="currentColor" />
                                  </svg>
                                </button>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2">
                      {rows.length < MAX_ROWS ? (
                        <button type="button" onClick={handleAddRow} className="h-[30px] shrink-0 rounded-lg border border-dashed border-penguin-pink-dark px-3 text-xs font-bold text-penguin-pink-dark">
                          + 一個商品
                        </button>
                      ) : null}
                      <span className="ml-auto text-xs font-bold text-penguin-gray">
                        共 {totalQuantity} 件　預估 {money(totalAmount)}
                      </span>
                    </div>

                    {showPriceErrors && missingPriceCount > 0 ? (
                      <p className="text-xs font-bold text-red-500">還有 {missingPriceCount} 樣沒填單價</p>
                    ) : null}
                    {submitError ? <p role="alert" className="text-xs font-bold text-red-500">{submitError}</p> : null}

                    <button
                      type="button"
                      onClick={handleSubmitOrder}
                      disabled={submitting}
                      aria-live="polite"
                      className="h-11 w-full rounded-full bg-penguin-pink-dark text-sm font-black text-white shadow-md disabled:cursor-wait disabled:opacity-60"
                    >
                      {uploadProgress ? `上傳照片 ${uploadProgress.done} / ${uploadProgress.total}` : submitting ? "送出中..." : "送出訂單"}
                    </button>
                  </fieldset>
                ) : null}

                {tab === "mine" ? (
                  <section className="space-y-3">
                    <div className="flex items-center gap-2">
                      <span className="rounded-t-xl rounded-bl-none rounded-br-xl border border-penguin-peach bg-penguin-pink-light px-3 py-1 text-xs font-bold text-penguin-pink-dark">
                        全部商品
                      </span>
                      <select
                        value={mineFilter}
                        onChange={(event) => setMineFilter(event.target.value)}
                        className="ml-auto h-8 rounded-lg border border-penguin-peach bg-white px-2 text-xs font-bold text-penguin-gray"
                        aria-label="篩選採買狀態"
                      >
                        <option value="">全部</option>
                        <option value="買到了">買到了</option>
                        <option value="缺貨">缺貨</option>
                        <option value="待採買">待採買</option>
                      </select>
                    </div>

                    {mineLoading ? (
                      <p className="py-6 text-center text-xs font-bold text-gray-400">載入中...</p>
                    ) : !mineFiltered.length ? (
                      <p className="py-6 text-center text-xs font-bold text-gray-400">沒有符合的商品</p>
                    ) : (
                      <div className="divide-y divide-penguin-peach/40 rounded-2xl border border-penguin-peach bg-white">
                        {mineFiltered.map((item) => (
                          <div key={item.id} className="flex gap-2 p-3">
                            {item.photoUrl ? (
                              <button
                                type="button"
                                onClick={() => setMinePreview({ url: item.photoUrl as string, orderNumber: item.orderNumber })}
                                aria-label="放大看照片"
                                className="relative h-12 w-12 shrink-0 cursor-zoom-in overflow-hidden rounded-lg"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={item.photoUrl} alt="" className="h-full w-full object-cover" />
                                <span className="pointer-events-none absolute bottom-0 right-0 flex h-4 w-4 items-center justify-center rounded-full bg-black/55 text-white">
                                  <svg viewBox="0 0 24 24" width="10" height="10" aria-hidden="true">
                                    <circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" strokeWidth="2.4" />
                                    <path d="M15 15l5 5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                                  </svg>
                                </span>
                              </button>
                            ) : (
                              <div className="h-12 w-12 shrink-0 rounded-lg bg-penguin-pink-light" />
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-black text-penguin-gray">#{item.orderNumber || "?"}</span>
                                <ChipBadge chip={item.purchaseChip} />
                                <ChipBadge chip={item.paymentChip} />
                                <span className="ml-auto shrink-0 text-[10px] font-bold text-gray-400">{formatOrderTime(item.createdAt)}</span>
                              </div>
                              <div className="flex items-center gap-2 text-xs font-bold text-penguin-gray">
                                <span>
                                  數量 {item.quantity}・NT$ {(item.unitPrice || 0).toLocaleString("zh-TW")}
                                </span>
                                {item.gachaResultImageUrl ? (
                                  <button type="button" onClick={() => setGachaPreviewUrl(item.gachaResultImageUrl)} className="text-penguin-pink-dark underline">
                                    看扭到什麼
                                  </button>
                                ) : null}
                                {item.cancellable ? (
                                  <button type="button" onClick={() => setCancelTarget(item)} className="ml-auto shrink-0 rounded-lg border border-[#f4c4c4] bg-[#fde8e8] px-2 py-1 text-[11px] font-bold text-[#b3302f]">
                                    取消這項
                                  </button>
                                ) : (
                                  <span className="ml-auto shrink-0 text-[11px] font-bold text-gray-400">已鎖定</span>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="text-xs font-bold text-gray-400">已採買或已進入匯款的商品不能修改、取消。</p>
                  </section>
                ) : null}

                {tab === "pay" ? (
                  <section className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="min-w-0 rounded-2xl border border-penguin-peach bg-white p-3">
                        <p className="truncate text-xs font-bold text-gray-400">尚未匯款</p>
                        <p className="truncate text-lg font-black text-amber-600">{money(unpaidTotal)}</p>
                        {deductionAmount > 0 ? (
                          <p className="truncate text-[11px] font-bold text-gray-400">已扣除賣貨便預留款 {money(deductionAmount)}</p>
                        ) : null}
                        <button type="button" onClick={() => setPeekList("unpaid")} className="mt-1 truncate text-xs font-bold text-penguin-pink-dark underline">
                          查看未匯款商品 ›
                        </button>
                      </div>
                      <div className="min-w-0 rounded-2xl border border-penguin-peach bg-white p-3">
                        <p className="truncate text-xs font-bold text-gray-400">已匯款</p>
                        <p className="truncate text-lg font-black text-green-600">{money(paidTotal)}</p>
                        <button type="button" onClick={() => setPeekList("paid")} className="mt-1 truncate text-xs font-bold text-penguin-pink-dark underline">
                          查看已匯款商品 ›
                        </button>
                      </div>
                    </div>

                    {payLoading ? (
                      <p className="py-6 text-center text-xs font-bold text-gray-400">載入中...</p>
                    ) : unpaidTotal <= 0 && !unpaidItems.length ? (
                      <p className="py-6 text-center text-xs font-bold text-gray-400">目前沒有待匯款的訂單</p>
                    ) : payDone ? (
                      <div className="rounded-2xl border border-green-200 bg-green-50 p-3 text-center text-xs font-bold text-green-700">
                        已收到你的匯款資料，我們會盡快核對，謝謝你！
                      </div>
                    ) : (
                      <>
                        <div>
                          <p className="mb-1.5 text-xs font-bold text-penguin-gray">匯到哪一家銀行？</p>
                          <div className="grid grid-cols-3 gap-2">
                            {banks.map((bank) => (
                              <button
                                key={bank.key}
                                type="button"
                                onClick={() => selectBank(bank)}
                                className={`min-w-0 truncate rounded-xl border-2 py-2 text-sm font-bold ${selectedBankKey === bank.key ? "border-penguin-pink-dark bg-penguin-pink-light text-penguin-pink-dark" : "border-penguin-peach text-penguin-gray"}`}
                              >
                                {bank.label}
                              </button>
                            ))}
                          </div>
                          {selectedBankKey ? (
                            <div className="mt-2 flex items-center gap-2 rounded-xl border border-dashed border-penguin-peach px-3 py-2 text-sm font-bold text-penguin-gray">
                              <span className="min-w-0 flex-1 break-all">
                                ({banks.find((b) => b.key === selectedBankKey)?.code})　{banks.find((b) => b.key === selectedBankKey)?.account}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const bank = banks.find((b) => b.key === selectedBankKey);
                                  if (bank) handleCopyAccount(bank);
                                }}
                                className="ml-auto shrink-0 rounded-lg border border-penguin-peach px-2 py-1 text-xs font-bold text-penguin-pink-dark"
                              >
                                複製
                              </button>
                            </div>
                          ) : null}
                        </div>

                        <div className="min-w-0">
                          <label className="mb-1 block text-xs font-bold text-penguin-gray">你匯的金額</label>
                          <div className="flex min-w-0 items-center gap-1 rounded-xl border-2 border-penguin-peach px-3 py-1.5">
                            <span className="shrink-0 text-xs text-gray-400">NT$</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              placeholder="輸入你實際匯款的金額"
                              value={payAmount}
                              onChange={(event) => setPayAmount(event.target.value.replace(/\D/g, ""))}
                              className="min-w-0 w-full flex-1 border-0 text-base font-bold text-penguin-gray outline-none"
                            />
                          </div>
                        </div>

                        <div className="min-w-0">
                          <label className="mb-1 block text-xs font-bold text-penguin-gray">轉帳帳號末五碼</label>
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

                        {payError ? <p className="text-xs font-bold text-red-500">{payError}</p> : null}

                        <button
                          type="button"
                          onClick={handleSubmitRemittance}
                          disabled={paySubmitting}
                          className="h-11 w-full rounded-full bg-penguin-pink-dark text-sm font-black text-white shadow-md disabled:cursor-wait disabled:opacity-60"
                        >
                          {paySubmitting ? "送出中..." : "送出匯款資料"}
                        </button>
                      </>
                    )}
                  </section>
                ) : null}
              </>
            )}
          </>
        )}
      </div>

      {circleEditorKey && circleEditorRow?.imageFile ? (
        <CircleEditorModal
          file={circleEditorRow.imageFile}
          initialStrokes={circleEditorRow.strokes}
          onClose={() => setCircleEditorKey(null)}
          onDone={handleCircleDone}
        />
      ) : null}

      {gachaPreviewUrl ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setGachaPreviewUrl(null)}>
          <button type="button" aria-label="關閉" onClick={() => setGachaPreviewUrl(null)} className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-lg font-black text-penguin-gray">
            ✕
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={gachaPreviewUrl} alt="扭到的商品" className="max-h-[80vh] max-w-full rounded-xl object-contain" onClick={(event) => event.stopPropagation()} />
        </div>
      ) : null}

      {minePreview ? (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-2 bg-black/80 p-4" onClick={() => setMinePreview(null)}>
          <button type="button" aria-label="關閉" onClick={() => setMinePreview(null)} className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-lg font-black text-penguin-gray">
            ✕
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={minePreview.url} alt="" className="max-h-[70vh] max-w-full rounded-xl object-contain" onClick={(event) => event.stopPropagation()} />
          <p className="text-sm font-bold text-white" onClick={(event) => event.stopPropagation()}>
            #{minePreview.orderNumber || "?"}
          </p>
        </div>
      ) : null}

      {cancelTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4" onClick={(event) => event.target === event.currentTarget && setCancelTarget(null)}>
          <div className="w-full max-w-xs rounded-2xl bg-white p-4">
            <h2 className="text-sm font-black text-penguin-gray">確定要取消 #{cancelTarget.orderNumber || ""} 嗎？</h2>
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

      {peekList ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4" onClick={(event) => event.target === event.currentTarget && setPeekList(null)}>
          <div className="flex max-h-[80vh] w-full max-w-xs flex-col rounded-2xl bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black text-penguin-gray">
                {peekList === "unpaid" ? "未匯款商品" : "已匯款商品"}（{peekItems.length} 件）
              </h2>
              <button type="button" onClick={() => setPeekList(null)} aria-label="關閉" className="flex h-7 w-7 items-center justify-center rounded-full border border-penguin-peach text-xs text-penguin-gray">
                ✕
              </button>
            </div>
            <div className="mt-2 flex-1 space-y-2 overflow-y-auto">
              {[...peekItems, ...peekShortage].map((item) => (
                <div key={item.id} className={`flex items-center gap-2 border-b border-dashed border-penguin-peach/50 pb-2 ${item.isShortage ? "opacity-50" : ""}`}>
                  {item.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.photoUrl} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" />
                  ) : (
                    <div className="h-9 w-9 shrink-0 rounded-lg bg-penguin-pink-light" />
                  )}
                  <div className="min-w-0 flex-1 text-xs font-bold text-penguin-gray">
                    <div className="flex flex-wrap items-center gap-1">
                      <span>#{item.orderNumber || "?"}</span>
                      <ChipBadge chip={item.purchaseChip} />
                      {peekList === "paid" ? <ChipBadge chip={item.paymentChip} /> : null}
                    </div>
                    <div className="text-[11px] text-gray-400">
                      {item.isShortage ? "缺貨，不用匯　" : ""}
                      {item.quantity} × NT$ {(item.unitPrice || 0).toLocaleString("zh-TW")}
                    </div>
                  </div>
                  <span className={`text-xs font-bold ${item.isShortage ? "text-gray-400 line-through" : "text-penguin-gray"}`}>
                    {money(peekList === "unpaid" ? item.owed : item.paidAmount)}
                  </span>
                </div>
              ))}
              {!peekItems.length && !peekShortage.length ? <p className="py-4 text-center text-xs font-bold text-gray-400">沒有{peekList === "unpaid" ? "未匯款" : "已匯款"}的商品</p> : null}
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-penguin-peach pt-2 text-sm font-black">
              <span className="text-penguin-gray">{peekList === "unpaid" ? "應匯合計" : "已匯款合計"}</span>
              <span className={peekList === "paid" ? "text-green-600" : "text-amber-600"}>{money(peekTotal)}</span>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div className="fixed inset-x-4 bottom-6 z-50 mx-auto max-w-xs rounded-xl bg-penguin-gray px-4 py-2.5 text-center text-xs font-bold text-white shadow-lg">{toast}</div>
      ) : null}
    </main>
  );
}
