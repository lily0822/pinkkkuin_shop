import "server-only";

import { listBackendSeries, saveBackendSeries, type JapanShipPeriod, type PreorderSeriesType } from "@/lib/backend/product-series-sync";

// 糯糯「新建系列」：欄位檢查＋寫入。寫入走後台「預購系列」同一支 saveBackendSeries（Google Sheet 鏡像規則照現有後台），
// 不另開新寫法。預設不啟用（不送 isActive，讓資料庫預設值生效）。

export type SeriesInput = {
  name: string;
  preorderType: PreorderSeriesType;
  // 收單截止：台北時間 "YYYY-MM-DDTHH:mm"
  deadline: string;
  japanShipYear: number | null;
  japanShipMonth: number | null;
  japanShipPeriod: JapanShipPeriod | null;
  discountRate: number | null;
};

const PERIODS = new Set(["early", "mid", "late"]);

export class SeriesInputError extends Error {}

const text = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";
const whole = (value: unknown, min: number, max: number) => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max ? number : Number.NaN;
};

/** 檢查她給的欄位；缺什麼、哪裡不對都用中文說清楚（給企鵝照著再問她）。 */
export function parseSeriesInput(raw: Record<string, unknown>): SeriesInput {
  const missing: string[] = [];
  const name = text(raw.name, 100);
  if (!name) missing.push("系列名稱");
  else if (name.includes("｜")) throw new SeriesInputError("系列名稱不能包含「｜」符號。");
  const preorderType = raw.preorderType === "long_term" ? "long_term" : raw.preorderType === "short_term" ? "short_term" : null;
  if (!preorderType) missing.push("預購類型（短期或長期）");
  let deadline = text(raw.deadline, 24).replace(" ", "T");
  if (/^\d{4}-\d\d-\d\d$/.test(deadline)) deadline = `${deadline}T23:59`;
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(deadline)) missing.push("收單截止（例如 2027-01-31 23:59）");
  const year = whole(raw.japanShipYear, 2020, 2100);
  const month = whole(raw.japanShipMonth, 1, 12);
  const discount = whole(raw.discountRate, 1, 100);
  if ([year, month, discount].some((value) => Number.isNaN(value))) throw new SeriesInputError("日本出貨年月或折數的數字不對（折數填 1～100，85 代表 ×0.85）。");
  if (month !== null && year === null) throw new SeriesInputError("日本出貨填了月份，也請填年份。");
  const period = typeof raw.japanShipPeriod === "string" && PERIODS.has(raw.japanShipPeriod) ? raw.japanShipPeriod as JapanShipPeriod : null;
  if (missing.length) throw new SeriesInputError(`還缺：${missing.join("、")}。`);
  return { name, preorderType: preorderType as PreorderSeriesType, deadline, japanShipYear: year, japanShipMonth: month, japanShipPeriod: month === null ? null : period, discountRate: discount };
}

/** 確認後建立系列（不啟用）。名稱重複就擋下。 */
export async function createOfficeSeries(input: SeriesInput) {
  const existing = await listBackendSeries();
  if (existing.some((series) => series.name === input.name)) throw new SeriesInputError("這個系列名稱已經存在，請換一個名稱。");
  return saveBackendSeries({
    name: input.name, deadline: input.deadline, preorderType: input.preorderType,
    japanShipYear: input.japanShipYear, japanShipMonth: input.japanShipMonth, japanShipPeriod: input.japanShipPeriod,
    discountRate: input.discountRate,
  });
}
