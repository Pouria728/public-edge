import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { day, money, nearDay, percent } from "../core/format";
import type { Investor } from "../types";
import { drivers, exposed, lookAt } from "../core/drivers";
import { sameName } from "../core/ideas";
import { useStore } from "../core/store";
import { usePicture } from "../core/useWorld";
import { Glyph } from "../map/shapes";
import { filterId, onFile, reportUrl, usePurchases } from "../core/buys";
import { dealWords, deals } from "../core/quarter";
import { Fact, Out, Section, SignalRow } from "./parts";

type File = { through: string; companies: Record<string, [name: string, last?: string, best?: number]>; groups?: Record<string, string> };
/** Every US company with insider reports. Loaded only when someone searches or opens one. */
export const useCompanies = (enabled = true) =>
  useQuery({ queryKey: ["companies"], enabled, staleTime: Infinity, queryFn: async ({ signal }) => {
    const r = await fetch(`${import.meta.env.BASE_URL}data/companies.json`, { signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const file = (await r.json()) as File;
    for (const [t, main] of Object.entries(TWIN)) if (file.companies[main]) { file.companies[t] = file.companies[main]; if (file.groups?.[main]) file.groups[t] = file.groups[main]; }
    return file;
  } });

/** A second share class of the same company. Its reports are filed under the first ticker. */
const TWIN: Record<string, string> = { GOOG: "GOOGL", FOX: "FOXA", NWS: "NWSA", UA: "UAA", "BRK.A": "BRK.B", "LEN.B": "LEN" };
export const fileTicker = (t: string) => TWIN[t] ?? t;

/** The ticker of a company as large investors' reports name it. */
export function useTickerOf() {
  const companies = useCompanies().data?.companies;
  return useMemo(() => {
    const all = new Map<string, string>();
    for (const [t, c] of Object.entries(companies ?? {})) if (!TWIN[t] && !all.has(sameName(c[0]))) all.set(sameName(c[0]), t);
    return (name: string) => all.get(sameName(name));
  }, [companies]);
}

/** What a fund holds of a company, and what it did with it in its last reported quarter. */
export function stake(f: Investor, name: string): { value: number; left: boolean; move: string } | null {
  const h = f.held.find((x) => sameName(x[0]) === name), d = deals(f).get(name);
  if (!h && !d) return null;
  // Part of it was sold and the rest is too small for the list: that is not "nothing left".
  return { value: h?.[1] ?? 0, left: !!h || d?.kind !== "sold out", move: d ? dealWords(d) : f.compared ? "No real change in the quarter" : "" };
}

/** What would otherwise take a search in several SEC systems, for one company. */
export function CompanyFile({ ticker, except }: { ticker: string; except?: string }) {
  const { q, all, asOf } = usePicture();
  const { select, back } = useStore();
  const file = useCompanies();
  const row = file.data?.companies[ticker];
  const name = row ? sameName(row[0]) : "";
  const funds = (q.insider.data?.investors ?? []).filter((f) => f.filed <= asOf);
  const known = name ? funds.flatMap((f) => { const s = stake(f, name); return s ? [{ f, ...s }] : []; }) : [];
  const owners = known.filter((o) => o.value), sold = known.filter((o) => !o.value);
  const purchases = usePurchases();
  const buys = purchases.data?.rows.filter((b) => b.ticker === fileTicker(ticker)) ?? [];
  const seen = onFile(row, buys, asOf);
  const shown = buys.filter((b) => b.filed <= asOf);
  const alerts = all.filter((x) => x.layer === "insider" && x.data.ticker === fileTicker(ticker) && x.id !== except && x.time <= asOf);
  return (
    <Section title="On file" aside={<Out href={`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${encodeURIComponent(ticker)}&type=10-&count=20`}>Yearly and quarterly reports</Out>}>
      <dl className="facts">
        <Fact label="Last insider purchase">{seen.last ? day(seen.last) : file.isPending || purchases.isPending ? "Loading" : !seen.known ? "Not known for this day" : "None on file"}</Fact>
        <Fact label="Largest single purchase since 2006">{seen.best ? money(seen.best) : file.isPending || purchases.isPending ? "Loading" : !seen.known ? "Not known for this day" : "None on file"}</Fact>
      </dl>
      {owners.map(({ f, value, move }) => (
        <button key={f.id} className="pair own" onClick={() => select(`fund:${f.id}`)}><span>{f.name} owns it<small>{move || f.person}</small></span><span className="num">{money(value)}<small>{value / f.total < 0.01 ? "under 1%" : percent(value / f.total)} of its portfolio</small></span></button>
      ))}
      {sold.map(({ f, move, left }) => (
        <button key={f.id} className="pair own" onClick={() => select(`fund:${f.id}`)}><span>{f.name} {left ? "still owns some" : "owned it"}<small>{left ? "Not among its 150 largest holdings" : f.person}</small></span><span className="num">{move.split(",")[0]}{left && <small>{move.split(", ")[1]}</small>}</span></button>
      ))}
      <p className="hint">{funds.length ? (owners.length ? "" : `We did not find it among the 150 largest holdings of the ${funds.length} investors we follow. `) : back ? "The portfolio reports we hold came out after this day. " : "Large investors' holdings are added by the next nightly update. "}{file.data && `Insider records to ${day(file.data.through)}.`}</p>
      {alerts.map((o) => <SignalRow key={o.id} s={o} />)}
      <h4>Purchases by insiders <a href={`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${encodeURIComponent(ticker)}&type=4&owner=only&count=40`} target="_blank" rel="noreferrer">All insider reports</a></h4>
      {shown.slice(0, 6).map((b) => (
        <div key={b.accession} className="pair">
          <span><Out href={reportUrl(b)}>{b.person}</Out><small>{b.role}, reported {nearDay(b.filed, asOf)}</small></span>
          <span className="num">{money(b.value)}<small>at ${b.price.toLocaleString("en-US")}, {nearDay(b.traded, asOf)}</small></span>
        </div>
      ))}
      {!shown.length && <p className="empty">{purchases.isPending ? "Loading" : purchases.isError ? "The list could not be loaded." : `None over $10k since ${day(purchases.data.since)}.`}</p>}
      {shown.length > 6 && <button className="link" onClick={() => select(filterId({ find: fileTicker(ticker), min: "10000", days: "365" }))}>See all {shown.length}</button>}
      <p className="hint">Insiders are the directors and executives of a company. Large owners who are neither are not counted. Their buying is a reason to look closer, not to buy: in our 20-year test, following it beat similar shares about half the time.</p>
    </Section>
  );
}

/** Companies whose industry lives from what passes a strait: where a disturbance may show next. */
export function Exposed({ passage }: { passage: string }) {
  const { q, asOf } = usePicture();
  const { select } = useStore();
  const groups = exposed(passage);
  const file = useCompanies(groups.length > 0).data;
  const rows = useMemo(() => {
    if (!file?.groups || !groups.length) return [];
    const held = new Map<string, number>();
    for (const f of q.insider.data?.investors ?? []) if (f.filed <= asOf) for (const [n, v] of f.held) held.set(sameName(n), (held.get(sameName(n)) ?? 0) + v);
    return Object.entries(file.groups).filter(([t, g]) => !TWIN[t] && file.companies[t] && groups.some((x) => x.group === g))
      .map(([t]) => ({ t, name: file.companies[t][0], last: file.companies[t][1], held: held.get(sameName(file.companies[t][0])) ?? 0 }))
      .sort((a, b) => b.held - a.held || (b.last ?? "").localeCompare(a.last ?? ""));
  }, [file, q.insider.data, passage, asOf]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rows.length) return null;
  return (
    <Section title="Companies that feel it" aside={<span>{rows.length} US-listed, {groups[0].industry}</span>}>
      {rows.slice(0, 6).map((r) => (
        <button key={r.t} className="pair own" onClick={() => select(`stock:${r.t}`)}><span>{r.name} ({r.t})<small>{!r.last ? "No insider purchase on file" : r.last <= asOf ? `Last insider purchase ${day(r.last)}` : r.t}</small></span><span className="num">{r.held ? money(r.held) : ""}{r.held > 0 && <small>held by big investors</small>}</span></button>
      ))}
      <button className="link" onClick={() => select(filterId({ industry: groups[0].group, min: "10000" }))}>Insider purchases in this industry</button>
      <p className="hint">Chosen by industry code only, those that big investors hold most first. A disturbance can help some of them and hurt others: oil sold elsewhere gets dearer when less passes here.</p>
    </Section>
  );
}

/** Ties a company to the ships, prices and spending its industry depends on. */
export function Drivers({ ticker }: { ticker: string }) {
  const { q, bets, states } = usePicture();
  const { select } = useStore();
  const file = useCompanies().data;
  const name = file?.companies[ticker]?.[0];
  const found = drivers(file?.groups?.[ticker], bets, states, q.insider.data?.economy ?? [], q.insider.data?.yields ?? []);
  if (!file || !name) return null;
  if (!found) return (
    <Section title="What moves its business">
      <p className="empty">We cannot say. The SEC names no industry for it, the company no longer trades, or its code covers too many kinds of business.</p>
      <p><Out href={`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${ticker}&type=10-K`}>Its annual reports at the SEC</Out></p>
    </Section>
  );
  const look = lookAt(name, found.look);
  return (
    <Section title="What moves its business" aside={<span>Industry: {found.industry}</span>}>
      <p>{found.why}</p>
      {found.list.map((d) => {
        const body = <><Glyph layer={d.id?.startsWith("passage") ? "shipping" : "money"} level={d.level} /><span className="row-main"><span className="row-title">{d.name}</span><span className="row-sub">{d.text}</span></span><span className={`metric l${d.level}`}>{d.value}</span></>;
        return d.id ? <button key={d.name} className="row" onClick={() => select(d.id)}>{body}</button> : <div key={d.name} className="row still">{body}</div>;
      })}
      {!found.measured && <p className="hint">Nothing we measure says much about this.</p>}
      {look && <p><Out href={look.href}>{look.label}</Out></p>}
      <p className="hint">Chosen by the industry code in its SEC filings. One company can differ from its industry, and its shares can ignore all of this.</p>
    </Section>
  );
}
