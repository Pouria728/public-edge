import type { BetState, PassageState } from "./model";
import { monthName, percent } from "./format";

/** "since Mar 2026", or "since 2024" when only the yearly averages reach that far. */
export const lastingFor = (since: string | null) => (since ? `since ${since.length === 4 ? since : monthName(since.slice(0, 7))}` : "for over a year");

/** A passage can be normal for the past year while that whole year is lower than the years before. */
export function olderGap(p: PassageState): string | null {
  if (p.level || !p.before || !p.older) return null;
  const now = p.now / p.before - 1, year = p.usual / p.before - 1;
  return Math.min(Math.abs(now), Math.abs(year)) >= 0.15 && now > 0 === year > 0 ? `${percent(Math.abs(now))} ${now < 0 ? "below" : "above"} ${p.older.from} to ${p.older.to}` : null;
}
export const points = (x: number) => { const n = Math.abs(x).toFixed(0); return `${n} ${n === "1" ? "point" : "points"}`; };

/** A net bet for someone who has never heard of going short or long. */
export const side = (net: number) => (Math.round(net) === 0 ? "evenly split" : `${Math.abs(net).toFixed(0)}% more on a ${net < 0 ? "fall" : "rise"}`);

/** For narrow columns: "fall 9%". Needs a line beside it that explains it. */
export const lean = (net: number) => (Math.round(net) === 0 ? "even" : `${net < 0 ? "fall" : "rise"} ${Math.abs(net).toFixed(0)}%`);

export function betTitle(b: BetState) {
  const up = b.now.net > b.usual;
  // A bet on a fall that is smaller than usual is not "positive", even at a three-year high.
  const crossed = Math.round(b.now.net) !== 0 && b.now.net > 0 !== up;
  const what = crossed ? (up ? "negative" : "positive") : up ? "positive" : "negative";
  const how = b.record ? `the ${crossed ? "least" : "most"} ${what} in 3 years` : crossed ? `less ${what} than usual` : `unusually ${what}`;
  return `Funds' bet on ${b.market.name} is ${how}`;
}

/** How far the net bet moved in four weeks, in points. This is where fast money is going. */
export function betMove(b: BetState): number {
  // Holidays move a report by a day or two, so take the one nearest to four weeks back.
  const off = (w: { date: string }) => Math.abs(Date.parse(b.now.date) - Date.parse(w.date) - 28 * 864e5);
  const old = b.market.weeks.slice(Math.max(0, b.at - 8), b.at).reduce<(typeof b.now) | null>((a, w) => (!a || off(w) < off(a) ? w : a), null);
  return old && off(old) <= 5 * 864e5 ? b.now.net - old.net : 0;
}
