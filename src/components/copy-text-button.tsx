"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

// 一鍵複製文字（例如 ATM 轉帳帳號）。複製失敗時退回選取文字，客人仍可手動複製。
export function CopyTextButton({ text, label = "複製" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const input = document.createElement("textarea");
      input.value = text;
      input.style.position = "fixed";
      input.style.opacity = "0";
      document.body.appendChild(input);
      input.select();
      try {
        document.execCommand("copy");
      } finally {
        document.body.removeChild(input);
      }
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex h-7 items-center gap-1 rounded-full bg-emerald-50 px-2.5 text-xs font-black text-emerald-700 hover:bg-emerald-100"
      aria-label={`${label}${text}`}
    >
      {copied ? <Check size={13} /> : <Copy size={13} />}
      {copied ? "已複製" : label}
    </button>
  );
}
