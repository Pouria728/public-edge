/** Follows one event through the other sources. Every answer is read from data; none is a forecast. */
import type { BetState, DailyShips, PassageState, Signal } from "./model";
import { km } from "./geo";
import { count, fewer as share, percent } from "./format";
import { weekly } from "./unusual";
import { betMove, lastingFor, olderGap, plainSide, points, side } from "./words";

type Link = { id: string; label: string };
export type Step = { ask: string; answer: string; sign: boolean; go?: Link; more?: Link[] };
export type Chain = { steps: Step[]; read: string };

/** Other sea routes for the same voyage. An empty list means there is none that we count. */
const DETOUR: Record<string, string[]> = {
  "Suez Canal": ["Cape of Good Hope"], "Bab el-Mandeb Strait": ["Cape of Good Hope"], "Cape of Good Hope": ["Suez Canal"],
  "Panama Canal": ["Magellan Strait", "Cape of Good Hope"], "Magellan Strait": ["Panama Canal"],
  "Malacca Strait": ["Sunda Strait", "Lombok Strait"], "Sunda Strait": ["Malacca Strait", "Lombok Strait"],
  "Lombok Strait": ["Malacca Strait", "Sunda Strait", "Ombai Strait"], "Ombai Strait": ["Lombok Strait", "Makassar Strait"],
  "Taiwan Strait": ["Luzon Strait"], "Luzon Strait": ["Taiwan Strait"], "Korea Strait": ["Tsugaru Strait"], "Tsugaru Strait": ["Korea Strait"],
  "Mona Passage": ["Windward Passage", "Yucatan Channel"], "Windward Passage": ["Mona Passage", "Yucatan Channel"], "Yucatan Channel": ["Windward Passage"],
  "Strait of Hormuz": [], "Bosporus Strait": [], "Gibraltar Strait": [],
};
const FAMILY: Record<string, string[]> = {
  energy: ["067651", "023651"], metals: ["088691", "084691", "085692"], grains: ["001602", "002602", "005602"],
  shares: ["13874A", "209742", "1170E1", "133741"], currencies: ["099741", "097741"],
};
/** PortWatch goods groups -> futures markets, and what the group means. */
const GOODS: Record<string, { family: string[]; plain: string }> = {
  "Mineral Products": { family: FAMILY.energy, plain: "oil, gas and ores" },
  "Vegetable Products": { family: FAMILY.grains, plain: "grain and other crops" },
  Metals: { family: ["085692"], plain: "metals" },
  "Chemical & Allied Industries": { family: [], plain: "chemicals and fertiliser" },
  "Wood & Wood Products": { family: [], plain: "wood" },
  "Prepared Foodstuffs & Beverages": { family: [], plain: "food and drink" },
};
const list = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** Usual and current ships a day by type, over the same year the passage is judged on. */
export function byType(days: DailyShips[]) {
  const total = weekly(days), tanker = weekly(days, "tanker"), container = weekly(days, "container");
  const other = total.map((t, i) => t - tanker[i] - container[i]);
  return ([["tankers", tanker], ["container ships", container], ["other ships", other]] as const).map(([name, w]) => {
    const past = w.slice(6, -7).sort((a, b) => a - b);
    return { name, now: w.at(-1) ?? 0, usual: past[Math.floor(past.length / 2)] ?? 0 };
  });
}

export function passageChain(p: PassageState, days: DailyShips[], states: PassageState[], bets: BetState[], signals: Signal[], natureKnown = true): Chain {
  const fewer = p.change < 0;
  const steps: Step[] = [];

  const old = p.lasting && { tankers: p.lasting.tanker, "container ships": p.lasting.container, "other ships": p.usual - p.lasting.tanker - p.lasting.container };
  const types = byType(days).map((t) => (old ? { ...t, usual: old[t.name] } : t)).map((t) => ({ ...t, diff: t.now - t.usual })).sort((a, b) => (fewer ? a.diff - b.diff : b.diff - a.diff));
  const lead = types[0];
  steps.push({ ask: fewer ? "Which ships are missing?" : "Which ships are coming?", sign: false,
    answer: `Mostly ${lead.name}: ${count(lead.now)} a day, ${p.lasting ? "earlier" : "usually"} ${count(lead.usual)}.${p.change <= -0.5 ? " Ships that switch off their position signal are not counted, as often happens near a conflict, so the true number can be higher." : ""}` });

  const names = DETOUR[p.passage.name];
  // A lasting change has to be compared with the same older years on every route.
  const routes = states.filter((s) => names?.includes(s.passage.name)).map((s) => (p.lasting && s.before ? { ...s, change: s.now / s.before - 1 } : s));
  const detour = routes.filter((s) => (fewer ? s.change >= 0.08 : s.change <= -0.08));
  if (names) steps.push({ ask: "Are they going another way?", sign: detour.length > 0,
    answer: !names.length ? "There is no other sea route that we count."
      : `${detour.length ? "Perhaps. " : "No sign of it. "}${list(routes.map((r) => `${r.passage.name} has ${Math.round(r.change * 100) === 0 ? "as many ships as" : `${share(r.change)} ships than`} ${p.lasting ? "before" : "usual"}`))}.`,
    go: routes[0] && { id: `passage:${(detour[0] ?? routes[0]).passage.id}`, label: (detour[0] ?? routes[0]).passage.name } });

  const goods = p.passage.industries.flatMap((g) => (GOODS[g] ? [GOODS[g]] : []));
  if (goods.length) steps.push({ ask: "What usually passes here?", sign: false, answer: `Mostly ${list(goods.map((g) => g.plain))}.` });

  // In the order of what passes most, so Hormuz starts with oil and not with whatever moved most.
  const linked = [...new Set(goods.flatMap((g) => g.family))].flatMap((c) => bets.filter((b) => b.market.code === c));
  const moving = linked.filter((b) => Math.abs(betMove(b)) >= 3 || b.level);
  const shown = [...new Set([...linked.slice(0, 1), ...moving])].slice(0, 3);
  if (linked.length) steps.push({ ask: "Is fast money moving in those goods?", sign: moving.length > 0,
    answer: `${moving.length ? "Yes, though it can have any reason" : "No"}. ${shown.map((b) => `${b.market.name}: ${plainSide(b.now.net)}, usually ${plainSide(b.usual)}, ${Math.abs(betMove(b)) < 1 ? "unchanged" : `${points(betMove(b))} towards a ${betMove(b) > 0 ? "rise" : "fall"}`} in four weeks`).join(". ")}.`,
    more: shown.map((b) => ({ id: `bet:${b.market.code}`, label: b.market.name })) });

  const near = signals.filter((s) => s.layer === "earth" && s.level && s.lat != null && km(p.passage, s) < 1000).sort((a, b) => km(p.passage, a) - km(p.passage, b))[0];
  steps.push({ ask: "Is nature in the way?", sign: !!near, answer: near ? `${near.title}, ${Math.round(km(p.passage, near))} km away.` : !natureKnown ? "We could not check: the earthquake or storm source did not answer." : "No strong storm or earthquake within 1,000 km.", go: near && { id: near.id, label: "Open" } });

  const gap = olderGap(p);
  const read = !p.level ? (gap ? `Normal for the past year, but that year itself is different: ${gap}. The change is older than a year.` : "Traffic is normal, so there is nothing to follow.")
    : p.lasting ? `This is no passing dip. ${fewer ? (detour.length ? `It has been like this ${lastingFor(p.lasting.since)}, and ships seem to have taken another way, which costs time and fuel.` : `It has been like this ${lastingFor(p.lasting.since)}, and we see no other way being used, so what passed here has to come from elsewhere.`) : detour.length ? `Ships that avoid another passage have been coming this way ${lastingFor(p.lasting.since)}.` : "The higher traffic has become the new normal."}`
    : near ? "Nature nearby may explain it, so it could pass quickly."
    : detour.length ? "It looks more like a change of route than lost trade."
    : moving.length ? "Traffic and money both moved, but that alone does not link them. Look for the cause first."
    : "So far this is one sign alone. Wait for a second one.";
  return { steps, read };
}

export function betChain(b: BetState, bets: BetState[], states: PassageState[]): Chain {
  const move = betMove(b);
  const steps: Step[] = [{ ask: "Is the bet still growing?", sign: Math.abs(move) >= 3 && Math.sign(move) === Math.sign(b.now.net - b.usual),
    answer: Math.abs(move) < 1 ? "No, it hardly changed in four weeks." : `It moved ${points(move)} towards a ${move > 0 ? "rise" : "fall"} in four weeks.` }];
  const family = Object.values(FAMILY).find((f) => f.includes(b.market.code)) ?? [];
  const others = bets.filter((o) => family.includes(o.market.code) && o !== b);
  const agree = others.filter((o) => o.level && Math.sign(o.now.net - o.usual) === Math.sign(b.now.net - b.usual));
  if (others.length) steps.push({ ask: "Do related markets agree?", sign: agree.length > 0,
    answer: `${agree.length ? "Yes. " : "Not clearly. "}${others.map((o) => `${o.market.name} is ${side(o.now.net)}, usually ${side(o.usual)}`).join(". ")}.`, go: { id: `bet:${(agree[0] ?? others[0]).market.code}`, label: (agree[0] ?? others[0]).market.name } });
  const carries = states.filter((s) => s.passage.industries.some((g) => GOODS[g]?.family.includes(b.market.code)));
  const odd = carries.filter((s) => s.level).sort((x, y) => y.usual - x.usual);
  if (carries.length) steps.push({ ask: "Is its transport disturbed?", sign: odd.length > 0,
    answer: odd.length ? `Traffic is unusual at ${list(odd.slice(0, 3).map((s) => `${s.passage.name} (${share(s.change)} ships)`))}, where such goods pass.` : `No. All ${carries.length} passages that carry it look normal.`,
    go: odd[0] && { id: `passage:${odd[0].passage.id}`, label: odd[0].passage.name } });
  const n = steps.filter((s) => s.sign).length;
  return { steps, read: !b.level ? "The bet is within its normal range." : n >= 2 ? "Several sources moved together. That deserves a closer look at the cause." : n ? "One other source moved too. Not yet a pattern." : "The bet stands alone. Nothing else here supports it yet." };
}

export const passageShare = (p: PassageState) => `${percent(Math.abs(p.change))} ${p.change < 0 ? "fewer" : "more"} ships`;
