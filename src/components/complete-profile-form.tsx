"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { isValidTaiwanMobile, normalizeTaiwanMobile } from "@/lib/phone";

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
  const [submitting, setSubmitting] = useState(false);

  const cleanedPhone = normalizeTaiwanMobile(phone);
  const phoneOk = isValidTaiwanMobile(phone);
  const canSubmit = name.trim().length >= 2 && phoneOk;

  async function submit() {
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
      router.replace(next);
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "會員資料儲存失敗，請稍後再試。");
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

      {error ? <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-bold text-red-600">{error}</p> : null}

      <button
        type="button"
        onClick={submit}
        disabled={submitting || !canSubmit}
        className="h-12 w-full rounded-full bg-penguin-pink-dark px-6 text-sm font-black text-white shadow-md transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? "處理中..." : "儲存並繼續"}
      </button>
    </div>
  );
}
