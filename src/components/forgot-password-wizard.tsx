"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PasswordInput } from "@/components/password-input";
import { useResendCooldown } from "@/components/use-resend-cooldown";

const DEFAULT_RETRY_AFTER_SECONDS = 60;

export function ForgotPasswordWizard() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [notRegistered, setNotRegistered] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const resend = useResendCooldown(email.trim().toLowerCase() || "forgot-password");

  async function sendCode() {
    setError("");
    setNotRegistered(false);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("請輸入有效的 Email。");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/forgot-password/send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const result = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string; reason?: string; retryAfterSeconds?: number }
        | null;
      if (response.status === 429) {
        // 正常流程不顯示紅字「請稍後再試」，改讓按鈕直接進入倒數。
        resend.start(Number(result?.retryAfterSeconds) || DEFAULT_RETRY_AFTER_SECONDS);
        return;
      }
      if (!response.ok || !result?.ok) {
        if (result?.reason === "not_registered") setNotRegistered(true);
        throw new Error(result?.error || "操作失敗，請稍後再試。");
      }
      setStep(2);
      resend.start(DEFAULT_RETRY_AFTER_SECONDS);
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "操作失敗，請稍後再試。");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitReset() {
    setError("");
    if (!/^\d{6,10}$/.test(code)) {
      setError("請輸入驗證碼。");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/forgot-password/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), code, password, confirmPassword }),
      });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "操作失敗，請稍後再試。");
      router.replace("/login?reset=success");
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : "操作失敗，請稍後再試。");
    } finally {
      setSubmitting(false);
    }
  }

  const passwordLenOk = password.length >= 8;
  const passwordNoSpaceOk = password.trim().length === password.length && password.trim().length > 0;
  const passwordComboOk = /[a-zA-Z]/.test(password) && /\d/.test(password);
  const passwordMatchOk = password.length > 0 && password === confirmPassword;

  return (
    <div className="mx-auto w-full max-w-md rounded-[28px] border-2 border-penguin-peach bg-white p-6 shadow-sm sm:p-8">
      <h1 className="text-2xl font-black text-penguin-gray">忘記密碼</h1>

      {step === 1 ? (
        <>
          <div className="mt-6 flex items-end gap-2">
            <label className="block flex-1 text-sm font-black text-penguin-gray">
              Email
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="mt-2 h-12 w-full rounded-2xl border-2 border-penguin-peach bg-white px-4 text-sm font-bold outline-none transition focus:border-penguin-pink"
              />
            </label>
            <button
              type="button"
              onClick={sendCode}
              disabled={submitting || resend.secondsLeft > 0}
              className="h-12 shrink-0 rounded-full bg-penguin-pink-light px-4 text-sm font-black text-penguin-pink-dark disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400"
            >
              {resend.secondsLeft > 0 ? `重新發送（${resend.secondsLeft}）` : "獲取驗證碼"}
            </button>
          </div>

          {error ? (
            <div className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm font-bold text-red-600">
              {error}
              {notRegistered ? (
                <>
                  {" "}
                  <Link href="/signup" className="underline underline-offset-2">
                    會員註冊
                  </Link>
                </>
              ) : null}
            </div>
          ) : null}

          <p className="mt-4 text-center text-sm font-bold text-penguin-pink-dark">
            想起密碼了？<Link href="/login">會員登入</Link>
          </p>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm font-bold text-gray-500">已寄出重設密碼驗證碼到 {email}，10 分鐘內有效。</p>

          <div className="mt-6 space-y-4">
            <div className="flex items-end gap-2">
              <label className="block flex-1 text-sm font-black text-penguin-gray">
                驗證碼
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={10}
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 10))}
                  className="mt-2 h-12 w-full rounded-2xl border-2 border-penguin-peach bg-white px-4 text-center text-lg font-black tracking-[0.3em] outline-none transition focus:border-penguin-pink"
                />
              </label>
              <button
                type="button"
                onClick={sendCode}
                disabled={submitting || resend.secondsLeft > 0}
                className="h-12 shrink-0 rounded-full bg-penguin-pink-light px-4 text-sm font-black text-penguin-pink-dark disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400"
              >
                {resend.secondsLeft > 0 ? `重新寄送（${resend.secondsLeft}）` : "重新寄送驗證碼"}
              </button>
            </div>

            <div>
              <PasswordInput label="新密碼" value={password} onChange={setPassword} autoComplete="new-password" />
              <div className="mt-2 flex flex-wrap gap-1.5">
                <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${passwordLenOk ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-400"}`}>
                  至少 8 個字元
                </span>
                <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${passwordComboOk ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-400"}`}>
                  含英文與數字
                </span>
                <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${passwordNoSpaceOk ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-400"}`}>
                  不可包含前後空格
                </span>
              </div>
            </div>
            <div>
              <PasswordInput label="確認新密碼" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" />
              {confirmPassword ? (
                <p className={`mt-1.5 text-xs font-bold ${passwordMatchOk ? "text-emerald-700" : "text-gray-400"}`}>
                  {passwordMatchOk ? "兩次密碼一致。" : "兩次輸入的密碼不一樣。"}
                </p>
              ) : null}
            </div>
          </div>

          {error ? <p className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm font-bold text-red-600">{error}</p> : null}

          <button
            type="button"
            onClick={submitReset}
            disabled={submitting}
            className="mt-6 h-12 w-full rounded-full bg-penguin-pink-dark px-6 text-sm font-black text-white shadow-md transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "處理中..." : "更新密碼"}
          </button>
        </>
      )}
    </div>
  );
}
