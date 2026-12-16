import "server-only";

import { sendAdminPush } from "@/lib/push/send";

// 辦公室手機推播。內容只放：哪隻企鵝、批次編號、商品數量、成功或失敗，
// 不放任何客人個資，也不放商品名稱以外的資料（這裡連商品名稱都不放）。
const OFFICE_URL = "https://pinkkkuin-office.vercel.app/";

export async function notifyOffice(input: { penguin: "strawberry" | "glasses"; batchNo: number; title: string; body: string; kind: string }) {
  const icon = input.penguin === "strawberry" ? "🍓 莓莓" : "👓 糯糯";
  await sendAdminPush({
    type: `office-${input.kind}`,
    title: `${icon}：${input.title}`,
    body: `批次 #${input.batchNo}｜${input.body}`,
    url: OFFICE_URL,
    tag: `office-${input.penguin}-${input.batchNo}-${input.kind}`,
  });
}
