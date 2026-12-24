import { useMemo, type ReactNode } from "react";
import { SegmentedControl, Tooltip } from "@mantine/core";
import { LineChart, Sparkline } from "@mantine/charts";
import { count, fewer, money, monthName, percent, shortName, signed } from "../core/format";
import { useStore } from "../core/store";
import { usePicture } from "../core/useWorld";
import { betMove, side } from "../core/words";
import type { Gauge } from "../types";
import { filterId } from "../core/buys";
import { Markets } from "./TradingView";

const Box = ({ title, note, children, className = "" }: { title: string; note: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`dock-box ${className}`}>
    <header>
      <h2>{title}</h2>
      {typeof note === "string" ? <span>{note}</span> : note}
    </header>
    {children}
  </section>
);

/** The component draws from zero; starting at the lowest week shows the movement. */
const shape = (xs: number[]) => xs.map((x) => x - Math.min(...xs));

function Passages() {
  const { states, passages, q } = usePicture();
  const { select, selected } = useStore();
  const weeks = useMemo(() => new Map(passages.map((p) => [p.passage.id, p])), [passages]);
  const rows = useMemo(() => [...states].sort((a, b) => b.level - a.level || b.usual - a.usual), [states]);
  if (q.passages.isError && !rows.length) return <p className="empty">IMF PortWatch is not answering now.</p>;
  if (!rows.length) return <p className="empty">Reading a year of ship counts</p>;
  return (
    <div className="table scroll">
      <p className="lead-in"><button className="link" onClick={() => select("route:,")}>Is my sea route disturbed?</button></p>
      {rows.map((s) => {
        const p = weeks.get(s.passage.id)!;
        const end = p.days.findIndex((d) => d.date === s.through);
        return (
          <button key={s.passage.id} className={`line${selected === `passage:${s.passage.id}` ? " on" : ""}`} onClick={() => select(`passage:${s.passage.id}`)}>
            <span className="name">{s.passage.name}</span>
            <Sparkline w={56} h={18} data={shape(p.weeks.slice(Math.max(6, end - 180), end + 1))} color={s.level === 2 ? "orange.5" : s.level ? "orange.2" : "gray.6"} fillOpacity={0} strokeWidth={1.3} curveType="linear" />
            <span className="num">{count(s.now)} <small>a day</small></span>
            <span className={`num metric l${s.level}`}>{fewer(s.change)}</span>
          </button>
        );
      })}
    </div>
  );
}

function Shifts() {
  const { shifts, q } = usePicture();
  const { select } = useStore();
  const name = (c: string) => shortName(q.world.data?.countries[c]?.name ?? c);
  if (q.world.isError) return <p className="empty">The trade snapshot could not be loaded.</p>;
  return (
    <div className="table scroll">
      {shifts.filter((s) => s.level).slice(0, 40).map((s) => (
        <button key={s.from + s.to} className="line shift" onClick={() => select(`country:${s.from}`)}>
          <span className="name">{name(s.from)} <small>to</small> {name(s.to)}</span>
          <span className="num">{money(s.now)}</span>
          <span className={`num metric l${s.level}`}>{signed(s.change)}</span>
        </button>
      ))}
    </div>
  );
}

/** The nightly file behind insiders, investors, rates and the economy did not load. */
function Broken() {
  const { insider } = usePicture().q;
  return <p className="empty">Our nightly data file did not load. <button className="link" onClick={() => void insider.refetch()}>Try again</button></p>;
}
/** These figures have no history on the site, so they do not follow the clock. */
const Today = () => (useStore().back ? <p className="hint now">Today&apos;s figures. They do not move with the date.</p> : null);

function Mood() {
  const { insider } = usePicture().q;
  const { select } = useStore();
  const m = insider.data?.market;
  if (!m) return insider.isError ? <Broken /> : <p className="empty">Reading insider reports</p>;
  return (
    <div className="mood">
      <Today />
      <p>
        <b className={m.status === "normal" ? "" : "loud"}>{percent(m.buyer_share)}</b> of insiders who traded in {monthName(m.month)} were buying. Usual is {percent(m.usual)}, so this is {m.status === "normal" ? "normal" : m.status}.
      </p>
      <button className="link" onClick={() => select(filterId({}))}>Search all their purchases</button>
      <LineChart h={72} data={m.history.slice(-120).map((h) => ({ month: monthName(h.month), share: Math.round(h.share * 100) }))} dataKey="month" series={[{ name: "share", label: "Buyers", color: "gray.4" }]}
        withDots={false} withXAxis withYAxis={false} gridAxis="none" strokeWidth={1.4} unit="%" curveType="linear" xAxisProps={{ interval: 35, padding: { left: 26, right: 26 } }} referenceLines={[{ y: m.usual * 100, color: "gray.6" }]} />
    </div>
  );
}

const arrow = (x: number) => (Math.abs(x) < 0.5 ? "no change" : `${x > 0 ? "\u2191" : "\u2193"} ${Math.abs(x).toFixed(0)}`);
const amount = (g: Gauge) => (g.unit === "$" ? money(g.value) : g.unit === "months" ? g.value.toFixed(2) : g.unit === "index" ? g.value.toFixed(1) : g.value >= 1e6 ? `${(g.value / 1e6).toFixed(1)}M` : count(g.value));

/** Official monthly figures against the same month last year. */
function Gauges({ groups, say }: { groups: Gauge["group"][]; say: (g: Record<string, Gauge>) => string }) {
  const { insider } = usePicture().q;
  const all = insider.data?.economy ?? [];
  const list = all.filter((g) => groups.includes(g.group));
  if (!list.length) return insider.isError ? <Broken /> : <p className="empty">Loading official figures</p>;
  return (
    <div className="table scroll">
      <Today />
      <p className="say">{say(Object.fromEntries(all.map((g) => [g.id, g])))}</p>
      {list.map((g) => (
        <Tooltip key={g.id} multiline w={260} openDelay={300} label={`${g.source}, ${monthName(g.month)}. In the last ten years the yearly change was mostly between ${signed(g.low)} and ${signed(g.high)}, typically ${signed(g.usual)}. Prices are not adjusted for inflation.`}>
          <div className="line gauge" tabIndex={0}>
            <span className="name">{g.name}</span>
            <Sparkline w={60} h={18} data={shape(g.history.map((h) => h[1]))} color={g.level === 2 ? "orange.5" : g.level ? "orange.2" : "gray.6"} fillOpacity={0} strokeWidth={1.3} curveType="linear" />
            <span className="num">{amount(g)}</span>
            <span className={`num metric l${g.level}`}>{signed(g.change)}</span>
          </div>
        </Tooltip>
      ))}
    </div>
  );
}
const way = (g?: Gauge) => (!g ? "unknown" : `${g.change >= 0 ? "up" : "down"} ${percent(Math.abs(g.change))}`);
const Goods = () => (
  <Gauges groups={["demand", "supply", "jobs"]} say={(g) => {
    const buying = ["RSAFS", "DGORDER", "TOTALSA"].filter((k) => (g[k]?.change ?? 0) > 0).length;
    return `US demand is ${buying >= 2 ? "growing" : "shrinking"}: shop sales are ${way(g.RSAFS)} in a year and output is ${way(g.INDPRO)}. Goods in stock against sales are ${way(g.ISRATIO)}, so shelves are ${(g.ISRATIO?.change ?? 0) < 0 ? "emptier" : "fuller"}. Dollar figures include inflation.`;
  }} />
);
const Cash = () => (
  <Gauges groups={["money"]} say={(g) => `In a year, bank loans to companies are ${way(g.BUSLOANS)}, bank deposits ${way(g.DPSACBW027SBOG)} and small savers' money market funds ${way(g.WRMFNS)}.`} />
);

function Bets() {
  const { bets, q } = usePicture();
  const { select, selected } = useStore();
  if (!bets.length) return <p className="empty">{q.bets.isError ? "The CFTC is not answering now." : "Reading three years of positions"}</p>;
  return (
    <div className="table scroll">
      <div className="line bet head"><span>Funds' futures bets</span><span>3 years</span><span>4 weeks</span><span>Now</span></div>
      {[...bets].sort((a, b) => b.level - a.level || Math.abs(betMove(b)) - Math.abs(betMove(a))).map((b) => (
        <button key={b.market.code} className={`line bet${selected === `bet:${b.market.code}` ? " on" : ""}`} onClick={() => select(`bet:${b.market.code}`)}>
          <span className="name">{b.market.name}</span>
          <Sparkline w={70} h={18} data={shape(b.market.weeks.slice(0, b.at + 1).map((w) => w.net))} color={b.level === 2 ? "orange.5" : b.level ? "orange.2" : "gray.6"} fillOpacity={0} strokeWidth={1.3} curveType="linear" />
          <span className="num">{arrow(betMove(b))}</span>
          <span className={`num metric says l${b.level}`}>{side(b.now.net)}</span>
        </button>
      ))}
    </div>
  );
}

function Investors() {
  const { insider } = usePicture().q;
  const list = insider.data?.investors ?? [];
  const { select } = useStore();
  if (!insider.data) return insider.isError ? <Broken /> : <p className="empty">Loading portfolios</p>;
  if (!list.length) return <p className="empty">Portfolios of Berkshire Hathaway, Bridgewater and others appear after the next nightly SEC update.</p>;
  return (
    <div className="table scroll">
      <Today />
      <button className="link lead" onClick={() => select("quarter")}>Which shares did several of them buy or sell?</button>
      {list.map((f) => (
        <button key={f.id} className="line shift" onClick={() => select(`fund:${f.id}`)}>
          <span className="name">{f.name} <small>{f.person}</small></span><span className="num">{money(f.total)}</span><span />
        </button>
      ))}
    </div>
  );
}

function Rates() {
  const { insider } = usePicture().q;
  const y = insider.data?.yields ?? [];
  const now = y.at(-1);
  if (!now) return insider.isError ? <Broken /> : <p className="empty">Loading interest rates</p>;
  const month = y[Math.max(0, y.length - 22)];
  const gap = now[3] - now[2];
  return (
    <div className="mood">
      <Today />
      <div className="rates">
        {([["3 months", 1], ["2 years", 2], ["10 years", 3], ["30 years", 4]] as const).map(([n, i]) => (
          <div key={n}><small>{n}</small><b className="num">{now[i].toFixed(2)}%</b><small>{now[i] >= month[i] ? "up" : "down"} {Math.abs(now[i] - month[i]).toFixed(2)} in a month</small></div>
        ))}
      </div>
      <p>{gap < 0 ? "Short loans cost more than long ones. That has often come before a recession." : `Lending for 10 years pays ${gap.toFixed(2)} points more than for 2 years, the normal order.`}</p>
      <LineChart h={62} data={y.map((r) => ({ day: r[0], "10 years": r[3], "2 years": r[2] }))} dataKey="day" series={[{ name: "10 years", color: "gray.3" }, { name: "2 years", color: "gray.6" }]} withDots={false} withXAxis={false} withYAxis={false} gridAxis="none" strokeWidth={1.4} unit="%" curveType="linear" yAxisProps={{ domain: ["auto", "auto"] }} />
    </div>
  );
}

function Tabbed<K extends "supply" | "money" | "people">({ title, id, first, tabs }: { title: string; id: K; first?: string; tabs: [value: string, label: string, body: ReactNode][] }) {
  const store = useStore();
  const on = tabs.find((t) => t[0] === (store[id] ?? first)) ?? tabs[0];
  return (
    <Box title={title} note={<SegmentedControl size="xs" value={on[0]} aria-label={title} onChange={(v) => store.set({ [id]: v })} data={tabs.map(([value, label]) => ({ value, label }))} />}>
      {on[2]}
    </Box>
  );
}

export default function Dock() {
  const funds = usePicture().q.insider.data?.investors.length;
  return (
    <div className="dock">
      <Tabbed title="Supply and demand" id="supply" tabs={[["goods", "Goods", <Goods />], ["ships", "Ships", <Passages />], ["trade", "Trade", <Shifts />]]} />
      <Tabbed title="Where money goes" id="money" tabs={[["bets", "Bets", <Bets />], ["cash", "Cash", <Cash />], ["rates", "Rates", <Rates />]]} />
      <Tabbed title="Big investors" id="people" first={funds ? "investors" : "insiders"} tabs={[["investors", "Portfolios", <Investors />], ["insiders", "Bosses", <Mood />]]} />
      <Box title="Markets" note="TradingView" className="tv"><Markets /></Box>
    </div>
  );
}
