/** Then and now: the same rules applied on two days. */
import type { BetMarket, DailyShips, Level, Passage, YearShips } from "./model";
import { betState, passageState, withLasting } from "./unusual";

export type Row = { id: string; name: string; before: number; now: number; diff: number; was: Level; level: Level };
type Traffic = { passage: Passage; days: DailyShips[]; weeks: number[]; years: YearShips[] };

/** Ships a day in the week that ended on each day; diff is a share of the first. Tiny routes are left out. */
export function shipRows(passages: Traffic[], first: string, last: string): Row[] {
  return passages.flatMap((p) => {
    const at = (d: string) => {
      const s = passageState(p.passage, p.days, p.weeks, p.days.findLastIndex((x) => x.date <= d));
      return s && withLasting(s, p.years, p.days, p.weeks);
    };
    const a = at(first), b = at(last);
    if (!a || !b || Math.max(a.now, b.now) < 5 || !a.now) return [];
    return [{ id: `passage:${p.passage.id}`, name: p.passage.name, before: a.now, now: b.now, diff: b.now / a.now - 1, was: a.level, level: b.level }];
  }).sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));
}

/** Net bet in % of open contracts on each day; diff is in points. */
export function betRows(markets: BetMarket[], first: string, last: string): Row[] {
  return markets.flatMap((m) => {
    const a = betState(m, first), b = betState(m, last);
    return a && b ? [{ id: `bet:${m.code}`, name: m.name, before: a.now.net, now: b.now.net, diff: b.now.net - a.now.net, was: a.level, level: b.level }] : [];
  }).sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));
}

export const turned = (r: Row) => (r.level && !r.was ? "became unusual" : !r.level && r.was ? "back to normal" : r.level && r.was ? "unusual on both days" : "");
