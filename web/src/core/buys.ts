/** The table of all insider purchases: its rows, and filters that live in the page address. */
import { useQuery } from "@tanstack/react-query";
import { addDays } from "./format";

export type Buy = { filed: string; traded: string; ticker: string; company: string; industry: string | null; person: string; role: string; value: number; price: number; unusual: 0 | 1; cik: number; accession: string };
export const reportUrl = (b: Buy) => `https://www.sec.gov/Archives/edgar/data/${b.cik}/${b.accession.replaceAll("-", "")}/${b.accession}-index.htm`;

export type Filter = { find: string; industry: string; min: string; days: string; unusual: string };
const START: Filter = { find: "", industry: "", min: "100000", days: "90", unusual: "" };
export const readFilter = (key = ""): Filter => ({ ...START, ...Object.fromEntries(new URLSearchParams(key)) });
export const filterId = (f: Partial<Filter>) => {
  const changed = Object.entries({ ...START, ...f }).filter(([k, v]) => v !== START[k as keyof Filter]);
  return `purchases${changed.length ? `:${new URLSearchParams(changed)}` : ""}`;
};
/** "OXY, INTC" finds both, so two companies can be put side by side. */
export function pick(rows: Buy[], f: Filter, asOf: string) {
  const words = f.find.toLowerCase().split(",").map((w) => w.trim()).filter(Boolean);
  const from = f.days ? addDays(asOf, -Number(f.days)) : "";
  const hit = (b: Buy) => words.some((w) => b.ticker.toLowerCase() === w || (w.length > 2 && `${b.company} ${b.person}`.toLowerCase().includes(w)));
  return rows.filter((b) => b.filed <= asOf && b.filed >= from && b.value >= Number(f.min) && (!f.industry || b.industry === f.industry) && (!f.unusual || b.unusual) && (!words.length || hit(b)));
}

/** What was on file on a chosen day. The company list only knows today, so later purchases are taken out. */
export function onFile(row: [name: string, last?: string, best?: number] | undefined, buys: Buy[], asOf: string) {
  const [, last, best] = row ?? [];
  const later = buys.filter((b) => b.filed > asOf);
  if (!last || last <= asOf) return { last, best, known: true };
  return { last: buys.find((b) => b.filed <= asOf)?.filed, best: later.every((b) => b.value < (best ?? 0)) ? best : undefined, known: false };
}

type File = { since: string; through: string; columns: (keyof Buy)[]; rows: (string | number | null)[][] };

/** Every insider purchase since the daily files begin. Loaded only when somebody asks for it. */
export const usePurchases = () =>
  useQuery({ queryKey: ["purchases"], staleTime: Infinity, queryFn: async ({ signal }) => {
    const r = await fetch(`${import.meta.env.BASE_URL}data/purchases.json`, { signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const f = (await r.json()) as File;
    return { ...f, rows: f.rows.map((row) => Object.fromEntries(f.columns.map((c, i) => [c, row[i]])) as unknown as Buy) };
  } });
