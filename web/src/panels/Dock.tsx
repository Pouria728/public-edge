import { useMemo, useState, type ReactNode } from "react";
import { SegmentedControl } from "@mantine/core";
import { LineChart, Sparkline } from "@mantine/charts";
import { count, money, monthName, percent, shortName, signed } from "../core/format";
import { useStore } from "../core/store";
import { side, usePicture } from "../core/useWorld";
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
      {rows.map((s) => {
        const p = weeks.get(s.passage.id)!;
        const end = p.days.findIndex((d) => d.date === s.through);
        return (
          <button key={s.passage.id} className={`line${selected === `passage:${s.passage.id}` ? " on" : ""}`} onClick={() => select(`passage:${s.passage.id}`)}>
            <span className="name">{s.passage.name}</span>
            <Sparkline w={88} h={18} data={shape(p.weeks.slice(Math.max(6, end - 180), end + 1))} color={s.level === 2 ? "orange.5" : s.level ? "orange.2" : "gray.6"} fillOpacity={0} strokeWidth={1.3} curveType="linear" />
            <span className="num">{count(s.now)} <small>a day</small></span>
            <span className={`num metric l${s.level}`}>{signed(s.change)}</span>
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

function Mood() {
  const m = usePicture().q.insider.data?.market;
  if (!m) return <p className="empty">Reading insider reports</p>;
  return (
    <div className="mood">
      <p>
        <b className={m.status === "normal" ? "" : "loud"}>{percent(m.buyer_share)}</b> of insiders who traded in {monthName(m.month)} were buying. Usual is {percent(m.usual)}, so this is {m.status === "normal" ? "normal" : m.status}.
      </p>
      <LineChart h={92} data={m.history.slice(-120).map((h) => ({ month: monthName(h.month), share: Math.round(h.share * 100) }))} dataKey="month" series={[{ name: "share", label: "Buyers", color: "gray.4" }]}
        withDots={false} withXAxis withYAxis={false} gridAxis="none" strokeWidth={1.4} unit="%" curveType="linear" xAxisProps={{ interval: 35, padding: { left: 26, right: 26 } }} referenceLines={[{ y: m.usual * 100, color: "gray.6" }]} />
    </div>
  );
}

function Bets() {
  const { bets, q } = usePicture();
  const { select, selected } = useStore();
  if (!bets.length) return <p className="empty">{q.bets.isError ? "The CFTC is not answering now." : "Reading three years of positions"}</p>;
  return (
    <div className="table scroll">
      {[...bets].sort((a, b) => b.level - a.level).map((b) => (
        <button key={b.market.code} className={`line bet${selected === `bet:${b.market.code}` ? " on" : ""}`} onClick={() => select(`bet:${b.market.code}`)}>
          <span className="name">{b.market.name}</span>
          <Sparkline w={70} h={18} data={shape(b.market.weeks.slice(0, b.at + 1).map((w) => w.net))} color={b.level === 2 ? "orange.5" : b.level ? "orange.2" : "gray.6"} fillOpacity={0} strokeWidth={1.3} curveType="linear" />
          <span className={`num metric l${b.level}`}>{side(b.now.net)}</span>
        </button>
      ))}
    </div>
  );
}

function Investors() {
  const list = usePicture().q.insider.data?.investors ?? [];
  const { select } = useStore();
  if (!list.length) return <p className="empty">Portfolios of Berkshire Hathaway, Bridgewater and others appear after the next nightly SEC update.</p>;
  return (
    <div className="table scroll">
      {list.map((f) => (
        <button key={f.id} className="line shift" onClick={() => select(`fund:${f.id}`)}>
          <span className="name">{f.name} <small>{f.person}</small></span><span className="num">{money(f.total)}</span><span />
        </button>
      ))}
    </div>
  );
}

function Rates() {
  const y = usePicture().q.insider.data?.yields ?? [];
  const now = y.at(-1);
  if (!now) return <p className="empty">No interest rates loaded.</p>;
  const month = y[Math.max(0, y.length - 22)];
  const gap = now[3] - now[2];
  return (
    <div className="mood">
      <div className="rates">
        {([["3 months", 1], ["2 years", 2], ["10 years", 3], ["30 years", 4]] as const).map(([n, i]) => (
          <div key={n}><small>{n}</small><b className="num">{now[i].toFixed(2)}%</b><small>{now[i] >= month[i] ? "+" : "\u2212"}{Math.abs(now[i] - month[i]).toFixed(2)} in a month</small></div>
        ))}
      </div>
      <p>{gap < 0 ? "Short loans cost more than long ones. That has often come before a recession." : `Lending for 10 years pays ${gap.toFixed(2)} points more than for 2 years, the normal order.`}</p>
      <LineChart h={62} data={y.map((r) => ({ day: r[0], "10 years": r[3], "2 years": r[2] }))} dataKey="day" series={[{ name: "10 years", color: "gray.3" }, { name: "2 years", color: "gray.6" }]} withDots={false} withXAxis={false} withYAxis={false} gridAxis="none" strokeWidth={1.4} unit="%" curveType="linear" yAxisProps={{ domain: ["auto", "auto"] }} />
    </div>
  );
}

const TABS = { bets: Bets, investors: Investors, rates: Rates, insiders: Mood };
function BigMoney() {
  const [tab, setTab] = useState<keyof typeof TABS>("bets");
  const Tab = TABS[tab];
  return (
    <Box title="Big money" note={<SegmentedControl size="xs" value={tab} onChange={(v) => setTab(v as keyof typeof TABS)} data={[{ value: "bets", label: "Bets" }, { value: "investors", label: "Investors" }, { value: "rates", label: "Rates" }, { value: "insiders", label: "Insiders" }]} />}>
      <Tab />
    </Box>
  );
}

export default function Dock() {
  const { states, shifts } = usePicture();
  return (
    <div className="dock">
      <Box title="Shipping passages" note={`${states.filter((s) => s.level).length} of ${states.length} unusual`}><Passages /></Box>
      <Box title="Trade that moved" note={shifts[0] ? `Yearly exports, ${shifts[0].year}` : ""}><Shifts /></Box>
      <BigMoney />
      <Box title="Markets" note="TradingView" className="tv"><Markets /></Box>
    </div>
  );
}
