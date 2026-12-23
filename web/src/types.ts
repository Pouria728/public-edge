export type Rule = "top_exec" | "record" | "group" | "comeback";

export type Purchase = {
  name: string;
  role: string;
  bought: string;
  value: number;
  price: number;
  url: string;
};

export type Alert = {
  id: string;
  date: string;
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
  };
  alerts: Alert[];
};
