/** What outside the company moves its business, and how that looks today. */
import type { Feed, Gauge } from "../types";
import type { BetState, Level, PassageState } from "./model";
import { count, fewer, signed } from "./format";
import { side } from "./words";

type Rule = { industry: string; bets?: string[]; passages?: string[]; gauges?: string[]; rates?: boolean; why: string };
const RULES: Record<string, Rule> = {
  oil: { industry: "oil", bets: ["067651"], passages: ["Strait of Hormuz"], why: "It sells oil or works for those who do, so the oil price sets the mood." },
  gas: { industry: "natural gas", bets: ["023651"], why: "It moves or sells natural gas." },
  gold: { industry: "gold mining", bets: ["088691", "084691"], why: "Its income follows the gold price while its costs do not." },
  metals: { industry: "metals", bets: ["085692"], gauges: ["INDPRO"], why: "It sells metals, which factories buy." },
  food: { industry: "food and farming", bets: ["001602", "002602", "005602"], why: "Crops are its raw material or its product." },
  fertiliser: { industry: "farm chemicals", bets: ["023651", "002602"], why: "Gas is its main raw material, and farmers buy more when corn is dear." },
  ships: { industry: "shipping", passages: ["Suez Canal", "Panama Canal"], bets: ["067651"], why: "Longer routes keep more ships busy, and fuel is a large cost." },
  airlines: { industry: "airlines", bets: ["067651"], gauges: ["RSAFS"], why: "Fuel is one of its largest costs." },
  chips: { industry: "computer chips", passages: ["Taiwan Strait"], gauges: ["DGORDER"], why: "Much of the world's chip making is in Taiwan." },
  cars: { industry: "cars", gauges: ["TOTALSA"], bets: ["085692"], rates: true, why: "Most cars are bought on credit." },
  builders: { industry: "home building", gauges: ["HOUST"], rates: true, why: "Mortgages follow long interest rates." },
  shops: { industry: "retail", gauges: ["RSAFS", "ICSA"], why: "It lives from what households spend." },
  banks: { industry: "banking", gauges: ["BUSLOANS", "DPSACBW027SBOG"], rates: true, why: "It earns the gap between what it pays savers and charges borrowers." },
};

/** The other way round: which industries feel it when a passage changes. */
export const exposed = (passage: string) => Object.entries(RULES).flatMap(([group, r]) => (r.passages?.includes(passage) ? [{ group, industry: r.industry, why: r.why }] : []));
export const INDUSTRY = Object.fromEntries(Object.entries(RULES).map(([k, r]) => [k, r.industry]));

export type Driver = { id: string | null; name: string; text: string; value: string; level: Level };
export function drivers(group: string | undefined, bets: BetState[], states: PassageState[], economy: Gauge[], yields: Feed["yields"]) {
  const rule = group ? RULES[group] : undefined;
  if (!rule) return null;
  const list: Driver[] = [
    ...(rule.bets ?? []).flatMap((c) => bets.filter((b) => b.market.code === c)).map((b) => ({ id: `bet:${b.market.code}`, name: `Funds' bet on ${b.market.name}`, text: `Usually ${side(b.usual)}`, value: side(b.now.net), level: b.level })),
    ...(rule.passages ?? []).flatMap((n) => states.filter((s) => s.passage.name === n)).map((s) => ({ id: `passage:${s.passage.id}`, name: s.passage.name, text: `${count(s.now)} ships a day, ${s.lasting ? `in ${s.lasting.from} to ${s.lasting.to} it was` : "usually"} ${count(s.usual)}`, value: fewer(s.change), level: s.level })),
    ...(rule.gauges ?? []).flatMap((id) => economy.filter((g) => g.id === id)).map((g) => ({ id: null, name: g.name, text: `Against a year ago. Typical is ${signed(g.usual)}`, value: signed(g.change), level: g.level })),
  ];
  const now = yields.at(-1), month = yields.at(-22);
  if (rule.rates && now && month) {
    const move = now[3] - month[3];
    list.push({ id: null, name: "US 10-year interest", text: `${Math.abs(move).toFixed(2)} points ${move < 0 ? "lower" : "higher"} than a month ago`, value: `${now[3].toFixed(2)}%`, level: 0 });
  }
  return list.length ? { ...rule, list } : null;
}
