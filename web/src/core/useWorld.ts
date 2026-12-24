/** Joins all sources into one picture of the world on the chosen date. */
import { createContext, useContext, useDeferredValue, useEffect, useMemo, useState } from "react";
import type { CountryShape } from "./geo";
import { anchor, loadCountries } from "./geo";
import type { BetState, PassageState, Signal } from "./model";
import { useSources } from "./sources";
import { betState, passageLevel, passageState, spellStart, tradeShifts, weekly, withLasting } from "./unusual";
import { addDays, count, fewer, iso, money, percent, shortName } from "./format";
import { misplaced } from "./geo";
import { useStore } from "./store";
import { betTitle, lastingFor, olderGap, side } from "./words";
import { KEY, read, remember, seenBefore } from "./saved";

/** A thing is new when this browser never showed it at this level, not merely when it is recent. */
const seenKey = (s: Signal) => `${s.id}:${s.level}${s.layer === "insider" ? `:${s.data.last}` : ""}`;
export const isNew = (s: Signal) => !!seenBefore && s.level > 0 && !seenBefore.has(seenKey(s));

/** Reported today, or began within the chosen days. The rest was already unusual before. */
export const isFresh = (s: Signal, window: number) => !s.since || s.since > addDays(s.time.slice(0, 10), -window);

function passageSignal(p: PassageState, since?: string): Signal {
  const less = p.change < 0, gap = olderGap(p);
  return {
    id: `passage:${p.passage.id}`, layer: "shipping", data: p, level: p.level, time: p.through, since,
    lat: p.passage.lat, lon: p.passage.lon, metric: fewer(p.change),
    title: p.level ? `${percent(Math.abs(p.change))} ${less ? "fewer" : "more"} ships than ${p.lasting ? "normal" : "usual"}${p.lasting ? ` ${lastingFor(p.lasting.since)}` : ""}, ${p.passage.name}` : `${p.passage.name}, normal traffic`,
    detail: `${count(p.now)} ships a day in the last week, ${p.lasting ? `in ${p.lasting.from} to ${p.lasting.to} it was` : "usually"} ${count(p.usual)}${p.record && p.level ? `. The ${p.record === "lowest" ? "quietest" : "busiest"} week in a year` : ""}${gap ? `. Like the rest of the past year, that is ${gap}` : ""}`,
  };
}

function betSignal(b: BetState): Signal {
  const { net } = b.now;
  const { weeks } = b.market;
  const since = b.level ? weeks[spellStart(b.at, (i) => betState(b.market, weeks[i].date)?.level ?? 0, 2, 52)].date : undefined;
  return {
    id: `bet:${b.market.code}`, layer: "money", data: b, level: b.level, time: b.now.date, since, lat: null, lon: null, metric: side(net),
    title: b.level ? betTitle(b) : `Funds' bet on ${b.market.name} is normal`, detail: `usually ${side(b.usual)}`,
  };
}

export function useWorldPicture() {
  const { back, window, span, globe, selected } = useStore();
  // An answer from a source may take a while to work through, so touches and typing go first.
  const q = useDeferredValue(useSources(span, selected));
  /** The long timeline was asked for and some of it is still on its way. */
  const widening = Object.values(q).some((x) => x.isPlaceholderData);
  const today = iso(Date.now());
  const asOf = addDays(today, -back);

  const [shapes, setShapes] = useState<CountryShape[]>([]);
  const world = q.world.data;
  // Country outlines weigh more than the rest of the first screen, so they wait until something uses them.
  const [follows] = useState(() => { try { return read(localStorage.getItem(KEY)).some((w) => w.id.startsWith("country:")); } catch { return false; } });
  const outlines = globe || !!selected || follows;
  useEffect(() => {
    if (world && outlines && !shapes.length) void loadCountries(new Map(Object.entries(world.countries).map(([k, c]) => [c.num, k]))).then((c) => setShapes(c.features));
  }, [world, outlines]); // eslint-disable-line react-hooks/exhaustive-deps
  const anchors = useMemo(() => new Map(shapes.map((s) => [s.properties.iso3, anchor(s)])), [shapes]);

  const passages = useMemo(() => (q.passages.data ?? []).map((p) => ({ ...p, weeks: weekly(p.days) })), [q.passages.data]);
  const shifts = useMemo(() => (world ? tradeShifts(world) : []), [world]);

  const insider = useMemo(
    () =>
      (q.insider.data?.alerts ?? []).map((a): Signal => ({
        id: `insider:${a.id}`, layer: "insider", data: a, level: a.rare ? 2 : 1, time: a.date,
        lat: a.place?.lat ?? null, lon: a.place?.lon ?? null, title: a.headline,
        detail: a.reasons[0] ?? "", metric: money(a.total),
      })),
    [q.insider.data],
  );
  const quakes = q.quakes.data;
  const nature = q.nature.data;
  const names = useMemo(() => Object.values(world?.countries ?? {}).map((c) => shortName(c.name)).filter((n) => n.length > 3), [world]);
  const news = useMemo(() => q.news.data?.map((s) => (misplaced(s.title, s.detail, names) ? { ...s, lat: null, lon: null, detail: "place unclear" } : s)), [q.news.data, names]);

  const states = useMemo(
    () =>
      passages.flatMap((p) => {
        const end = p.days.findLastIndex((d) => d.date <= asOf);
        const s = passageState(p.passage, p.days, p.weeks, end);
        return s ? withLasting(s, p.years, p.days, p.weeks) : [];
      }),
    [passages, asOf],
  );

  const bets = useMemo(() => (q.bets.data ?? []).flatMap((m) => betState(m, asOf) ?? []), [q.bets.data, asOf]);

  const shipping = useMemo(() => states.map((s) => {
    const p = s.level ? passages.find((x) => x.passage.id === s.passage.id) : undefined;
    if (!p) return passageSignal(s);
    // Unusual for so long that the start lies before our days: older than any window.
    if (s.lasting) return passageSignal(s, s.lasting.since ?? p.days[0].date);
    const at = p.days.findIndex((d) => d.date === s.through);
    return passageSignal(s, p.days[spellStart(at, (i) => passageLevel(p.passage, p.days, p.weeks, i), 7, 120)].date);
  }), [states, passages]);

  const all = useMemo(
    () => [...insider, ...bets.map(betSignal), ...shipping, ...(quakes ?? []), ...(nature ?? []), ...(back ? [] : (news ?? []))],
    [insider, bets, shipping, quakes, nature, news, back],
  );
  // Only once every source has answered: half a list would make the other half look new next time.
  const settled = Object.values(q).every((x) => !x.isPending);
  useEffect(() => { if (!back && settled) remember(all.filter((s) => s.level).map(seenKey)); }, [all, back, settled]);

  /** Newest day each layer has, so a source that lags is shown up to its own last day and labelled. */
  const insiderThrough = q.insider.data?.data_through ?? asOf;
  const signals = useMemo(() => {
    const end: Record<string, string> = { insider: insiderThrough < asOf ? insiderThrough : asOf };
    return all
      .filter((s) => {
        if (s.layer === "shipping" || s.layer === "money") return true;
        const last = end[s.layer] ?? asOf;
        const d = s.time.slice(0, 10);
        return d <= last && d > addDays(last, -window);
      })
      .sort((a, b) => b.time.localeCompare(a.time));
  }, [all, asOf, window, insiderThrough]);

  /** Days on which a passage became unusual. Costly, so it does not wait for or repeat with the other sources. */
  const turns = useMemo(() => passages.flatMap((p) => {
    const out: [string, number][] = [];
    let before = 0;
    for (let i = Math.max(0, p.days.length - span - 1); i < p.days.length; i++) {
      const now = passageLevel(p.passage, p.days, p.weeks, i);
      // Count the day it became unusual, not every day it stayed so.
      if (now && !before) out.push([p.days[i].date, now]);
      before = now;
    }
    return out;
  }), [passages, span]);
  /** How many unusual things began on each day of the timeline. */
  const timeline = useMemo(() => {
    const n = new Map<string, [number, number]>();
    const add = (d: string, level: number) => {
      if (!level) return;
      const x = n.get(d) ?? [0, 0];
      x[level - 1]++;
      n.set(d, x);
    };
    for (const s of [...insider, ...(quakes ?? []), ...(nature ?? [])]) add(s.time.slice(0, 10), s.level);
    for (const [d, level] of turns) add(d, level);
    return Array.from({ length: span + 1 }, (_, i) => {
      const date = addDays(today, i - span);
      return { date, n: n.get(date) ?? [0, 0] };
    });
  }, [insider, quakes, nature, turns, today, span]);

  return useMemo(() => ({ q, asOf, all, signals, bets, passages, states, shifts, shapes, anchors, timeline, widening, insiderThrough }),
    [q, asOf, all, signals, bets, passages, states, shifts, shapes, anchors, timeline, widening, insiderThrough]);
}
export type Picture = ReturnType<typeof useWorldPicture>;
export const PictureContext = createContext<Picture | null>(null);
export const usePicture = () => useContext(PictureContext)!;
