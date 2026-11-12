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
      className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-50 text-black hover:bg-emerald-100"
      aria-label={copied ? "已複製" : `${label}${text}`}
      title={copied ? "已複製" : label}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
    </button>
  );
}
