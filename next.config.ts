import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },
  outputFileTracingIncludes: {
    "/backend": [".backend-product-publish/lily-backend.html"],
  },
  // sw.js 本身在 /backend/sw.js，依預設規則 scope 只會是它所在的目錄
  // （/backend/），而 start_url/scope 設定的是沒有結尾斜線的 /backend——
  // 兩者是不是同一個 scope 由瀏覽器字串比對規則決定，不想賭它，所以明確
  // 補一個 Service-Worker-Allowed header，讓 /backend（不只 /backend/）
  // 也確定在允許範圍內。
  async headers() {
    return [
      {
        source: "/backend/sw.js",
        headers: [{ key: "Service-Worker-Allowed", value: "/backend" }],
      },
    ];
  },
};

export default nextConfig;
