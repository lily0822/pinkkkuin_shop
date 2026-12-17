import "server-only";

import { sendAdminPush } from "@/lib/push/send";

// 辦公室手機推播。內容只放：哪隻企鵝、批次編號、商品數量、成功或失敗
// （箱箱：只放「登入失效，請重新輸入驗證碼」，或集運單成功／跳過／失敗的包裹數），
// 不放任何客人個資，也不放商品名稱以外的資料（這裡連商品名稱都不放）。
const OFFICE_URL = "https://pinkkkuin-office.vercel.app/";

const ICONS = { strawberry: "🍓 莓莓", glasses: "👓 糯糯", matcha: "📦 箱箱" } as const;

export async function notifyOffice(input: { penguin: keyof typeof ICONS; batchNo?: number; title: string; body: string; kind: string }) {
  await sendAdminPush({
    type: `office-${input.kind}`,
    title: `${ICONS[input.penguin]}：${input.title}`,
    body: input.batchNo != null ? `批次 #${input.batchNo}｜${input.body}` : input.body,
    url: OFFICE_URL,
    tag: `office-${input.penguin}-${input.batchNo ?? "status"}-${input.kind}`,
  });
}
