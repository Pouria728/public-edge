import type { BetState } from "./model";
import { monthName } from "./format";

/** "since Mar 2026", or "for over a year" when it began before the days we hold. */
export const lastingFor = (since: string | null) => (since ? `since ${monthName(since.slice(0, 7))}` : "for over a year");

export const side = (net: number) => (Math.round(net) === 0 ? "even" : `${Math.abs(net).toFixed(0)}% ${net < 0 ? "short" : "long"}`);

export const betTitle = (b: BetState) =>
  `Funds' bet on ${b.market.name} ${b.record === "highest" ? "is the most positive in 3 years" : b.record === "lowest" ? "is the most negative in 3 years" : b.now.net > b.high ? "is unusually positive" : "is unusually negative"}`;

/** How far the net bet moved in four weeks, in points. This is where fast money is going. */
export function betMove(b: BetState): number {
  const then = Date.parse(b.now.date) - 28 * 864e5;
  const old = b.market.weeks.slice(0, b.at + 1).findLast((w) => Date.parse(w.date) <= then);
  return old ? b.now.net - old.net : 0;
}
