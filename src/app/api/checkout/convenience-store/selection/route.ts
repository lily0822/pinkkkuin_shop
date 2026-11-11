import { NextRequest, NextResponse } from "next/server";
import {
  clearSelectedStoreCookie,
  readSelectedStoreCookie,
  verifySelectedStoreToken,
} from "@/lib/checkout-convenience-store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// 結帳頁用這支 API 顯示目前選好的門市。cartHash 由前端用現貨購物車目前
// 的內容算出來（跟 computeStockCartHash 同一套算法），跟 cookie 裡存的
// 不一樣就視為「購物車換過了，選店結果失效」，回傳 null 讓畫面退回
// 「尚未選擇」狀態，不會沿用舊的門市。
export async function GET(request: NextRequest) {
  const cartHash = request.nextUrl.searchParams.get("cartHash")?.trim() || "";
  const selected = verifySelectedStoreToken(readSelectedStoreCookie(request));

  if (!selected || !cartHash || selected.cartHash !== cartHash) {
    return NextResponse.json({ ok: true, store: null });
  }

  return NextResponse.json({
    ok: true,
    store: { storeId: selected.storeId, storeName: selected.storeName, storeAddress: selected.storeAddress },
  });
}

// 「更換門市」按鈕：清掉目前選店結果，畫面退回「尚未選擇」狀態。
export async function DELETE(request: NextRequest) {
  const response = NextResponse.json({ ok: true });
  clearSelectedStoreCookie(response, request);
  return response;
}
