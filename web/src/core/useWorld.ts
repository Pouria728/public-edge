/** Joins all sources into one picture of the world on the chosen date. */
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { CountryShape } from "./geo";
import { anchor, loadCountries } from "./geo";
import type { BetState, PassageState, Signal } from "./model";
import { HISTORY, useSources } from "./sources";
import { betState, passageState, tradeShifts, weekly, withLasting } from "./unusual";
import { addDays, count, iso, money, percent } from "./format";
import { useStore } from "./store";
import { betTitle, lastingFor, side } from "./words";

const SEEN = "public-edge:last-visit";
const lastVisit = (() => {
  try {
    const t = localStorage.getItem(SEEN);
    localStorage.setItem(SEEN, new Date().toISOString());
    return t;
  } catch {
    return null;
  }
})();
export const isNew = (s: Signal) => !!lastVisit && s.time.length > 10 && s.time > lastVisit;

function passageSignal(p: PassageState): Signal {
  const less = p.change < 0;
  return {
    id: `passage:${p.passage.id}`, layer: "shipping", data: p, level: p.level, time: p.through,
    lat: p.passage.lat, lon: p.passage.lon, metric: `${less ? "\u2212" : "+"}${percent(Math.abs(p.change))}`,
    title: p.level ? `${percent(Math.abs(p.change))} ${less ? "fewer" : "more"} ships than ${p.lasting ? "normal" : "usual"}${p.lasting ? ` ${lastingFor(p.lasting.since)}` : ""}, ${p.passage.name}` : `${p.passage.name}, normal traffic`,
    detail: `${count(p.now)} ships a day in the last week, ${p.lasting ? `in ${p.lasting.from} to ${p.lasting.to} it was` : "usually"} ${count(p.usual)}${p.record && p.level ? `. The ${p.record === "lowest" ? "quietest" : "busiest"} week in a year` : ""}`,
  };
}

function betSignal(b: BetState): Signal {
  const { net } = b.now;
  return {
    id: `bet:${b.market.code}`, layer: "money", data: b, level: b.level, time: b.now.date, lat: null, lon: null, metric: side(net),
    title: b.level ? betTitle(b) : `Funds' bet on ${b.market.name} is normal`, detail: `usually ${side(b.usual)}`,
  };
}

export function useWorldPicture() {
  const q = useSources();
  const { back, window } = useStore();
  const today = iso(Date.now());
  const asOf = addDays(today, -back);

  const [shapes, setShapes] = useState<CountryShape[]>([]);
  const world = q.world.data;
  useEffect(() => {
    if (world) void loadCountries(new Map(Object.entries(world.countries).map(([k, c]) => [c.num, k]))).then((c) => setShapes(c.features));
  }, [world]);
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
  const news = q.news.data;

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

  const all = useMemo(
    () => [...insider, ...bets.map(betSignal), ...states.map(passageSignal), ...(quakes ?? []), ...(nature ?? []), ...(back ? [] : (news ?? []))],
    [insider, bets, states, quakes, nature, news, back],
  );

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

  /** How many unusual things each of the last 90 days had. */
  const timeline = useMemo(() => {
    const n = new Map<string, [number, number]>();
    const add = (d: string, level: number) => {
      if (!level) return;
      const x = n.get(d) ?? [0, 0];
      x[level - 1]++;
      n.set(d, x);
    };
    for (const s of [...insider, ...(quakes ?? []), ...(nature ?? [])]) add(s.time.slice(0, 10), s.level);
    for (const p of passages) {
      let before = 0;
      for (let i = Math.max(0, p.days.length - HISTORY - 1); i < p.days.length; i++) {
        const now = passageState(p.passage, p.days, p.weeks, i)?.level ?? 0;
        // Count the day it became unusual, not every day it stayed so.
        if (now && !before) add(p.days[i].date, now);
        before = now;
      }
    }
    return Array.from({ length: HISTORY + 1 }, (_, i) => {
      const date = addDays(today, i - HISTORY);
      return { date, n: n.get(date) ?? [0, 0] };
    });
  }, [insider, quakes, nature, passages, today]);

  return { q, asOf, all, signals, bets, passages, states, shifts, shapes, anchors, timeline, insiderThrough };
}
export type Picture = ReturnType<typeof useWorldPicture>;
export const PictureContext = createContext<Picture | null>(null);
export const usePicture = () => useContext(PictureContext)!;
