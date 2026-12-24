export const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => iso(Date.parse(d) + n * 864e5);
// Making a formatter is slow, using one is not.
const made = new Map<string, Intl.DateTimeFormat>();
const date = (d: string, o: Intl.DateTimeFormatOptions) => {
  const key = Object.values(o).join();
  if (!made.has(key)) made.set(key, new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o }));
  const t = new Date(d);
  return Number.isNaN(+t) ? "Invalid Date" : made.get(key)!.format(t);
};
export const day = (d: string) => date(d, { day: "numeric", month: "short", year: "numeric" });
export const shortDay = (d: string) => date(d, { day: "numeric", month: "short" });
/** Adds the year when it is not the year of `now`: "19 Dec" a year ago reads like last week. */
export const nearDay = (d: string, now: string) => (d.slice(0, 4) === now.slice(0, 4) ? shortDay(d) : day(d));
export const monthName = (ym: string) => date(`${ym}-01`, { month: "short", year: "numeric" });
/** Never rounds "almost all" up to all: 99.7% stays 99.7%. */
const points = (x: number) => { const p = Math.abs(x) * 100; return p > 99 && p < 100 ? Math.min(99.9, Math.round(p * 10) / 10) : Math.round(p); };
export const percent = (x: number) => `${x < 0 ? "-" : ""}${points(x)}%`;
/** In words, because a minus sign beside a name reads as a dash: "down 97%". */
export const signed = (x: number) => (Math.round(x * 100) === 0 ? "no change" : `${x > 0 ? "up" : "down"} ${points(x)}%`);
/** For things one counts: "97% fewer". */
export const fewer = (x: number) => (Math.round(x * 100) === 0 ? "no change" : `${points(x)}% ${x > 0 ? "more" : "fewer"}`);
/** "+2730%" says less than "28 times as many". */
export const grew = (x: number, of: string) => (x >= 1 ? `${x + 1 < 9.95 ? +(x + 1).toFixed(1) : Math.round(x + 1)} times as many ${of}` : Math.round(x * 100) === 0 ? `as many ${of}` : `${fewer(x)} ${of}`);
export const portName = (n: string) => (/^port\b/i.test(n) ? n : `Port of ${n}`);
export const shortName = (n: string) =>
  n.replace(/^United States of America$/, "United States").replace(/^United Kingdom.*/, "United Kingdom").replace(/ \(.*\)$/, "")
    .replace(/^China, (\w+( \w+)?) Special.*/, "$1").replace(/^Republic of Korea$/, "South Korea").replace(/^Russian Federation$/, "Russia").replace(/^Viet Nam$/, "Vietnam");
export const count = (x: number) => (x < 10 ? x.toFixed(1) : Math.round(x).toLocaleString("en-US"));

export function money(x: number) {
  const [n, u] = x >= 999.5e9 ? [x / 1e12, "T"] : x >= 999.5e6 ? [x / 1e9, "B"] : x >= 999.5e3 ? [x / 1e6, "M"] : [x / 1e3, "k"];
  return `$${n >= 100 || u === "k" ? Math.round(n) : n.toFixed(1)}${u}`;
}
/** "12 min ago" for the last day, then the date. */
export function ago(time: string, now = Date.now()) {
  if (time.length <= 10) return shortDay(time);
  const m = Math.max(0, Math.round((now - Date.parse(time)) / 6e4));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : shortDay(time);
}
