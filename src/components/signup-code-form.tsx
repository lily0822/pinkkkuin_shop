"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { GoogleButton } from "@/components/auth-form";
import { PasswordInput } from "@/components/password-input";
import { useResendCooldown } from "@/components/use-resend-cooldown";

const DEFAULT_RETRY_AFTER_SECONDS = 60;

type SignupCodeFormProps = {
  nextPath?: string;
};

export function SignupCodeForm({ nextPath = "/member" }: SignupCodeFormProps) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const resend = useResendCooldown(email.trim().toLowerCase() || "signup");

  const passwordLenOk = password.length >= 8;
  const passwordComboOk = /[a-zA-Z]/.test(password) && /\d/.test(password);
  const passwordNoSpaceOk = password.trim().length === password.length && password.trim().length > 0;
  const passwordMatchOk = password.length > 0 && password === confirmPassword;
  const passwordStepOk = passwordLenOk && passwordComboOk && passwordNoSpaceOk && passwordMatchOk;

  async function createAccount() {
    setError("");
    setAlreadyRegistered(false);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("請輸入有效的 Email。");
      return;
    }
    if (!passwordStepOk) {
      setError("請確認密碼至少 8 個字元、同時包含英文與數字，且兩次輸入一致。");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password, confirmPassword }),
      });
      const result = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string; retryAfterSeconds?: number }
        | null;
      if (response.status === 429) {
        // 正常流程不顯示紅字「請求太頻繁」，改讓按鈕直接進入倒數。
        resend.start(Number(result?.retryAfterSeconds) || DEFAULT_RETRY_AFTER_SECONDS);
        setStep(2);
        return;
      }
      if (!response.ok || !result?.ok) {
        if (response.status === 409) setAlreadyRegistered(true);
        throw new Error(result?.error || "註冊申請無法完成，請稍後再試。");
      }
      setStep(2);
      resend.start(DEFAULT_RETRY_AFTER_SECONDS);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "註冊申請無法完成，請稍後再試。");
    } finally {
      setSubmitting(false);
    }
  }

  async function resendCode() {
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/signup/resend-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const result = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string; retryAfterSeconds?: number }
        | null;
      if (response.status === 429) {
        resend.start(Number(result?.retryAfterSeconds) || DEFAULT_RETRY_AFTER_SECONDS);
        return;
      }
      if (!response.ok || !result?.ok) throw new Error(result?.error || "驗證碼寄送失敗，請稍後再試。");
      resend.start(DEFAULT_RETRY_AFTER_SECONDS);
    } catch (resendError) {
      setError(resendError instanceof Error ? resendError.message : "驗證碼寄送失敗，請稍後再試。");
    } finally {
      setSubmitting(false);
    }
  }

  async function verifyCode() {
    setError("");
    if (!/^\d{6,10}$/.test(code)) {
      setError("請輸入驗證碼。");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/signup/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), code }),
      });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "驗證碼錯誤或已過期，請重新寄送。");
      router.replace(nextPath);
      router.refresh();
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : "驗證碼錯誤或已過期，請重新寄送。");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md rounded-[28px] border-2 border-penguin-peach bg-white p-6 shadow-sm sm:p-8">
      <h1 className="text-3xl font-black text-penguin-gray">會員註冊</h1>

      {step === 1 ? (
        <>
          <div className="mt-7 space-y-4">
            <label className="block text-sm font-black text-penguin-gray">
              Email
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="mt-2 h-12 w-full rounded-2xl border-2 border-penguin-peach bg-white px-4 text-sm font-bold outline-none transition focus:border-penguin-pink"
                required
              />
            </label>

            <div>
              <PasswordInput label="密碼" value={password} onChange={setPassword} autoComplete="new-password" />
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
              <PasswordInput label="確認密碼" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" />
              {confirmPassword ? (
                <p className={`mt-1.5 text-xs font-bold ${passwordMatchOk ? "text-emerald-700" : "text-gray-400"}`}>
                  {passwordMatchOk ? "兩次密碼一致。" : "兩次輸入的密碼不一樣。"}
                </p>
              ) : null}
            </div>
          </div>

          {error ? (
            <div className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm font-bold text-red-600">
              {error}
              {alreadyRegistered ? (
                <>
                  {" "}
                  <Link href="/login" className="underline underline-offset-2">
                    會員登入
                  </Link>
                  {" / "}
                  <Link href="/forgot-password" className="underline underline-offset-2">
                    忘記密碼
                  </Link>
                </>
              ) : null}
            </div>
          ) : null}

          <button
            type="button"
            onClick={createAccount}
            disabled={submitting}
            className="mt-6 h-12 w-full rounded-full bg-penguin-pink-dark px-6 text-sm font-black text-white shadow-md transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "處理中..." : "建立帳號"}
          </button>

          <div className="mt-4 space-y-3">
            <div className="flex items-center gap-3 text-xs font-bold text-gray-400">
              <span className="h-px flex-1 bg-penguin-peach" />
              <span>或</span>
              <span className="h-px flex-1 bg-penguin-peach" />
            </div>
            <GoogleButton nextPath={nextPath} />
          </div>

          <p className="mt-5 text-center text-sm font-bold text-penguin-pink-dark">
            已經有帳號？<Link href="/login">會員登入</Link>
          </p>
        </>
      ) : (
        <>
          <p className="mt-2 text-sm font-bold text-gray-500">已寄出驗證碼到 {email}，10 分鐘內有效。</p>

          <div className="mt-6 flex items-end gap-2">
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
              onClick={resendCode}
              disabled={submitting || resend.secondsLeft > 0}
              className="h-12 shrink-0 rounded-full bg-penguin-pink-light px-4 text-sm font-black text-penguin-pink-dark disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400"
            >
              {resend.secondsLeft > 0 ? `重新寄送（${resend.secondsLeft}）` : "重新寄送驗證碼"}
            </button>
          </div>

          {error ? <p className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm font-bold text-red-600">{error}</p> : null}

          <button
            type="button"
            onClick={verifyCode}
            disabled={submitting || code.length < 6}
            className="mt-6 h-12 w-full rounded-full bg-penguin-pink-dark px-6 text-sm font-black text-white shadow-md transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "處理中..." : "驗證"}
          </button>
        </>
      )}
    </div>
  );
}
