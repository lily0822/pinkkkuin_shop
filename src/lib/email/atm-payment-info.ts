import "server-only";

import { sendEmail } from "./client";
import { escapeHtml, formatTaipeiDateTime, formatTwd } from "./utils";
import { EMAIL_BRAND_NAME, renderBaseEmail } from "./templates/base";

export type AtmPaymentInfoEmail = {
  to: string;
  orderNo: string;
  total: number;
  bankCode: string;
  account: string;
  expireAt: string | null;
};

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

// ATM 虛擬帳號通知信：客人關掉頁面也找得到轉帳資訊。寄信失敗只記 warning，
// 不影響付款流程（帳號本來就會顯示在訂單成功頁與會員訂單頁）。
export async function sendAtmPaymentInfoEmail(info: AtmPaymentInfoEmail) {
  if (!isValidEmail(info.to)) return null;

  const deadline = info.expireAt ? formatTaipeiDateTime(new Date(new Date(info.expireAt).getTime() - 60 * 1000)) : "";
  const row = (label: string, value: string) => `
      <tr>
        <td style="padding:8px 0;color:#9d174d;font-weight:700;white-space:nowrap;width:120px;">${label}</td>
        <td style="padding:8px 0;color:#374151;font-weight:700;">${escapeHtml(value)}</td>
      </tr>`;

  const contentHtml = `
    <p style="margin:0 0 16px;font-size:16px;line-height:1.8;color:#374151;">
      你的訂單已建立，請在期限內完成 ATM 轉帳。轉帳完成後，系統會自動確認付款。
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:0 0 16px;">
      ${row("訂單編號", info.orderNo)}
      ${row("應付金額", formatTwd(info.total))}
      ${row("銀行代碼", info.bankCode)}
      ${row("轉帳帳號", info.account)}
      ${deadline ? row("繳費期限", deadline) : ""}
    </table>
    <p style="margin:14px 0 0;padding:12px 14px;border-radius:14px;background:#fff7ed;color:#9a3412;font-weight:700;line-height:1.7;">
      逾期未繳款，訂單會自動取消。轉帳金額必須與應付金額完全相同。
    </p>
  `;

  try {
    return await sendEmail({
      to: info.to,
      subject: `【${EMAIL_BRAND_NAME}】ATM 轉帳資訊 ${info.orderNo}`,
      html: renderBaseEmail({
        title: "ATM 轉帳資訊",
        preheader: `訂單 ${info.orderNo} 的轉帳帳號與繳費期限`,
        contentHtml,
      }),
      text: [
        "ATM 轉帳資訊",
        `訂單編號：${info.orderNo}`,
        `應付金額：${formatTwd(info.total)}`,
        `銀行代碼：${info.bankCode}`,
        `轉帳帳號：${info.account}`,
        deadline ? `繳費期限：${deadline}` : "",
        "逾期未繳款，訂單會自動取消。",
      ]
        .filter(Boolean)
        .join("\n"),
    });
  } catch (error) {
    console.warn(
      JSON.stringify({
        event: "atm_payment_info_email_failed",
        order_no: info.orderNo,
        message: error instanceof Error ? error.message : "unknown",
      }),
    );
    return null;
  }
}
