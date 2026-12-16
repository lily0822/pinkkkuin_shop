import type { NextConfig } from "next";

const config: NextConfig = {
  env: { NEXT_PUBLIC_OFFICE_STANDALONE: "true" },
  async redirects() {
    return [{ source: "/ai-office", destination: "/", permanent: true }];
  },
};

export default config;
