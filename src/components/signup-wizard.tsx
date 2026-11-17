"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { GoogleButton } from "@/components/auth-form";
import { PasswordInput } from "@/components/password-input";
import { isValidTaiwanMobile, normalizeTaiwanMobile } from "@/lib/phone";

type WizardStep = "loading" | 1 | 2 | 3;

const STEP_LABELS: Record<1 | 2 | 3, string> = {
  1: "Email 認證",
  2: "設定密碼",
  3: "會員資料",
};

function StepDot({ step, current }: { step: 1 | 2 | 3; current: WizardStep }) {
  const isDone = typeof current === "number" && step < current;
  const isActive = current === step;
  return (
    <div className="flex w-16 flex-none flex-col items-center gap-1.5">
      <div
        className={`grid h-10 w-10 place-items-center rounded-full text-base font-black transition ${
          isDone
            ? "bg-emerald-100 text-emerald-700"
            : isActive
              ? "bg-penguin-pink-dark text-white"
              : "bg-gray-200 text-white"
        }`}
      >
        {isDone ? <Check size={20} strokeWidth={3} /> : step}
      </div>
      <p className={`whitespace-nowrap text-center text-xs font-bold ${isActive || isDone ? "text-penguin-pink-dark" : "text-gray-400"}`}>
        {STEP_LABELS[step]}
      </p>
    </div>
  );
}

function StepBar({ filled }: { filled: boolean }) {
  return <div className={`mt-5 h-0.5 flex-1 ${filled ? "bg-emerald-200" : "bg-gray-200"}`} />;
}

export function SignupWizard() {
  const router = useRouter();
  const [step, setStep] = useState<WizardStep>("loading");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const cooldownTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  // 已經有 session（例如驗證過信箱、但之前中途離開沒設密碼/沒填資料）
  // 就不要再走一次 email/密碼，直接交給補充資料頁統一處理。
  useEffect(() => {
    let cancelled = false;
    fetch("/api/member/profile", { cache: "no-store" })
      .then((response) => {
        if (cancelled) return;
        if (response.status === 401) {
          setStep(1);
          return;
        }
        router.replace(`/complete-profile?next=${encodeURIComponent("/member")}`);
      })
      .catch(() => {
        if (!cancelled) setStep(1);
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  useEffect(() => {
    return () => {
      if (cooldownTimer.current) clearInterval(cooldownTimer.current);
    };
  }, []);

  function startCooldown() {
    setResendCooldown(60);
    if (cooldownTimer.current) clearInterval(cooldownTimer.current);
    cooldownTimer.current = setInterval(() => {
      setResendCooldown((value) => {
        if (value <= 1) {
          if (cooldownTimer.current) clearInterval(cooldownTimer.current);
          return 0;
        }
        return value - 1;
      });
    }, 1000);
  }

  async function sendCode() {
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("請輸入有效的 Email。");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/signup/send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "驗證碼寄送失敗，請稍後再試。");
      setCodeSent(true);
      startCooldown();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "驗證碼寄送失敗，請稍後再試。");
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
      if (!response.ok || !result?.ok) throw new Error(result?.error || "驗證碼錯誤或已過期，請重新取得。");
      if (cooldownTimer.current) clearInterval(cooldownTimer.current);
      setStep(2);
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : "驗證碼錯誤或已過期，請重新取得。");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitPassword() {
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/signup/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, confirmPassword }),
      });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "密碼設定失敗，請稍後再試。");
      setStep(3);
    } catch (passwordError) {
      setError(passwordError instanceof Error ? passwordError.message : "密碼設定失敗，請稍後再試。");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitProfile() {
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/member/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: name.trim(), phone }),
      });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "會員資料儲存失敗，請稍後再試。");
      router.replace("/member");
      router.refresh();
    } catch (profileError) {
      setError(profileError instanceof Error ? profileError.message : "會員資料儲存失敗，請稍後再試。");
      setSubmitting(false);
    }
  }

  const passwordLenOk = password.length >= 8;
  const passwordNoSpaceOk = password.trim().length === password.length && password.trim().length > 0;
  const passwordMatchOk = password.length > 0 && password === confirmPassword;
  const passwordStepOk = passwordLenOk && passwordNoSpaceOk && passwordMatchOk;

  const cleanedPhone = normalizeTaiwanMobile(phone);
  const phoneOk = isValidTaiwanMobile(phone);
  const profileStepOk = name.trim().length >= 2 && phoneOk;

  if (step === "loading") {
    return (
      <div className="mx-auto w-full max-w-md rounded-[28px] border-2 border-penguin-peach bg-white p-8 text-center text-sm font-bold text-gray-400 shadow-sm">
        載入中...
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <div className="flex items-start px-1">
        <StepDot step={1} current={step} />
        <StepBar filled={typeof step === "number" && step > 1} />
        <StepDot step={2} current={step} />
        <StepBar filled={typeof step === "number" && step > 2} />
        <StepDot step={3} current={step} />
      </div>

      <div className="rounded-[28px] border-2 border-penguin-peach bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-black uppercase tracking-[0.24em] text-penguin-pink-dark">Pinkkkuin Member</p>

        {step === 1 ? (
          <>
            <h1 className="mt-2 text-2xl font-black text-penguin-gray">Email 認證</h1>
            <p className="mt-1 text-sm font-bold text-gray-500">輸入 Email，我們會寄一組認證碼給你。</p>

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
                disabled={submitting}
                className="h-12 shrink-0 rounded-full bg-penguin-pink-light px-4 text-sm font-black text-penguin-pink-dark disabled:cursor-not-allowed disabled:opacity-60"
              >
                {codeSent ? "重新發送" : "獲取認證碼"}
              </button>
            </div>

            {codeSent ? (
              <div className="mt-4">
                <label className="block text-sm font-black text-penguin-gray">
                  認證碼
                  <input
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={10}
                    value={code}
                    onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 10))}
                    className="mt-2 h-14 w-full rounded-2xl border-2 border-penguin-peach bg-white text-center text-2xl font-black tracking-[0.4em] outline-none transition focus:border-penguin-pink"
                  />
                </label>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-gray-500">
                  <span>已寄到 {email}，10 分鐘內有效。</span>
                  <button
                    type="button"
                    onClick={sendCode}
                    disabled={resendCooldown > 0 || submitting}
                    className="font-black text-penguin-pink-dark underline underline-offset-2 disabled:text-gray-400 disabled:no-underline"
                  >
                    重新寄送{resendCooldown > 0 ? `（${resendCooldown} 秒後可用）` : ""}
                  </button>
                </div>
                <p className="mt-1.5 text-xs font-bold text-gray-400">沒收到？請先看垃圾郵件匣，或確認 Email 有沒有打錯。</p>
              </div>
            ) : null}

            {error ? (
              <div className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm font-bold text-red-600">
                {error}
                {error.includes("已註冊") ? (
                  <>
                    {" "}
                    <Link href="/forgot-password" className="underline underline-offset-2">
                      忘記密碼？
                    </Link>
                  </>
                ) : null}
              </div>
            ) : null}

            {codeSent ? (
              <button
                type="button"
                onClick={verifyCode}
                disabled={submitting || code.length < 6}
                className="mt-6 h-12 w-full rounded-full bg-penguin-pink-dark px-6 text-sm font-black text-white shadow-md transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? "處理中..." : "下一步"}
              </button>
            ) : null}

            <div className="mt-5 flex items-center gap-3 text-xs font-bold text-gray-400">
              <span className="h-px flex-1 bg-penguin-peach" />
              <span>或</span>
              <span className="h-px flex-1 bg-penguin-peach" />
            </div>
            <div className="mt-3">
              <GoogleButton nextPath="/member" />
            </div>
            <p className="mt-4 text-center text-sm font-bold text-penguin-pink-dark">
              已經有帳號？<Link href="/login">會員登入</Link>
            </p>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <h1 className="mt-2 text-2xl font-black text-penguin-gray">設定密碼</h1>
            <p className="mt-1 text-sm font-bold text-gray-500">Email 已驗證，接著設定登入密碼。</p>

            <div className="mt-6 space-y-4">
              <div>
                <PasswordInput label="密碼" value={password} onChange={setPassword} autoComplete="new-password" />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${passwordLenOk ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-400"}`}>
                    至少 8 個字元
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

            {error ? <p className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm font-bold text-red-600">{error}</p> : null}

            <button
              type="button"
              onClick={submitPassword}
              disabled={submitting || !passwordStepOk}
              className="mt-6 h-12 w-full rounded-full bg-penguin-pink-dark px-6 text-sm font-black text-white shadow-md transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? "處理中..." : "下一步"}
            </button>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <h1 className="mt-2 text-2xl font-black text-penguin-gray">會員資料</h1>
            <p className="mt-1 text-sm font-bold text-gray-500">結帳時會自動帶入，之後可以在會員中心修改。</p>

            <div className="mt-6 space-y-4">
              <label className="block text-sm font-black text-penguin-gray">
                姓名
                <input
                  autoComplete="name"
                  placeholder="例如：王小美"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="mt-2 h-12 w-full rounded-2xl border-2 border-penguin-peach bg-white px-4 text-sm font-bold outline-none transition placeholder:text-gray-300 focus:border-penguin-pink"
                />
              </label>
              <label className="block text-sm font-black text-penguin-gray">
                手機號碼
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="0912345678"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  className="mt-2 h-12 w-full rounded-2xl border-2 border-penguin-peach bg-white px-4 text-sm font-bold outline-none transition placeholder:text-gray-300 focus:border-penguin-pink"
                />
                <p className={`mt-1.5 text-xs font-bold ${!phone ? "text-gray-400" : phoneOk ? "text-emerald-700" : "text-red-500"}`}>
                  {!phone ? "請填台灣手機號碼，09 開頭共 10 碼。" : phoneOk ? `格式正確：${cleanedPhone}` : "手機要是 09 開頭共 10 碼，例如 0912345678。"}
                </p>
              </label>
            </div>

            {error ? <p className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm font-bold text-red-600">{error}</p> : null}

            <button
              type="button"
              onClick={submitProfile}
              disabled={submitting || !profileStepOk}
              className="mt-6 h-12 w-full rounded-full bg-penguin-pink-dark px-6 text-sm font-black text-white shadow-md transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? "處理中..." : "完成註冊"}
            </button>
            <p className="mt-3 text-center text-xs font-bold text-gray-400">
              按下完成即代表同意
              <Link href="/privacy" target="_blank" className="font-bold text-penguin-pink-dark underline">
                隱私權政策
              </Link>
              與
              <Link href="/returns" target="_blank" className="font-bold text-penguin-pink-dark underline">
                退換貨說明
              </Link>
            </p>
          </>
        ) : null}
      </div>
    </div>
  );
}
