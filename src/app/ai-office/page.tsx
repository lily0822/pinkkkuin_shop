import type { Metadata } from "next";
import { cookies } from "next/headers";
import { BACKEND_SESSION_COOKIE, verifyBackendSessionToken } from "@/lib/backend-auth";
import Office from "./office";
import "./office.css";

export const metadata: Metadata = {
  title: "Pinkkkuin AI 辦公室",
  robots: { index: false, follow: false },
};

export default async function AiOfficePage() {
  if (process.env.NODE_ENV !== "development") {
    const token = (await cookies()).get(BACKEND_SESSION_COOKIE)?.value;
    if (!(await verifyBackendSessionToken(token))) {
      return (
        <main className="ai-office-page">
          <section className="office-access">
            <h1>Pinkkkuin AI 辦公室</h1>
            <p>請先登入管理員帳號，再回到這個網址。</p>
            <a href="/backend">前往管理員登入</a>
          </section>
        </main>
      );
    }
  }

  return <Office />;
}
