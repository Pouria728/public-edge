/** The day in a few sentences, assembled from every source that answered. */
import type { Feed } from "../types";
import type { BetState, PassageState, Signal } from "./model";
import { count, grew, money, monthName, percent, shortDay } from "./format";
import { betTitle, lastingFor, plainSide } from "./words";
import { passageShare } from "./chain";

export type Line = { id: string | null; topic: string; text: string };

export function brief(feed: Feed | undefined, states: PassageState[], bets: BetState[], signals: Signal[]): Line[] {
  const out: Line[] = [];
  const add = (topic: string, text: string, id: string | null = null) => out.push({ topic, text, id });

  // The busiest unusual passage matters more than the largest percentage.
  const odd = states.filter((s) => s.level).sort((a, b) => b.usual * Math.abs(b.change) - a.usual * Math.abs(a.change));
  if (odd[0]) add("Ships", `${passageShare(odd[0])} seen than ${odd[0].lasting ? "normal" : "usual"} at ${odd[0].passage.name}${odd[0].lasting ? ` ${lastingFor(odd[0].lasting.since)}` : ""}, ${count(odd[0].now)} a day instead of ${count(odd[0].usual)}.${odd.length > 1 ? ` ${odd.length - 1} other ${odd.length === 2 ? "passage is" : "passages are"} unusual too.` : ""}`, `passage:${odd[0].passage.id}`);
  else if (states.length) add("Ships", `All ${states.length} sea passages look normal.`);

  const bet = bets.filter((b) => b.level).sort((a, b) => b.level - a.level)[0];
  if (bet) add("Money", `${betTitle(bet)}: ${plainSide(bet.now.net)}, usually ${plainSide(bet.usual)}.`, `bet:${bet.market.code}`);
  else if (bets.length) add("Money", "Funds hold no extreme bets.");

  const y = feed?.yields ?? [];
  if (y.length > 22) {
    const move = y.at(-1)![3] - y.at(-22)![3];
    add("Rates", `US 10-year interest is ${y.at(-1)![3].toFixed(2)}%, ${Math.abs(move) < 0.05 ? "about the same as" : `${Math.abs(move).toFixed(2)} points ${move > 0 ? "higher" : "lower"} than`} a month ago.`);
  }
  const g = Object.fromEntries((feed?.economy ?? []).map((x) => [x.id, x]));
  if (g.RSAFS && g.ISRATIO) add("Demand", `US shop sales in ${monthName(g.RSAFS.month)} were ${percent(Math.abs(g.RSAFS.change))} ${g.RSAFS.change >= 0 ? "higher" : "lower"} than a year before, in dollars and before inflation. Goods in stock against sales ${g.ISRATIO.change < 0 ? "fell" : "rose"} ${percent(Math.abs(g.ISRATIO.change))} (${monthName(g.ISRATIO.month)}).`);

  const boss = feed?.alerts.filter((a) => a.rare)[0];
  if (boss) add("Bosses", `${boss.headline.replace(/\.$/, "")} (${shortDay(boss.date)}).`, `insider:${boss.id}`);
  const fund = feed?.investors?.[0];
  if (fund?.moves[0]) add("Investors", `${fund.name}'s largest change last quarter: ${fund.moves[0].value > 0 ? "bought" : "sold"} ${money(Math.abs(fund.moves[0].value))} of ${fund.moves[0].name}${fund.moves[0].change != null ? ` (${grew(fund.moves[0].change, "shares")})` : ""}.`, `fund:${fund.id}`);

  const quake = signals.filter((s) => s.layer === "earth" && s.level).sort((a, b) => b.level - a.level || b.time.localeCompare(a.time))[0];
  if (quake) add("Nature", `${quake.title}, ${quake.detail.toLowerCase()} (${shortDay(quake.time)}).`, quake.id);
  return out;
}
