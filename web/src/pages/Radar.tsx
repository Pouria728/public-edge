import {
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { RadarData } from "../types";
import { num, pct, share } from "../format";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthName = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

const STATUS = {
  normal: { label: "Normal", dot: "⚪", cls: "st-normal" },
  unusual: { label: "Unusual", dot: "🟡", cls: "st-unusual" },
  extreme: { label: "Extreme", dot: "🔴", cls: "st-extreme" },
  "n/a": { label: "Not enough history", dot: "⚪", cls: "st-normal" },
} as const;

function headline(status: string, direction: string) {
  if (status === "normal") return "Company insiders are buying and selling at a normal pace.";
  const strength = status === "extreme" ? "far more" : "much more";
  return direction === "buying"
    ? `Company insiders are buying their own stock ${strength} than usual.`
    : `Company insiders are selling ${strength} than usual.`;
}

export default function Radar({ data }: { data: RadarData }) {
  const l = data.latest;
  const st = STATUS[l.status as keyof typeof STATUS] ?? STATUS.normal;
  const past = data.alerts.filter((a) => a.spx_12m != null);
  const ups = past.filter((a) => (a.spx_12m ?? 0) > 0).length;
  const avg12 = past.reduce((s, a) => s + (a.spx_12m ?? 0), 0) / Math.max(past.length, 1);
  const series = data.series
    .filter((r) => r.z != null)
    .map((r) => ({
      month: r.month,
      share: r.buyer_share * 100,
      baseline: (r.baseline ?? 0) * 100,
      alert: r.status === "unusual" || r.status === "extreme" ? r.buyer_share * 100 : null,
    }));
  // Gauge: position of the latest reading between -4 and +6 standard deviations.
  const gaugePos = Math.min(100, Math.max(0, ((l.z + 4) / 10) * 100));

  return (
    <>
      <section className={`radar-hero ${st.cls}`}>
        <div className="radar-top">
          <span className="eyebrow">Insider radar · {monthName(l.month)}</span>
          <span className={`pill ${st.cls}`}>
            {st.dot} {st.label}
          </span>
        </div>
        <h2>{headline(l.status, l.direction)}</h2>
        <p className="lede">
          In {monthName(l.month)}, <strong>{share(l.buyer_share)}</strong> of company executives
          and directors who traded their own stock were <strong>buyers</strong> (
          {num(l.buyers)} bought, {num(l.sellers)} sold). The usual level over the last 5
          years is about <strong>{share(l.baseline)}</strong>.
        </p>
        <div className="gauge" aria-label="How unusual this month is">
          <div className="gauge-zones">
            <span className="z-sell" />
            <span className="z-normal" />
            <span className="z-unusual" />
            <span className="z-extreme" />
          </div>
          <div className="gauge-needle" style={{ left: `${gaugePos}%` }} />
          <div className="gauge-labels">
            <span>Selling</span>
            <span>Normal</span>
            <span>Unusual</span>
            <span className="right">Extreme buying</span>
          </div>
        </div>
      </section>

      <section className="panel">
        <h3>Why watch this?</h3>
        <p>
          Executives know their own companies better than anyone. One insider buying says little
          (we tested that, see Research). But when insiders <strong>across the whole market</strong>{" "}
          suddenly start buying at the same time, it has usually happened during moments of fear,
          and the market has usually been higher a year later.
        </p>
        <div className="kpis three">
          <div className="kpi">
            <div className="kpi-label">Times the radar lit up</div>
            <div className="kpi-value">{data.alerts.length}</div>
            <div className="kpi-note">since 2009</div>
          </div>
          <div className="kpi">
            <div className="kpi-label">S&amp;P 500 higher 12 months later</div>
            <div className="kpi-value pos">
              {ups} of {past.length}
            </div>
            <div className="kpi-note">vs {share(data.base_rates.share_up_12m)} of all months</div>
          </div>
          <div className="kpi">
            <div className="kpi-label">Average 12-month move after an alert</div>
            <div className="kpi-value pos">{pct(avg12)}</div>
            <div className="kpi-note">vs {pct(data.base_rates.mean_12m)} after any month</div>
          </div>
        </div>
      </section>

      <section className="panel">
        <h3>20 years of the radar</h3>
        <p className="muted">
          Share of trading insiders who were buyers, each month. Grey: the usual level (5-year
          average). Dots: months when buying was unusual.
        </p>
        <div className="chart">
          <ResponsiveContainer width="100%" height={300}>
            <ComposedChart data={series} margin={{ top: 10, right: 10, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis
                dataKey="month"
                tickFormatter={(m) => m.slice(0, 4)}
                interval={23}
                tickLine={false}
                axisLine={false}
                fontSize={12}
              />
              <YAxis
                tickFormatter={(v) => `${v}%`}
                tickLine={false}
                axisLine={false}
                fontSize={12}
                width={44}
              />
              <Tooltip
                labelFormatter={(m) => monthName(String(m))}
                formatter={(v, name) => [
                  `${Number(v).toFixed(0)}%`,
                  name === "share" ? "buyers" : name === "baseline" ? "usual level" : "alert",
                ]}
              />
              <Line dataKey="baseline" stroke="#b9b5aa" strokeWidth={2} dot={false} />
              <Line dataKey="share" stroke="var(--ink)" strokeWidth={1.5} dot={false} />
              <Scatter dataKey="alert" fill="#e0a100" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="panel">
        <h3>Every time the radar lit up</h3>
        <div className="alerts">
          {[...data.alerts].reverse().map((a) => (
            <div className="alert" key={a.month}>
              <div className="alert-month">{monthName(a.month)}</div>
              <div className="alert-status">
                {STATUS[a.status as keyof typeof STATUS]?.dot} {share(a.buyer_share)} buyers
              </div>
              <div className="alert-after">
                S&amp;P 500 a year later:{" "}
                <strong className={a.spx_12m == null ? "" : a.spx_12m >= 0 ? "pos" : "neg"}>
                  {a.spx_12m == null ? "not yet known" : pct(a.spx_12m, 0)}
                </strong>
              </div>
            </div>
          ))}
        </div>
        <p className="note">
          {data.alerts.length} alerts is a small sample, and some are back to back (Nov and Dec
          2018). Treat this as a historical pattern, not a forecast. Not investment advice.
        </p>
      </section>
    </>
  );
}
