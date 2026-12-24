import { useMemo, type ReactNode } from "react";
import { MultiSelect, type ComboboxItem, type OptionsFilter } from "@mantine/core";
import { onFile, usePurchases } from "../core/buys";
import { INDUSTRY } from "../core/drivers";
import { addDays, day, money, percent } from "../core/format";
import { sameName } from "../core/ideas";
import { useStore } from "../core/store";
import { usePicture } from "../core/useWorld";
import { fileTicker, stake, useCompanies } from "./Company";
import { Section } from "./parts";
import { Books, PriceRace } from "./TradingView";

/** "XOM" means Exxon before MXOM, and "exx" Exxon before a name that only contains it. */
const ranked: OptionsFilter = ({ options, search, limit }) => {
  const s = search.trim().toLowerCase();
  const rank = (o: ComboboxItem) => { const t = o.value.toLowerCase(), n = o.label.toLowerCase(); return t === s ? 0 : t.startsWith(s) ? 1 : n.startsWith(s) ? 2 : n.includes(` ${s}`) ? 3 : n.includes(s) ? 4 : 9; };
  return (options as ComboboxItem[]).map((o) => [rank(o), o] as const).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0] || a[1].label.length - b[1].label.length).slice(0, limit).map(([, o]) => o);
};

/** Two or three companies side by side: what their bosses and the large investors did, prices and books. */
export default function Versus({ list }: { list: string }) {
  const { refine, select, wide } = useStore();
  const { q, all, asOf } = usePicture();
  const file = useCompanies();
  const buys = usePurchases();
  const known = file.data?.companies;
  const asked = [...new Set(list.split(",").filter(Boolean))];
  const tickers = asked.filter((t) => !known || known[t]).slice(0, 3);
  const unknown = known ? asked.filter((t) => !known[t]) : [], extra = asked.filter((t) => known?.[t]).slice(3);
  const options = useMemo(() => Object.entries(known ?? {}).map(([value, c]) => ({ value, label: `${c[0]} (${value})` })), [known]);
  const funds = (q.insider.data?.investors ?? []).filter((f) => f.filed <= asOf);
  const year = addDays(asOf, -365);

  const columns = tickers.map((t) => {
    const c = known?.[t];
    const name = c ? sameName(c[0]) : "";
    const every = (buys.data?.rows ?? []).filter((b) => b.ticker === fileTicker(t));
    const seen = onFile(c, every, asOf);
    const bought = every.filter((b) => b.filed <= asOf && b.filed > year);
    const alerts = all.filter((s) => s.layer === "insider" && s.data.ticker === fileTicker(t) && s.time <= asOf && s.time > year);
    const group = file.data?.groups?.[t];
    return {
      t, name: c?.[0] ?? t, industry: group ? INDUSTRY[group] : "Not named", alerts: alerts.length,
      people: new Set(bought.map((b) => b.person)).size, spent: bought.reduce((n, b) => n + b.value, 0), last: seen.last, best: seen.best, none: seen.known ? "None" : "Not known for this day",
      owners: new Map(funds.map((f) => {
        const s = name ? stake(f, name) : null;
        return [f.id, s && { ...s, share: s.value / f.total }] as const;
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
      <MultiSelect className="pick" size="xs" label="Two or three companies" placeholder={tickers.length < 3 ? "Add by name or ticker" : ""} searchable clearable hidePickedOptions filter={ranked} selectFirstOptionOnChange limit={30} maxValues={3} data={options} value={known ? tickers : []}
        disabled={!known} nothingFoundMessage="No US company by that name" onChange={(v) => refine(`versus:${v.join(",")}`)} />
      {(unknown.length > 0 || extra.length > 0) && <p className="hint" role="status">{unknown.length > 0 && `We know no US company with the ticker ${unknown.join(", ")}. `}{extra.length > 0 && `Three fit side by side, so ${extra.join(", ")} is left out.`}</p>}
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
                  {row("Last purchase on file", (c) => (c.last ? day(c.last) : c.none))}
                  {row("Largest since 2006", (c) => (c.best ? money(c.best) : c.none))}
                  {held.map((f) => row(f.name, (c) => { const o = c.owners.get(f.id); return o ? <>{o.value ? money(o.value) : o.left ? "Some left" : "Nothing left"}<small className="under">{[o.move, o.value ? `${o.share < 0.01 ? "Under 1%" : percent(o.share)} of its portfolio` : ""].filter(Boolean).join(". ")}</small></> : <span className="faint">Not found</span>; }))}
                </tbody>
              </table>
            </div>
            <p className="hint">{held.length ? `Portfolios on ${day(held[0].period)}, the newest that large investors had to publish. "Not found" means it is not among the 150 largest holdings we read. ` : "None of the large investors we follow holds these among its 150 largest. "}Purchases under $10k and plans fixed in advance are left out.</p>
          </Section>
          <Section title="Price, last 12 months" aside={<span>Gain since the start, TradingView</span>}><PriceRace key={wide ? "wide" : "narrow"} tickers={tickers.join(",")} /></Section>
          <div className="columns">{tickers.map((t) => <Section key={t} title={`The books of ${t}`} aside={<span>TradingView</span>}><Books ticker={t} /></Section>)}</div>
          <p className="hint">Companies in different industries, or of very different size, are hard to compare. Look at how each changed, not only at who is larger. Facts, not advice.</p>
        </>
      )}
    </>
  );
}
