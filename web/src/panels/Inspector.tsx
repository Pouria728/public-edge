import { has } from "../core/off";
import { lazy, Suspense, useMemo, useState } from "react";
import { ActionIcon, Button, CopyButton, Tooltip } from "@mantine/core";
import { AreaChart, BarChart, LineChart } from "@mantine/charts";
import { IconArrowLeft, IconArrowsDiagonal, IconArrowsDiagonalMinimize2, IconQuote, IconScale } from "@tabler/icons-react";
import type { DailyShips, PassageState, Signal } from "../core/model";
import { ago, count, day, fewer, money, nearDay, percent, portName, shortDay, shortName, signed } from "../core/format";
import { countryAt, km } from "../core/geo";
import { locate } from "../core/locate";
import { SOURCES, usePortCalls, type SourceId } from "../core/sources";
import { useStore } from "../core/store";
import { weekly } from "../core/unusual";
import { usePicture } from "../core/useWorld";
import { side } from "../core/words";
import { LESSON_FOR, LESSONS } from "../core/lessons";
import { betChain, passageChain } from "../core/chain";
import { ChainView } from "./Brief";
import { TheCase } from "./Case";
import Change from "./Change";
import { cite } from "../core/cite";
import { CompanyFile, Drivers, Exposed, useCompanies, useTickerOf } from "./Company";
import { dealWords } from "../core/quarter";
import { LessonCard } from "./Guide";
import { Follow } from "./MyList";
import { BetPast, PassagePast, PassageYears } from "./Past";
import { Glyph } from "../map/shapes";
import { passageHeat, type Heat } from "../core/heat";
import { HEAT } from "../map/shapes";
import { Fact, LevelTag, Out, Section, SignalRow } from "./parts";
import { Books, PriceChart } from "./TradingView";
import { Why } from "./Why";

const PurchaseTable = lazy(() => import("./Purchases"));
const Versus = lazy(() => import("./Versus"));
const Quarter = lazy(() => import("./Quarter"));
const Route = lazy(() => import("./Route"));
const Legal = lazy(() => import("./Legal"));
const Status = lazy(() => import("./Status"));

const Head = ({ kind, title, level, sub }: { kind: string; title: string; level?: Heat; sub?: string }) => (
  <header className="subject">
    <p>{kind}{level !== undefined && <LevelTag level={level} />}</p>
    <h2>{title}</h2>
    {sub && <p className="sub">{sub}</p>}
  </header>
);

function ShipChart({ days, range }: { days: DailyShips[]; range?: PassageState }) {
  const data = useMemo(() => {
    const t = weekly(days), k = weekly(days, "tanker"), c = weekly(days, "container");
    return days.map((d, i) => ({ date: shortDay(d.date), Tankers: +k[i].toFixed(1), Containers: +c[i].toFixed(1), Other: +(t[i] - k[i] - c[i]).toFixed(1) })).slice(6).filter((_, i, a) => (a.length - 1 - i) % 3 === 0);
  }, [days]);
  return (
    <AreaChart h={190} type="stacked" data={data} dataKey="date" withDots={false} withLegend curveType="linear" strokeWidth={1.2} fillOpacity={0.35} withGradient={false} gridAxis="none" valueFormatter={(v) => count(v)}
      xAxisProps={{ interval: Math.floor(data.length / 5) }} yAxisProps={{ width: 30 }}
      series={[{ name: "Tankers", color: "gray.3" }, { name: "Containers", color: "gray.5" }, { name: "Other", color: "gray.7" }]}
      referenceLines={range && [{ y: range.usual, color: "gray.4", label: "usual", labelPosition: "insideTopRight" }]} />
  );
}

/** What connects the layers: everything else we know about the same place. */
function Nearby({ id, radius = 600 }: { id: string; radius?: number }) {
  const pic = usePicture();
  const { select } = useStore();
  const here = locate(id, pic);
  const found = useMemo(() => {
    if (!here) return null;
    const near = <T extends { lat: number | null; lon: number | null }>(xs: T[], r: number) =>
      xs.flatMap((x) => (x.lat == null ? [] : [{ x, d: km(here, x) }])).filter((v) => v.d <= r).sort((a, b) => a.d - b.d);
    return {
      signals: near(pic.signals.filter((s) => s.id !== id), radius).sort((a, b) => b.x.level - a.x.level || a.d - b.d).slice(0, 8),
      ports: near((pic.q.ports.data ?? []).filter((p) => `port:${p.id}` !== id), radius / 2).sort((a, b) => b.x.ships - a.x.ships).slice(0, 5),
      country: countryAt(pic.shapes, here.lat, here.lon),
    };
  }, [here?.lat, here?.lon, pic.signals, pic.q.ports.data, pic.shapes, id, radius]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!found) return null;
  const c = found.country && pic.q.world.data?.countries[found.country];
  return (
    <Section title={`Within ${radius} km`} aside={c && <button className="link" onClick={() => select(`country:${found.country}`)}>Open {shortName(c.name)}</button>}>
      {found.signals.map(({ x, d }) => <SignalRow key={x.id} s={x} aside={`${Math.round(d)} km away`} />)}
      {found.ports.map(({ x, d }) => (
        <button key={x.id} className="row" onClick={() => select(`port:${x.id}`)}>
          <Glyph layer="ports" />
          <span className="row-main"><span className="row-title">{portName(x.name)}</span><span className="row-sub">{Math.round(d)} km away</span></span>
          <span className="metric l0">{count(x.ships / 365)}/day</span>
        </button>
      ))}
      {!found.signals.length && !found.ports.length && <p className="empty">Nothing else on record close to here in this period.</p>}
    </Section>
  );
}

const TheBooks = ({ ticker }: { ticker: string }) => (
  <Section title="The books">
    <p>Three questions to start with. Does it sell more each year (revenue)? Does it keep some of that (net income)? Could it repay what it owes (debt against cash)?</p>
    <Books ticker={ticker} />
  </Section>
);

const KIND: Record<string, string> = {
  top_exec: "a CEO or CFO spent over $1 million", record: "the purchase was the largest at that company", group: "three or more insiders bought within two weeks", comeback: "an insider bought for the first time in three years",
};
function Insider({ s }: { s: Signal & { layer: "insider" } }) {
  const a = s.data;
  const { q, asOf } = usePicture();
  const table = q.insider.data?.evidence.table;
  const row = (w: string) => table?.find((r) => r.rule === a.rules[0] && r.window === w && r.period === "all");
  const news = row("reaction"), year = row("12m");
  return (
    <>
      <Head kind="Insider buying" title={a.headline} level={s.level} sub={`First made public ${day(a.date)}${a.last > a.date ? `, last purchase added ${day(a.last)}` : ""}${a.place ? `. ${a.place.city}` : ""}`} />
      <TheCase alert={a} />
      <div className="columns">
        <Section title="Why it stands out">{a.reasons.map((r) => <p key={r}>{r}</p>)}</Section>
        <Section title={`${a.ticker} price`} aside={<Out href={`https://www.tradingview.com/symbols/${a.ticker}/`}>TradingView</Out>}><p className="hint">Move along the line to read the price on any day. The buttons go further back.</p><PriceChart ticker={a.ticker} /></Section>
        <TheBooks ticker={a.ticker} />
        <Section title="Who bought" aside={<span>Names open the SEC report</span>}>
          {a.purchases.map((p) => (
            <div key={p.url} className="pair">
              <span><Out href={p.url}>{p.name}</Out><small>{p.role}, reported {nearDay(p.filed, asOf)}</small></span>
              <span className="num">{money(p.value)}<small>at ${p.price.toLocaleString("en-US")}, {nearDay(p.bought, asOf)}</small></span>
            </div>
          ))}
          <p className="hint">Not every purchase is made on the open market. Some insiders take part in a share sale of the company itself; the SEC report says so in its notes.</p>
        </Section>
        {news && year && (
          <Section title="How earlier alerts of this kind ended">
            <p>A year later {percent(year.beat)} of {year.n.toLocaleString("en-US")} had done better than similar shares. {Math.abs(year.beat - 0.5) < 0.05 ? "That is close to a coin flip" : year.beat < 0.5 ? "That is worse than a coin flip" : "That is better than a coin flip"}, so an alert is no reason to buy.</p>
            <p className="hint">Counted: alerts since 2006 where {KIND[a.rules[0]] ?? "something unusual was bought"}. On the day of the news {percent(news.beat)} did better, but by the time you read it that day is over.</p>
          </Section>
        )}
        <CompanyFile ticker={a.ticker} except={s.id} />
        <Drivers ticker={a.ticker} />
        <Nearby id={s.id} />
      </div>
    </>
  );
}

function PassageView({ s }: { s: Signal & { layer: "shipping" } }) {
  const p = s.data;
  const { q, passages, states, bets, signals } = usePicture();
  const natureKnown = !!q.quakes.data && !!q.nature.data;
  const days = useMemo(() => {
    const d = passages.find((x) => x.passage.id === p.passage.id)!.days;
    const end = d.findIndex((x) => x.date === p.through);
    return d.slice(Math.max(0, end - 371), end + 1);
  }, [passages, p]);
  const chain = useMemo(() => passageChain(p, days, states, bets, signals, natureKnown), [p, days, states, bets, signals, natureKnown]);
  const kinds = (["tanker", "container"] as const).map((k) => {
    const w = weekly(days, k), h = w.slice(6, -7).sort((a, b) => a - b);
    return { k, now: w.at(-1)!, usual: p.lasting ? p.lasting[k] : h[Math.floor(h.length / 2)] };
  });
  return (
    <>
      <Head kind="Shipping passage" title={p.passage.name} level={passageHeat(p)} sub={s.detail} />
      <div className="columns">
        <Why p={p} />
        <ChainView chain={chain} />
        <PassageYears years={passages.find((x) => x.passage.id === p.passage.id)!.years} lasting={p.lasting} />
        <PassagePast p={p} />
        <Exposed passage={p.passage.name} />
        <Section title="Ships a day, one year" aside={<span>Weekly average to {shortDay(p.through)}</span>}
          take={{ about: p.passage.name, name: `${p.passage.name.toLowerCase().replace(/\W+/g, "-")}-ships`, source: "IMF PortWatch", rows: days.map((d) => ({ date: d.date, ships: d.total, tankers: d.tanker, container_ships: d.container })) }}><ShipChart days={days} range={p} /></Section>
        <Section title={p.lasting ? `Compared with ${p.lasting.from} to ${p.lasting.to}` : "Compared with its own year"}>
          <dl className="facts">
            <Fact label="Last week">{count(p.now)}</Fact><Fact label="Usual">{count(p.usual)}</Fact>
            <Fact label={p.lasting ? "95% of the past year's weeks" : "Normal range"}>{count(p.low)} to {count(p.high)}</Fact><Fact label="Difference"><span className={`metric l${passageHeat(p)}`}>{fewer(p.change)}</span></Fact>
            {kinds.map((x) => <Fact key={x.k} label={x.k === "tanker" ? "Tankers" : "Container ships"}>{count(x.now)}, {x.usual ? fewer(x.now / x.usual - 1) : "no change"}</Fact>)}
          </dl>
          <p className="hint">{p.lasting ? "The past year is at least a quarter away from the years before it, and so is the last week." : "Unusual means outside the range of 95% of the weeks in the year before. Holidays and weather can do that too."}</p>
        </Section>
        <Nearby id={s.id} radius={800} />
        <p className="hint">Source: <Out href="https://portwatch.imf.org">IMF PortWatch</Out>. {SOURCES.passages.note}</p>
      </div>
    </>
  );
}

const TICKER: Record<string, string> = { "067651": "TVC:USOIL", "023651": "CAPITALCOM:NATURALGAS", "088691": "TVC:GOLD", "084691": "TVC:SILVER", "085692": "CAPITALCOM:COPPER", "001602": "CAPITALCOM:WHEAT", "002602": "CAPITALCOM:CORN", "005602": "CAPITALCOM:SOYBEAN", "13874A": "FOREXCOM:SPXUSD", "209742": "FOREXCOM:NSXUSD", "099741": "FX:EURUSD", "133741": "BITSTAMP:BTCUSD" };
function BetView({ s }: { s: Signal & { layer: "money" } }) {
  const b = s.data;
  const data = b.market.weeks.slice(Math.max(0, b.at - 160), b.at + 1).map((w) => ({ date: day(w.date), Net: +w.net.toFixed(1) }));
  const up = b.now.net > 0;
  const { bets, states } = usePicture();
  return (
    <>
      <Head kind="Funds' bets" title={s.title} level={s.level} sub={`Positions on ${day(b.now.date)}`} />
      <div className="columns">
        <Section title="In plain words">
          <p>For every 100 open contracts, funds hold {Math.abs(b.now.net).toFixed(1)} more that gain when {b.market.name} {up ? "rises" : "falls"} than the other way round. The usual is {side(b.usual)}.</p>
          <p className="hint">Extreme bets show what funds believe, not what will happen. When many are on one side, a surprise can force them all out at once.</p>
        </Section>
        <ChainView chain={betChain(b, bets, states)} />
        <BetPast b={b} />
        <Section title="The bet over three years" aside={<span>% of open contracts</span>}
          take={{ about: `Funds' bet on ${b.market.name}`, name: `funds-bet-${b.market.name.toLowerCase().replace(/\W+/g, "-")}`, source: "CFTC", rows: b.market.weeks.slice(0, b.at + 1).map((w) => ({ date: w.date, long: w.long, short: w.short, net_percent: +w.net.toFixed(2) })) }}>
          <LineChart h={180} data={data} dataKey="date" series={[{ name: "Net", color: HEAT[b.level] }]} withDots={false} gridAxis="none" strokeWidth={1.5} unit="%" curveType="linear" yAxisProps={{ width: 44 }} xAxisProps={{ interval: Math.floor(data.length / 3) }}
            referenceLines={[{ y: 0, color: "gray.7" }, { y: b.usual, color: "gray.4", label: "usual", labelPosition: "insideTopRight" }]} />
        </Section>
        <Section title="Contracts held by funds">
          <dl className="facts"><Fact label="Betting on a rise">{count(b.now.long)}</Fact><Fact label="Betting on a fall">{count(b.now.short)}</Fact><Fact label="Normal range">{side(b.low)} to {side(b.high)}</Fact><Fact label="Now"><span className={`metric l${b.level}`}>{side(b.now.net)}</span></Fact></dl>
        </Section>
        {TICKER[b.market.code] && <Section title="Price"><p className="hint">Move along the line to read the price on any day. The buttons go further back.</p><PriceChart ticker={TICKER[b.market.code]} /></Section>}
        <p className="hint">Source: <Out href={SOURCES.bets.url}>CFTC</Out>. {SOURCES.bets.note}</p>
      </div>
    </>
  );
}

function FundView({ id }: { id: string }) {
  const { q, asOf } = usePicture();
  const { select } = useStore();
  const tickerOf = useTickerOf();
  const [all, setAll] = useState(false);
  const f = q.insider.data?.investors.find((x) => x.id === id);
  if (!f) return <p className="empty">{q.insider.isPending ? "Loading" : "No portfolio on file for this name."}</p>;
  const n = (k?: string) => f.held.filter((h) => h[2] === k).length;
  const Named = ({ name, under }: { name: string; under?: string }) => { const t = tickerOf(name); return <span>{t ? <button className="link same" onClick={() => select(`stock:${t}`)}>{name}</button> : name}{under && <small>{under}</small>}</span>; };
  return (
    <>
      <Head kind="Investor" title={f.name} sub={`${f.person}. ${money(f.total)} in ${f.positions} US-listed shares on ${day(f.period)}`} />
      {f.filed > asOf && <p className="hint now">This report came out on {day(f.filed)}, after the day you chose.</p>}
      {f.compared && <p className="read">Of its {f.held.length} largest holdings, {n("new")} {n("new") === 1 ? "is" : "are"} new, {n("more")} grew, {n("less")} shrank and {n(undefined)} hardly changed. <button className="link" onClick={() => select("quarter")}>Compare with the other investors</button></p>}
      <div className="columns">
        <Section title="Largest changes in the quarter" aside={<Out href={f.url}>SEC report</Out>}>
          {f.moves.map((m) => (
            <div key={m.name + m.kind} className="pair"><Named name={m.name} under={dealWords(m)} /><span className="num">{m.value < 0 ? "sold" : "bought"} {money(Math.abs(m.value))}</span></div>
          ))}
          {!f.moves.length && <p className="empty">No earlier report to compare with.</p>}
        </Section>
        <Section title="Largest holdings">
          {f.held.slice(0, all ? undefined : 8).map(([name, value, kind, change]) => <div key={name} className="pair"><Named name={name} under={kind && dealWords({ kind, change })} /><span className="num">{money(value)}<small>{value / f.total < 0.01 ? "under 1%" : percent(value / f.total)}</small></span></div>)}
          {f.held.length > 8 && <button className="link" onClick={() => setAll(!all)}>{all ? "Only the largest" : `All ${f.held.length}${f.positions > f.held.length ? " we hold" : ""}`}</button>}
        </Section>
        <p className="hint">Made public {day(f.filed)}, up to 45 days after the quarter ended, so some of this may already be sold. Cash, bets on a fall and foreign shares are not in these reports. Values use the quarter-end price.</p>
      </div>
    </>
  );
}

function PortView({ id }: { id: string }) {
  const { q, asOf } = usePicture();
  const { select } = useStore();
  const p = q.ports.data?.find((x) => x.id === id);
  const calls = usePortCalls(id);
  const { days, weeks } = useMemo(() => { const d = (calls.data ?? []).filter((x) => x.date <= asOf); return { days: d.slice(-371), weeks: weekly(d) }; }, [calls.data, asOf]);
  const last = weeks.length > 6 ? weeks.at(-1) : undefined, month = weeks.at(-29), year = weeks.at(-365);
  if (!p) return <p className="empty">{q.ports.isPending ? "Loading ports" : "This port is not in the list."}</p>;
  return (
    <>
      <Head kind="Port" title={portName(p.name)} sub={`${p.country}. ${last ? `${count(last)} ships a day in the last week, ` : ""}${count(p.ships / 365)} a day is its yearly average`} />
      <div className="columns">
        {last !== undefined && year !== undefined && year > 0 && (
          <Section title="Last week against earlier weeks">
            <dl className="facts">
              <Fact label={`Week to ${nearDay(days.at(-1)!.date, asOf)}`}>{count(last)} a day</Fact>
              {!!month && <Fact label="Four weeks earlier">{count(month)}, {signed(last / month - 1)} since</Fact>}
              <Fact label="A year earlier">{count(year)}, {signed(last / year - 1)} since</Fact>
            </dl>
            <p className="hint">One week can be low because of a holiday or a storm.</p>
          </Section>
        )}
        <Section title="Ship calls a day, one year" aside={days.length ? <span>Weekly average to {nearDay(days.at(-1)!.date, asOf)}</span> : undefined}
          take={days.length ? { about: portName(p.name), name: `${p.name.toLowerCase().replace(/\W+/g, "-")}-ship-calls`, source: "IMF PortWatch", rows: days.map((d) => ({ date: d.date, calls: d.total, tankers: d.tanker, container_ships: d.container })) } : undefined}>
          {calls.isError ? <p className="empty">The daily numbers could not be loaded.</p> : days.length ? <ShipChart days={days} /> : <p className="empty">{calls.isPending ? "Loading daily numbers" : "No daily numbers for this port."}</p>}
        </Section>
        {p.industries.length > 0 && <Section title="Main goods"><p>{p.industries.join(", ")}</p></Section>}
        {q.world.data?.countries[p.iso3] && <button className="link" onClick={() => select(`country:${p.iso3}`)}>Open {shortName(q.world.data.countries[p.iso3].name)}</button>}
        <p><button className="link" onClick={() => select(`route:${id},`)}>Check a sea route from here</button></p>
        <Nearby id={`port:${id}`} />
      </div>
    </>
  );
}

function CountryView({ iso3 }: { iso3: string }) {
  const pic = usePicture();
  const { select } = useStore();
  const world = pic.q.world.data;
  const c = world?.countries[iso3];
  const inside = useMemo(() => {
    const shape = pic.shapes.filter((s) => s.properties.iso3 === iso3);
    return shape.length ? pic.signals.filter((s) => s.lat != null && countryAt(shape, s.lat, s.lon!)).sort((a, b) => b.level - a.level || b.time.localeCompare(a.time)) : [];
  }, [pic.shapes, pic.signals, iso3]);
  // Straits belong to no country, so look around its ports.
  const straits = useMemo(() => {
    const own = (pic.q.ports.data ?? []).filter((p) => p.iso3 === iso3);
    return pic.signals.filter((s) => s.layer === "shipping" && own.some((p) => km(p, { lat: s.lat!, lon: s.lon! }) < 250)).sort((a, b) => b.level - a.level).slice(0, 4);
  }, [pic.q.ports.data, pic.signals, iso3]);
  if (!world || !c) return <p className="empty">{pic.q.world.isPending ? "Loading" : "No country record for this place."}</p>;
  const t = world.trade[iso3];
  const name = (k: string) => shortName(world.countries[k]?.name ?? k);
  const ind = c.indicators;
  const ports = (pic.q.ports.data ?? []).filter((p) => p.iso3 === iso3).slice(0, 6);
  const change = (p: [number | null, number | null]) => (p[0] && p[1] ? signed(p[0] / p[1] - 1) : "");
  // The same trade as the partner's own customs counted it.
  const mirror = (k: string) => world.trade[k]?.partners.find((p) => p.iso3 === iso3)?.m[0];
  const heat = (k: string) => pic.shifts.find((s) => s.from === iso3 && s.to === k)?.level ?? 0;
  return (
    <>
      <Head kind="Country" title={shortName(c.name)} />
      <div className="columns">
        <Section title="Economy" aside={<Out href={`https://data.worldbank.org/country/${c.iso2}`}>World Bank, latest year</Out>}>
          <dl className="facts">
            {ind.gdp && <Fact label={`Output, ${ind.gdp[1]}`}>{money(ind.gdp[0])}</Fact>}
            {ind.growth && <Fact label={`Growth, ${ind.growth[1]}`}>{ind.growth[0].toFixed(1)}%</Fact>}
            {ind.inflation && <Fact label={`Inflation, ${ind.inflation[1]}`}>{ind.inflation[0].toFixed(1)}%</Fact>}
            {ind.trade_share && <Fact label={`Trade / output, ${ind.trade_share[1]}`}>{Math.round(ind.trade_share[0])}%</Fact>}
            {ind.population && <Fact label={`People, ${ind.population[1]}`}>{(ind.population[0] / 1e6).toFixed(1)}M</Fact>}
            {t?.exports[0] && <Fact label={`Goods exports, ${t.year}`}>{money(t.exports[0])} {change(t.exports)}</Fact>}
            {t?.imports[0] && <Fact label={`Goods imports, ${t.year}`}>{money(t.imports[0])} {change(t.imports)}</Fact>}
          </dl>
        </Section>
        <Section title="Happening here" aside={<span>{inside.length} in this period</span>}>
          {inside.slice(0, 12).map((s) => <SignalRow key={s.id} s={s} />)}
          {!inside.length && <p className="empty">Nothing on record in this period.</p>}
        </Section>
        {straits.length > 0 && <Section title="Sea passages close by">{straits.map((s) => <SignalRow key={s.id} s={s} />)}</Section>}
        {t ? (
          <>
            <Section title={`Main partners, ${t.year}`} aside={<Out href="https://comtradeplus.un.org">UN Comtrade, billions of dollars</Out>}>
              <BarChart h={250} orientation="vertical" data={t.partners.slice(0, 8).map((p) => ({ name: name(p.iso3), Exports: Math.round((p.x[0] ?? 0) / 1e9), Imports: Math.round((p.m[0] ?? 0) / 1e9) }))} dataKey="name" withLegend gridAxis="none" barProps={{ barSize: 7 }}
                yAxisProps={{ width: 96, interval: 0 }} series={[{ name: "Exports", color: "gray.3" }, { name: "Imports", color: "gray.7" }]} />
            </Section>
            <Section title="Exports, seen from both sides">
              <div className="grid4">
                <span /><small>Counted here</small><small>Counted there</small><small>In a year</small>
                {t.partners.filter((p) => p.x[0]).slice(0, 10).map((p) => (
                  <button key={p.iso3} onClick={() => select(`country:${p.iso3}`)}>
                    <span>{name(p.iso3)}</span><span className="num">{money(p.x[0]!)}</span><span className="num">{mirror(p.iso3) ? money(mirror(p.iso3)!) : "no data"}</span><span className={`num metric l${heat(p.iso3)}`}>{change(p.x)}</span>
                  </button>
                ))}
              </div>
              <p className="hint">Each customs office counts for itself. Gaps come from freight costs, goods passing through a third country, and errors. Sudden jumps with Switzerland or the United Kingdom are often gold.</p>
            </Section>
          </>
        ) : has("trade") && <p className="hint">Detailed trade partners are only loaded for 38 large economies.</p>}
        {ports.length > 0 && (
          <Section title="Busiest ports">
            {ports.map((p) => (
              <button key={p.id} className="row" onClick={() => select(`port:${p.id}`)}><Glyph layer="ports" /><span className="row-main"><span className="row-title">{p.name}</span></span><span className="metric l0">{count(p.ships / 365)}/day</span></button>
            ))}
          </Section>
        )}
      </div>
    </>
  );
}

function Event({ s }: { s: Signal & { layer: "news" | "earth" } }) {
  const d = s.data;
  return (
    <>
      <Head kind={s.layer === "news" ? "World event" : s.data.kind} title={s.title} level={s.layer === "earth" ? s.level : undefined} sub={`${s.detail}. ${ago(s.time)}`} />
      <div className="columns">
        {s.layer === "news" ? (
          <Section title="Reported" aside={<Out href={d.url}>Read at {s.data.domain}</Out>}>
            <dl className="facts"><Fact label="Type">{s.data.kind}</Fact><Fact label="Who">{s.data.actors.join(", ") || "Not named"}</Fact><Fact label="Articles found">{s.data.articles}</Fact></dl>
            <p className="hint">{SOURCES.news.note} The headline is read from the article's web address.</p>
          </Section>
        ) : (
          <Section title="Measured" aside={<Out href={d.url}>Open at {s.data.source}</Out>}>
            <dl className="facts"><Fact label="Type">{s.data.kind}</Fact>{s.data.size && <Fact label="Size">{s.data.size}</Fact>}<Fact label="Time">{day(s.time)}</Fact></dl>
          </Section>
        )}
        <Nearby id={s.id} />
      </div>
    </>
  );
}

function StockView({ ticker }: { ticker: string }) {
  const file = useCompanies().data;
  const name = file?.companies[ticker]?.[0];
  return (
    <>
      <Head kind="Company" title={name ? `${name} (${ticker})` : ticker} sub={file && !name ? "No US company with this ticker has filed insider reports, so we have nothing on file. Check the spelling." : undefined} />
      <div className="columns">
        <CompanyFile ticker={ticker} />
        <Drivers ticker={ticker} />
        <Section title="Price" aside={<Out href={`https://www.tradingview.com/symbols/${ticker}/`}>TradingView</Out>}><p className="hint">Move along the line to read the price on any day. The buttons go further back.</p><PriceChart ticker={ticker} /></Section>
        <TheBooks ticker={ticker} />
      </div>
    </>
  );
}

const FROM: Record<string, SourceId> = { passage: "passages", bet: "bets", insider: "insider", quake: "quakes", nature: "nature", news: "news" };
function Subject({ id }: { id: string }) {
  const pic = usePicture();
  const [type, key] = id.split(/:(.*)/s);
  if (type === "privacy") return <Suspense fallback={<p className="empty">Loading</p>}><Legal /></Suspense>;
  if (type === "status") return <Suspense fallback={<p className="empty">Loading</p>}><Status /></Suspense>;
  if (type === "route" && !has("ships")) return <p className="empty">We no longer show ships.</p>;
  if (type === "purchases") return <Suspense fallback={<p className="empty">Loading</p>}><PurchaseTable filter={key ?? ""} /></Suspense>;
  if (type === "versus") return <Suspense fallback={<p className="empty">Loading</p>}><Versus list={key ?? ""} /></Suspense>;
  if (type === "quarter") return <Suspense fallback={<p className="empty">Loading</p>}><Quarter /></Suspense>;
  if (type === "route") return <Suspense fallback={<p className="empty">Loading</p>}><Route id={id} /></Suspense>;
  if (type === "change") return <Change since={key ?? ""} />;
  if (type === "country") return <CountryView iso3={key} />;
  if (type === "port") return <PortView id={key} />;
  if (type === "fund") return <FundView id={key} />;
  if (type === "stock") return <StockView ticker={key} />;
  const s = pic.all.find((x) => x.id === id);
  const from = FROM[type];
  if (!s && !from) return <p className="empty">There is no page at this address. Search with Ctrl K, or close this panel.</p>;
  if (!s && pic.q[from].isError) return <p className="empty">{SOURCES[from].name} did not answer, so this cannot be shown now. <button className="link" onClick={() => void pic.q[from].refetch()}>Try again</button></p>;
  if (!s) return <p className="empty">{pic.q[from].isPending || pic.widening ? "Loading" : type === "passage" || type === "bet" ? "We have no numbers for this one on the chosen day." : "This item is no longer in the sources. World events are kept for two hours, earthquakes, storms and insider alerts for a year."}</p>;
  if (s.layer === "insider") return <Insider s={s} />;
  if (s.layer === "shipping") return <PassageView s={s} />;
  if (s.layer === "money") return <BetView s={s} />;
  return <Event s={s} />;
}

function LessonNote({ id }: { id: string }) {
  const l = LESSONS.find((x) => x.id === LESSON_FOR[id.split(":")[0]]);
  return l ? <Section title="A lesson that fits"><LessonCard l={l} /></Section> : null;
}

const ROOM_NAME = { today: "Today", ships: "Ships", money: "Money", people: "Big players", list: "My list" };
export default function Inspector({ id }: { id: string }) {
  const { select, wide, set, back, room } = useStore();
  const pic = usePicture();
  const item = pic.all.find((s) => s.id === id);
  const type = id.split(":")[0];
  const page = ["purchases", "versus", "change", "route"].includes(type) ? type : id; // their choices are part of the address
  return (
    <div className={`panel-body inspector${wide ? " wide" : ""}`} tabIndex={-1}>
      <nav>
        <Button variant="subtle" color="gray" size="compact-sm" leftSection={<IconArrowLeft size={14} />} onClick={() => select(null)}>{ROOM_NAME[room]}</Button>
        <span className="grow" />
        {item && item.layer !== "news" && (
          <CopyButton value={cite(item, back, pic.asOf)}>
            {({ copied, copy }) => <Tooltip label="Copy a sentence with its date, source and link"><Button variant="subtle" color="gray" size="compact-sm" leftSection={<IconQuote size={14} />} onClick={copy}>{copied ? "Copied" : "Cite"}</Button></Tooltip>}
          </CopyButton>
        )}
        {type === "stock" && <Button variant="subtle" color="gray" size="compact-sm" leftSection={<IconScale size={14} />} onClick={() => select(`versus:${id.slice(6)}`)}>Compare</Button>}
        <Follow id={id} />
        <Tooltip label={wide ? "Smaller panel" : "Open as workspace"}>
          <ActionIcon variant="subtle" color="gray" visibleFrom="md" aria-label={wide ? "Smaller panel" : "Open as workspace"} onClick={() => set({ wide: !wide })}>
            {wide ? <IconArrowsDiagonalMinimize2 size={16} /> : <IconArrowsDiagonal size={16} />}
          </ActionIcon>
        </Tooltip>
      </nav>
      <div className="scroll" key={page}><Subject id={id} /><LessonNote id={id} /></div>
    </div>
  );
}
