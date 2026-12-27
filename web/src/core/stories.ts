/**
 * What each passage is for, and why it is disturbed. The texts live in stories.json, so that a new
 * cause changes only that file. The rules every text must keep are in
 * stories.test.ts, and .github/causes.md says how the daily search writes them.
 */
import data from "./stories.json";

export type Source = { name: string; url: string };
/** Two independent reports, or else the page says that only one was found. */
export type Event = { date: string; text: string; from: Source[] };
export type Story = {
  /** What it joins, in one line. */
  joins: string;
  /** What passes, from where to where. Only with a report that says so. */
  cargo?: { text: string; from: Source[] };
  weight?: { text: string; from: Source };
  /** Goods whose price it could move, each with a good to compare with. */
  goods?: { id: string; against: string }[];
  /** The day the news was last searched, also when nothing was found. */
  checked?: string;
  /** Why it is out of the ordinary, oldest first. `start` is the day prices are measured from, `ended` the day it was over. */
  why?: { start: string; ended?: string; short: string; events: Event[]; other: { text: string; from: Source[] } };
};
export const STORIES: Record<string, Story> = data;

/** Goods ships carry, by kind of ship, in words. */
export const KINDS = { tanker: "tankers (oil, fuels, chemicals, cooking oil)", dry_bulk: "bulk ships (grain, coal, ore)", container: "container ships (finished goods)", general_cargo: "small cargo ships", roro: "car and truck ferries" } as const;
