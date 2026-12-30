// 📦 箱箱：把貼上的訂單文字／廠商表格整理成「集運單」（一張 = 一個包裹）。
// 一律用固定規則，不用 AI。規則從「集運倉包裹填寫小幫手」擴充功能搬過來
// （吉伊卡哇注文頁、樂天注文詳細頁、範本表格、廠商條碼表）。
// 要支援新的訂單來源：在 PARSERS 加一個 { id, label, detect, parse }，排在比較寬鬆的規則前面。

export type ParcelItem = {
  id: string;
  name: string;
  url: string;
  price: string;
  qty: string;
  // 廠商表格才有：條碼（JAN），送出前要先查商品網址和價格
  jan?: string;
  // 吉伊卡哇注文頁才有：商品編號，整理時就用它組商品網址
  sku?: string;
  // 吉伊卡哇 pocket 訂單頁才有：頁面沒有商品網址，用這個名稱到 pocket 網站搜尋
  lookupName?: string;
  // 查不到的原因（給使用者看）
  lookupNote?: string;
  // 商品連結查詢狀態：pending 查詢中、missing 查不到（要使用者自己貼）
  lookup?: "pending" | "missing";
  // 條碼查到的其他候選（可以在確認表切換）
  candidates?: { site: string; shop: string; title: string; price: string; url: string }[];
  // 這一列的問題（例如條碼找不到）：有問題的不能送出
  warn?: string;
  // 只是提醒、不擋送出（例如沒有網址，好購運可以留空）
  hint?: string;
};

export type Parcel = {
  id: string;
  include: boolean;
  company: string;
  tracking: string;
  note: string;
  items: ParcelItem[];
  // 讀取時的提醒（沒單號、沒快遞公司…）
  warns: string[];
  source: string;
  // 訂單編號（吉伊卡哇 CHIIKAWA-…、樂天注文番号）：工作紀錄用；吉伊卡哇也預設填進備註
  orderNo?: string;
};

export type ParsedOrder = { source: string; label: string; parcels: Parcel[] };

type Parser = {
  id: string;
  label: string;
  detect: (text: string) => boolean;
  parse: (text: string) => Omit<Parcel, "id" | "include" | "source">[];
};

let serial = 0;
export function newId(prefix: string) {
  serial += 1;
  return `${prefix}-${Date.now().toString(36)}-${serial}`;
}

function cleanNum(value: unknown) {
  return String(value ?? "").normalize("NFKC").replace(/[^\d.]/g, "");
}

function item(fields: Partial<ParcelItem>): ParcelItem {
  return { id: newId("i"), name: "", url: "", price: "", qty: "", ...fields };
}

function cells(line: string) {
  return line.split("\t").map((cell) => cell.trim());
}

// ---------- 吉伊卡哇「注文」頁：依單號分成一個個包裹 ----------
export const CHIIKAWA_LABEL = "吉伊卡哇注文頁";
const SKU_LINE = /^\S+\t¥?\s*[\d,]+\t\d+\t¥?\s*[\d,]+$/;

// Shopify 中文訂單頁：SKU／¥單價／數量／¥小計拆成四行 → 接回同一行（Tab 隔開），之後照原本的一行寫法處理
const PRICE_ONLY = /^[¥￥]\s*[\d,]+$/;
export function joinSplitRows(text: string) {
  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  for (let at = 0; at < lines.length; at += 1) {
    const [sku, price, qty, sub] = [0, 1, 2, 3].map((n) => (lines[at + n] ?? "").trim());
    if (/^[A-Za-z0-9][A-Za-z0-9-]{3,39}$/.test(sku) && PRICE_ONLY.test(price) && /^\d+$/.test(qty) && PRICE_ONLY.test(sub)) {
      out.push(`${sku}\t${price.replace("￥", "¥")}\t${qty}\t${sub.replace("￥", "¥")}`);
      at += 3;
    } else out.push(lines[at]);
  }
  return out.join("\n");
}

function unglueChiikawa(text: string) {
  // 網頁讀出來的文字，儲存格之間可能是 Tab 而不是換行：把「單號 Tab SKU…」拆開
  return joinSplitRows(text).replace(/(#[A-Za-z0-9-]+)[ \t]*\t[ \t]*(?=\S+\t¥?\s*[\d,]+\t\d+\t)/g, "$1\n");
}

export function chiikawaOrderNo(raw: string) {
  return raw.match(/CHIIKAWA-\d+/i)?.[0].toUpperCase() ?? raw.match(/注文\s*[（(]?\s*#\s*([A-Za-z0-9-]+)/)?.[1] ?? "";
}

const chiikawa: Parser = {
  id: "chiikawa",
  label: CHIIKAWA_LABEL,
  detect: (raw) => {
    const text = unglueChiikawa(raw);
    return /荷物を追跡する|発送日|注文\s*\(#|訂單\s*CHIIKAWA-\d+/i.test(text) && text.split(/\r?\n/).some((line) => SKU_LINE.test(line.trim()));
  },
  parse: (raw) => {
    const lines = unglueChiikawa(raw).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    // 訂單編號放進每個包裹的備註：整頁任何地方出現 CHIIKAWA-數字 就用它；
    // 找不到才退回「注文 (#…)」的寫法；都沒有時備註留空、標黃色
    const orderNo = chiikawaOrderNo(raw);
    const groups = new Map<string, Omit<Parcel, "id" | "include" | "source">>();
    // 商品名稱前後會夾雜「商品に関する注意事項への同意」「同意します」之類的行，不能當成名稱
    const NOT_NAME = /^(已於|追蹤貨件|訂單|商品に関する|同意|発送日|荷物を追跡|注文|小計|配送|税|合計|商品\t|ご注文|お支払い|送料)/;
    let prev = "", name = "", candidate = "", carrier = "", tracking = "";
    for (const line of lines) {
      if (!SKU_LINE.test(line) && !NOT_NAME.test(line) && !/^(.+?)\s*#\s*[A-Za-z0-9-]+$/.test(line)) candidate = line;
      if (SKU_LINE.test(line)) {
        const parts = line.split("\t");
        const key = tracking;
        if (!groups.has(key)) groups.set(key, { company: carrier, tracking, note: orderNo, orderNo, items: [], warns: [] });
        const sku = parts[0];
        groups.get(key)!.items.push(item({
          name: candidate || name || prev, qty: cleanNum(parts[2]), price: cleanNum(parts[1]), sku,
          lookup: /^[A-Za-z0-9-]{4,40}$/.test(sku) ? "pending" : "missing",
        }));
        name = ""; candidate = ""; tracking = ""; carrier = "";
      } else if (/^発送日/.test(line)) {
        name = prev;
      } else if (!/^荷物を追跡する/.test(line)) {
        const match = line.match(/^(.+?)\s*#\s*([A-Za-z0-9-]+)$/);
        if (match && !/^注文/.test(line)) { carrier = match[1]; tracking = match[2]; }
      }
      prev = line;
    }
    return [...groups.values()];
  },
};

// ---------- 樂天市場「注文詳細」頁：一張訂單 = 一個包裹 ----------
const rakuten: Parser = {
  id: "rakuten",
  label: "樂天注文詳細頁",
  detect: (text) => /注文詳細/.test(text) && /注文番号/.test(text) && /数量\s*[:：]\s*\d+/.test(text),
  parse: (raw) => {
    // 網頁文字常把「数量」「：」「3」、「2,200」「円」拆成不同行：先接回同一行
    const text = raw.replace(/数量\s*[:：]?\s*(\d+)/g, "\n数量：$1\n").replace(/(\d[\d,]*)\s*円/g, "\n$1円\n");
    const lines = text.split(/\r?\n/).map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
    const labelValue = (label: string) => {
      for (let index = 0; index < lines.length; index += 1) {
        const match = lines[index].match(new RegExp(`^${label}\\s*[:：]?\\s*(.*)$`));
        if (!match) continue;
        if (match[1]) return match[1].trim();
        for (let next = index + 1; next < lines.length && next <= index + 2; next += 1) if (lines[next]) return lines[next];
      }
      return "";
    };
    const company = labelValue("配送業者");
    const tracking = labelValue("伝票番号").match(/[A-Za-z0-9-]{6,}/)?.[0] ?? "";
    const PRICE = /^[¥￥]?\s*([\d,]+)\s*円?$/;
    const NOT_NAME = /^(注文|配送|伝票|お届け|小計|送料|ポイント|支払|※|ご注文|ショップ|公式|\d+ショップ|ギフト|配達|出荷|ヤマト|佐川|日本郵便)/;
    const items: ParcelItem[] = [];
    lines.forEach((line, index) => {
      const qty = line.match(/^数量\s*[:：]\s*(\d+)/);
      if (!qty) return;
      // 數量的前一行是單價，再前一行是商品名稱
      let price = "", name = "";
      for (let back = index - 1; back >= 0 && back >= index - 4; back -= 1) {
        const priceMatch = lines[back].match(PRICE);
        if (priceMatch && !price) { price = priceMatch[1].replace(/,/g, ""); continue; }
        if (price && !priceMatch && !NOT_NAME.test(lines[back]) && lines[back].length > 1) { name = lines[back]; break; }
      }
      items.push(item({ name, qty: qty[1], price }));
    });
    const orderNo = labelValue("注文番号").match(/[A-Za-z0-9-]{6,}/)?.[0] ?? "";
    return [{ company, tracking, note: "", orderNo, items, warns: items.length ? [] : ["沒有讀到商品，請確認是樂天的「注文詳細」頁。"] }];
  },
};

// ---------- 廠商表格：用條碼（JAN）查商品 ----------
export function isJan(value: string) {
  return /^\d{13}$/.test(value) || /^\d{8}$/.test(value);
}

function vendorRows(text: string) {
  return text.split(/\r?\n/).map(cells).filter((row) => row.some(isJan));
}

const vendor: Parser = {
  id: "vendor",
  label: "廠商條碼表",
  detect: (text) => vendorRows(text).length > 0,
  parse: (text) => {
    const items = vendorRows(text).map((row) => {
      const at = row.findIndex(isJan);
      let qty = "";
      for (let index = at + 3; index <= at + 5 && index < row.length; index += 1) {
        if (/^\d{1,3}$/.test(row[index])) { qty = row[index]; break; }
      }
      // 第 2 欄是品名（日文），第 3 欄常是中文名：放進名稱就用日文
      return item({ jan: row[at], name: row[at + 1] || "", qty });
    });
    return [{ company: "", tracking: "", note: "", items, warns: [] }];
  },
};

// ---------- Nagano（ナガノマーケット）訂單狀態頁（Shopify，繁中）：一張訂單 = 一個包裹 ----------
// 規則依截圖結構推定，尚待真實 Nagano 樣本確認。
export const NAGANO_LABEL = "Nagano 訂單頁";
const NAGANO_ROW = /^(\S+)[ \t]+[¥￥]\s*([\d,]+)[ \t]+(\d+)[ \t]+[¥￥]\s*[\d,]+$/;
const NAGANO_HEADING = /^(產品|存貨單位|已於|追蹤貨件|商品に関する|同意|.+?\s*#\s*[A-Za-z0-9-]{6,40}$)/;

const nagano: Parser = {
  id: "nagano",
  label: NAGANO_LABEL,
  detect: (raw) => /訂單\s*NAGANO-\d+/i.test(raw) && joinSplitRows(raw).split(/\r?\n/).some((line) => NAGANO_ROW.test(line.trim())),
  parse: (raw) => {
    const text = joinSplitRows(raw);
    const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const orderNo = text.match(/NAGANO-\d+/i)?.[0].toUpperCase() ?? "";
    let company = "", tracking = "";
    const items: ParcelItem[] = [];
    lines.forEach((line, index) => {
      const row = line.match(NAGANO_ROW);
      if (row) {
        // 商品名稱在這一行的上一行（跳過「產品」「存貨單位 (SKU)」標題）
        let name = "";
        for (let back = index - 1; back >= 0; back -= 1) {
          if (NAGANO_HEADING.test(lines[back])) continue;
          name = lines[back];
          break;
        }
        items.push(item({ name, qty: row[3], price: cleanNum(row[2]) }));
        return;
      }
      // 「Yamato (JA) #531709692135」：快遞公司 + # + 追蹤號
      const track = line.match(/^(.+?)\s*#\s*([A-Za-z0-9-]{6,40})$/);
      if (track && !tracking && !/^訂單/.test(line)) { company = track[1].trim(); tracking = track[2]; }
    });
    return [{ company, tracking, note: orderNo, orderNo, items, warns: [] }];
  },
};

// ---------- 範本表格（快遞公司／單號／備註 + 商品名稱／商品網址／數量／單價） ----------
const HEADERS: Record<string, keyof Pick<ParcelItem, "name" | "url" | "qty" | "price">> = {
  商品名稱: "name", 名稱: "name", 品名: "name", 商品網址: "url", 網址: "url", 連結: "url",
  數量: "qty", 单价: "price", 單價: "price", 價格: "price", 数量: "qty",
};

const template: Parser = {
  id: "template",
  label: "範本表格",
  // 要有範本標題（「快遞公司」那列，或商品名稱／網址…等標題列）才算；只有 Tab 不算（網頁複製的文字常帶 Tab）
  detect: (text) => text.split(/\r?\n/).some((line) => {
    if (!line.includes("\t")) return false;
    const row = cells(line);
    return row[0] === "快遞公司" || row.some((cell) => cell in HEADERS);
  }),
  parse: (text) => {
    const rows = text.split(/\r?\n/).map((line) => line.replace(/\s+$/, "")).filter((line) => line.trim()).map(cells);
    const parcels: Omit<Parcel, "id" | "include" | "source">[] = [];
    const holder: { current: Omit<Parcel, "id" | "include" | "source"> | null } = { current: null };
    let columns: Partial<Record<"name" | "url" | "qty" | "price", number>> = { name: 0, url: 1, qty: 2, price: 3 };
    let expectHeader = false;
    const start = () => {
      const parcel = { company: "", tracking: "", note: "", items: [] as ParcelItem[], warns: [] as string[] };
      holder.current = parcel;
      parcels.push(parcel);
      return parcel;
    };
    rows.forEach((row, index) => {
      if (row[0] === "快遞公司") { expectHeader = true; return; }
      if (row.some((cell) => HEADERS[cell] === "name")) {
        columns = {};
        row.forEach((cell, at) => { const key = HEADERS[cell]; if (key && columns[key] === undefined) columns[key] = at; });
        return;
      }
      const hasUrl = row.some((cell) => /^https?:\/\//i.test(cell));
      // 「快遞公司 單號 備註」那一列：在標題列後面，或第一列只有 3 格以內、沒有網址
      if (expectHeader || (index === 0 && !hasUrl && row.length <= 3)) {
        expectHeader = false;
        const parcel = start();
        parcel.company = row[0] || ""; parcel.tracking = row[1] || ""; parcel.note = row[2] || "";
        return;
      }
      const parcel = holder.current ?? start();
      const at = (key: "name" | "url" | "qty" | "price") => columns[key] === undefined ? "" : row[columns[key]!] ?? "";
      parcel.items.push(item({ name: at("name"), url: at("url"), qty: cleanNum(at("qty")), price: cleanNum(at("price")) }));
    });
    return parcels;
  },
};

// ---------- 吉伊卡哇 pocket 訂單頁（兩種）：一張訂單 = 一個包裹（分批出貨的狀態頁依追蹤號分包裹） ----------
// 1. 「注文内容の詳細」：沒有追蹤號。2. Shopify 訂單狀態頁「注文 (82839)」：有「快遞公司 · 追蹤號」。
export const POCKET_LABEL = "吉伊卡哇 pocket 訂單頁";
const POCKET_DETAIL = /注文内容の詳細|注文番号/;
const POCKET_STATUS = /注文\s*[（(]\s*\d+\s*[）)]/;
const POCKET_NOISE = /^(数量|[¥￥]|\(税込\)|（税込）|獲得ちいぽけポイント[：:]?|[\d,]+|商品画像説明価格|注文アイテム)$/;
const KNOWN_CARRIER = /^(佐川急便|ヤマト運輸|日本郵便|ゆうパック|西濃運輸|福山通運)$/;
type PocketParcel = Omit<Parcel, "id" | "include" | "source">;

function pocketItem(name: string, qty: string, price: string) {
  return item({ name, qty, price, lookupName: name, lookup: "pending" });
}

function pocketPrice(lines: string[], from: number, to: number) {
  for (let at = from; at < to; at += 1) {
    const same = lines[at].match(/^[¥￥]\s*([\d,]+)$/);
    if (same) return same[1].replace(/,/g, "");
    if (/^[¥￥]$/.test(lines[at]) && /^[\d,]+$/.test(lines[at + 1] ?? "")) return lines[at + 1].replace(/,/g, "");
  }
  return "";
}

function parsePocketDetail(lines: string[]): PocketParcel[] {
  const start = lines.findIndex((line) => line === "注文商品");
  let end = lines.findIndex((line, at) => at > start && /^商品合計/.test(line));
  if (end < 0) end = lines.length;
  const orderNo = lines.find((_, at) => lines[at - 1] === "注文番号" && /^\d+$/.test(lines[at])) ?? "";
  const items: ParcelItem[] = [];
  let candidate = "";
  for (let at = start + 1; at < end && start >= 0; at += 1) {
    const line = lines[at];
    if (line === "数量") {
      const qty = (lines[at + 1] ?? "").match(/^\d+$/)?.[0] ?? "";
      items.push(pocketItem(candidate, qty, pocketPrice(lines, at + 2, Math.min(end, at + 6))));
      candidate = "";
    } else if (!POCKET_NOISE.test(line)) candidate = line;
  }
  return [{ company: "", tracking: "", note: orderNo ? `pocket${orderNo}` : "", orderNo, items, warns: items.length ? [] : ["沒有讀到商品，請確認是 pocket 的訂單頁。"] }];
}

function parsePocketStatus(lines: string[], raw: string): PocketParcel[] {
  const orderNo = raw.match(/注文\s*[（(]\s*(\d+)\s*[）)]/)?.[1] ?? "";
  const start = lines.findIndex((line) => line === "注文アイテム");
  let end = lines.findIndex((line, at) => at > start && /^注文合計/.test(line));
  if (end < 0) end = lines.length;
  const ships: { at: number; company: string; tracking: string }[] = [];
  lines.forEach((line, at) => {
    if (line === "·" || line === "・" || line === "•") {
      const tracking = lines[at + 1] ?? "";
      if (at > 0 && /^[A-Za-z0-9-]{6,40}$/.test(tracking)) ships.push({ at, company: lines[at - 1], tracking });
    }
  });
  const found: { at: number; item: ParcelItem }[] = [];
  let candidate = "";
  for (let at = start + 1; at < end && start >= 0; at += 1) {
    const line = lines[at];
    const qty = line.match(/^数量\s*(\d+)$/);
    if (qty) {
      found.push({ at, item: pocketItem(candidate, qty[1], pocketPrice(lines, at + 1, Math.min(end, at + 5))) });
      candidate = "";
    } else if (!POCKET_NOISE.test(line) && !/^[¥￥]/.test(line)) candidate = line;
  }
  const note = orderNo ? `pocket${orderNo}` : "";
  const carrierWarn = (company: string) => company && !KNOWN_CARRIER.test(company) ? [`快遞公司「${company}」不確定對得上好購運的選項，請確認。`] : [];
  if (ships.length <= 1) {
    const ship = ships[0];
    return [{ company: ship?.company ?? "", tracking: ship?.tracking ?? "", note, orderNo, items: found.map((row) => row.item), warns: [...carrierWarn(ship?.company ?? ""), ...(found.length ? [] : ["沒有讀到商品，請確認是 pocket 的訂單頁。"])] }];
  }
  // 分批出貨：商品前面最近的「快遞公司 · 追蹤號」就是它的包裹；每件前面都有才分，否則全放第一包
  const owner = (at: number) => [...ships].reverse().find((ship) => ship.at < at);
  const splittable = found.every((row) => owner(row.at));
  const parcels = ships.map((ship) => ({
    company: ship.company, tracking: ship.tracking, note, orderNo,
    items: found.filter((row) => (splittable ? owner(row.at) === ship : ship === ships[0])).map((row) => row.item),
    warns: [...carrierWarn(ship.company), ...(splittable ? [] : ["這頁有多個包裹，分不出商品在哪一包，全部放在第一包，請自己確認。"])],
  }));
  return parcels.filter((parcel, index) => parcel.items.length || index === 0);
}

const pocket: Parser = {
  id: "pocket",
  label: POCKET_LABEL,
  detect: (text) => /ちいぽけポイント|ちいかわぽけっと/.test(text) && (
    (POCKET_DETAIL.test(text) && /数量/.test(text)) || (POCKET_STATUS.test(text) && !/注文\s*[（(]\s*#/.test(text) && /数量\s*\d+/.test(text))
  ),
  parse: (raw) => {
    const lines = raw.split(/\r?\n/).map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
    return POCKET_STATUS.test(raw) && lines.some((line) => line === "注文アイテム") ? parsePocketStatus(lines, raw) : parsePocketDetail(lines);
  },
};

// 順序重要：比較明確的放前面，範本表格（要有範本標題）放最後
export const PARSERS: Parser[] = [rakuten, chiikawa, nagano, vendor, pocket, template];

export function detectSource(text: string) {
  return PARSERS.find((parser) => parser.detect(text)) ?? null;
}

/** 讀不到的地方標黃色並寫原因。 */
export function checkParcel(parcel: Parcel): Parcel {
  const warns: string[] = [];
  if (!parcel.tracking.trim()) warns.push("沒有單號（可能還沒出貨），請補上，否則箱箱找不到包裹。");
  else if (!/^[A-Za-z0-9-]{6,40}$/.test(parcel.tracking.trim())) warns.push("單號格式看起來不對（只能有英數字和 -）。");
  if (!parcel.company.trim()) warns.push("沒有快遞公司，請補上。");
  if (!parcel.items.length) warns.push("沒有商品列。");
  // 吉伊卡哇的包裹備註要放訂單編號；整頁都沒讀到時請使用者自己填
  if (parcel.source === CHIIKAWA_LABEL && !parcel.note.trim()) warns.push("沒讀到訂單編號，請在備註填上訂單編號（例如 CHIIKAWA-5004439）。");
  const items = parcel.items.map((row) => {
    let warn = row.jan && !row.url.trim() ? "條碼找不到商品，請補商品網址和單價。"
      : row.sku && !row.url.trim() && row.lookup === "missing" ? "找不到商品連結，請自己貼上商品網址。"
      : row.lookupName && !row.url.trim() && row.lookup === "missing" ? `網址找不到，請手動補${row.lookupNote ? `（${row.lookupNote}）` : ""}` : "";
    if (!warn) {
      const missing = [!row.name.trim() && "名稱", !cleanNum(row.price) && "單價", !cleanNum(row.qty) && "數量"].filter(Boolean);
      if (missing.length) warn = `缺少${missing.join("、")}。`;
      else if (row.url.trim() && !/^https?:\/\//i.test(row.url.trim())) warn = "網址要以 http 開頭。";
    }
    const hint = warn || row.url.trim() ? "" : row.lookup === "pending" ? (row.lookupName ? "正在找商品網址…" : "正在查商品連結…") : "沒有商品網址（可以留空，或自己補上）。";
    return { ...row, warn, hint };
  });
  return { ...parcel, items, warns };
}

export function parseOrderText(text: string): ParsedOrder | null {
  const parser = detectSource(text);
  if (!parser) return null;
  const parcels = parser.parse(text).map((parcel) => checkParcel({ ...parcel, id: newId("p"), include: true, source: parser.label }));
  if (!parcels.length || parcels.every((parcel) => !parcel.items.length && !parcel.tracking)) return null;
  return { source: parser.id, label: parser.label, parcels };
}

/** 有效的日本 JAN（EAN-13，45／49 開頭、檢查碼正確）不是信用卡號：檢查卡號前先拿掉。 */
export function withoutBarcodes(text: string) {
  return text.replace(/(?<!\d)(4[59]\d{11})(?!\d)/g, (match) => {
    const digits = [...match].map(Number);
    const sum = digits.slice(0, 12).reduce((total, digit, index) => total + digit * (index % 2 ? 3 : 1), 0);
    return (10 - (sum % 10)) % 10 === digits[12] ? " " : match;
  });
}

export function readyToSend(parcel: Parcel) {
  return parcel.include && !parcel.warns.length && parcel.items.length > 0 && parcel.items.every((row) => !row.warn);
}
