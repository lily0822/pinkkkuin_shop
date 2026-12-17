import "server-only";

import { blockedHint, tokenExpiry, visitParcels, withBrowser, type StorageState } from "./howgowin";

// 📦 箱箱：讀好購運「我的包裹」列表（只讀，不點任何按鈕、不改任何東西）。
// 給 AI 的只有表格文字（單號、快遞公司、到倉日、狀態、商品欄…）；
// 電話、Email 先遮掉，截圖不存任何地方。

export type ParcelList = { headers: string[]; rows: string[][]; more: string; fallback: string };

// 在頁面裡執行：找列數最多的表格（<table> 或 Angular 的 role=row），讀表頭和每一列的文字。
const READ_LIST = String.raw`(function () {
  function txt(el) { return (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim(); }
  function visible(el) { var r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1; }
  var best = null;
  Array.prototype.forEach.call(document.querySelectorAll("table"), function (table) {
    if (!visible(table)) return;
    var trs = Array.prototype.filter.call(table.querySelectorAll("tr"), visible);
    if (!best || trs.length > best.rows.length) best = { table: table, rows: trs };
  });
  var headers = [], rows = [];
  if (best && best.rows.length > 1) {
    var head = best.table.querySelectorAll("thead th, thead td");
    if (head.length) headers = Array.prototype.map.call(head, txt);
    best.rows.forEach(function (tr) {
      if (tr.parentElement && tr.parentElement.tagName === "THEAD") return;
      var cells = Array.prototype.map.call(tr.querySelectorAll("th, td"), txt);
      if (!headers.length && tr.querySelector("th")) { headers = cells; return; }
      if (cells.join("").trim()) rows.push(cells);
    });
  } else {
    var heads = document.querySelectorAll("[role=columnheader], mat-header-cell, .mat-header-cell");
    headers = Array.prototype.filter.call(heads, visible).map(txt);
    var list = document.querySelectorAll("[role=row], mat-row, .mat-row");
    Array.prototype.forEach.call(list, function (row) {
      if (!visible(row) || row.querySelector("[role=columnheader], mat-header-cell")) return;
      var cells = Array.prototype.map.call(row.querySelectorAll("[role=cell], [role=gridcell], mat-cell, .mat-cell"), txt);
      if (cells.join("").trim()) rows.push(cells);
    });
  }
  var body = txt(document.body);
  var more = (body.match(/(共\s*\d+\s*筆|第\s*\d+\s*[-~～至]\s*\d+\s*筆|\d+\s*\/\s*\d+\s*頁|Total\s*\d+)/i) || [""])[0];
  return { headers: headers.slice(0, 20), rows: rows.slice(0, 150).map(function (r) { return r.slice(0, 20); }), more: more, fallback: rows.length ? "" : (document.body.innerText || "").slice(0, 8000) };
})`;

const hide = (text: string) => text
  .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "（Email 已隱藏）")
  .replace(/(?<!\d)09\d{2}[- ]?\d{3}[- ]?\d{3}(?!\d)/g, "（電話已隱藏）")
  .slice(0, 300);

export async function listParcels(state: StorageState) {
  return withBrowser(state, async (page, context, at) => {
    at("打開我的包裹");
    const parcels = await visitParcels(page);
    if (!parcels.valid) return { valid: false as const, blocked: await blockedHint(page) };
    // 列表是 Angular 動態產生的，等一下讓資料出來
    await page.waitForTimeout(1_200);
    const raw = await page.evaluate(`${READ_LIST}()`) as ParcelList;
    const list: ParcelList = {
      headers: raw.headers.map(hide),
      rows: raw.rows.map((row) => row.map(hide)),
      more: hide(raw.more || ""),
      fallback: raw.fallback ? raw.fallback.split("\n").map(hide).filter(Boolean).join("\n").slice(0, 8000) : "",
    };
    at("保存登入狀態");
    return {
      valid: true as const,
      list,
      state: await context.storageState(),
      tokenExpiresAt: tokenExpiry(parcels.token),
    };
  });
}
