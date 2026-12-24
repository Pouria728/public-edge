/** Sea routes between two ports: the way, the passages on it, and the way around the ones that are disturbed. */
import { useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import type { Passage as Block } from "searoute-ts";
import { geoInterpolate } from "d3-geo";
import type { Passage, PassageState, Port } from "./model";
import { km } from "./geo";
import type { Picture } from "./useWorld";

export type Way = { km: number; line: [number, number][]; gap: number };
export type Stop = { id: string; name: string; at: number; state?: PassageState };

/** A common speed for container ships and tankers today. */
export const KNOTS = 16;
export const daysAtSea = (distance: number) => distance / (KNOTS * 1.852 * 24);

/** What to close on the map to go around a passage. The rest cannot be avoided, or have no name in the network. */
const AROUND: Record<string, Block[]> = {
  "Suez Canal": ["suez", "babelmandeb"], "Bab el-Mandeb Strait": ["suez", "babelmandeb"], "Panama Canal": ["panama"], "Malacca Strait": ["malacca"],
  "Strait of Hormuz": ["ormuz"], "Bosporus Strait": ["bosporus"], "Gibraltar Strait": ["gibraltar"], "Dover Strait": ["dover"], "Magellan Strait": ["magellan"],
};
/** A third or more of the ships stay away here. A smaller drop is worth naming, but is no reason to sail around. */
export const avoided = (s: Stop) => !!s.state?.level && s.state.change <= -1 / 3;
/** The only sea door of the Gulf and of the Black Sea. */
const ONLY_DOOR: Block[] = ["ormuz", "bosporus"];
export function closures(stops: Stop[]): Block[] {
  const out = new Set(stops.filter(avoided).flatMap((s) => AROUND[s.name] ?? []));
  // From Asia to Europe the line around Africa is what ships take, though Panama can be shorter on the map.
  if (out.has("suez") && !stops.some((s) => s.name === "Panama Canal")) out.add("panama");
  return [...out].sort();
}

const list = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
export const far = (x: number) => `${(Math.round(x / 100) * 100).toLocaleString("en-US")} km`;
export const time = (x: number) => { const d = Math.max(1, Math.round(daysAtSea(x))); return `${d} ${d === 1 ? "day" : "days"}`; };

/** What the passages on the way say together. It never says where a certain ship goes, because we do not know. */
export function verdict(stops: Stop[], extra?: number, stuck = false) {
  const known = stops.filter((s) => s.state), odd = known.filter((s) => s.state!.level), empty = odd.filter((s) => s.state!.change < 0);
  if (!stops.length) return "None of the 28 passages that we count lies on this way.";
  if (!known.length) return "We have no ship counts for the passages on this way now.";
  if (!odd.length) return stops.length === 1 ? `${stops[0].name}, the one passage on this way, looks normal.` : `All ${stops.length} passages on this way look normal.`;
  const first = `${odd.length} of ${stops.length} ${stops.length === 1 ? "passage" : "passages"} on this way ${odd.length === 1 ? "is" : "are"} unusual.`;
  if (!empty.length) return `${first} More ships than normal pass there, so expect a busier way, not a closed one.`;
  const gone = empty.filter(avoided), less = empty.filter((s) => !avoided(s));
  const doors = gone.filter((s) => /Hormuz|Bosporus/.test(s.name)), rest = gone.filter((s) => !doors.includes(s));
  return [first,
    gone.length && `Many ships that used to pass ${list(gone.map((s) => s.name))} no longer do.`,
    less.length && `${list(less.map((s) => s.name))} ${less.length === 1 ? "has" : "have"} somewhat fewer ships than usual.`,
    stuck && doors.length > 0 && `There is no way by sea around ${list(doors.map((s) => s.name))}.`,
    extra && `The way around${stuck ? ` ${list(rest.map((s) => s.name))}` : ""} is ${far(extra)} longer, about ${time(extra)} more.`,
  ].filter(Boolean).join(" ");
}

/** The shortest way by sea, or null when there is none. The network is large, so it only loads when somebody asks. */
export async function findWay(from: Port, to: Port, closed: Block[]): Promise<Way | null> {
  const { seaRoute, NoRouteError, SnapFailedError } = await import("searoute-ts");
  try {
    const r = seaRoute([from.lon, from.lat], [to.lon, to.lat], { units: "kilometers", restrictions: closed, antimeridian: "unwrap" });
    return { km: r.properties.length, line: r.geometry.coordinates as [number, number][], gap: Math.max(r.properties.originSnapKm, r.properties.destinationSnapKm) };
  } catch (e) {
    if (e instanceof NoRouteError || e instanceof SnapFailedError) return null;
    throw e;
  }
}

/** Closest approach of the line to a place, and how far along the line that is. */
export function approach(line: [number, number][], place: { lat: number; lon: number }) {
  let off = Infinity, at = 0, run = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const long = km({ lon: a[0], lat: a[1] }, { lon: b[0], lat: b[1] }), n = Math.max(1, Math.ceil(long / 20)), between = geoInterpolate(a, b);
    for (let k = 0; k <= n; k++) {
      const [lon, lat] = between(k / n), d = km(place, { lon, lat });
      if (d < off) { off = d; at = run + (long * k) / n; }
    }
    run += long;
  }
  return { off, at };
}

/** Passages within 100 km of the line, in the order a ship meets them. */
export const stopsOn = (line: [number, number][], passages: Passage[], states: PassageState[] = []): Stop[] =>
  passages.map((p) => ({ p, ...approach(line, p) })).filter((x) => x.off <= 100).sort((a, b) => a.at - b.at)
    .map(({ p, at }) => ({ id: p.id, name: p.name, at, state: states.find((s) => s.passage.id === p.id) }));

/** "shanghai" or "spain": the port, or else the busiest port of that country. */
export function portFor(word: string, ports: Port[]): Port | undefined {
  const w = word.trim().toLowerCase();
  if (w.length < 3) return undefined;
  ports = ports.filter((p) => !/offshore/i.test(p.name)).sort((a, b) => b.ships - a.ships);
  return ports.find((p) => p.name.toLowerCase() === w) ?? ports.find((p) => p.country.toLowerCase() === w) ?? ports.find((p) => p.name.toLowerCase().startsWith(w)) ?? ports.find((p) => p.country.toLowerCase().startsWith(w)) ?? ports.find((p) => p.name.toLowerCase().includes(w));
}

export const ends = (id: string | null) => (id?.startsWith("route:") ? id.slice(6).split(",") : ["", ""]);
const query = (a: Port | undefined, b: Port | undefined, closed: Block[], on = true) => ({
  queryKey: ["way", a?.id, b?.id, closed.join()], enabled: on && !!a && !!b && a.id !== b.id, staleTime: Infinity, queryFn: () => findWay(a!, b!, closed),
});

/** Everything the page and the globe show about the chosen route. */
export function useVoyage(id: string | null, pic: Picture) {
  const [a, b] = ends(id), ports = pic.q.ports.data;
  const from = ports?.find((p) => p.id === a), to = ports?.find((p) => p.id === b);
  const direct = useQuery(query(from, to, []));
  const stops = useMemo(() => (direct.data ? stopsOn(direct.data.line, pic.passages.map((p) => p.passage), pic.states) : []), [direct.data, pic.passages, pic.states]);
  const wanted = useMemo(() => closures(stops), [stops]);
  const all = useQuery(query(from, to, wanted, wanted.length > 0));
  // Behind an only door there is no way around it, but there may be one around the rest.
  const stuck = wanted.length > 0 && all.data === null;
  const closed = useMemo(() => (stuck ? wanted.filter((c) => !ONLY_DOOR.includes(c)) : wanted), [stuck, wanted]);
  const found = useQuery(query(from, to, closed, closed.length > 0));
  // With nothing to avoid the question is the same as the direct one, and so would be its stored answer.
  const other = { data: closed.length ? found.data : undefined, busy: all.isFetching || found.isFetching };
  const around = useMemo(() => (other.data ? stopsOn(other.data.line, pic.passages.map((p) => p.passage), pic.states) : []), [other.data, pic.passages, pic.states]);
  return { from, to, direct, stops, stuck, other, around };
}

/** For the list of followed things: the state of each route in a word. */
export function useRoutes(ids: string[], pic: Picture) {
  const ports = pic.q.ports.data;
  const ways = useQueries({ queries: ids.map((id) => { const [a, b] = ends(id); return query(ports?.find((p) => p.id === a), ports?.find((p) => p.id === b), []); }) });
  return new Map(ids.map((id, i) => [id, ways[i].data && pic.states.length ? stopsOn(ways[i].data.line, pic.passages.map((p) => p.passage), pic.states) : null]));
}
