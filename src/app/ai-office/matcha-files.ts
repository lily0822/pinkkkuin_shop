// 📦 箱箱：在瀏覽器裡把上傳的廠商表格（.xlsx／.csv／.tsv／.txt）讀成「Tab 分隔的文字」，
// 再交給 matcha-parsers 用固定規則整理。檔案不上傳到伺服器。

const MAX_BYTES = 5 * 1024 * 1024;

function csvRows(text: string, separator: string) {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') { if (text[index + 1] === '"') { cell += '"'; index += 1; } else quoted = false; }
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === separator) { row.push(cell); cell = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function decodeXml(value: string) {
  return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, "&");
}

function textOf(xml: string) {
  return [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((match) => decodeXml(match[1])).join("");
}

function columnIndex(ref: string) {
  const letters = ref.match(/^[A-Z]+/)?.[0] ?? "A";
  return [...letters].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

async function xlsxRows(buffer: ArrayBuffer) {
  const { unzipSync, strFromU8 } = await import("fflate");
  const files = unzipSync(new Uint8Array(buffer), { filter: (file) => /^xl\/(sharedStrings\.xml|workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/sheet\d+\.xml)$/.test(file.name) });
  const read = (name: string) => files[name] ? strFromU8(files[name]) : "";
  const shared = [...read("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((match) => textOf(match[1]));
  // 第一個分頁（照活頁簿裡的順序）
  const firstSheetRel = read("xl/workbook.xml").match(/<sheet\b[^>]*r:id="([^"]+)"/)?.[1];
  const target = firstSheetRel ? read("xl/_rels/workbook.xml.rels").match(new RegExp(`Id="${firstSheetRel}"[^>]*Target="([^"]+)"|Target="([^"]+)"[^>]*Id="${firstSheetRel}"`)) : null;
  const sheetPath = (target?.[1] || target?.[2] || "worksheets/sheet1.xml").replace(/^\/?(xl\/)?/, "xl/");
  const sheet = read(sheetPath) || read("xl/worksheets/sheet1.xml");
  if (!sheet) throw new Error("這個 Excel 檔讀不到工作表。");
  const rows: string[][] = [];
  for (const rowMatch of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const cellMatch of rowMatch[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cellMatch[1];
      const body = cellMatch[2] ?? "";
      const at = columnIndex(attrs.match(/\br="([A-Z]+)\d+"/)?.[1] ?? String.fromCharCode(65 + row.length));
      const type = attrs.match(/\bt="([^"]+)"/)?.[1] ?? "";
      const raw = body.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? "";
      let value = "";
      if (type === "s") value = shared[Number(raw)] ?? "";
      else if (type === "inlineStr") value = textOf(body);
      else value = decodeXml(raw);
      // 條碼存成數字時可能變成 4.57E+12：還原成整數
      if (/^\d+(\.\d+)?E\+\d+$/i.test(value)) value = BigInt(Math.round(Number(value))).toString();
      while (row.length < at) row.push("");
      row[at] = value;
    }
    rows.push(row);
  }
  return rows;
}

/** 讀成一行一列、儲存格用 Tab 分隔的文字。 */
export async function readSpreadsheet(file: File) {
  if (file.size > MAX_BYTES) throw new Error("檔案太大了（上限 5MB）。");
  const name = file.name.toLowerCase();
  let rows: string[][];
  if (name.endsWith(".xlsx")) rows = await xlsxRows(await file.arrayBuffer());
  else if (/\.(csv|tsv|txt)$/.test(name)) {
    const text = (await file.text()).replace(/^﻿/, "");
    rows = name.endsWith(".csv") ? csvRows(text, ",") : csvRows(text, "\t");
  } else throw new Error("只能讀 .xlsx、.csv、.tsv 或 .txt（舊版 .xls 請先另存成 .xlsx）。");
  return rows.map((row) => row.map((cell) => String(cell).replace(/[\t\r\n]+/g, " ").trim()).join("\t")).join("\n");
}
