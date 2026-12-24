/** Every rule that decides what counts as unusual, in one place. */
import type { BetMarket, BetState, DailyShips, Level, Passage, PassageState, TradeShift, World, YearShips } from "./model";

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
export const quantile = (sorted: ArrayLike<number>, q: number) => {
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i);
  return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (i - lo);
};

/** 7-day averages; entry i covers the week that ends on day i. */
export const weekly = (days: DailyShips[], key: "total" | "tanker" | "container" = "total") =>
  days.map((_, i) => (i < 6 ? NaN : mean(days.slice(i - 6, i + 1).map((d) => d[key]))));

/**
 * A passage is unusual when its last week falls outside the range that held 95% of the weeks of the
 * year before, and very unusual when it also beats every one of them by a wide margin.
 */
export function passageState(passage: Passage, days: DailyShips[], weeks: number[], end: number): PassageState | null {
  const history = Float64Array.from(weeks.slice(Math.max(6, end - 371), Math.max(0, end - 6))).sort(); // typed arrays sort as numbers, many times faster
  if (end < 6 || history.length < 180) return null;
  const now = weeks[end];
  const usual = quantile(history, 0.5);
  const low = quantile(history, 0.025);
  const high = quantile(history, 0.975);
  const change = usual ? now / usual - 1 : 0;
  const record = now < history[0] ? "lowest" : now > history[history.length - 1] ? "highest" : null;
  let level: Level = 0;
  // Under 5 ships a day one ship more or less already looks dramatic.
  if (usual >= 5 && (now < low || now > high) && Math.abs(change) >= 0.1) level = record && Math.abs(change) >= 0.2 ? 2 : 1;
  return { passage, through: days[end].date, now, usual, low, high, change, level, record };
}

/** The level alone. Most weeks are plainly normal, which counting shows without sorting a year of them. */
export function passageLevel(passage: Passage, days: DailyShips[], weeks: number[], end: number): Level {
  const from = Math.max(6, end - 371), to = Math.max(0, end - 6), now = weeks[end];
  const enough = Math.floor((to - from - 1) * 0.025) + 2;
  let below = 0, above = 0;
  for (let i = from; i < to; i++) {
    if (weeks[i] <= now) below++;
    if (weeks[i] >= now) above++;
    if (below >= enough && above >= enough) return 0;
  }
  return passageState(passage, days, weeks, end)?.level ?? 0;
}

/**
 * After a year, a blocked strait looks normal next to its own past year. So the past year is also
 * held against the years before it: a quarter away from them is unusual, half is very unusual, the
 * same steps as for trade. The two newest years are left out, because they may be the new state.
 */
export function withLasting(s: PassageState, years: YearShips[], days: DailyShips[] = [], weeks: number[] = []): PassageState {
  const end = +s.through.slice(0, 4) - 2;
  const old = years.filter((y) => y.year <= end);
  if (old.length < 3) return s;
  const mid = (k: "total" | "tanker" | "container") => quantile(old.map((y) => y[k]).sort((a, b) => a - b), 0.5);
  const before = mid("total");
  if (before < 5) return s;
  const change = s.now / before - 1;
  const known = { ...s, before, older: { from: old[0].year, to: old[old.length - 1].year } };
  // Both the past year and the past week must be far off, on the same side.
  const size = Math.min(Math.abs(s.usual / before - 1), Math.abs(change));
  if (size < 0.25 || Math.sign(s.usual - before) !== Math.sign(change)) return known;
  const level: Level = size >= 0.5 ? 2 : 1;
  if (level < s.level) return known;
  // Four weeks together decide how far back it goes, so neither one better week ends it nor one bad
  // week long before starts it. Then the unbroken run of far weeks at that point tells the day. If the
  // days we hold are too few to see a normal week before it, the yearly averages tell the year.
  const far = (x: number) => (x / before - 1) * Math.sign(change) >= 0.25;
  const last = days.findLastIndex((d) => d.date <= s.through);
  let i = last;
  while (i >= 27 && far((weeks[i] + weeks[i - 7] + weeks[i - 14] + weeks[i - 21]) / 4)) i--;
  let start = i + 1;
  while (start > 6 && far(weeks[start - 1])) start--;
  let since = start - 6 > 7 && start <= last ? days[start].date : null;
  if (!since) for (const y of years.filter((y) => y.year <= end + 2).sort((a, b) => b.year - a.year)) { if (!far(y.total)) break; since = String(y.year); }
  return { ...known, level, change, usual: before, record: null, lasting: { ...known.older, tanker: mid("tanker"), container: mid("container"), since } };
}

/** First day of the unusual spell that is still running at `at`; `pause` quiet steps do not end it. */
export function spellStart(at: number, level: (i: number) => number, pause: number, limit: number): number {
  let start = at;
  for (let i = at; i >= Math.max(0, at - limit) && start - i <= pause; i--) if (level(i)) start = i;
  return start;
}

/** A bet is unusual outside the range of 95% of the last three years, very unusual at a new extreme. */
export function betState(market: BetMarket, asOf: string): BetState | null {
  const at = market.weeks.findLastIndex((w) => w.date <= asOf);
  if (at < 0) return null;
  const from = `${+asOf.slice(0, 4) - 3}${asOf.slice(4)}`;
  const past = market.weeks.slice(0, at).filter((w) => w.date > from).map((w) => w.net).sort((a, b) => a - b);
  if (past.length < 100) return null;
  const now = market.weeks[at];
  const [low, usual, high] = [0.025, 0.5, 0.975].map((q) => quantile(past, q));
  const record = now.net < past[0] ? "lowest" : now.net > past[past.length - 1] ? "highest" : null;
  return { market, at, now, usual, low, high, record, level: record ? 2 : now.net < low || now.net > high ? 1 : 0 };
}

/** About 130 earthquakes a year reach magnitude 6, about 15 reach 7. */
export const quakeLevel = (mag: number, pager: string | null): Level =>
  mag >= 7 || pager === "orange" || pager === "red" ? 2 : mag >= 6 ? 1 : 0;

/** Hurricane force, then major hurricane; fires larger than 100 and 400 square kilometres. */
export function natureLevel(unit: string | null, size: number | null): Level {
  if (size == null) return 0;
  if (unit === "kts") return size >= 96 ? 2 : size >= 64 ? 1 : 0;
  if (unit === "acres") return size >= 100_000 ? 2 : size >= 25_000 ? 1 : 0;
  return 0;
}

/** Exports worth at least $10 billion that moved by a quarter (unusual) or a half (very unusual). */
export function tradeShifts(world: World): TradeShift[] {
  const out: TradeShift[] = [];
  for (const [from, t] of Object.entries(world.trade))
    for (const p of t.partners) {
      const [now, before] = p.x;
      if (!now || !before || Math.max(now, before) < 10e9) continue;
      const change = now / before - 1;
      const size = Math.abs(change);
      out.push({ from, to: p.iso3, year: t.year, now, before, change, level: size >= 0.5 ? 2 : size >= 0.25 ? 1 : 0 });
    }
  return out.sort((a, b) => Math.abs(b.now - b.before) - Math.abs(a.now - a.before));
}
