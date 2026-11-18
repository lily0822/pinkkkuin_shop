"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// 「重新發送」倒數狀態——註冊精靈 Email 認證、忘記密碼都共用這支 hook，
// 不要各自重寫一套計時器邏輯。倒數結束時間存 sessionStorage（key 帶
// email，同一支信箱換頁/重新整理後可以接續），讀寫都包 try/catch，
// 失敗就當作沒有倒數在跑，不能讓頁面壞掉。
function storageKey(key: string) {
  return `pinkkkuin_resend_cooldown_${key}`;
}

export function useResendCooldown(key: string) {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const tick = useCallback((endAt: number) => {
    const update = () => {
      const remaining = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 0 && timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
    update();
    if (timerRef.current) clearInterval(timerRef.current);
    if (endAt > Date.now()) {
      timerRef.current = setInterval(update, 1000);
    }
  }, []);

  useEffect(() => {
    // 這整個 effect 是在跟外部系統（sessionStorage）同步狀態，不是單純
    // 衍生自其他 state——key 變了（換一個 email）就要重新讀一次這個
    // email 的倒數期限，讀到的值才是這裡唯一的真相來源。
    try {
      const raw = sessionStorage.getItem(storageKey(key));
      const endAt = raw ? Number(raw) : 0;
      if (endAt && endAt > Date.now()) {
        tick(endAt);
      } else {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSecondsLeft(0);
      }
    } catch {
      setSecondsLeft(0);
    }
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key 變了（換 email）才需要重新讀取/重設倒數
  }, [key]);

  const start = useCallback(
    (seconds: number) => {
      const safeSeconds = Math.max(1, Math.round(seconds));
      const endAt = Date.now() + safeSeconds * 1000;
      try {
        sessionStorage.setItem(storageKey(key), String(endAt));
      } catch {
        // 寫入失敗（無痕模式等）就不接續，但不能讓倒數本身壞掉
      }
      tick(endAt);
    },
    [key, tick],
  );

  return { secondsLeft, start };
}
