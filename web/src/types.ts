export type Rule = "top_exec" | "record" | "group" | "comeback";

export type Purchase = {
  name: string;
  role: string;
  bought: string;
  filed: string;
  value: number;
  price: number;
  url: string;
};

export type Alert = {
  id: string;
  date: string; // the day it became unusual and public
  last: string; // the newest report that joined it
  ticker: string;
  company: string;
  place: { city: string; lat: number; lon: number } | null;
  headline: string;
  reasons: string[];
  rules: Rule[];
  rare: boolean;
  total: number;
  purchases: Purchase[];
};

export type EvidenceRow = {
  rule: "all" | Rule;
  window: "reaction" | "1w" | "1m" | "3m" | "6m" | "12m";
  period: "all" | "early" | "late";
  n: number;
  beat: number;
  lo: number;
  hi: number;
  median: number;
};

export type Market = {
  month: string;
  status: "normal" | "unusual" | "extreme" | "n/a";
  direction: "buying" | "selling";
  buyer_share: number;
  usual: number;
  history: { month: string; share: number; status: string }[];
};

export type Feed = {
  updated: string;
  data_through: string;
  market: Market;
  evidence: {
    purchases: number;
    alerts: number;
    alerts_per_week: number;
    first: string;
    last: string;
    table: EvidenceRow[];
    /** Plain gains after buying, for the alerts and for similar shares: made money, not "beat others". */
    profit?: Record<string, { n: number; alerts: { gained: number }; twins: { gained: number }; difference?: { gained: number; by_year: { gained: [number, number] } } }>;
    case?: Record<string, { n: number; beat: number; lo: number; hi: number }>; // a year later, by fact
  };
  alerts: Alert[];
  yields: [day: string, m3: number, y2: number, y10: number, y30: number][];
  investors: Investor[];
  economy: Gauge[];
};

/** One official figure; change is against the same month a year earlier. */
export type Gauge = {
  id: string;
  group: "demand" | "supply" | "jobs" | "money" | "spain";
  name: string;
  source: string;
  unit: "$" | "" | "index" | "months";
  month: string;
  value: number;
  change: number;
  usual: number;
  low: number;
  high: number;
  level: 0 | 1 | 2;
  history: [month: string, value: number][];
};

export type Move = "new" | "sold out" | "more" | "less";
export type Investor = {
  id: string;
  name: string;
  person: string;
  period: string;
  filed: string;
  url: string;
  total: number;
  positions: number;
  top: { name: string; value: number; share: number }[];
  compared?: boolean; // false or missing: no earlier report was read
  held: [name: string, value: number, kind?: Move, change?: number | null][];
  moves: { name: string; kind: Move; value: number; change: number | null }[];
  gone?: [name: string, value: number, change: number | null][]; // sold, and too small now for `held`
};
