"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { isValidTaiwanMobile } from "@/lib/phone";
import { validateDisplayName } from "@/lib/member/validation";

export function CompleteProfileForm({
  initialName,
  initialPhone,
  next,
}: {
  initialName: string;
  initialPhone: string;
  next: string;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; phone?: string }>({});
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    setError("");
    const nextFieldErrors: { name?: string; phone?: string } = {};
    const nameError = validateDisplayName(name);
    if (nameError) nextFieldErrors.name = nameError;
    if (!isValidTaiwanMobile(phone)) nextFieldErrors.phone = "手機要是 09 開頭共 10 碼，例如 0912345678。";
    setFieldErrors(nextFieldErrors);
    if (Object.keys(nextFieldErrors).length > 0) return;

    setSubmitting(true);
    try {
      const response = await fetch("/api/member/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: name.trim(), phone }),
      });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) {
        const message = result?.error || "會員資料儲存失敗，請稍後再試。";
        if (response.status === 409) {
          setFieldErrors((current) => ({ ...current, phone: message }));
        } else {
          setError(message);
        }
        return;
      }
      router.replace(next);
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "會員資料儲存失敗，請稍後再試。");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-6 space-y-4">
      <label className="block text-sm font-black text-penguin-gray">
        姓名
        <input
          autoComplete="name"
          placeholder="例如：王小美"
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={`mt-2 h-12 w-full rounded-2xl border-2 bg-white px-4 text-sm font-bold outline-none transition placeholder:text-gray-300 ${
            fieldErrors.name ? "border-red-300 focus:border-red-400" : "border-penguin-peach focus:border-penguin-pink"
          }`}
        />
        {fieldErrors.name ? <p className="mt-1.5 text-xs font-bold text-red-500">{fieldErrors.name}</p> : null}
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
          className={`mt-2 h-12 w-full rounded-2xl border-2 bg-white px-4 text-sm font-bold outline-none transition placeholder:text-gray-300 ${
            fieldErrors.phone ? "border-red-300 focus:border-red-400" : "border-penguin-peach focus:border-penguin-pink"
          }`}
        />
        {fieldErrors.phone ? <p className="mt-1.5 text-xs font-bold text-red-500">{fieldErrors.phone}</p> : null}
      </label>

      {error ? <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-bold text-red-600">{error}</p> : null}

      <button
        type="button"
        onClick={submit}
        disabled={submitting}
        className="h-12 w-full rounded-full bg-penguin-pink-dark px-6 text-sm font-black text-white shadow-md transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? "處理中..." : "儲存並繼續"}
      </button>
    </div>
  );
}
