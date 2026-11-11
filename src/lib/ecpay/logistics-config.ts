import "server-only";

// 階段2只用到綠界物流「電子地圖」(Map) API——這個 API 的 request/response
// 都沒有 CheckMacValue 欄位（官方文件 https://developers.ecpay.com.tw/8795/
// 沒有列出任何檢查碼參數），所以 HASH_KEY/HASH_IV 這階段實際上還用不到；
// 之後階段4要串「建立物流訂單」（真正出貨用的API）才會需要。這裡還是照
// 使用者指定的四個環境變數名稱全部讀出來，HASH_KEY/HASH_IV 先保留給之後
// 階段使用，不要求它們這階段非填不可。

export type EcpayLogisticsConfig = {
  merchantId: string;
  hashKey: string;
  hashIv: string;
  env: "staging" | "production";
};

function env(name: string) {
  return process.env[name]?.trim() || "";
}

export function getEcpayLogisticsConfig(): EcpayLogisticsConfig | null {
  const merchantId = env("ECPAY_LOGISTICS_MERCHANT_ID");
  if (!merchantId) return null;

  const envValue = env("ECPAY_LOGISTICS_ENV").toLowerCase();
  return {
    merchantId,
    hashKey: env("ECPAY_LOGISTICS_HASH_KEY"),
    hashIv: env("ECPAY_LOGISTICS_HASH_IV"),
    env: envValue === "production" ? "production" : "staging",
  };
}

// 電子地圖 API 網址（官方文件 https://developers.ecpay.com.tw/8795/）。
export function getEcpayLogisticsMapUrl(config: EcpayLogisticsConfig): string {
  return config.env === "production"
    ? "https://logistics.ecpay.com.tw/Express/map"
    : "https://logistics-stage.ecpay.com.tw/Express/map";
}
