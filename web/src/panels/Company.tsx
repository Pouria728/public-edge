import { useQuery } from "@tanstack/react-query";
import { day, money, percent } from "../core/format";
import { sameName } from "../core/ideas";
import { useStore } from "../core/store";
import { usePicture } from "../core/useWorld";
import { Fact, Out, Section, SignalRow } from "./parts";

type File = { through: string; companies: Record<string, [name: string, last?: string, best?: number]> };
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
        <button key={f.id} className="pair own" onClick={() => select(`fund:${f.id}`)}><span>{f.name} owns it<small>{f.person}</small></span><span className="num">{money(value)}<small>{percent(value / f.total)} of its shares</small></span></button>
      ))}
      <p className="hint">{funds.length ? (owners.length ? "" : `None of the ${funds.length} investors we follow has it among their 150 largest holdings. `) : "Large investors' holdings are added by the next nightly update. "}{file.data && `Insider records to ${day(file.data.through)}.`}</p>
      {alerts.map((o) => <SignalRow key={o.id} s={o} />)}
    </Section>
  );
}
