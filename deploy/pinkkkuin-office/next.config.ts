import type { NextConfig } from "next";

const config: NextConfig = {
  env: { NEXT_PUBLIC_OFFICE_STANDALONE: "true" },
  // 箱箱的雲端瀏覽器：不打包進 Next，直接用 node_modules。有些檔案是執行時才讀的，
  // 檔案追蹤看不到，要明確帶進函式：Chromium 壓縮檔（bin/*.br），以及
  // playwright-core 用 require(path.join(...)) 讀的 browsers.json 等檔案
  // （少了它，雲端一啟動就 Cannot find module .../browsers.json）。
  serverExternalPackages: ["@sparticuz/chromium", "playwright-core"],
  outputFileTracingIncludes: {
    "/api/ai-office/batches": ["./node_modules/@sparticuz/chromium/bin/**", "./node_modules/playwright-core/**"],
    "/api/ai-office/matcha": ["./node_modules/@sparticuz/chromium/bin/**", "./node_modules/playwright-core/**"],
  },
  async redirects() {
    return [{ source: "/ai-office", destination: "/", permanent: true }];
  },
};

export default config;
