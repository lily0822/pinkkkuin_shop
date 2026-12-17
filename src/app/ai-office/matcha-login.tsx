"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// 📦 箱箱：登入好購運（填集運單前要先登入）。雲端瀏覽器截驗證碼 → 使用者輸入 → 登入
// → 進「我的包裹」截圖。帳號密碼只在伺服器，這裡看不到也不送。
// API 只在辦公室獨立站（pinkkkuin-office）有，主站的 /ai-office 會顯示說明。

type Status = "none" | "captcha" | "active" | "expired";
type View = {
  configured: boolean;
  status: Status;
  captchaExpiresAt: string | null;
  tokenExpiresAt: string | null;
  loggedInAt: string | null;
  lastCheckedAt: string | null;
  lastValidAt: string | null;
  expiredAt: string | null;
  lastError: string;
};
type Reply = Partial<View> & { ok: boolean; error?: string; captcha?: string | null; screenshot?: string | null; timings?: { launchMs: number; totalMs: number } };

const API = "/api/ai-office/matcha";

function when(value: string | null | undefined) {
  if (!value) return "";
  return new Date(value).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}

function seconds(ms: number) {
  return (ms / 1000).toFixed(1);
}

/** refreshKey 變了就重新讀登入狀態（箱箱填寫時發現登入失效）；登入成功呼叫 onLoggedIn。 */
export default function MatchaLogin({ refreshKey = 0, onLoggedIn }: { refreshKey?: number; onLoggedIn?: () => void } = {}) {
  const [view, setView] = useState<View | null>(null);
  const [unavailable, setUnavailable] = useState("");
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [timing, setTiming] = useState("");
  const [zoomed, setZoomed] = useState(false);
  const codeBox = useRef<HTMLInputElement>(null);

  const apply = useCallback((reply: Reply) => {
    if (reply.status) setView((prior) => ({ ...(prior ?? {} as View), ...reply } as View));
    if (reply.captcha !== undefined) setCaptcha(reply.captcha);
    if (reply.timings) setTiming(`這次花 ${seconds(reply.timings.totalMs)} 秒（開瀏覽器 ${seconds(reply.timings.launchMs)} 秒）`);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(API, { cache: "no-store" }).then(async (response) => {
      const reply = await response.json().catch(() => ({ ok: false })) as Reply;
      if (cancelled) return;
      if (response.status === 404) setUnavailable("箱箱的好購運登入只在辦公室網站（pinkkkuin-office.vercel.app）可以用。");
      else if (!reply.ok) setUnavailable(reply.error || "箱箱的登入紀錄讀不到。");
      else apply(reply);
    }).catch(() => { if (!cancelled) setUnavailable("連不上辦公室伺服器。"); });
    return () => { cancelled = true; };
  }, [apply, refreshKey]);

  async function act(action: "start" | "login" | "check" | "forget", label: string) {
    if (busy) return;
    setBusy(label);
    setMessage(null);
    try {
      const response = await fetch(API, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify(action === "login" ? { action, code } : { action }),
      });
      const reply = await response.json().catch(() => ({ ok: false, error: "伺服器沒有正常回應。" })) as Reply;
      apply(reply);
      if (action === "start" || action === "login") setCode("");
      if (reply.screenshot !== undefined) setScreenshot(reply.screenshot ?? null);
      if (!reply.ok) {
        setMessage({ tone: "warn", text: reply.error || "這次沒有成功，請再試一次。" });
        if (reply.captcha) codeBox.current?.focus();
        return;
      }
      if (action === "start") { setScreenshot(null); requestAnimationFrame(() => codeBox.current?.focus()); }
      if (action === "login") {
        setCaptcha(null);
        setMessage({ tone: "ok", text: reply.screenshot ? "登入成功！下面是「我的包裹」的畫面。" : "登入成功，但「我的包裹」沒有打開。" });
        onLoggedIn?.();
      }
      if (action === "check") setMessage({ tone: "ok", text: "登入還有效，下面是「我的包裹」現在的畫面。" });
      if (action === "forget") { setCaptcha(null); setScreenshot(null); setMessage({ tone: "ok", text: "已經刪掉保存的登入狀態。" }); }
    } catch {
      setMessage({ tone: "warn", text: "連不上辦公室伺服器，請再試一次。" });
    } finally {
      setBusy("");
    }
  }

  if (unavailable) return (
    <section className="office-line" aria-label="好購運登入">
      <div className="office-line-row"><strong>好購運</strong><span className="office-line-text">{unavailable}</span></div>
    </section>
  );
  if (!view) return (
    <section className="office-line" aria-label="好購運登入">
      <div className="office-line-row"><strong>好購運</strong><span className="office-line-text">讀取登入狀態…</span></div>
    </section>
  );

  const waitingCode = view.status === "captcha" && captcha;
  const until = view.tokenExpiresAt ? new Date(view.tokenExpiresAt) : null;
  const statusText = view.status === "active" ? `已登入${until ? `・到 ${until.getMonth() + 1}/${until.getDate()}` : ""}`
    : view.status === "expired" ? "登入已失效" : waitingCode ? "等你輸入驗證碼" : "還沒登入";
  const tone = view.status === "active" ? "ok" : view.status === "expired" ? "warn" : "";

  // 平常只有一行：「好購運 已登入・到 12/24」＋小按鈕；要輸入驗證碼、失效、有訊息或截圖時才展開
  return (
    <section className={`office-line${waitingCode || view.status === "expired" ? " is-open" : ""}`} aria-label="好購運登入">
      <div className="office-line-row">
        <strong>好購運</strong>
        <span className={`office-line-text${tone ? ` is-${tone}` : ""}`}
          title={view.status === "active" ? `登入時間 ${when(view.loggedInAt) || "—"}${view.lastValidAt ? `｜最後確認 ${when(view.lastValidAt)}` : ""}` : undefined}>
          {statusText}
        </span>
        {!waitingCode && (
          <span className="office-line-actions">
            {view.status === "active" ? <>
              <button type="button" className="office-line-button" disabled={Boolean(busy)} onClick={() => void act("check", "開「我的包裹」確認中…")}>確認登入</button>
              <button type="button" className="office-line-button is-quiet" disabled={Boolean(busy)} title="登出並刪除保存的登入"
                onClick={() => void act("forget", "刪除中…")}>登出</button>
            </> : (
              <button type="button" className="office-line-button" disabled={Boolean(busy) || !view.configured} onClick={() => void act("start", "打開好購運登入頁…")}>
                {view.status === "expired" ? "重新登入" : "登入"}
              </button>
            )}
          </span>
        )}
      </div>

      {!view.configured && <p className="office-matcha-note is-warn">伺服器還沒設定好購運帳號密碼（HOWGOWIN_USERNAME／HOWGOWIN_PASSWORD）。</p>}
      {view.status === "expired" && !waitingCode && <p className="office-matcha-note is-warn">好購運的登入失效了，請按「重新登入」輸入驗證碼。</p>}

      {waitingCode && (
        <form className="office-matcha-captcha" onSubmit={(event) => { event.preventDefault(); void act("login", "登入中…"); }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={captcha} alt="好購運驗證碼" />
          <div className="office-matcha-row">
            <input
              ref={codeBox} value={code} inputMode="numeric" autoComplete="one-time-code" enterKeyHint="go" maxLength={8}
              placeholder="輸入圖片上的數字" aria-label="驗證碼" disabled={Boolean(busy)}
              onChange={(event) => setCode(event.target.value.replace(/[^A-Za-z0-9]/g, ""))}
            />
            <button type="submit" disabled={Boolean(busy) || code.length < 3}>登入</button>
          </div>
          <button type="button" className="office-matcha-link" disabled={Boolean(busy)} onClick={() => void act("start", "換一張驗證碼…")}>看不清楚，換一張</button>
        </form>
      )}

      {busy && <p className="office-matcha-note" role="status">{busy}（雲端瀏覽器大約要 5～20 秒）</p>}
      {message && (
        <p className={`office-matcha-note${message.tone === "warn" ? " is-warn" : " is-ok"}`} role="status">
          {message.text}{timing && !busy ? ` ${timing}` : ""}
          {!busy && <button type="button" className="office-line-close" aria-label="收起訊息" onClick={() => { setMessage(null); setScreenshot(null); setTiming(""); }}>✕</button>}
        </p>
      )}
      {screenshot && (
        // 瀏覽器不讓 data: 圖片開新分頁，所以用點一下放大／縮小
        <button type="button" className={`office-matcha-shot${zoomed ? " is-zoomed" : ""}`} onClick={() => setZoomed((value) => !value)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={screenshot} alt="好購運「我的包裹」截圖" />
          <small>{zoomed ? "點一下縮小" : "點一下放大（可左右滑）"}</small>
        </button>
      )}
    </section>
  );
}
