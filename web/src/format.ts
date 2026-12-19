export const pct = (x: number | null | undefined, digits = 1) =>
  x == null || Number.isNaN(x) ? "n/a" : `${x >= 0 ? "+" : ""}${(x * 100).toFixed(digits)}%`;

export const share = (x: number | null | undefined) =>
  x == null || Number.isNaN(x) ? "n/a" : `${Math.round(x * 100)}%`;

export const num = (x: number) => x.toLocaleString("en-US");

export const money = (x: number) =>
  x >= 1e9
    ? `$${(x / 1e9).toFixed(1)}B`
    : x >= 1e6
      ? `$${(x / 1e6).toFixed(1)}M`
      : `$${Math.round(x / 1e3)}k`;

export const tone = (x: number | null | undefined) =>
  x == null || Number.isNaN(x) ? "" : x > 0 ? "pos" : x < 0 ? "neg" : "";

export const edgarUrl = (cik: string) =>
  `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}&type=4&owner=include&count=40`;
