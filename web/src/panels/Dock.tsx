import { useMemo, type ReactNode } from "react";
import { LineChart, Sparkline } from "@mantine/charts";
import { count, money, monthName, percent, signed } from "../core/format";
import { useStore } from "../core/store";
import { usePicture } from "../core/useWorld";
import { Markets } from "./TradingView";

const Box = ({ title, note, children, className = "" }: { title: string; note: string; children: ReactNode; className?: string }) => (
  <section className={`dock-box ${className}`}>
    <header>
      <h2>{title}</h2>
      <span>{note}</span>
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
  const name = (c: string) => q.world.data?.countries[c]?.name.replace(/^(United States) of America$/, "$1").replace(/^United Kingdom.*/, "United Kingdom").replace(/ \(.*\)$/, "") ?? c;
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

export default function Dock() {
  const { states, shifts } = usePicture();
  return (
    <div className="dock">
      <Box title="Shipping passages" note={`${states.filter((s) => s.level).length} of ${states.length} unusual`}><Passages /></Box>
      <Box title="Trade that moved" note={shifts[0] ? `Yearly exports, ${shifts[0].year}` : ""}><Shifts /></Box>
      <Box title="Insider mood" note="Whole US market"><Mood /></Box>
      <Box title="Markets" note="TradingView" className="tv"><Markets /></Box>
    </div>
  );
}
