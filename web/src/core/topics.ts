import { heatOf, type Heat } from "./heat";
/** What a reader cares about, and the few things on the first page. The choice stays in this browser. */
import { create } from "zustand";
import type { Feed } from "../types";
import { count, grew, money, percent, shortName } from "./format";
import type { LayerId, Signal, TradeShift, World } from "./model";
import { has } from "./off";
import type { Place } from "./store";
import { lastingFor } from "./words";

export const TOPICS = {
  ships: "Ships and straits", energy: "Oil and gas", metals: "Gold and metals", food: "Grain and food", shares: "Share markets", currencies: "Currencies and interest",
  bosses: "Company bosses", investors: "Big investors", economy: "US economy", trade: "Trade between countries", nature: "Earthquakes and storms",
} as const;
export type Topic = keyof typeof TOPICS;

const MARKET: Record<string, Topic> = {
  "067651": "energy", "023651": "energy", "088691": "metals", "084691": "metals", "085692": "metals", "001602": "food", "002602": "food", "005602": "food",
  "13874A": "shares", "209742": "shares", "1170E1": "shares", "043602": "currencies", "099741": "currencies", "097741": "currencies", "133741": "currencies",
};
/** The largest goods group decides, because nearly every strait carries a little of everything. */
const CARGO: Record<string, Topic> = { "Mineral Products": "energy", "Vegetable Products": "food", Metals: "metals" };

export function topicsOf(s: Signal): Topic[] {
  if (s.layer === "insider") return ["bosses"];
  if (s.layer === "earth") return ["nature"];
  if (s.layer === "money") return MARKET[s.data.market.code] ? [MARKET[s.data.market.code]] : [];
  if (s.layer === "shipping") return ["ships", ...(CARGO[s.data.passage.industries[0]] ? [CARGO[s.data.passage.industries[0]]] : [])];
  return [];
}
/** The topics to choose from. */
export const CHOICES = (Object.entries(TOPICS) as [Topic, string][]).filter(([t]) => (t !== "ships" && t !== "trade") || has(t));
export const matches = (s: Signal, chosen: Topic[]) => !chosen.length || topicsOf(s).some((t) => chosen.includes(t));

export type Event = { key: string; id: string | null; to?: Place; topics: Topic[]; layer: LayerId; level: Heat; title: string; text: string };

function fromSignal(s: Signal): Event {
  const base = { key: s.id, id: s.id, topics: topicsOf(s), layer: s.layer, level: heatOf(s), title: s.title, text: s.detail };
  if (s.layer === "shipping") {
    const p = s.data;
    return { ...base, title: `${s.metric} ships at ${p.passage.name}`, text: `${count(p.now)} a day instead of ${count(p.usual)}${p.lasting ? ` ${lastingFor(p.lasting.since)}` : ""}.` };
  }
  return s.layer === "money" ? { ...base, text: `Now ${s.metric}, ${s.detail}.` } : base;
}
const ORDER: LayerId[] = ["shipping", "money", "insider", "earth"];
/** Ships missing or added a day: a busy strait matters more than a large percentage. */
const size = (s: Signal) => (s.layer === "shipping" ? s.data.usual * Math.abs(s.data.change) : s.layer === "insider" ? s.data.total : Date.parse(s.time));

/** Facts without a place in the list of events. They have no history here, so only today has them. */
function facts(feed: Feed | undefined, shifts: TradeShift[], world: World | undefined): Event[] {
  const out: Event[] = [];
  const fund = feed?.investors[0], move = fund?.moves[0];
  if (fund && move)
    out.push({ key: "investors", id: `fund:${fund.id}`, topics: ["investors"], layer: "money", level: 0, title: `${fund.name} ${move.value > 0 ? "bought" : "sold"} ${money(Math.abs(move.value))} of ${move.name}`,
      text: `Its largest change last quarter${move.change != null ? `: ${grew(move.change, "shares")}` : ""}.` });
  const y = feed?.yields ?? [];
  if (y.length > 22) {
    const by = y.at(-1)![3] - y.at(-22)![3];
    out.push({ key: "rates", id: null, to: { room: "money", money: "rates" }, topics: ["currencies", "economy"], layer: "money", level: 0, title: `US 10-year interest is ${y.at(-1)![3].toFixed(2)}%`,
      text: Math.abs(by) < 0.05 ? "About the same as a month ago." : `${Math.abs(by).toFixed(2)} points ${by > 0 ? "higher" : "lower"} than a month ago.` });
  }
  const g = (feed?.economy ?? []).filter((x) => x.group !== "spain").sort((a, b) => b.level - a.level || +(b.id === "RSAFS") - +(a.id === "RSAFS"))[0];
  if (g) out.push({ key: "economy", id: null, to: { room: "money", money: g.group === "money" ? "cash" : "goods" }, topics: ["economy"], layer: "money", level: g.level, title: `${g.name}: ${g.change >= 0 ? "up" : "down"} ${percent(Math.abs(g.change))} in a year`, text: "US figures, compared with the same month last year." });
  const t = shifts.filter((s) => s.level).sort((a, b) => Math.abs(b.now - b.before) - Math.abs(a.now - a.before))[0];
  const name = (c: string) => shortName(world?.countries[c]?.name ?? c);
  if (t) out.push({ key: "trade", id: `country:${t.from}`, topics: ["trade"], layer: "trade", level: t.level, title: `Goods from ${name(t.from)} to ${name(t.to)}: ${t.change >= 0 ? "up" : "down"} ${percent(Math.abs(t.change))}`, text: `${money(t.now)} in ${t.year}, the latest full year.` });
  return out;
}

/** The three things that matter most: first one of each kind, or of each chosen topic, then the next largest. */
export function topThree(signals: Signal[], chosen: Topic[], feed?: Feed, shifts: TradeShift[] = [], world?: World): { top: Event[]; quiet: Topic[] } {
  const odd = signals.filter((s) => s.level && ORDER.includes(s.layer) && matches(s, chosen))
    .sort((a, b) => b.level - a.level || ORDER.indexOf(a.layer) - ORDER.indexOf(b.layer) || size(b) - size(a)).map(fromSignal);
  const more = facts(feed, shifts, world).filter((e) => (chosen.length ? e.topics.some((t) => chosen.includes(t)) : e.key === "investors"));
  const all = [...odd, ...more], top: Event[] = [], had = new Set<string>();
  for (const e of all) {
    const kinds = chosen.length ? e.topics.filter((t) => chosen.includes(t)) : [e.layer + (e.key === "investors" ? "+" : "")];
    if (top.length < 3 && kinds.some((k) => !had.has(k))) { top.push(e); kinds.forEach((k) => had.add(k)); }
  }
  for (const e of all) if (top.length < 3 && !top.includes(e)) top.push(e);
  return { top: all.filter((e) => top.includes(e)), quiet: chosen.filter((t) => !all.some((e) => e.topics.includes(t))) };
}

const KEY = "public-edge:topics";
const saved = (): Topic[] => { try { const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(list) ? list.filter((t): t is Topic => typeof t === "string" && CHOICES.some(([x]) => x === t)) : []; } catch { return []; } };
export const useTopics = create<{ chosen: Topic[]; choose: (t: Topic[]) => void }>((set) => ({
  chosen: saved(),
  choose: (chosen) => { try { localStorage.setItem(KEY, JSON.stringify(chosen)); } catch { /* private window: lasts until it closes */ } set({ chosen }); },
}));
