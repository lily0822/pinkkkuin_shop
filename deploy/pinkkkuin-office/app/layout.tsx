import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./base.css";
import "./office.css";

export const metadata: Metadata = {
  title: "Pinkkkuin AI 辦公室",
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="zh-Hant"><body>{children}</body></html>;
}
