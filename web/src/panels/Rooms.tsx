import { useMemo, useRef, type ReactNode } from "react";
import { Button, Tabs, Tooltip } from "@mantine/core";
import { passageHeat } from "../core/heat";
import { HEAT } from "../map/shapes";
import { spotlight } from "@mantine/spotlight";
import { LineChart, Sparkline } from "@mantine/charts";
import { addDays, count, day, fewer, money, monthName, percent, shortName, signed } from "../core/format";
import { useKeepScroll } from "../core/keep";
import { has } from "../core/off";
import { useStore, type Place } from "../core/store";
import { usePicture } from "../core/useWorld";
import { betMove, side } from "../core/words";
import type { Gauge } from "../types";
import { filterId } from "../core/buys";
import { MyList } from "./MyList";
import { SignalRow } from "./parts";
import { Markets } from "./TradingView";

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
    <div className="table">
      <p className="acts">
        <Button size="sm" variant="default" onClick={() => select("route:,")}>Is my sea route disturbed?</Button>
        <Button size="sm" variant="default" onClick={spotlight.open}>Find one of 2,000 ports</Button>
      </p>
      {rows.map((s) => {
        const p = weeks.get(s.passage.id)!;
        const end = p.days.findIndex((d) => d.date === s.through);
        return (
          <button key={s.passage.id} className={`line${selected === `passage:${s.passage.id}` ? " on" : ""}`} onClick={() => select(`passage:${s.passage.id}`)}>
            <span className="name">{s.passage.name}</span>
            <Sparkline w={56} h={18} data={shape(p.weeks.slice(Math.max(6, end - 180), end + 1))} color={HEAT[passageHeat(s)]} fillOpacity={0} strokeWidth={1.3} curveType="linear" />
            <span className="num">{count(s.now)} <small>a day</small></span>
            <span className={`num metric l${passageHeat(s)}`}>{fewer(s.change)}</span>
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
    <div className="table">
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
  const { q: { insider }, all, asOf } = usePicture();
  const { select } = useStore();
  const m = insider.data?.market;
  const latest = useMemo(() => all.filter((s) => s.layer === "insider" && s.time.slice(0, 10) <= asOf && s.time.slice(0, 10) > addDays(asOf, -30)).sort((a, b) => b.time.localeCompare(a.time)), [all, asOf]);
  if (!m) return insider.isError ? <Broken /> : <p className="empty">Reading insider reports</p>;
  return (
    <>
    <div className="mood">
      <Today />
      <p>
        <b className={m.status === "normal" ? "" : "loud"}>{percent(m.buyer_share)}</b> of insiders who traded in {monthName(m.month)} were buying. Usual is {percent(m.usual)}, so this is {m.status === "normal" ? "normal" : m.status}.
      </p>
      <LineChart h={110} data={m.history.slice(-120).map((h) => ({ month: monthName(h.month), share: Math.round(h.share * 100) }))} dataKey="month" series={[{ name: "share", label: "Buyers", color: "gray.4" }]}
        withDots={false} withXAxis withYAxis={false} gridAxis="none" strokeWidth={1.4} unit="%" curveType="linear" xAxisProps={{ interval: 35, padding: { left: 26, right: 26 } }} referenceLines={[{ y: m.usual * 100, color: "gray.6" }]} />
      <Button size="sm" variant="default" onClick={() => select(filterId({}))}>Search all their purchases</Button>
    </div>
    <h3 className="divider">Unusual purchases in 30 days</h3>
    {latest.map((s) => <SignalRow key={s.id} s={s} />)}
    {!latest.length && <p className="empty">None.</p>}
    </>
  );
}

const arrow = (x: number) => (Math.abs(x) < 0.5 ? "no change" : `${x > 0 ? "up" : "down"} ${Math.abs(x).toFixed(0)}`);
const amount = (g: Gauge) => (g.unit === "$" ? money(g.value) : g.unit === "months" ? g.value.toFixed(2) : g.unit === "index" ? g.value.toFixed(1) : g.value >= 1e6 ? `${(g.value / 1e6).toFixed(1)}M` : count(g.value));

/** Official monthly figures against the same month last year. */
function Gauges({ groups, say, children }: { groups: Gauge["group"][]; children?: ReactNode; say: (g: Record<string, Gauge>) => string }) {
  const { insider } = usePicture().q;
  const all = insider.data?.economy ?? [];
  const list = all.filter((g) => groups.includes(g.group));
  if (!list.length) return insider.isError ? <Broken /> : <p className="empty">Loading official figures</p>;
  return (
    <div className="table">
      <Today />
      <p className="say">{say(Object.fromEntries(all.map((g) => [g.id, g])))}</p>
      {list.map((g) => (
        <Tooltip key={g.id} multiline w={260} openDelay={300} label={`${g.source}, ${monthName(g.month)}. In the last ten years the yearly change was mostly between ${signed(g.low)} and ${signed(g.high)}, typically ${signed(g.usual)}.${g.unit === "$" ? " Prices are not adjusted for inflation." : ""}`}>
          <div className="line gauge" tabIndex={0}>
            <span className="name">{g.name}</span>
            <Sparkline w={60} h={18} data={shape(g.history.map((h) => h[1]))} color={HEAT[g.level]} fillOpacity={0} strokeWidth={1.3} curveType="linear" />
            <span className="num">{amount(g)}</span>
            <span className={`num metric l${g.level}`}>{signed(g.change)}</span>
          </div>
        </Tooltip>
      ))}
      {children}
    </div>
  );
}
const way = (g?: Gauge) => (!g ? "unknown" : Math.abs(g.change) < 0.005 ? "about the same" : `${g.change >= 0 ? "up" : "down"} ${percent(Math.abs(g.change))}`);
const Goods = () => (
  <Gauges groups={["demand", "supply", "jobs"]} say={(g) => {
    const buying = ["RSAFS", "DGORDER", "TOTALSA"].filter((k) => (g[k]?.change ?? 0) > 0).length;
    return `US demand is ${buying >= 2 ? "growing" : "shrinking"}: shop sales are ${way(g.RSAFS)} in a year and output is ${way(g.INDPRO)}. Goods in stock against sales are ${way(g.ISRATIO)}, so shelves are ${(g.ISRATIO?.change ?? 0) < 0 ? "emptier" : "fuller"}. Dollar figures include inflation.`;
  }} />
);
const Cash = () => (
  <Gauges groups={["money"]} say={(g) => `In a year, bank loans to companies are ${way(g.BUSLOANS)}, bank deposits ${way(g.DPSACBW027SBOG)} and small savers' money market funds ${way(g.WRMFNS)}.`} />
);
const Spain = () => (
    <Gauges groups={["spain"]} say={(g) => `In Spain, shop sales are ${way(g.ICM3821)} in a year, output is ${way(g.IPI15360)}, and living costs are ${way(g.IPC290751)}. Visitors from abroad are ${way(g.FREG651)} and homes sold are ${way(g.ETDP1826)}.`}>
    <p className="hint">Our own work with data taken from the website of <a href="https://www.ine.es" target="_blank" rel="noreferrer">INE</a>, Spain&apos;s statistics office (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>). The newest months can still be corrected, and the pandemic makes the usual range very wide. Bosses of Spanish companies must report their trades too: search them at the <a href="https://www.cnmv.es/Portal/Consultas/Directivos-Consulta.aspx" target="_blank" rel="noreferrer">stock market regulator CNMV</a>. We do not read those yet.</p>
  </Gauges>
);

function Bets() {
  const { bets, q } = usePicture();
  const { select, selected } = useStore();
  if (!bets.length) return <p className="empty">{q.bets.isError ? "The CFTC is not answering now." : "Reading three years of positions"}</p>;
  return (
    <div className="table">
      <div className="line bet head"><span>Market</span><span>3 years</span><span>In 4 weeks</span><span>Now</span></div>
      {[...bets].sort((a, b) => b.level - a.level || Math.abs(betMove(b)) - Math.abs(betMove(a))).map((b) => (
        <button key={b.market.code} className={`line bet${selected === `bet:${b.market.code}` ? " on" : ""}`} onClick={() => select(`bet:${b.market.code}`)}>
          <span className="name">{b.market.name}</span>
          <Sparkline w={70} h={18} data={shape(b.market.weeks.slice(0, b.at + 1).map((w) => w.net))} color={HEAT[b.level]} fillOpacity={0} strokeWidth={1.3} curveType="linear" />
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
    <div className="table">
      <Today />
      <p className="acts"><Button size="sm" variant="default" onClick={() => select("quarter")}>Which shares did several of them buy or sell?</Button></p>
      {list.map((f) => (
        <button key={f.id} className="line holder" onClick={() => select(`fund:${f.id}`)}>
          <span className="name">{f.name} <small>{f.person}</small></span><span className="num">{money(f.total)}</span>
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
      <p className="hint">Since {day(y[0][0])}. Light line: 10 years. Dark line: 2 years.</p>
      <LineChart h={150} data={y.map((r) => ({ day: r[0], "10 years": r[3], "2 years": r[2] }))} dataKey="day" series={[{ name: "10 years", color: "gray.3" }, { name: "2 years", color: "gray.6" }]} withDots={false} withXAxis={false} withYAxis={false} gridAxis="none" strokeWidth={1.4} unit="%" curveType="linear" yAxisProps={{ domain: ["auto", "auto"] }} />
    </div>
  );
}

type Page = [value: string, label: string, about: string, body: ReactNode];
const PAGES: Record<"ships" | "money" | "people", { title: string; key: "supply" | "money" | "people"; pages: Page[] }> = {
  ships: { title: has("trade") ? has("ships") ? "Ships and trade" : "Trade" : "Ships", key: "supply", pages: ([
    ["straits", "Straits", "Ships a day through 28 straits and canals, last week against what is usual there.", <Passages />],
    ["trade", "Between countries", "The yearly flows of goods that changed most. Trade is only counted once a year.", <Shifts />],
  ] as Page[]).filter(([id]) => has(id === "trade" ? "trade" : "ships")) },
  money: { title: "Money and markets", key: "money", pages: [
    ["bets", "Funds' bets", "What hedge funds bet will rise or fall. A colour means far from their own usual.", <Bets />],
    ["rates", "Interest", "What the US pays to borrow. Nearly every other loan follows it.", <Rates />],
    ["goods", "Supply and demand", "What Americans buy, make and keep in stock, against a year ago.", <Goods />],
    ["spain", "Spain", "What Spain buys, makes and pays, and who visits, against a year ago.", <Spain />],
    ["cash", "Loans and savings", "Whether money is being lent or kept, against a year ago.", <Cash />],
    ["prices", "Prices", "Pick a line, then move over the chart to read the price on any day. From TradingView.", <Markets />],
  ] },
  people: { title: "Big players", key: "people", pages: [
    ["investors", "Portfolios", "What eleven well-known investors held at the end of the last quarter.", <Investors />],
    ["insiders", "Bosses", "People who run a company and buy its shares with their own money.", <Mood />],
  ] },
};

function When() {
  const { back, set } = useStore();
  const { asOf } = usePicture();
  return back ? <p className="when">Showing {day(asOf)}. <button className="link" onClick={() => set({ back: 0 })}>Back to today</button></p> : null;
}

/** One room, one page at a time. */
export default function Rooms() {
  const { room, go, ...store } = useStore();
  const funds = usePicture().q.insider.data?.investors.length;
  const box = useRef<HTMLDivElement>(null);
  const r = room === "ships" || room === "money" || room === "people" ? PAGES[room] : null;
  const chosen = r && (store[r.key] ?? (funds ? "investors" : "insiders"));
  useKeepScroll(box, `${room}-${chosen}`);
  if (!r) return <div className="room"><header className="room-head"><h2>My list</h2><p>What you follow, and what changed since you last looked.</p><When /></header><MyList /></div>;
  const page = r.pages.find((p) => p[0] === chosen) ?? r.pages[0];
  return (
    <div className="room">
      <header className="room-head">
        <h2>{r.title}</h2>
        <Tabs value={page[0]} onChange={(v) => go({ [r.key]: v } as Place)}><Tabs.List>{r.pages.map(([v, label]) => <Tabs.Tab key={v} value={v}>{label}</Tabs.Tab>)}</Tabs.List></Tabs>
        <p>{page[2]}</p>
        <When />
      </header>
      <div className={`room-page scroll at-${page[0]}`} ref={box}>{page[3]}</div>
    </div>
  );
}
