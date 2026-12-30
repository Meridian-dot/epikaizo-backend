// Namibian public holidays (Public Holidays Act 26 of 1990, plus Genocide Remembrance Day on 28 May).
// When one falls on a Sunday, the Monday after it is a public holiday too, unless it already is one.
// One-off holidays the President declares (for example for an election) are not in here.
import { addDays, format, parseISO } from "date-fns";
import type { IsoDate } from "@/types/api";

const FIXED: [string, string][] = [
  ["01-01", "New Year's Day"], ["03-21", "Independence Day"], ["05-01", "Workers' Day"], ["05-04", "Cassinga Day"],
  ["05-25", "Africa Day"], ["05-28", "Genocide Remembrance Day"], ["08-26", "Heroes' Day"], ["12-10", "Human Rights Day"],
  ["12-25", "Christmas Day"], ["12-26", "Family Day"],
];

// Easter Sunday (the standard Gregorian calculation).
export function easterSunday(year: number): IsoDate {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const cache = new Map<number, Map<IsoDate, string>>();

function holidaysIn(year: number): Map<IsoDate, string> {
  const known = cache.get(year);
  if (known) return known;
  const plus = (d: IsoDate, n: number) => format(addDays(parseISO(d), n), "yyyy-MM-dd");
  const easter = easterSunday(year);
  const days = new Map<IsoDate, string>(FIXED.filter(([d]) => d !== "05-28" || year >= 2025).map(([d, name]) => [`${year}-${d}`, name]));
  for (const [n, name] of [[-2, "Good Friday"], [1, "Easter Monday"], [39, "Ascension Day"]] as const) {
    const d = plus(easter, n);
    days.set(d, days.has(d) ? `${days.get(d)} and ${name}` : name);
  }
  for (const [d, name] of [...days]) {
    const monday = plus(d, 1);
    if (parseISO(d).getDay() === 0 && !days.has(monday)) days.set(monday, `${name} (observed)`);
  }
  cache.set(year, days);
  return days;
}

export const holidayOn = (day: IsoDate): string | undefined => holidaysIn(Number(day.slice(0, 4))).get(day);
