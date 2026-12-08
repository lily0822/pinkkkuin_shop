"use client";

import { useEffect, useRef, useState } from "react";
import { useLiff } from "@/lib/line/use-liff";
import { LiveErrorScreen } from "@/components/live-error-screen";

type LiffAuthPurpose = "order-window" | "wish" | "bind" | "preorder-window";

// LIFF 認人（2026-12-03 新增）：固定網址（liff.line.me/{LIFF_ID}/order
// 之類，不帶簽章連結 token）打開視窗時顯示這個元件，負責：
//   1. 用 useLiff() 判斷在不在 LINE 裡（isInClient()）——不在的話（一般
//      外部瀏覽器）直接顯示「請在 LINE 裡開啟」，不自己做任何登入流程。
//   2. 在 LINE 裡的話，拿 liff.getIDToken()，送到 /api/live/liff-auth
//      換成一支一般的簽章連結 token（伺服器端用 LINE 官方的 ID token
//      驗證端點驗證，不是信任前端）。
//   3. 換到 token 後整頁導回同一個路徑＋這支 token，讓頁面用跟「從
//      LINE 卡片按鈕點進來」完全相同的路徑重新渲染——不用另外維護一套
//      「LIFF 認人專用」的畫面或 API，所有既有的身分驗證/寫入 API 都
//      不用改。
//   4. 任何一步失敗（不在 LIFF、ID token 拿不到、伺服器驗證失敗）都
//      顯示「請從 LINE 重新開啟」，不會讓視窗卡在空白畫面或壞掉。
export function LiveLiffAuthGate({ purpose, targetPath, expiredMessage = "請從 LINE 重新開啟。" }: {
  purpose: LiffAuthPurpose;
  targetPath: string;
  expiredMessage?: string;
}) {
  const { status, getIdToken } = useLiff();
  const [failed, setFailed] = useState(false);
  const attemptedRef = useRef(false);

  useEffect(() => {
    if (status === "initializing" || attemptedRef.current) return;
    attemptedRef.current = true;

    if (status !== "ready") {
      setFailed(true);
      return;
    }

    (async () => {
      try {
        const idToken = await getIdToken();
        if (!idToken) {
          setFailed(true);
          return;
        }
        const response = await fetch("/api/live/liff-auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken, purpose }),
        });
        const result = (await response.json().catch(() => null)) as { ok?: boolean; token?: string } | null;
        if (!response.ok || !result?.ok || !result.token) {
          setFailed(true);
          return;
        }
        window.location.replace(`${targetPath}${targetPath.includes("?") ? "&" : "?"}token=${encodeURIComponent(result.token)}`);
      } catch {
        setFailed(true);
      }
    })();
  }, [status, getIdToken, purpose, targetPath]);

  if (failed) {
    // status === "unavailable"：確定不在 LIFF 環境（isInClient()=false，
    // 一般外部瀏覽器）或本機/這個環境沒設定 NEXT_PUBLIC_LIFF_ID。
    // status === "failed"：在 LIFF 環境但初始化/認人過程本身出錯。
    // 兩種對客人來說都是「這裡打不開」，文字依規格稍微區分。
    return status === "unavailable" ? (
      <LiveErrorScreen title="請在 LINE 裡開啟" message="請透過 LINE 開啟這個連結。" />
    ) : (
      <LiveErrorScreen title="連結已過期" message={expiredMessage} />
    );
  }

  return (
    <main className="flex min-h-[50vh] items-center justify-center bg-white px-4">
      <p className="text-sm font-bold text-penguin-gray">讀取中...</p>
    </main>
  );
}
