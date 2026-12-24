import type { Alert } from "../types";

/** How far from normal something is. The whole interface has one loud colour, reserved for 1 and 2. */
export type Level = 0 | 1 | 2;
export const LEVEL_NAME = ["Normal", "Unusual", "Very unusual"] as const;

export type LayerId = "insider" | "money" | "shipping" | "ports" | "trade" | "news" | "earth";

export type NewsItem = {
  url: string;
  domain: string;
  kind: string;
  actors: string[];
  articles: number;
  tone: number;
};
export type EarthItem = { kind: string; size: string; url: string; source: string };

type Base = {
  id: string; // "<type>:<key>", also the address after # in the URL
  title: string;
  detail: string;
  metric: string;
  time: string; // ISO date or date-time, UTC
  since?: string; // first day it was unusual, for things that are measured again and again
  lat: number | null;
  lon: number | null;
  level: Level;
};
export type Signal = Base &
  (
    | { layer: "insider"; data: Alert }
    | { layer: "shipping"; data: PassageState }
    | { layer: "money"; data: BetState }
    | { layer: "news"; data: NewsItem }
    | { layer: "earth"; data: EarthItem }
  );

export type Passage = { id: string; name: string; lat: number; lon: number; industries: string[] };
export type DailyShips = { date: string; total: number; tanker: number; container: number };
/** Average ships a day in one calendar year. */
export type YearShips = { year: number; total: number; tanker: number; container: number };
export type PassageState = {
  passage: Passage;
  through: string;
  now: number; // ships a day, average of the last 7 days
  usual: number;
  low: number;
  high: number;
  change: number;
  level: Level;
  record: "lowest" | "highest" | null;
  /** Set when the passage has been far from its older normal for most of a year; `usual` and `change` then refer to these years. */
  lasting?: { from: number; to: number; tanker: number; container: number; since: string | null };
  before?: number; // middle of the older years, known for every passage with enough history
  older?: { from: number; to: number };
};

/** What speculative funds hold in one futures market; positive net means they gain if it rises. */
export type Bet = { date: string; long: number; short: number; net: number }; // net: % of all open contracts
export type BetMarket = { code: string; name: string; weeks: Bet[] };
export type BetState = { market: BetMarket; at: number; now: Bet; usual: number; low: number; high: number; level: Level; record: "lowest" | "highest" | null };

export type Port = {
  id: string;
  name: string;
  country: string;
  iso3: string;
  lat: number;
  lon: number;
  ships: number;
  industries: string[];
};

export type Pair = [number | null, number | null]; // this year, the year before
export type World = {
  updated: string;
  countries: Record<
    string,
    { name: string; iso2: string; num: string; indicators: Partial<Record<Indicator, [number, number]>> }
  >;
  trade: Record<
    string,
    { year: number; exports: Pair; imports: Pair; partners: { iso3: string; x: Pair; m: Pair }[] }
  >;
};
export type Indicator = "gdp" | "growth" | "inflation" | "trade_share" | "population";

export type TradeShift = {
  from: string;
  to: string;
  year: number;
  now: number;
  before: number;
  change: number;
  level: Level;
};
