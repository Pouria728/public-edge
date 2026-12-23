import { useQuery } from "@tanstack/react-query";
import { day, money, percent } from "../core/format";
import { drivers } from "../core/drivers";
import { sameName } from "../core/ideas";
import { useStore } from "../core/store";
import { usePicture } from "../core/useWorld";
import { Glyph } from "../map/shapes";
import { Fact, Out, Section, SignalRow } from "./parts";

type File = { through: string; companies: Record<string, [name: string, last?: string, best?: number]>; groups?: Record<string, string> };
/** Every US company with insider reports. Loaded only when someone searches or opens one. */
export const useCompanies = (enabled = true) =>
  useQuery({ queryKey: ["companies"], enabled, staleTime: Infinity, queryFn: async ({ signal }) => {
    const r = await fetch(`${import.meta.env.BASE_URL}data/companies.json`, { signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()) as File;
  } });

/** What would otherwise take a search in several SEC systems, for one company. */
export function CompanyFile({ ticker, except }: { ticker: string; except?: string }) {
  const { q, all } = usePicture();
  const { select } = useStore();
  const file = useCompanies();
  const row = file.data?.companies[ticker];
  const name = row ? sameName(row[0]) : "";
  const funds = q.insider.data?.investors ?? [];
  const owners = name ? funds.flatMap((f) => { const h = f.held.find((x) => sameName(x[0]) === name); return h ? [{ f, value: h[1] }] : []; }) : [];
  const alerts = all.filter((x) => x.layer === "insider" && x.data.ticker === ticker && x.id !== except);
  return (
    <Section title="On file" aside={<Out href={`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${encodeURIComponent(ticker)}&type=10-&count=20`}>Official reports</Out>}>
      <dl className="facts">
        <Fact label="Last insider purchase">{row?.[1] ? day(row[1]) : file.isPending ? "Loading" : "None on file"}</Fact>
        <Fact label="Largest in 20 years">{row?.[2] ? money(row[2]) : "None on file"}</Fact>
      </dl>
      {owners.map(({ f, value }) => (
        <button key={f.id} className="pair own" onClick={() => select(`fund:${f.id}`)}><span>{f.name} owns it<small>{f.person}</small></span><span className="num">{money(value)}<small>{percent(value / f.total)} of its portfolio</small></span></button>
      ))}
      <p className="hint">{funds.length ? (owners.length ? "" : `We did not find it among the 150 largest holdings of the ${funds.length} investors we follow. `) : "Large investors' holdings are added by the next nightly update. "}{file.data && `Insider records to ${day(file.data.through)}.`}</p>
      {alerts.map((o) => <SignalRow key={o.id} s={o} />)}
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
