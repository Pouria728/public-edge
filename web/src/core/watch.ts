import { heatOf, passageHeat, type Heat } from "./heat";
/** What the reader follows. Kept in this browser only; nothing is sent anywhere. */
import { create } from "zustand";
import { useCompanies } from "../panels/Company";
import { day } from "./format";
import { countryAt } from "./geo";
import { ends, useRoutes, type Stop } from "./route";
import type { LayerId, Level } from "./model";
import type { Picture } from "./useWorld";
import { FOLLOWS, KEY, read, type Watched } from "./saved";

const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const save = (list: Watched[]) => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* private window: lasts until it closes */ } return { list }; };

export const useWatch = create<{ list: Watched[]; toggle: (id: string) => void; look: (now: { id: string; value: string | null }[]) => void }>((set) => ({
  list: read(stored()),
  toggle: (id) => set((s) => save(s.list.some((w) => w.id === id) ? s.list.filter((w) => w.id !== id) : [...s.list, { id, seen: null, at: new Date().toISOString() }])),
  look: (now) => set((s) => {
    const value = new Map(now.map((n) => [n.id, n.value]));
    return save(s.list.map((w) => (value.get(w.id) ? { ...w, seen: value.get(w.id)!, at: new Date().toISOString() } : w)));
  }),
}));

/** An insider alert is followed through its company, because the alert itself never changes. */
export function followId(id: string, pic: Picture): string | null {
  const [type] = id.split(":");
  if (type === "insider") {
    const s = pic.all.find((x) => x.id === id);
    return s?.layer === "insider" ? `stock:${s.data.ticker}` : null;
  }
  if (type === "route" && !ends(id).every(Boolean)) return null;
  return FOLLOWS.includes(type) ? id : null;
}

export type Item = Watched & { name: string; text: string; value: string | null; level: Heat; layer: LayerId };
export function describe(w: Watched, pic: Picture, companies?: Record<string, [string, string?, number?]>, routes?: Map<string, Stop[] | null>): Item {
  const [type, key] = w.id.split(/:(.*)/s);
  const base = { ...w, name: key, text: "Loading", value: null, level: 0 as Heat, layer: "insider" as LayerId };
  if (type === "passage" || type === "bet") {
    const s = pic.all.find((x) => x.id === w.id);
    if (s?.layer === "shipping") return { ...base, name: s.data.passage.name, text: s.detail, value: s.metric, level: heatOf(s), layer: "shipping" };
    if (s?.layer === "money") return { ...base, name: `Funds' bet on ${s.data.market.name}`, text: `${s.detail[0].toUpperCase()}${s.detail.slice(1)}`, value: s.metric, level: s.level, layer: "money" };
    return { ...base, layer: type === "bet" ? "money" : "shipping" };
  }
  if (type === "stock") {
    const alert = pic.all.filter((s) => s.layer === "insider" && s.data.ticker === key).sort((a, b) => b.time.localeCompare(a.time))[0];
    const c = companies?.[key];
    if (!c) return companies ? { ...base, text: "No insider reports on file" } : base;
    return { ...base, name: `${c[0]} (${key})`, text: alert?.title ?? "Last insider purchase", value: c[1] ? day(c[1]) : "None", level: alert?.level ?? 0 };
  }
  if (type === "fund") {
    const f = pic.q.insider.data?.investors.find((x) => x.id === key);
    return f ? { ...base, name: f.name, text: "Portfolio on", value: day(f.period), layer: "money" } : { ...base, text: "Comes with the next nightly update", layer: "money" };
  }
  if (type === "route") {
    const [from, to] = ends(w.id).map((p) => pic.q.ports.data?.find((x) => x.id === p)?.name);
    const stops = routes?.get(w.id), odd = stops?.filter((s) => s.state?.level) ?? [];
    const name = from && to ? `${from} to ${to}` : "Sea route";
    if (!stops) return { ...base, name, layer: "shipping" };
    return { ...base, name, layer: "shipping", text: odd.length ? odd.map((s) => s.name).join(", ") : "Every passage on the way looks normal", value: odd.length ? `${odd.length} unusual` : "Normal", level: odd.reduce<Heat>((m, s) => Math.max(m, passageHeat(s.state!)) as Heat, 0) };
  }
  const shape = pic.shapes.filter((s) => s.properties.iso3 === key);
  const country = pic.q.world.data?.countries[key];
  if (!shape.length || !country) return { ...base, layer: "trade" };
  const odd = pic.signals.filter((s) => s.level && s.lat != null && countryAt(shape, s.lat, s.lon!));
  return { ...base, name: country.name, text: odd[0]?.title ?? "Nothing unusual in this period", value: `${odd.length} unusual`, level: odd.reduce<Level>((m, s) => (s.level > m ? s.level : m), 0), layer: "trade" };
}

export function useItems(pic: Picture): Item[] {
  const { list } = useWatch();
  const companies = useCompanies(list.some((w) => w.id.startsWith("stock:"))).data?.companies;
  const routes = useRoutes(list.filter((w) => w.id.startsWith("route:")).map((w) => w.id), pic);
  return list.map((w) => describe(w, pic, companies, routes));
}
export const changed = (i: Item) => !!i.seen && !!i.value && i.seen !== i.value;
