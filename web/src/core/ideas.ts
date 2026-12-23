/** Places where several signs meet. Starting points for research, never a recommendation. */
import type { Alert, Investor } from "../types";
import type { BetState, PassageState } from "./model";
import { count, percent } from "./format";
import { betMove, betTitle, plainSide } from "./words";

export type Idea = { id: string; title: string; date: string; why: string[]; score: number };

/** "ALPHABET INC-CL A" and "Alphabet" are the same company in different records. */
export const sameName = (s: string) =>
  s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9 ]/g, " ")
    .replace(/\b(the|inc|incorporated|corp|corporation|co|company|companies|ltd|limited|plc|llc|lp|holdings?|hldgs?|group|grp|class|cl|com|new|del|sa|nv|ag|[a-c])\b/g, " ").replace(/\s+/g, " ").trim();

export function companyIdeas(alerts: Alert[], investors: Investor[]): Idea[] {
  const byTicker = new Map<string, Alert[]>();
  for (const a of alerts) byTicker.set(a.ticker, [...(byTicker.get(a.ticker) ?? []), a]);
  return [...byTicker.values()]
    .map((list): Idea => {
      const newest = list.reduce((a, b) => (b.date > a.date ? b : a));
      const name = sameName(newest.company);
      const big = name ? investors.flatMap((f) => f.moves.filter((m) => (m.kind === "new" || m.kind === "more") && sameName(m.name) === name).map((m) => `${f.name} ${m.kind === "new" ? "bought it for the first time" : "bought more"} in its last reported quarter`)) : [];
      const rules = new Set(list.flatMap((a) => a.rules));
      return {
        id: `insider:${newest.id}`, title: `${newest.company} (${newest.ticker})`, date: newest.date,
        why: [newest.headline, ...newest.reasons, ...big, ...(list.length > 1 ? [`Unusual buying ${list.length} times in six months`] : [])],
        score: rules.size + 2 * big.length + (list.length - 1),
      };
    })
    .filter((i) => i.score >= 2)
    .sort((a, b) => b.score - a.score || b.id.slice(-8).localeCompare(a.id.slice(-8)))
    .slice(0, 8);
}

export const betIdeas = (bets: BetState[]): Idea[] =>
  bets.filter((b) => b.level).sort((a, b) => b.level - a.level).map((b) => {
    const move = betMove(b);
    return {
      id: `bet:${b.market.code}`, title: betTitle(b), date: b.now.date, score: b.level,
      why: [`Their bets are ${plainSide(b.now.net)}, usually ${plainSide(b.usual)}`, ...(Math.abs(move) >= 1 ? [`In four weeks they moved ${Math.abs(move).toFixed(0)} points towards a ${move > 0 ? "rise" : "fall"}`] : [])],
    };
  });

export const supplyIdeas = (states: PassageState[]): Idea[] =>
  states.filter((s) => s.level).sort((a, b) => b.level - a.level || b.usual - a.usual).map((s) => ({
    id: `passage:${s.passage.id}`, title: `${s.passage.name}: ${percent(Math.abs(s.change))} ${s.change < 0 ? "fewer" : "more"} ships`, date: s.through, score: s.level,
    why: [`${count(s.now)} ships a day, ${s.lasting ? `in ${s.lasting.from} to ${s.lasting.to} it was` : "usually"} ${count(s.usual)}`, ...(s.passage.industries.length ? [`Usually carries ${s.passage.industries.join(", ").toLowerCase()}`] : [])],
  }));
