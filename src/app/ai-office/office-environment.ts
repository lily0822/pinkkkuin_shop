"use client";

import { createContext, useContext } from "react";

// 辦公室畫面用的環境資訊（伺服器端 src/lib/office/environment.ts 判斷後由頁面傳進來）。
export type OfficeEnvironment = "staging" | "production";

export const OFFICE_BACKEND_URL: Record<OfficeEnvironment, string> = {
  staging: "https://pinkkkuin-staging.vercel.app/backend",
  production: "https://pinkkkuin-shop.vercel.app/backend",
};

/** 「測試站後台」／「正式站後台」 */
export const officeBackendName = (environment: OfficeEnvironment) => environment === "production" ? "正式站後台" : "測試站後台";

export const OfficeEnvironmentContext = createContext<OfficeEnvironment>("staging");

export function useOfficeEnvironment() {
  return useContext(OfficeEnvironmentContext);
}
