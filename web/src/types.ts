export type Summary = {
  horizon: string;
  n: number;
  mean_excess: number;
  median_excess: number;
  winsorized_mean: number;
  hit_rate: number;
  median_vs_smallcap: number | null;
  t_stat: number | null;
  period?: string;
  signal_year?: number;
};

export type FilterRow = {
  feature: string;
  group: string;
  disc_n: number;
  disc_median: number;
  disc_hit_rate: number;
  hold_n: number;
  hold_median: number;
  hold_hit_rate: number;
  hold_capped_mean: number;
  survives: boolean;
};

export type Overview = {
  generated: string;
  version: string;
  counts: {
    filings: number;
    transactions: number;
    purchases: number;
    sales: number;
    companies: number;
    insiders: number;
    signals: number;
    first_filing: string;
    last_filing: string;
  };
  flags: Record<string, number>;
  per_year: { year: number; purchases: number; sales: number; signals: number }[];
  backtest: {
    main: Summary[];
    by_period: Summary[];
    by_year: Summary[];
    coverage: Record<string, number>;
  };
  filters: {
    holdout_start: number;
    tested: number;
    singles: FilterRow[];
    survivors: FilterRow[];
  };
};

export type SignalRow = {
  id: number;
  ticker: string | null;
  name: string;
  cik: string;
  signal_date: string;
  first_trade_date: string;
  n_insiders: number;
  total_value: number;
  includes_ceo_or_cfo: boolean;
};
