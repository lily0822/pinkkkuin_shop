import { isValidTaiwanMobile } from "@/lib/phone";

// 純邏輯，沒有 I/O——呼叫端（member/layout.tsx、checkout/page.tsx）各自
// 查自己已經要用到的 member_profiles 資料，用這支判斷要不要導去
// /complete-profile，不在這裡重複查一次資料庫。
export function isMemberProfileComplete(profile: { displayName?: string | null; phone?: string | null } | null): boolean {
  if (!profile) return false;
  const hasName = Boolean(profile.displayName && profile.displayName.trim());
  return hasName && isValidTaiwanMobile(profile.phone);
}
