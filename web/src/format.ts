import type { EvidenceRow, Feed } from "./types";

const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);

export const day = (iso: string) =>
  utc(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const month = (ym: string) =>
  utc(`${ym}-01`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

export const money = (x: number) =>
  x >= 999_500 ? `$${(x / 1e6).toFixed(1)}M` : `$${Math.round(x / 1e3).toLocaleString("en-US")}k`;

export const percent = (x: number) => `${Math.round(x * 100)}%`;

export const evidence = (
  feed: Feed,
  rule: EvidenceRow["rule"],
  window: EvidenceRow["window"],
  period: EvidenceRow["period"] = "all",
) => feed.evidence.table.find((r) => r.rule === rule && r.window === window && r.period === period);

export const addDays = (iso: string, n: number) => new Date(utc(iso).getTime() + n * 864e5).toISOString().slice(0, 10);

export const shortDay = (iso: string) =>
  utc(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
