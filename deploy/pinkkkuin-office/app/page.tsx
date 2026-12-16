import { cookies } from "next/headers";
import { BACKEND_SESSION_COOKIE, verifyBackendSessionToken } from "@/lib/backend-auth";
import { officeEnvironment } from "@/lib/office/environment";
import Office from "./office";
import OfficeLogin from "./office-login";

export const dynamic = "force-dynamic";

// 一定要登入後台帳號才能用辦公室；沒登入就顯示登入畫面
// （登入 API：app/api/backend/auth/login/route.ts，用連線環境後台的同一組密碼）。
// 連哪個環境看 APP_ENV／SUPABASE_ENV（lib/office/environment.ts），設定不對就擋下。
export default async function Page() {
  const environment = officeEnvironment();
  if (!environment.ok) {
    return (
      <main className="ai-office-page">
        <section className="office-access">
          <h1>Pinkkkuin AI 辦公室</h1>
          <p role="alert">{environment.error}</p>
        </section>
      </main>
    );
  }
  const token = (await cookies()).get(BACKEND_SESSION_COOKIE)?.value;
  if (!(await verifyBackendSessionToken(token))) return <OfficeLogin environment={environment.environment} />;
  return <Office environment={environment.environment} />;
}
