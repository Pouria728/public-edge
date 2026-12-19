import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Overview } from "../types";
import { num, pct, share, tone } from "../format";

export default function Findings({ data }: { data: Overview }) {
  const twelve = data.backtest.main.find((r) => r.horizon === "12m")!;
  const periods = data.backtest.by_period;
  const recent = periods[periods.length - 1];
  const early = periods[0];
  const byYear = data.backtest.by_year
    .filter((r) => r.n >= 30)
    .map((r) => ({ year: r.signal_year, median: r.median_excess * 100, n: r.n }));
  const cov = data.backtest.coverage;
  const covTotal = Object.values(cov).reduce((a, b) => a + b, 0);

  return (
    <>
      <section className="hero">
        <p className="eyebrow">The question</p>
        <h2>
          When several company insiders buy their own stock, can an ordinary investor who
          reads the public filing still profit?
        </h2>
        <p className="lede">
          We tested every insider cluster buy in 20 years of SEC filings: buy the day after it
          becomes public, hold for a year, compare with simply owning the S&amp;P 500.
        </p>
        <div className="answer">
          <span className="answer-label">Short answer</span>
          <p>
            <strong>Not anymore.</strong> The average looks good because of a few huge winners,
            but the typical signal lost to the market, and since 2021 only{" "}
            <strong>{share(recent.hit_rate)}</strong> of signals beat it.
          </p>
        </div>
      </section>

      <section className="cards">
        <Card label="SEC filings analysed" value={num(data.counts.filings)} />
        <Card label="Insider purchases" value={num(data.counts.purchases)} />
        <Card label="Cluster-buy signals" value={num(data.counts.signals)} />
        <Card label="Signals measured (12 months)" value={num(twelve.n)} />
      </section>

      <section className="panel">
        <h3>Result after 12 months, versus the S&amp;P 500</h3>
        <div className="kpis">
          <Kpi label="Average" value={pct(twelve.mean_excess)} note="pulled up by a few big winners" />
          <Kpi label="Average without extremes" value={pct(twelve.winsorized_mean)} note="top and bottom 1% capped" />
          <Kpi label="Typical signal (median)" value={pct(twelve.median_excess)} note="half did better, half worse" />
          <Kpi label="Signals that beat the market" value={share(twelve.hit_rate)} note="a coin flip would be 50%" />
        </div>
      </section>

      <section className="panel">
        <h3>The edge faded over time</h3>
        <p className="muted">
          Typical (median) 12-month result versus the S&amp;P 500, by year the signal became
          public. Red years: the typical signal lost to the market.
        </p>
        <div className="chart">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={byYear} margin={{ top: 10, right: 10, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis dataKey="year" tickLine={false} axisLine={false} fontSize={12} />
              <YAxis
                tickFormatter={(v) => `${v}%`}
                tickLine={false}
                axisLine={false}
                fontSize={12}
                width={44}
              />
              <ReferenceLine y={0} stroke="var(--ink)" />
              <Tooltip
                formatter={(v) => [`${Number(v).toFixed(1)}%`, "median vs S&P 500"]}
                labelFormatter={(l) => `Signals from ${l}`}
              />
              <Bar dataKey="median" radius={[3, 3, 0, 0]}>
                {byYear.map((d) => (
                  <Cell key={d.year} fill={d.median >= 0 ? "var(--pos)" : "var(--neg)"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>Period</th>
              <th>Signals</th>
              <th>Typical result</th>
              <th>Beat S&amp;P 500</th>
              <th>Typical vs small caps</th>
            </tr>
          </thead>
          <tbody>
            {periods.map((p) => (
              <tr key={p.period}>
                <td>{p.period}</td>
                <td>{num(p.n)}</td>
                <td className={tone(p.median_excess)}>{pct(p.median_excess)}</td>
                <td>{share(p.hit_rate)}</td>
                <td className={tone(p.median_vs_smallcap)}>{pct(p.median_vs_smallcap)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="note">
          From {early.period} to {recent.period}, the share of signals that beat the market fell
          from {share(early.hit_rate)} to {share(recent.hit_rate)}. Comparing with small
          companies instead (Russell 2000) does not change the picture.
        </p>
      </section>

      <section className="panel">
        <h3>What we could not measure</h3>
        <p className="muted">
          The free price data lacks most companies that went bankrupt or were delisted. Those
          usually did badly, so the real results are probably <strong>worse</strong> than shown.
        </p>
        <div className="coverage" role="img" aria-label="Share of signals measured">
          {[
            ["ok", "measured"],
            ["no_prices", "no price data (often delisted)"],
            ["not_trading", "not trading at signal date"],
            ["too_recent", "12 months not over yet"],
          ].map(([k, label]) =>
            cov[k] ? (
              <div key={k} className={`seg seg-${k}`} style={{ flex: cov[k] }} title={`${label}: ${num(cov[k])}`}>
                <span>
                  {label} · {Math.round((cov[k] / covTotal) * 100)}%
                </span>
              </div>
            ) : null,
          )}
        </div>
      </section>
    </>
  );
}

function Card({ label, value }: { label: string; value: string }) {
  return (
    <div className="card">
      <div className="card-value">{value}</div>
      <div className="card-label">{label}</div>
    </div>
  );
}

function Kpi({ label, value, note }: { label: string; value: string; note: string }) {
  const cls = value.startsWith("+") ? "pos" : value.startsWith("-") ? "neg" : "";
  return (
    <div className="kpi">
      <div className="kpi-label">{label}</div>
      <div className={`kpi-value ${cls}`}>{value}</div>
      <div className="kpi-note">{note}</div>
    </div>
  );
}
