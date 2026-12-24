import { useMemo, type ReactNode } from "react";
import { MultiSelect } from "@mantine/core";
import { usePurchases } from "../core/buys";
import { INDUSTRY } from "../core/drivers";
import { addDays, day, money, percent } from "../core/format";
import { sameName } from "../core/ideas";
import { useStore } from "../core/store";
import { usePicture } from "../core/useWorld";
import { lastMove, useCompanies } from "./Company";
import { Section } from "./parts";
import { Books, PriceRace } from "./TradingView";

/** Two or three companies side by side: what their bosses and the large investors did, prices and books. */
export default function Versus({ list }: { list: string }) {
  const { refine, select } = useStore();
  const { q, all, asOf } = usePicture();
  const file = useCompanies();
  const buys = usePurchases();
  const known = file.data?.companies;
  const tickers = list.split(",").filter((t) => t && (!known || known[t])).slice(0, 3);
  const options = useMemo(() => Object.entries(known ?? {}).map(([value, c]) => ({ value, label: `${c[0]} (${value})` })), [known]);
  const funds = (q.insider.data?.investors ?? []).filter((f) => f.filed <= asOf);
  const year = addDays(asOf, -365);

  const columns = tickers.map((t) => {
    const c = known?.[t];
    const name = c ? sameName(c[0]) : "";
    const bought = (buys.data?.rows ?? []).filter((b) => b.ticker === t && b.filed <= asOf && b.filed > year);
    const alerts = all.filter((s) => s.layer === "insider" && s.data.ticker === t && s.time <= asOf && s.time > year);
    const group = file.data?.groups?.[t];
    return {
      t, name: c?.[0] ?? t, industry: group ? INDUSTRY[group] : "Not named", alerts: alerts.length,
      people: new Set(bought.map((b) => b.person)).size, spent: bought.reduce((n, b) => n + b.value, 0), last: c?.[1], best: c?.[2],
      owners: new Map(funds.map((f) => {
        const h = name ? f.held.find((x) => sameName(x[0]) === name) : undefined;
        const gone = !h && name && f.moves.some((m) => m.kind === "sold out" && sameName(m.name) === name);
        return [f.id, h ? { value: h[1], share: h[1] / f.total, move: lastMove(f, name) } : gone ? { value: 0, share: 0, move: "Sold all" } : null] as const;
      })),
    };
  });
  const held = funds.filter((f) => columns.some((c) => c.owners.get(f.id)));
  const row = (label: string, cell: (c: (typeof columns)[number]) => ReactNode) => <tr key={label}><th scope="row">{label}</th>{columns.map((c) => <td key={c.t}>{cell(c)}</td>)}</tr>;
  const pending = file.isPending || buys.isPending;
  return (
    <>
      <header className="subject">
        <p>Companies</p>
        <h2>{columns.length > 1 ? columns.map((c) => c.name).join(" and ") : "Compare companies"}</h2>
      </header>
      <MultiSelect className="pick" size="xs" label="Two or three companies" placeholder={tickers.length < 3 ? "Add by name or ticker" : ""} searchable clearable hidePickedOptions limit={30} maxValues={3} data={options} value={known ? tickers : []}
        disabled={!known} nothingFoundMessage="No US company by that name" onChange={(v) => refine(`versus:${v.join(",")}`)} />
      {file.isError ? <p className="empty">The list of companies could not be loaded.</p> : pending ? <p className="empty" role="status">Loading</p> : columns.length < 2 ? <p className="empty">Choose {columns.length ? "one more company" : "two companies"} to put side by side.</p> : (
        <>
          <Section title="Side by side" aside={<span>Year to {day(asOf)}</span>}>
            <div className="versus-box">
              <table className="versus">
                <thead><tr><td />{columns.map((c) => <th key={c.t} scope="col"><button className="link" onClick={() => select(`stock:${c.t}`)}>{c.t}</button></th>)}</tr></thead>
                <tbody>
                  {row("Industry", (c) => c.industry)}
                  {row("Bosses who bought", (c) => c.people || "None")}
                  {row("What they paid", (c) => (c.spent ? money(c.spent) : "None"))}
                  {row("Unusual purchases", (c) => <span className={`l${c.alerts ? 1 : 0}`}>{c.alerts || "None"}</span>)}
                  {row("Last purchase on file", (c) => (c.last ? day(c.last) : "None"))}
                  {row("Largest since 2006", (c) => (c.best ? money(c.best) : "None"))}
                  {held.map((f) => row(f.name, (c) => { const o = c.owners.get(f.id); return o ? <>{o.value ? money(o.value) : "Nothing left"}<small className="under">{[o.move, o.value ? `${o.share < 0.01 ? "Under 1%" : percent(o.share)} of its portfolio` : ""].filter(Boolean).join(". ")}</small></> : <span className="faint">Not found</span>; }))}
                </tbody>
              </table>
            </div>
            <p className="hint">{held.length ? `Portfolios on ${day(held[0].period)}, the newest that large investors had to publish. "Not found" means it is not among the 150 largest holdings we read. ` : "None of the large investors we follow holds these among its 150 largest. "}Purchases under $10k and plans fixed in advance are left out.</p>
          </Section>
          <Section title="Price, last 12 months" aside={<span>Gain since the start, TradingView</span>}><PriceRace tickers={tickers.join(",")} /></Section>
          <div className="columns">{tickers.map((t) => <Section key={t} title={`The books of ${t}`} aside={<span>TradingView</span>}><Books ticker={t} /></Section>)}</div>
          <p className="hint">Companies in different industries, or of very different size, are hard to compare. Look at how each changed, not only at who is larger. Facts, not advice.</p>
        </>
      )}
    </>
  );
}
