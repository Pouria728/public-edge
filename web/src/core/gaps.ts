/** Which passages still need an explanation. A nightly job lists them, and the daily search for causes works through the list. */
import type { DailyShips, Passage, YearShips } from "./model";
import type { Story } from "./stories";
import { passageState, weekly, withLasting } from "./unusual.ts";

export type Gap = { passage: string; need: "cause" | "again" | "over" | "cargo"; reason: string; ships: string; checked: string | null };
type Input = { passage: Passage; days: DailyShips[]; years: YearShips[] };

const DAY = 864e5;
const one = (x: number) => (x < 10 ? x.toFixed(1) : String(Math.round(x)));

/** The most pressing first: no known cause, then causes to read again, then those that seem over, then cargo. */
export function gaps(rows: Input[], stories: Record<string, Story>, today: string): Gap[] {
  const out: (Gap & { size: number })[] = [];
  for (const { passage, days, years } of rows) {
    const story = stories[passage.name];
    const weeks = weekly(days), end = days.length - 1;
    const first = passageState(passage, days, weeks, end);
    if (!story || !first) continue;
    const s = withLasting(first, years, days, weeks);
    const { checked = null, why } = story;
    const age = checked ? (Date.parse(today) - Date.parse(checked)) / DAY : Infinity;
    const known = !!why && !why.ended;
    // The counts arrive about a week late, so a search on day X knew the ships until X minus 7.
    const seen = checked ? days.findLastIndex((d) => Date.parse(d.date) <= Date.parse(checked) - 7 * DAY) : -1;
    const moved = seen >= 6 && s.usual >= 5 ? (s.now - weeks[seen]) / s.usual : 0;
    const ships = `${one(s.now)} ships a day in the week to ${s.through}, usually ${one(s.usual)}${s.lasting ? ` (${s.lasting.from} to ${s.lasting.to}), far from it since ${s.lasting.since ?? "before our data"}` : ""}`;
    const add = (need: Gap["need"], reason: string) => out.push({ passage: passage.name, need, reason, ships, checked, size: s.level * 10 + Math.abs(s.change) });
    const jump = Math.abs(moved) >= 0.25 && age > 1;
    if (s.level && !known && (jump || age >= 7)) add("cause", checked ? "Still unusual, and no cause was found last time." : "Unusual, and nobody has searched for the cause yet.");
    else if (known && jump) add("again", `Traffic has changed by ${Math.round(moved * 100)}% of the usual number since the last search.`);
    else if (known && s.level && age >= 14) add("again", "The cause was last read two weeks ago or more.");
    else if (known && !s.level && (s.before == null || s.now / s.before >= 0.75) && age >= 14) add("over", "Traffic is normal. Is the cause over, or does it only not show?");
    else if (!story.cargo && age >= 30) add("cargo", "No report yet says what passes here.");
  }
  const rank = { cause: 0, again: 1, over: 2, cargo: 3 };
  return out.sort((a, b) => rank[a.need] - rank[b.need] || b.size - a.size).map(({ size: _, ...g }) => g);
}
