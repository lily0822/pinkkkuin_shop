import { SiteHeaderClient } from "@/components/site-header-client";
import { getAppearanceSettings } from "@/lib/appearance-settings";
import { getBrandSettings } from "@/lib/brand-settings";
import { getCachedAuthUser } from "@/lib/supabase/server";
import { isSiteFeatureEnabled } from "@/lib/site-feature-flags";

export async function SiteHeader() {
  const [brand, appearance, authResult, preorderEnabled] = await Promise.all([
    getBrandSettings(),
    getAppearanceSettings(),
    getCachedAuthUser().catch(() => null),
    isSiteFeatureEnabled("preorder"),
  ]);
  const isMemberLoggedIn = Boolean(authResult?.data.user);

  // 預購前台關閉時，不管後台「首頁導覽設定」本身把這個項目設成開或關，
  // 一律不顯示「預購商品」這個導覽入口——沿用同一個開關當唯一真相來源，
  // 不用管理員自己記得同時維護兩個開關。
  const navigationItems = preorderEnabled
    ? appearance.navigationItems
    : appearance.navigationItems.filter((item) => item.key !== "preorder");

  return (
    <SiteHeaderClient
      brand={brand}
      announcements={appearance.announcements}
      navigationItems={navigationItems}
      isMemberLoggedIn={isMemberLoggedIn}
      preorderEnabled={preorderEnabled}
    />
  );
}
