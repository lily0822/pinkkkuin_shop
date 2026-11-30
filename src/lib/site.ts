export const navItems = [
  { href: "/", label: "首頁" },
  { href: "/category/in_stock", label: "全部商品" },
  { href: "/category/preorder", label: "預購商品" },
  { href: "/category/in_stock", label: "現貨" },
  { href: "/category/live_order", label: "連線 / 擺攤" },
  { href: "/guide", label: "購物須知" },
  { href: "/faq", label: "FAQ" },
  { href: "/contact", label: "聯絡小企鵝" },
];

// 從連結取出帳號顯示用：Instagram 取網址最後一段，LINE 取 /ti/p/ 後面（含 @）。
export function handleFromUrl(url: string, fallback: string) {
  try {
    const parts = new URL(url).pathname.split("/").filter(Boolean);
    const last = decodeURIComponent(parts[parts.length - 1] || "");
    return last || fallback;
  } catch {
    return fallback;
  }
}

export const contactLinks = {
  instagram: "https://www.instagram.com/pinkkkuin.jp/",
  line: "https://line.me/R/ti/p/@pinkkkuin",
};

export const announcements = [
  {
    id: "a1",
    title: "東京連線與現貨同步更新",
    content: "日本現場可愛小物、限定雜貨與角色商品會陸續上架，現貨商品可直接詢問庫存。",
  },
  {
    id: "a2",
    title: "預購到貨時間提醒",
    content: "預購商品約 15 到 30 個工作天寄回，實際到貨時間依日本店鋪與物流狀況為準。",
  },
];
