import type { NextConfig } from "next";

const config: NextConfig = {
  env: { NEXT_PUBLIC_OFFICE_STANDALONE: "true" },
  // 箱箱的雲端瀏覽器：不打包進 Next，直接用 node_modules；Chromium 壓縮檔
  // （bin/*.br）是執行時才讀的，要明確帶進函式。
  serverExternalPackages: ["@sparticuz/chromium", "playwright-core"],
  outputFileTracingIncludes: { "/api/ai-office/matcha": ["./node_modules/@sparticuz/chromium/bin/**"] },
  async redirects() {
    return [{ source: "/ai-office", destination: "/", permanent: true }];
  },
};

export default config;
