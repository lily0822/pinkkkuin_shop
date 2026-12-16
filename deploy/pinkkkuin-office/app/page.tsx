import { cookies } from "next/headers";
import { BACKEND_SESSION_COOKIE, verifyBackendSessionToken } from "@/lib/backend-auth";
import Office from "./office";
import OfficeLogin from "./office-login";

export const dynamic = "force-dynamic";

// 一定要登入後台帳號才能用辦公室；沒登入就顯示登入畫面
// （登入 API：app/api/backend/auth/login/route.ts，只接受 Staging）。
export default async function Page() {
  const token = (await cookies()).get(BACKEND_SESSION_COOKIE)?.value;
  if (!(await verifyBackendSessionToken(token))) return <OfficeLogin />;
  return <Office />;
}
