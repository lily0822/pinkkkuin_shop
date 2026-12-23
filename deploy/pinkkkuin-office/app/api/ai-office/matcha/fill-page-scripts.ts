import "server-only";

// 在好購運「我的包裹」頁裡執行的程式（用 page.evaluate 送進去）。從「集運倉包裹
// 填寫小幫手」擴充功能的 openParcel／fillInPage 搬過來，規則一樣：
// - 用畫面上的文字找到單號那一列，按同一列最右邊的鉛筆；
// - 編輯視窗＝同時有「商品名稱」表頭和 Ok 按鈕的最小區塊；
// - 視窗裡的單號必須跟要填的一模一樣，已經有商品列的不填；
// - 用「+」新增商品列，依表頭位置判斷輸入框是哪一欄。
// 寫成純 JavaScript 字串，避免編譯器改動函式內容後在網頁裡跑不起來。
// 要按的按鈕只做記號（data-pk-*），真正的點擊交給 Playwright。

const HELPERS = String.raw`
  function visible(el) {
    var r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    var cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none";
  }
  function ownText(el) {
    var t = "";
    for (var i = 0; i < el.childNodes.length; i++) if (el.childNodes[i].nodeType === 3) t += el.childNodes[i].nodeValue;
    return t.trim();
  }
  function findByText(root, text) {
    var all = root.querySelectorAll("*"), hits = [];
    for (var i = 0; i < all.length; i++) if (ownText(all[i]) === text && visible(all[i])) hits.push(all[i]);
    return hits;
  }
  function isOk(el) { return /^\s*Ok\s*$/i.test(el.textContent || ""); }
  function clearMarks(name) {
    Array.prototype.forEach.call(document.querySelectorAll("[" + name + "]"), function (el) { el.removeAttribute(name); });
  }
  function findModal() {
    var heads = findByText(document, "商品名稱");
    for (var h = 0; h < heads.length; h++) {
      var p = heads[h].parentElement;
      while (p && p !== document.documentElement) {
        var btns = p.querySelectorAll("button, [role=button], a");
        if (Array.prototype.some.call(btns, isOk) && p.querySelector("input")) return { modal: p, head: heads[h] };
        p = p.parentElement;
      }
    }
    return null;
  }
`;

/** 找單號那一列並在鉛筆上做記號 data-pk-edit。回傳 { found, why, dialogOpen }。 */
export const OPEN_PARCEL = String.raw`(function (tracking) {
  ${HELPERS}
  clearMarks("data-pk-edit");
  if (findModal()) return { found: false, dialogOpen: true, why: "已經有一個編輯視窗開著。" };
  var all = document.querySelectorAll("*"), hit = null, loose = null;
  for (var i = 0; i < all.length; i++) {
    var t = ownText(all[i]);
    if (!t || !visible(all[i])) continue;
    if (t === tracking) { hit = all[i]; break; }
    if (!loose && t.length <= tracking.length + 30 && new RegExp("(^|[^A-Za-z0-9])" + tracking.replace(/[-]/g, "\\-") + "([^A-Za-z0-9]|$)").test(t)) loose = all[i];
  }
  hit = hit || loose;
  if (!hit) return { found: false, why: "目前頁面沒有這個單號。" };
  var p = hit.parentElement;
  for (var d = 0; p && d < 10; d++, p = p.parentElement) {
    var btns = Array.prototype.slice.call(p.querySelectorAll("button, [role=button]")).filter(function (b) { return visible(b) && !b.disabled; });
    if (btns.length >= 3) {
      // 容器可能包含很多列：只取最右邊那一欄的按鈕（鉛筆），再挑垂直位置離單號最近的那一個
      var maxLeft = Math.max.apply(null, btns.map(function (b) { return b.getBoundingClientRect().left; }));
      var col = btns.filter(function (b) { return b.getBoundingClientRect().left >= maxLeft - 8; });
      var hr = hit.getBoundingClientRect(), hy = hr.top + hr.height / 2, best = null, bd = 1e9;
      col.forEach(function (b) {
        var r = b.getBoundingClientRect(), dist = Math.abs(r.top + r.height / 2 - hy);
        if (dist < bd) { bd = dist; best = b; }
      });
      if (!best || bd > 60) return { found: false, why: "找到單號，但找不到同一列的編輯（鉛筆）按鈕。" };
      best.setAttribute("data-pk-edit", "1");
      best.scrollIntoView({ block: "center" });
      return { found: true };
    }
  }
  return { found: false, why: "找到單號，但找不到那一列的編輯（鉛筆）按鈕。" };
})`;

/** 找「我的包裹」的搜尋框，做記號 data-pk-search。 */
export const MARK_SEARCH = String.raw`(function () {
  ${HELPERS}
  clearMarks("data-pk-search");
  var inputs = Array.prototype.slice.call(document.querySelectorAll("input")).filter(function (i) {
    if (!visible(i) || i.type === "hidden" || i.type === "checkbox" || i.type === "radio") return false;
    var hint = (i.placeholder || "") + " " + (i.getAttribute("aria-label") || "") + " " + (i.name || "");
    return /單號|单号|包裹|搜尋|搜索|查詢|查询|追蹤|tracking|search|keyword/i.test(hint);
  });
  if (!inputs.length) return false;
  inputs[0].setAttribute("data-pk-search", "1");
  return true;
})`;

export const DIALOG_OPEN = String.raw`(function () {
  ${HELPERS}
  return Boolean(findModal());
})`;

/** 編輯視窗裡看得到的錯誤訊息（按 Ok 沒關掉時回報原因）。 */
export const DIALOG_ERRORS = String.raw`(function () {
  ${HELPERS}
  var found = findModal();
  var root = found ? found.modal : document.body;
  var out = [];
  Array.prototype.forEach.call(root.querySelectorAll("[class*=error], [class*=invalid], [class*=warn], [role=alert], .toast, [class*=toast], [class*=message]"), function (el) {
    var t = (el.textContent || "").replace(/\s+/g, " ").trim();
    if (t && visible(el) && t.length < 120 && out.indexOf(t) < 0) out.push(t);
  });
  return out.slice(0, 4);
})`;

export type FillPageData = {
  company: string;
  tracking: string;
  note: string;
  items: { name: string; url: string; qty: string; price: string }[];
};

export type FillPageResult = {
  found: boolean;
  // 安全檢查沒過：一個字都沒填
  aborted?: boolean;
  reason?: string;
  // 有填，但有地方沒填好：不可以按 Ok
  problems?: string[];
  log: string[];
};

/** 在打開的編輯視窗填資料；全部填好才在 Ok 按鈕做記號 data-pk-ok。 */
export const FILL_DIALOG = String.raw`(async function (data) {
  ${HELPERS}
  var log = [], problems = [];
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function setValue(el, v) {
    var proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    var setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    el.focus();
    setter.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
  }
  clearMarks("data-pk-ok");
  var found = findModal();
  if (!found) return { found: false, log: ["還沒看到編輯視窗。"] };
  var modal = found.modal, head = found.head;
  var headRect = head.getBoundingClientRect();
  var colNames = ["商品名稱", "商品網址", "數量", "單價", "總額"], cols = {}, colsC = {};
  colNames.forEach(function (n) {
    var cand = findByText(modal, n).filter(function (e) { return Math.abs(e.getBoundingClientRect().top - headRect.top) < 12; });
    if (cand.length) { var cr = cand[0].getBoundingClientRect(); cols[n] = cr.left; colsC[n] = cr.left + cr.width / 2; }
  });
  log.push("表頭欄位：" + colNames.map(function (n) { return n + (cols[n] != null ? "✔" : "✘"); }).join(" "));

  function fieldFor(label) {
    var labs = findByText(modal, label).filter(function (e) { return e.getBoundingClientRect().bottom <= headRect.top; });
    if (!labs.length) return null;
    var lr = labs[0].getBoundingClientRect();
    var inputs = Array.prototype.slice.call(modal.querySelectorAll("input, textarea")).filter(function (i) {
      if (!visible(i) || i.type === "hidden" || i.type === "checkbox" || i.type === "radio") return false;
      var r = i.getBoundingClientRect();
      return r.top >= lr.top - 4 && r.top <= lr.bottom + 70 && r.left >= lr.left - 12 && r.top < headRect.top;
    });
    inputs.sort(function (a, b) {
      return Math.abs(a.getBoundingClientRect().left - lr.left) - Math.abs(b.getBoundingClientRect().left - lr.left);
    });
    return inputs[0] || null;
  }
  function groupRows() {
    var rows = [];
    Array.prototype.slice.call(modal.querySelectorAll("tbody tr")).forEach(function (tr) {
      var ins = Array.prototype.slice.call(tr.querySelectorAll("input, textarea")).filter(function (i) { return i.type !== "hidden"; });
      if (ins.length) rows.push({ top: tr.getBoundingClientRect().top, inputs: ins, el: tr });
    });
    if (rows.length) return rows;
    var ht = head.getBoundingClientRect().top;
    Array.prototype.slice.call(modal.querySelectorAll("input, textarea")).forEach(function (i) {
      if (i.type === "hidden" || i.getBoundingClientRect().top <= ht + 4) return;
      var top = i.getBoundingClientRect().top;
      var row = rows.find(function (r) { return Math.abs(r.top - top) < 10; });
      if (!row) { row = { top: top, inputs: [] }; rows.push(row); }
      row.inputs.push(i);
    });
    rows.sort(function (a, b) { return a.top - b.top; });
    return rows;
  }
  function findAddBtn() {
    var btns = Array.prototype.slice.call(modal.querySelectorAll("button, [role=button]")).filter(function (b) {
      if (!visible(b) || isOk(b)) return false;
      var t = (b.textContent || "").trim();
      if (/cancel|取消|關閉|close/i.test(t)) return false;
      return b.getBoundingClientRect().top > headRect.bottom && (t === "+" || t === "" || /add|新增/i.test(t));
    });
    btns.sort(function (a, b) { return b.getBoundingClientRect().top - a.getBoundingClientRect().top; });
    return btns[0] || null;
  }
  // 數字欄（數量、單價）交給 Playwright 用鍵盤打字（Angular／p-inputNumber 直接設 value 會被清掉）；其他欄直接設值
  function useInput(inp, col, k, value) {
    if (col === "數量" || col === "單價") inp.setAttribute("data-pk-num", (k + 1) + "|" + col);
    else setValue(inp, value);
  }
  // 回報實際結構：單價那一格的 HTML 前 400 字、這一列每個輸入框的欄位／class／唯讀
  function describePriceCell(row) {
    var cell = null;
    row.inputs.forEach(function (i) { if (!cell && colOf(i) === "單價") cell = i.closest("td, .p-inputnumber") || i.parentElement; });
    var html = cell ? cell.outerHTML.replace(/\s+/g, " ").slice(0, 400) : "（找不到單價那一格）";
    var ins = row.inputs.map(function (i) {
      return (colOf(i) || "?") + "[class=" + String(i.className).slice(0, 60) + ",inputmode=" + (i.getAttribute("inputmode") || "") + ",type=" + i.type + (i.readOnly ? ",readOnly" : "") + (i.disabled ? ",disabled" : "") + "]";
    }).join(" ");
    return html + " ｜ 輸入框：" + ins;
  }
  // 這個輸入框是哪一欄：先看它自己的特徵（placeholder、p-inputnumber 幣別模式、type=url、inputmode），
  // 認不出來才用位置。noTotal＝這一列沒有「總額」輸入框（總額只是文字），位置比對時不能把輸入框對到總額表頭。
  function colOf(input, noTotal) {
    var ph = input.getAttribute("placeholder") || "";
    var pn = input.closest("p-inputnumber, .p-inputnumber");
    var currency = pn && (pn.getAttribute("mode") === "currency" || /currency/i.test(pn.className || ""));
    if (/單價/.test(ph) || currency) return "單價";
    if (/商品名稱/.test(ph)) return "商品名稱";
    if (/網址/.test(ph) || input.type === "url") return "商品網址";
    if (/數量/.test(ph) || (pn && !currency && input.getAttribute("inputmode") === "decimal")) return "數量";
    var best = null, bd = 1e9, ir = input.getBoundingClientRect(), left = ir.left, mid = ir.left + ir.width / 2;
    colNames.forEach(function (n) {
      if (cols[n] == null || (noTotal && n === "總額")) return;
      // 表頭文字有的靠左、有的置中：左邊對左邊、中間對中間，取比較近的
      var d = Math.min(Math.abs(left - cols[n]), Math.abs(mid - colsC[n]));
      if (d < bd) { bd = d; best = n; }
    });
    return best;
  }

  // 安全檢查 1：視窗裡的單號必須就是要填的單號
  var tf = fieldFor("單號");
  var cur = tf ? String(tf.value || "").trim() : "";
  if (cur !== data.tracking) {
    return { found: true, aborted: true, reason: cur ? "編輯視窗的單號是 " + cur + "，不是 " + data.tracking + "，沒有填任何東西。" : "編輯視窗裡讀不到單號，為了安全沒有填任何東西。", log: log };
  }
  // 安全檢查 2：已經有商品列的包裹不重複填
  var existing = groupRows().length;
  if (existing > 0) {
    return { found: true, aborted: true, reason: "這個包裹已經有 " + existing + " 個商品列（可能填過了），沒有重複填。", log: log };
  }
  if (cols["商品名稱"] == null || cols["數量"] == null || cols["單價"] == null) problems.push("編輯視窗的表頭讀不完整（" + log[0] + "）。");

  [["快遞公司", data.company], ["備註", data.note]].forEach(function (pair) {
    if (!pair[1]) return;
    var f = fieldFor(pair[0]);
    if (!f) { problems.push("找不到「" + pair[0] + "」欄位。"); return; }
    if (f.disabled || f.readOnly) { problems.push("「" + pair[0] + "」欄位不能編輯。"); return; }
    setValue(f, pair[1]);
    log.push("✔ 已填「" + pair[0] + "」：" + pair[1]);
  });

  for (var k = 0; k < data.items.length && !problems.length; k++) {
    var it = data.items[k];
    var before = groupRows().length;
    var add = findAddBtn();
    if (!add) { problems.push("找不到新增商品列的「+」按鈕（停在第 " + (k + 1) + " 列）。"); break; }
    add.click();
    var rows = null;
    for (var w = 0; w < 25; w++) {
      await sleep(100);
      rows = groupRows();
      if (rows.length > before) break;
    }
    if (!rows || rows.length <= before) { problems.push("按了「+」但沒有出現新的商品列（停在第 " + (k + 1) + " 列）。"); break; }
    var row = rows[rows.length - 1];
    var map = { "商品名稱": it.name, "商品網址": it.url, "數量": it.qty, "單價": it.price };
    var filled = [], used = [], assigned = {};
    var noTotal = row.inputs.length <= 4;
    if (row.el) row.el.setAttribute("data-pk-row", String(k + 1));
    row.inputs.forEach(function (inp) {
      var c = colOf(inp, noTotal);
      if (c) assigned[c] = assigned[c] || inp;
      if (!c || c === "總額" || map[c] === undefined || map[c] === "") return;
      if (inp.disabled || inp.readOnly) return;
      if (assigned[c] !== inp) return;
      useInput(inp, c, k, map[c]); used.push(inp); filled.push(c);
    });
    // 欄位對不到的（表頭位置跟輸入框對不上）：改用「這一列第幾個輸入框」補
    ["商品名稱", "商品網址", "數量", "單價"].forEach(function (c, idx) {
      if (filled.indexOf(c) >= 0 || map[c] === undefined || map[c] === "") return;
      var inp = row.inputs.slice().sort(function (a, b) { return a.getBoundingClientRect().left - b.getBoundingClientRect().left; })[idx];
      if (!inp || used.indexOf(inp) >= 0 || inp.disabled || inp.readOnly) return;
      useInput(inp, c, k, map[c]); used.push(inp); filled.push(c);
      log.push("⚠ 第 " + (k + 1) + " 列「" + c + "」用輸入框順序補上（表頭位置對不上）。");
    });
    // 總額：好購運自己算就不填，只做記號讓後面確認它有算出來
    if (!noTotal) row.inputs.forEach(function (inp) { if (colOf(inp, false) === "總額" && used.indexOf(inp) < 0) inp.setAttribute("data-pk-total", String(k + 1)); });
    var need = ["商品名稱", "數量", "單價"].concat(it.url ? ["商品網址"] : []);
    var missing = need.filter(function (n) { return filled.indexOf(n) < 0; });
    log.push((missing.length ? "⚠ " : "✔ ") + "第 " + (k + 1) + " 列：已填 " + (filled.join("、") || "沒有任何欄位"));
    if (missing.length) log.push("單價欄位結構：" + describePriceCell(row));
    if (missing.length) problems.push("第 " + (k + 1) + " 列沒填到：" + missing.join("、") + "。這一列的輸入框：" + row.inputs.map(function (i) { return (colOf(i) || "?") + "=「" + String(i.value).slice(0, 20) + "」" + (i.readOnly ? "（唯讀）" : "") + (i.disabled ? "（停用）" : ""); }).join("、") + "。");
    await sleep(200);
  }
  if (!problems.length && groupRows().length !== data.items.length) problems.push("填完後商品列有 " + groupRows().length + " 列，應該是 " + data.items.length + " 列。");
  if (!problems.length) {
    var ok = Array.prototype.slice.call(modal.querySelectorAll("button, [role=button], a")).filter(function (b) { return isOk(b) && visible(b); })[0];
    if (ok) ok.setAttribute("data-pk-ok", "1"); else problems.push("找不到 Ok 按鈕。");
  }
  return { found: true, problems: problems, log: log };
})`;

/** 目前有沒有 PrimeNG 彈出視窗（p-dialog）或遮罩（p-dialog-mask）蓋在頁面上。
 *  回傳 { open, title, body, close }；能關的按鈕會做記號 data-pk-dlg-close（交給 Playwright 點）。 */
export const DIALOG_INFO = String.raw`(function () {
  ${HELPERS}
  clearMarks("data-pk-dlg-close");
  var dialogs = document.querySelectorAll(".p-dialog"), dlg = null;
  for (var i = 0; i < dialogs.length; i++) if (visible(dialogs[i])) dlg = dialogs[i];
  if (!dlg) {
    var masks = document.querySelectorAll(".p-dialog-mask, .p-component-overlay");
    for (var m = 0; m < masks.length; m++) if (visible(masks[m])) return { open: true, title: "", body: "", close: "" };
    return { open: false, title: "", body: "", close: "" };
  }
  var clip = function (t, n) { return String(t || "").replace(/\s+/g, " ").trim().slice(0, n); };
  var titleEl = dlg.querySelector(".p-dialog-title") || dlg.querySelector(".p-dialog-header");
  var bodyEl = dlg.querySelector(".p-dialog-content") || dlg;
  var close = "";
  var x = dlg.querySelector(".p-dialog-header-close");
  if (x && visible(x)) { x.setAttribute("data-pk-dlg-close", "1"); close = "header-close"; }
  else {
    var btns = dlg.querySelectorAll("button, [role=button]");
    for (var b = 0; b < btns.length; b++) {
      if (!visible(btns[b])) continue;
      if (/^\s*(確定|關閉|我知道了|知道了|Ok|OK|好)\s*$/.test(btns[b].textContent || "")) { btns[b].setAttribute("data-pk-dlg-close", "1"); close = clip(btns[b].textContent, 10); break; }
    }
  }
  return { open: true, title: clip(titleEl && titleEl.textContent, 80), body: clip(bodyEl.textContent, 200), close: close };
})`;
