import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { day, money, percent, shortDay, signed } from "../core/format";
import type { Investor } from "../types";
import { drivers, exposed } from "../core/drivers";
import { sameName } from "../core/ideas";
import { useStore } from "../core/store";
import { usePicture } from "../core/useWorld";
import { Glyph } from "../map/shapes";
import { filterId, reportUrl, usePurchases } from "../core/buys";
import { Fact, Out, Section, SignalRow } from "./parts";

type File = { through: string; companies: Record<string, [name: string, last?: string, best?: number]>; groups?: Record<string, string> };
/** Every US company with insider reports. Loaded only when someone searches or opens one. */
export const useCompanies = (enabled = true) =>
  useQuery({ queryKey: ["companies"], enabled, staleTime: Infinity, queryFn: async ({ signal }) => {
    const r = await fetch(`${import.meta.env.BASE_URL}data/companies.json`, { signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()) as File;
  } });

const HOLDING = { new: "New this quarter", more: "Bought more", less: "Sold some", "sold out": "Sold all" };
/** What a fund did with a position in its last reported quarter, if we know. */
export function lastMove(f: Investor, name: string): string {
  const h = f.held.find((x) => sameName(x[0]) === name);
  const m = h?.[2] ? { kind: h[2], change: h[3] } : f.moves.find((x) => sameName(x.name) === name);
  if (m) return `${HOLDING[m.kind]}${m.change != null ? `, ${signed(m.change)} shares` : ""}`;
  return f.compared ? "No real change in the quarter" : "";
}

/** What would otherwise take a search in several SEC systems, for one company. */
export function CompanyFile({ ticker, except }: { ticker: string; except?: string }) {
  const { q, all } = usePicture();
  const { select } = useStore();
  const file = useCompanies();
  const row = file.data?.companies[ticker];
  const name = row ? sameName(row[0]) : "";
  const funds = q.insider.data?.investors ?? [];
  const owners = name ? funds.flatMap((f) => { const h = f.held.find((x) => sameName(x[0]) === name); return h ? [{ f, value: h[1] }] : []; }) : [];
  const sold = name ? funds.flatMap((f) => (owners.some((o) => o.f === f) ? [] : f.moves.filter((m) => m.kind === "sold out" && sameName(m.name) === name).map((m) => ({ f, m })))) : [];
  const purchases = usePurchases();
  const buys = purchases.data?.rows.filter((b) => b.ticker === ticker) ?? [];
  const alerts = all.filter((x) => x.layer === "insider" && x.data.ticker === ticker && x.id !== except);
  return (
    <Section title="On file" aside={<Out href={`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${encodeURIComponent(ticker)}&type=10-&count=20`}>Yearly and quarterly reports</Out>}>
      <dl className="facts">
        <Fact label="Last insider purchase">{row?.[1] ? day(row[1]) : file.isPending ? "Loading" : "None on file"}</Fact>
        <Fact label="Largest single purchase since 2006">{row?.[2] ? money(row[2]) : "None on file"}</Fact>
      </dl>
      {owners.map(({ f, value }) => (
        <button key={f.id} className="pair own" onClick={() => select(`fund:${f.id}`)}><span>{f.name} owns it<small>{lastMove(f, name) || f.person}</small></span><span className="num">{money(value)}<small>{value / f.total < 0.01 ? "under 1%" : percent(value / f.total)} of its portfolio</small></span></button>
      ))}
      {sold.map(({ f, m }) => (
        <button key={f.id} className="pair own" onClick={() => select(`fund:${f.id}`)}><span>{f.name} sold all of it<small>{f.person}</small></span><span className="num">{"\u2212"}{money(Math.abs(m.value))}</span></button>
      ))}
      <p className="hint">{funds.length ? (owners.length ? "" : `We did not find it among the 150 largest holdings of the ${funds.length} investors we follow. `) : "Large investors' holdings are added by the next nightly update. "}{file.data && `Insider records to ${day(file.data.through)}.`}</p>
      {alerts.map((o) => <SignalRow key={o.id} s={o} />)}
      <h4>Purchases by insiders <a href={`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${encodeURIComponent(ticker)}&type=4&owner=only&count=40`} target="_blank" rel="noreferrer">All insider reports</a></h4>
      {buys.slice(0, 6).map((b) => (
        <div key={b.accession} className="pair">
          <span><Out href={reportUrl(b)}>{b.person}</Out><small>{b.role}, reported {shortDay(b.filed)}</small></span>
          <span className="num">{money(b.value)}<small>at ${b.price.toLocaleString("en-US")}, {shortDay(b.traded)}</small></span>
        </div>
      ))}
      {!buys.length && <p className="empty">{purchases.isPending ? "Loading" : purchases.isError ? "The list could not be loaded." : `None over $10k since ${day(purchases.data.since)}.`}</p>}
      {buys.length > 6 && <button className="link" onClick={() => select(filterId({ find: ticker, min: "10000", days: "365" }))}>See all {buys.length}</button>}
      <p className="hint">Insiders are the directors and executives of a company. Large owners who are neither are not counted. Their buying is a reason to look closer, not to buy: in our 20-year test, following it beat similar shares about half the time.</p>
    </Section>
  );
}

/** Companies whose industry lives from what passes a strait: where a disturbance may show next. */
export function Exposed({ passage }: { passage: string }) {
  const { q } = usePicture();
  const { select } = useStore();
  const groups = exposed(passage);
  const file = useCompanies(groups.length > 0).data;
  const rows = useMemo(() => {
    if (!file?.groups || !groups.length) return [];
    const held = new Map<string, number>();
    for (const f of q.insider.data?.investors ?? []) for (const [n, v] of f.held) held.set(sameName(n), (held.get(sameName(n)) ?? 0) + v);
    return Object.entries(file.groups).filter(([t, g]) => file.companies[t] && groups.some((x) => x.group === g))
      .map(([t]) => ({ t, name: file.companies[t][0], last: file.companies[t][1], held: held.get(sameName(file.companies[t][0])) ?? 0 }))
      .sort((a, b) => b.held - a.held || (b.last ?? "").localeCompare(a.last ?? ""));
  }, [file, q.insider.data, passage]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rows.length) return null;
  return (
    <Section title="Companies that feel it" aside={<span>{rows.length} US-listed, {groups[0].industry}</span>}>
      {rows.slice(0, 6).map((r) => (
        <button key={r.t} className="pair own" onClick={() => select(`stock:${r.t}`)}><span>{r.name} ({r.t})<small>{r.last ? `Last insider purchase ${day(r.last)}` : "No insider purchase on file"}</small></span><span className="num">{r.held ? money(r.held) : ""}{r.held > 0 && <small>held by big investors</small>}</span></button>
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
  const found = drivers(useCompanies().data?.groups?.[ticker], bets, states, q.insider.data?.economy ?? [], q.insider.data?.yields ?? []);
  if (!found) return null;
  return (
    <Section title="What moves its business" aside={<span>Industry: {found.industry}</span>}>
      <p>{found.why}</p>
      {found.list.map((d) => {
        const body = <><Glyph layer={d.id?.startsWith("passage") ? "shipping" : "money"} level={d.level} /><span className="row-main"><span className="row-title">{d.name}</span><span className="row-sub">{d.text}</span></span><span className={`metric l${d.level}`}>{d.value}</span></>;
        return d.id ? <button key={d.name} className="row" onClick={() => select(d.id)}>{body}</button> : <div key={d.name} className="row still">{body}</div>;
      })}
      <p className="hint">Chosen by the industry code in its SEC filings. One company can differ from its industry, and its shares can ignore all of this.</p>
    </Section>
  );
}
