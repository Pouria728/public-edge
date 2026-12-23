/** What happened the earlier times: how long it lasted, and where the price went. */
import type { BetMarket, DailyShips, Passage } from "./model";
import { addDays } from "./format";
import { betState, passageState, quantile, weekly } from "./unusual";

export type Episode = { start: string; end: string; days: number; peak: number };
const span = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export const middle = (xs: number[]) => quantile([...xs].sort((a, b) => a - b), 0.5);

/** Joins unusual days on the same side into one episode; a shorter pause than `gap` days does not end it. */
export function episodes(points: { date: string; size: number }[], gap: number, step: number): Episode[] {
  const out: (Episode & { up: boolean })[] = [];
  for (const { date, size } of points) {
    if (!size) continue;
    const last = out.at(-1);
    if (last && last.up === size > 0 && span(last.end, date) <= gap) {
      last.end = date;
      last.days = span(last.start, date) + step;
      if (Math.abs(size) > Math.abs(last.peak)) last.peak = size;
    } else out.push({ start: date, end: date, days: step, peak: size, up: size > 0 });
  }
  return out;
}

/** Earlier episodes in the same direction, and the one still running at `asOf`, if any. */
export function split(all: Episode[], up: boolean, asOf: string, gap: number) {
  const same = all.filter((e) => e.peak > 0 === up && e.start <= asOf);
  const last = same.at(-1);
  const current = last && span(last.end, asOf) <= gap ? last : null;
  return { current, earlier: current ? same.slice(0, -1) : same };
}

export const SHIP_GAP = 7;
export function shipEpisodes(passage: Passage, days: DailyShips[]): Episode[] {
  const weeks = weekly(days);
  return episodes(days.map((d, i) => {
    const s = i < 186 ? null : passageState(passage, days, weeks, i);
    return { date: d.date, size: s?.level ? s.change : 0 };
  }), SHIP_GAP, 1);
}

/** Thirteen weeks: a pause shorter than the period we measure would count the same price move twice. */
export const BET_GAP = 91;
export function betEpisodes(market: BetMarket): Episode[] {
  return episodes(market.weeks.map((w) => {
    const s = betState(market, w.date);
    return { date: w.date, size: s?.level ? w.net - s.usual || 0.01 : 0 };
  }), BET_GAP, 7);
}

export type Prices = Record<string, { source: string; weeks: [monday: string, price: number][] }>;
/** Price change over the 13 weeks that start on the first Monday the report was public. */
export function after(weeks: [string, number][], report: string, horizon = 13): number | null {
  // Positions of a Tuesday come out on Friday evening, so Monday is the first day anyone could act.
  const i = weeks.findIndex(([d]) => d >= addDays(report, 5));
  const a = weeks[i], b = weeks[i + horizon];
  return i >= 0 && a && b && span(a[0], b[0]) < horizon * 7 + 15 ? b[1] / a[1] - 1 : null;
}

export type Record13 = { n: number; rose: number; typical: number; usualRose: number; list: { start: string; move: number; net: number }[] };
export function priceRecord(market: BetMarket, earlier: Episode[], weeks: [string, number][]): Record13 | null {
  const list = earlier.flatMap((e) => { const move = after(weeks, e.start); return move == null ? [] : [{ start: e.start, move, net: market.weeks.find((w) => w.date === e.start)?.net ?? 0 }]; });
  // Every other week of the same years is the fair comparison: some prices mostly rise anyway.
  const all = market.weeks.flatMap((w) => (betState(market, w.date) ? after(weeks, w.date) ?? [] : []));
  if (!list.length || !all.length) return null;
  const share = (xs: number[]) => xs.filter((x) => x > 0).length / xs.length;
  return { n: list.length, rose: list.filter((x) => x.move > 0).length, typical: middle(list.map((x) => x.move)), usualRose: share(all), list };
}
