"use client";

import { useState } from "react";
import { proxiedImage } from "./office-batches-client";

export function Thumb({ url, alt }: { url: string; alt: string }) {
  // 直接讀不到（防盜連）才改走代理。記的是「哪個網址失敗」而不是圖片網址本身：
  // 換主圖時 url 一變就馬上顯示新圖（以前用 useState(url) 記住第一次的網址，換了也不會更新）。
  const [failed, setFailed] = useState("");
  const src = failed === url ? proxiedImage(url) : url;
  // eslint-disable-next-line @next/next/no-img-element
  return <img key={url} src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => { if (failed !== url) setFailed(url); }} />;
}
