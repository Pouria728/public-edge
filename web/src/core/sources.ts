/** Every outside source: how it is read, and what the reader should know about it. */
import { has } from "./off";
import { useEffect, useState } from "react";
import { whenQuiet } from "./quiet";
import { keepPreviousData, useQueries, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { unzipSync } from "fflate";
import limits from "./limits.json";
import type { Feed } from "../types";
import type { BetMarket, DailyShips, EarthItem, NewsItem, Passage, Port, Signal, World, YearShips } from "./model";
import type { Prices } from "./past";
import type { Goods } from "./effect";
import { natureLevel, quakeLevel } from "./unusual";
import { iso } from "./format";
import { LONG, SHORT, type Span } from "./address";

const MIN = 60_000;
const BASE = import.meta.env.BASE_URL;
const daysAgo = (n: number) => iso(Date.now() - n * 864e5);

async function get(url: string, signal?: AbortSignal) {
  const r = await fetch(url, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(45_000)]) : undefined });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r;
}
const json = async <T>(url: string, signal?: AbortSignal) => (await get(url, signal)).json() as Promise<T>;

const PORTWATCH = "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services";
async function portwatch<T>(table: string, params: Record<string, string>, signal?: AbortSignal): Promise<T[]> {
  const q = new URLSearchParams({ where: "1=1", returnGeometry: "false", f: "json", ...params });
  const d = await json<{ features?: { attributes: T }[]; error?: { message: string } }>(
    `${PORTWATCH}/${table}/FeatureServer/0/query?${q}`,
    signal,
  );
  if (!d.features) throw new Error(d.error?.message ?? "unexpected answer");
  return d.features.map((f) => f.attributes);
}

type RawPort = {
  portid: string; portname: string; country: string | null; ISO3: string | null; lat: number; lon: number;
  vessel_count_total: number; industry_top1: string; industry_top2: string; industry_top3: string;
};
const PORT_FIELDS = "portid,portname,country,ISO3,lat,lon,vessel_count_total,industry_top1,industry_top2,industry_top3";
const industries = (p: RawPort) => [p.industry_top1, p.industry_top2, p.industry_top3].filter(Boolean);

async function fetchPassages({ signal }: { signal: AbortSignal }, span: Span) {
  // A year of history for every day the timeline can show. The service returns 10,000 rows at most.
  const cuts = span === LONG ? [LONG + 385, 490, 230] : [SHORT + 385, 230];
  const fields = "date,portid,n_total,n_tanker,n_container";
  type Row = { date: string; portid: string; n_total: number; n_tanker: number; n_container: number };
  type YearRow = { portid: string; year: number; total: number; tanker: number; container: number };
  const average = (field: string, name: string) => ({ statisticType: "avg", onStatisticField: field, outStatisticFieldName: name });
  const [meta, years, ...parts] = await Promise.all([
    portwatch<RawPort>("PortWatch_chokepoints_database", { outFields: PORT_FIELDS }, signal),
    portwatch<YearRow>("Daily_Chokepoints_Data", { groupByFieldsForStatistics: "portid,year", orderByFields: "year", outStatistics: JSON.stringify([average("n_total", "total"), average("n_tanker", "tanker"), average("n_container", "container")]) }, signal),
    ...cuts.map((from, i) => portwatch<Row>("Daily_Chokepoints_Data", { where: `date >= DATE '${daysAgo(from)}'${i + 1 < cuts.length ? ` AND date < DATE '${daysAgo(cuts[i + 1])}'` : ""}`, outFields: fields, orderByFields: "date" }, signal)),
  ]);
  const days = new Map<string, DailyShips[]>();
  for (const r of parts.flat()) {
    if (!days.has(r.portid)) days.set(r.portid, []);
    days.get(r.portid)!.push({ date: r.date, total: r.n_total, tanker: r.n_tanker, container: r.n_container });
  }
  return meta
    .filter((m) => days.has(m.portid))
    .map((m) => ({
      passage: { id: m.portid, name: m.portname, lat: m.lat, lon: m.lon, industries: industries(m) } satisfies Passage,
      days: days.get(m.portid)!,
      years: years.filter((y) => y.portid === m.portid).map(({ year, total, tanker, container }): YearShips => ({ year, total, tanker, container })),
    }));
}

async function fetchPorts({ signal }: { signal: AbortSignal }): Promise<Port[]> {
  // This table answers with 1,000 rows at a time.
  const pages = await Promise.all(
    [0, 1000, 2000].map((resultOffset) =>
      portwatch<RawPort>("PortWatch_ports_database", { outFields: PORT_FIELDS, orderByFields: "vessel_count_total DESC,portid", resultOffset: String(resultOffset) }, signal)),
  );
  return pages.flat().map((p) => ({
    id: p.portid, name: p.portname, country: p.country ?? "", iso3: p.ISO3 ?? "", lat: p.lat, lon: p.lon,
    ships: p.vessel_count_total, industries: industries(p),
  }));
}

/** Contract code -> name. Commodities and financial futures are two separate CFTC tables. */
const COMMODITIES: Record<string, string> = {
  "067651": "US oil", "023651": "Natural gas", "088691": "Gold", "084691": "Silver", "085692": "Copper",
  "001602": "Wheat", "002602": "Corn", "005602": "Soybeans",
};
const FINANCIAL: Record<string, string> = {
  "13874A": "S&P 500", "209742": "Nasdaq 100", "043602": "US 10-year bonds", "099741": "Euro", "097741": "Japanese yen",
  "1170E1": "Market fear (VIX)", "133741": "Bitcoin",
};
async function fetchBets({ signal }: { signal: AbortSignal }, since: string, only?: string): Promise<BetMarket[]> {
  type Row = Record<string, string>;
  const table = async (id: string, all: Record<string, string>, long: string, short: string) => {
    const names = only ? Object.fromEntries(Object.entries(all).filter(([c]) => c === only)) : all;
    if (!Object.keys(names).length) return [];
    const q = new URLSearchParams({
      $select: `report_date_as_yyyy_mm_dd,cftc_contract_market_code,open_interest_all,${long},${short}`,
      $where: `cftc_contract_market_code in (${Object.keys(names).map((c) => `'${c}'`)}) AND report_date_as_yyyy_mm_dd > '${since}'`,
      $order: "report_date_as_yyyy_mm_dd", $limit: "10000",
    });
    const rows = await json<Row[]>(`https://publicreporting.cftc.gov/resource/${id}.json?${q}`, signal);
    return Object.entries(names).map(([code, name]) => ({
      code, name,
      weeks: rows.filter((r) => r.cftc_contract_market_code === code && +r.open_interest_all > 0).map((r) => ({
        date: r.report_date_as_yyyy_mm_dd.slice(0, 10), long: +r[long], short: +r[short], net: ((+r[long] - +r[short]) / +r.open_interest_all) * 100,
      })),
    }));
  };
  const both = await Promise.all([
    table("72hh-3qpy", COMMODITIES, "m_money_positions_long_all", "m_money_positions_short_all"),
    table("gpe5-46if", FINANCIAL, "lev_money_positions_long", "lev_money_positions_short"),
  ]);
  return both.flat().filter((m) => m.weeks.length);
}

type Quake = {
  id: string;
  properties: { mag: number; place: string | null; time: number; url: string; alert: string | null };
  geometry: { coordinates: [number, number, number] };
};
async function fetchQuakes({ signal }: { signal: AbortSignal }, span: Span): Promise<Signal[]> {
  const read = async (q: string) => (await json<{ features: Quake[] }>(`https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&${q}`, signal)).features;
  const recent = daysAgo(SHORT + 30);
  // Further back only the unusual ones, or thousands of small ones would have to be read.
  const parts = await Promise.all([read(`minmagnitude=5&starttime=${recent}`), span === LONG ? read(`minmagnitude=6&starttime=${daysAgo(LONG + 30)}&endtime=${recent}`) : []]);
  return parts.flat().map(({ id, properties: p, geometry: { coordinates: c } }) => ({
    id: `quake:${id}`, layer: "earth", lat: c[1], lon: c[0], time: new Date(p.time).toISOString(),
    title: `Earthquake, ${p.place ?? "open ocean"}`,
    detail: `Magnitude ${p.mag.toFixed(1)}, ${Math.round(c[2])} km deep`,
    metric: `M ${p.mag.toFixed(1)}`, level: quakeLevel(p.mag, p.alert),
    data: { kind: "Earthquake", size: `Magnitude ${p.mag.toFixed(1)}`, url: p.url, source: "USGS" } satisfies EarthItem,
  }));
}

type Eonet = {
  id: string; title: string; link: string;
  categories: { id: string; title: string }[];
  sources: { id: string; url: string }[];
  geometry: { date: string; type: string; coordinates: number[]; magnitudeValue: number | null; magnitudeUnit: string | null }[];
};
const KIND: Record<string, string> = {
  wildfires: "Wildfire", severeStorms: "Storm", volcanoes: "Volcano", seaLakeIce: "Iceberg", floods: "Flood",
  landslides: "Landslide", drought: "Drought", dustHaze: "Dust", snow: "Snow",
};
async function fetchNature({ signal }: { signal: AbortSignal }, span: Span): Promise<Signal[]> {
  // Thousands of small fires would fill the list, and floods come as heavy outlines instead of points.
  const list = (q: string) => json<{ events: Eonet[] }>(`https://eonet.gsfc.nasa.gov/api/v3/events?status=all&days=${span + 30}&${q}`, signal);
  const parts = await Promise.all([list("category=severeStorms,volcanoes,seaLakeIce"), list("category=wildfires&magID=ac&magMin=5000")]);
  return parts.flatMap((d) => d.events).flatMap((e): Signal[] => {
    const g = e.geometry.filter((x) => x.type === "Point").at(-1);
    const c = e.categories[0]?.id;
    if (!g || c === "earthquakes") return [];
    const size = g.magnitudeValue == null ? "" : `${Math.round(g.magnitudeValue).toLocaleString("en-US")} ${g.magnitudeUnit === "kts" ? "knots" : (g.magnitudeUnit ?? "")}`;
    const kind = KIND[c] ?? e.categories[0]?.title ?? "Event";
    return [{
      id: `nature:${e.id}`, layer: "earth", lat: g.coordinates[1], lon: g.coordinates[0], time: g.date,
      title: e.title.replace(/^Wildfire (.+?), (.+)$/, (_, n: string, p: string) => `Wildfire "${n[0] + n.slice(1).toLowerCase()}", ${p}`),
      detail: size ? `${kind}, ${size}` : kind, metric: size.replace("knots", "kn"),
      level: natureLevel(g.magnitudeUnit, g.magnitudeValue),
      data: { kind, size, url: e.sources[0]?.url ?? e.link, source: e.sources[0]?.id ?? "NASA EONET" } satisfies EarthItem,
    }];
  });
}

/** CAMEO root codes that describe something done, not something said. */
export const EVENT_KIND: Record<string, string> = {
  "06": "Economic or material cooperation", "07": "Aid", "10": "Demand", "11": "Disapproval", "12": "Refusal",
  "13": "Threat", "14": "Protest", "15": "Military posture", "16": "Broken relations or sanctions",
  "17": "Coercion or arrest", "18": "Assault", "19": "Fighting", "20": "Mass violence",
};
/** The event files carry no headline, but most article addresses spell it out. */
export function headline(url: string): string | null {
  let path: string;
  try {
    path = decodeURIComponent(new URL(url).pathname);
  } catch {
    return null;
  }
  const best = path.split("/").map((s) => s.replace(/\.\w{2,5}$/, "").split(/[-_]+/).filter((w) => w && !/\d{4,}|^[a-f0-9]{8,}$/.test(w)))
    .sort((a, b) => b.length - a.length)[0];
  if (!best || best.length < 5 || /[^\x20-\x7e]/.test(best.join(""))) return null;
  const text = best.join(" ").toLowerCase();
  return text[0].toUpperCase() + text.slice(1);
}
const name = (s: string) => s.toLowerCase().replace(/(^|\s)\w/g, (c) => c.toUpperCase());

export function parseGdelt(text: string): Signal[] {
  const byUrl = new Map<string, Signal>();
  for (const line of text.split("\n")) {
    const f = line.split("\t");
    // 3 and 4 are cities; anything coarser would pin a whole country to its middle.
    if (f.length < 61 || !EVENT_KIND[f[28]] || !["3", "4"].includes(f[51])) continue;
    // Between two countries, or a protest, sanctions, troops or fighting. The rest is mostly local crime.
    if (!(f[7] && f[17] && f[7] !== f[17]) && !["14", "15", "16", "19", "20"].includes(f[28])) continue;
    const url = f[60].trim();
    const articles = Number(f[33]);
    const old = byUrl.get(url);
    if (old && Number(old.metric.split(" ")[0]) >= articles) continue;
    const title = headline(url);
    if (!title || !/^https?:/.test(url)) continue;
    const t = f[59];
    byUrl.set(url, {
      id: `news:${f[0]}`, layer: "news", title, lat: Number(f[56]), lon: Number(f[57]), level: 0,
      time: `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}T${t.slice(8, 10)}:${t.slice(10, 12)}:00Z`,
      detail: f[52].split(", ").filter((x, i, a) => a.indexOf(x) === i).join(", "), metric: `${articles} ${articles === 1 ? "report" : "reports"}`,
      data: {
        url, domain: new URL(url).hostname.replace(/^www\./, ""), kind: EVENT_KIND[f[28]],
        actors: [f[6], f[16]].filter(Boolean).map(name), articles, tone: Number(f[34]),
      } satisfies NewsItem,
    });
  }
  return [...byUrl.values()];
}
async function fetchNews({ signal }: { signal: AbortSignal }): Promise<Signal[]> {
  const root = "https://data.gdeltproject.org/gdeltv2";
  const stamp = (await (await get(`${root}/lastupdate.txt`, signal)).text()).match(/(\d{14})\.export/)?.[1];
  if (!stamp) throw new Error("no file listed");
  const last = Date.parse(stamp.replace(/(....)(..)(..)(..)(..)../, "$1-$2-$3T$4:$5:00Z"));
  let turn = Promise.resolve(); // unpack one file at a time, with room for touches in between
  const files = await Promise.allSettled(
    Array.from({ length: 8 }, async (_, i) => {
      const id = new Date(last - i * 15 * MIN).toISOString().replace(/\D/g, "").slice(0, 14);
      const packed = new Uint8Array(await (await get(`${root}/${id}.export.CSV.zip`, signal)).arrayBuffer());
      await (turn = turn.then(() => new Promise((next) => setTimeout(next))));
      const zip = unzipSync(packed);
      return parseGdelt(new TextDecoder().decode(Object.values(zip)[0]));
    }),
  );
  const ok = files.flatMap((f) => (f.status === "fulfilled" ? [f.value] : []));
  if (!ok.length) throw new Error("the latest files could not be read");
  const seen = new Set<string>();
  return ok.flat()
    .filter((s) => !seen.has(s.title) && seen.add(s.title))
    .sort((a, b) => (b.data as NewsItem).articles - (a.data as NewsItem).articles)
    .slice(0, 160);
}

export type SourceId = "insider" | "bets" | "passages" | "ports" | "world" | "quakes" | "nature" | "news";
export const SOURCES: Record<SourceId, { name: string; covers: string; cadence: string; every: number; url: string; note: string }> = {
  insider: { name: "SEC EDGAR", covers: "Insider buying", cadence: "Every weekday night", every: 60 * MIN, url: "https://www.sec.gov/edgar",
    note: "US-listed companies only. Published within two days of the purchase." },
  bets: { name: "CFTC", covers: "Funds' bets", cadence: "Weekly, about three days behind", every: 360 * MIN, url: "https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm",
    note: "Futures only. In shares and bonds many bets on a fall are half of a paired trade, so compare them with their own past." },
  passages: { name: "IMF PortWatch", covers: "Shipping passages", cadence: "Weekly, a few days behind", every: 360 * MIN, url: "https://portwatch.imf.org",
    note: "Ship counts estimated from satellite position signals. The newest days can still be revised, and ships that switch off their signal are missing." },
  ports: { name: "IMF PortWatch", covers: "Ports", cadence: "Yearly averages", every: Infinity, url: "https://portwatch.imf.org",
    note: "2,000 ports with their yearly ship calls. Daily numbers load when a port is opened." },
  world: { name: "UN Comtrade and World Bank", covers: "Trade and countries", cadence: "Yearly statistics", every: Infinity, url: "https://comtradeplus.un.org",
    note: "Goods trade reported by 38 large economies. Partner figures rarely match exactly." },
  quakes: { name: "USGS", covers: "Earthquakes", cadence: "Every few minutes", every: 5 * MIN, url: "https://earthquake.usgs.gov", note: "Magnitude 5 and above, and 6 and above for days more than four months ago." },
  nature: { name: "NASA EONET", covers: "Storms, large fires, volcanoes", cadence: "Several times a day", every: 30 * MIN, url: "https://eonet.gsfc.nasa.gov",
    note: "A curated list, so not every event is on it. Fires are listed for North America only, from 20 square kilometres." },
  news: { name: "GDELT", covers: "World events", cadence: "Every 15 minutes", every: 15 * MIN, url: "https://www.gdeltproject.org",
    note: "The last two hours, sorted by machine. Places and event types are sometimes wrong, and a report is not proof." },
};

/** The sources in use. */
export const USED = (Object.keys(SOURCES) as SourceId[]).filter((id) => has("ships") || (id !== "passages" && id !== "ports"));
if (!has("trade")) Object.assign(SOURCES.world, { name: "World Bank", covers: "Countries", url: "https://data.worldbank.org", note: "Size, growth and prices of each country." });

/** Older than it should ever be. The nightly watch on GitHub sends a message by the same list. */
export const isLate = (what: keyof typeof limits, newest?: string | null, now = Date.now()) =>
  !!newest && (now - Date.parse(newest.length > 7 ? newest.slice(0, 10) : `${newest}-01`)) / 864e5 >= limits[what] + 1;

/** Only what the page reads, so nothing is redrawn for the rest. */
const pick = <T,>(r: UseQueryResult<T>) => ({ data: r.data, isPending: r.isPending, isError: r.isError, isPlaceholderData: r.isPlaceholderData, dataUpdatedAt: r.dataUpdatedAt, refetch: r.refetch });
type Answers = [UseQueryResult<Feed>, UseQueryResult<BetMarket[]>, UseQueryResult<Awaited<ReturnType<typeof fetchPassages>>>, UseQueryResult<Awaited<ReturnType<typeof fetchPorts>>>, UseQueryResult<World>, UseQueryResult<Signal[]>, UseQueryResult<Signal[]>, UseQueryResult<Signal[]>];
const join = ([insider, bets, passages, ports, world, quakes, nature, news]: Answers) =>
  ({ insider: pick(insider), bets: pick(bets), passages: pick(passages), ports: pick(ports), world: pick(world), quakes: pick(quakes), nature: pick(nature), news: pick(news) });

/** PortWatch shares one allowance a minute among all its visitors. When it is used up, a quick repeat
 *  only adds to the crowd. We ask again after 20 to 75 seconds: a fixed beat could meet the same full moment each time. */
const crowded = { retry: (n: number, e: Error) => n < 2 && !/too many/i.test(e.message) };
export const askAgain = (every: number | false) => (q: { state: { data?: unknown; status: string } }) =>
  q.state.status === "error" && !q.state.data ? 20_000 + Math.random() * 55_000 : every;

/** A part that is switched off answers at once, with an empty list. */
const NOTHING = { enabled: false, initialData: [] as never[] };

export function useSources(span: Span, open: string | null) {
  // Heavy to read and never first on the page, so storms, news and the list of ports come after the first screen,
  // unless the visitor arrived on an item, which may be one of them or have one nearby.
  const [quiet, setQuiet] = useState(false);
  useEffect(() => whenQuiet(() => setQuiet(true)), []);
  return useQueries({
    combine: join,
    queries: [
      { queryKey: ["insider"], queryFn: ({ signal }: { signal: AbortSignal }) => json<Feed>(`${BASE}data/feed.json`, signal), refetchInterval: SOURCES.insider.every },
      { queryKey: ["bets", span], queryFn: (c: { signal: AbortSignal }) => fetchBets(c, daysAgo(span + 1100)), placeholderData: keepPreviousData<BetMarket[]>, refetchInterval: SOURCES.bets.every },
      { queryKey: ["passages", span], ...(has("ships") ? {} : NOTHING), queryFn: (c: { signal: AbortSignal }) => fetchPassages(c, span), placeholderData: keepPreviousData<Awaited<ReturnType<typeof fetchPassages>>>, ...crowded, refetchInterval: askAgain(SOURCES.passages.every) },
      { queryKey: ["ports"], queryFn: fetchPorts, staleTime: Infinity, ...crowded, refetchInterval: askAgain(false), ...(has("ships") ? { enabled: quiet || !!open } : NOTHING) },
      { queryKey: ["world"], queryFn: async ({ signal }: { signal: AbortSignal }) => { const w = await json<World>(`${BASE}data/world.json`, signal); return has("trade") ? w : { ...w, trade: {} }; }, staleTime: Infinity },
      { queryKey: ["quakes", span], queryFn: (c: { signal: AbortSignal }) => fetchQuakes(c, span), placeholderData: keepPreviousData<Signal[]>, refetchInterval: SOURCES.quakes.every },
      { queryKey: ["nature", span], queryFn: (c: { signal: AbortSignal }) => fetchNature(c, span), enabled: quiet || !!open, placeholderData: keepPreviousData<Signal[]>, refetchInterval: SOURCES.nature.every },
      { queryKey: ["news"], queryFn: fetchNews, enabled: quiet || !!open, refetchInterval: SOURCES.news.every },
    ],
  });
}

/** Long histories are only read when someone opens the item. */
export const useBetHistory = (code: string) =>
  useQuery({ queryKey: ["bet-history", code], staleTime: Infinity, queryFn: async (c) => {
    const [market] = await fetchBets(c, "2006-01-01", code);
    if (!market) throw new Error("no history");
    return market;
  } });
export const usePassageHistory = (id: string) =>
  useQuery({ queryKey: ["passage-history", id], staleTime: Infinity, queryFn: async ({ signal }) => {
    const rows = await portwatch<{ date: string; n_total: number }>("Daily_Chokepoints_Data", { where: `portid = '${id.replace(/\W/g, "")}'`, outFields: "date,n_total", orderByFields: "date" }, signal);
    return rows.map((r): DailyShips => ({ date: r.date, total: r.n_total, tanker: 0, container: 0 }));
  } });
export const useGoods = (on: boolean) =>
  useQuery({ queryKey: ["goods"], enabled: on, staleTime: Infinity, queryFn: ({ signal }) => json<Goods>(`${BASE}data/goods.json`, signal) });
/** Estimated tonnes a day, by kind of ship, in each year. All passages, so that one can be measured against another. */
const LOADS = ["capacity", "capacity_tanker", "capacity_dry_bulk", "capacity_container", "capacity_general_cargo", "capacity_roro"] as const;
export type Load = { portid: string; portname: string; year: number } & Record<(typeof LOADS)[number], number>;
export const useLoads = () =>
  useQuery({ queryKey: ["loads"], staleTime: Infinity, queryFn: ({ signal }) =>
    portwatch<Load>("Daily_Chokepoints_Data", { groupByFieldsForStatistics: "portid,portname,year", orderByFields: "year", outStatistics: JSON.stringify(LOADS.map((f) => ({ statisticType: "avg", onStatisticField: f, outStatisticFieldName: `${f}_avg` }))) }, signal)
      .then((rows) => rows.map((r) => ({ ...r, ...Object.fromEntries(LOADS.map((f) => [f, (r as unknown as Record<string, number>)[`${f}_avg`]])) }))) });
export const usePrices = () =>
  useQuery({ queryKey: ["prices"], staleTime: Infinity, queryFn: ({ signal }) => json<Prices>(`${BASE}data/prices.json`, signal) });

export const usePortCalls = (id: string) =>
  useQuery({
    queryKey: ["port", id],
    staleTime: Infinity,
    queryFn: async ({ signal }) => {
      type Row = { date: string; portcalls: number; portcalls_tanker: number; portcalls_container: number };
      const rows = await portwatch<Row>("Daily_Ports_Data", {
        where: `portid = '${id.replace(/\W/g, "")}' AND date >= DATE '${daysAgo(LONG + 400)}'`,
        outFields: "date,portcalls,portcalls_tanker,portcalls_container", orderByFields: "date",
      }, signal);
      return rows.map((r): DailyShips => ({ date: r.date, total: r.portcalls, tanker: r.portcalls_tanker, container: r.portcalls_container }));
    },
  });
