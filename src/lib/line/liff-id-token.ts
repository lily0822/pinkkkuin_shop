import "server-only";

// LIFF 認人：固定網址（liff.line.me/{LIFF_ID}/order 之類，不帶簽章連結
// token）打開視窗時，客人端用 liff.getIDToken() 拿到的 ID token 送來
// 這裡驗證。驗證方式是打 LINE 官方的 ID token 驗證端點（
// https://api.line.me/oauth2/v2.1/verify），不是自己手刻 JWT 簽章驗證
// ——這支端點本身就會驗證簽章、aud（要跟 client_id 參數一致，不一致
// 直接回錯誤）、exp（過期直接回錯誤），這裡只需要再次確認回應裡確實
// 有 sub（LINE userId）、exp 沒有過期（雙重防呆，端點本身理論上已經
// 擋過一次）。
//
// client_id 用 LINE_LOGIN_CHANNEL_ID 環境變數提供，不寫死在程式碼裡、
// 不會 commit 任何真實值——這是 LIFF app 所屬的 LINE Login channel
// 的 Channel ID（見 AI_HANDOFF.md「LIFF 認人設定」那一節，不是 LIFF ID
// 本身，是 LINE Login channel 的 ID，兩個 LIFF app（正式/測試）共用
// 同一個 LINE Login channel，所以只需要一個環境變數）。環境變數沒設定
// 時這支直接回 null，呼叫端要把這個狀態當成「LIFF 認人這個管道不可用」
// 處理，不能讓整個頁面掛掉——一律還有簽章連結這個備援管道。
export async function verifyLiffIdToken(idToken: string): Promise<{ lineUserId: string } | null> {
  const clientId = process.env.LINE_LOGIN_CHANNEL_ID?.trim();
  if (!clientId || !idToken) return null;

  try {
    const response = await fetch("https://api.line.me/oauth2/v2.1/verify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ id_token: idToken, client_id: clientId }).toString(),
    });
    if (!response.ok) return null;

    const data = (await response.json().catch(() => null)) as { sub?: unknown; aud?: unknown; exp?: unknown } | null;
    if (!data || typeof data.sub !== "string" || !data.sub) return null;
    // 雙重防呆：aud 不是我們這個 channel、或 exp 已經過期，端點本身理論
    // 上就會回非 2xx（上面已經擋過一次），這裡再核對一次不信任任何
    // 單一防線。
    if (typeof data.aud === "string" && data.aud !== clientId) return null;
    if (typeof data.exp === "number" && data.exp * 1000 < Date.now()) return null;

    return { lineUserId: data.sub };
  } catch {
    return null;
  }
}
