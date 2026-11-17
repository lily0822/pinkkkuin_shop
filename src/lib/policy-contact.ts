// 退換貨說明／隱私權政策共用的聯絡資訊與最後更新日期，集中在這裡，
// 不要分散寫在各頁面裡。lineUrl 沿用專案既有 contactLinks.line 的
// `https://line.me/R/ti/p/@xxx` 格式，但這是另一組客服專用的 LINE 帳號
// （@035siwqz），跟 contactLinks.line（行銷用的 @pinkkkuin）是不同帳號，
// 不要混用或互相取代。
export const POLICY_CONTACT = {
  supportEmail: "hello.pink.20231125@gmail.com",
  lineId: "@035siwqz",
  lineUrl: "https://line.me/R/ti/p/@035siwqz",
  serviceHoursNote: "訊息會於 1–2 個工作天內回覆",
  businessName: "鵝鵝商行",
  businessTaxId: "00829757",
} as const;

// Staging 部署當天；正式上線前請更新成實際上線日期。
export const POLICY_LAST_UPDATED = "2026/11/17";
