import type { BetState } from "./model";
import { monthName } from "./format";

/** "since Mar 2026", or "for over a year" when it began before the days we hold. */
export const lastingFor = (since: string | null) => (since ? `since ${monthName(since.slice(0, 7))}` : "for over a year");

export const side = (net: number) => (Math.round(net) === 0 ? "even" : `${Math.abs(net).toFixed(0)}% ${net < 0 ? "short" : "long"}`);

/** The same for someone who has never heard of going short. */
export const plainSide = (net: number) => (Math.round(net) === 0 ? "evenly split" : `${Math.abs(net).toFixed(0)}% more on a ${net < 0 ? "fall" : "rise"}`);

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
  const then = Date.parse(b.now.date) - 28 * 864e5;
  const old = b.market.weeks.slice(0, b.at + 1).findLast((w) => Date.parse(w.date) <= then);
  return old ? b.now.net - old.net : 0;
}
