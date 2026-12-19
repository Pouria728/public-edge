import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Overview } from "../types";
import { num } from "../format";

const FLAGS: Record<string, { title: string; text: string }> = {
  SYNCHRONIZED_PURCHASE: {
    title: "Employee-plan purchases",
    text: "Five or more insiders buying on the same day at exactly the same price: a company plan, not a decision. In September 2026 one large chip maker showed 31 executives each 'buying' about $4,000 of stock this way. Without this filter it would have looked like the strongest signal of the quarter.",
  },
  VALUE_IMPOSSIBLE: {
    title: "Impossible amounts",
    text: "Single trades worth more than $5 billion. One 2006 filing reports a price of $935,000 per share: the total value was typed into the price column.",
  },
  PRICE_OUTLIER: {
    title: "Prices far from normal",
    text: "A price 20 times above or below the company's usual price that year. Usually a typing or unit error.",
  },
};

export default function DataQuality({ data }: { data: Overview }) {
  const perYear = data.per_year.filter((r) => r.year >= 2006 && r.year <= 2026);
  return (
    <>
      <section className="panel">
        <h3>Official data is messy</h3>
        <p>
          SEC filings are typed in by companies and lawyers, and they contain errors and
          "purchases" that are not real decisions. Every problem row is <strong>flagged, not
          deleted</strong>, so each exclusion can be counted and explained.
        </p>
        <div className="flags">
          {Object.entries(FLAGS).map(([k, f]) => (
            <div className="flag" key={k}>
              <div className="flag-n">{num(data.flags[k] ?? 0)}</div>
              <div className="flag-title">{f.title}</div>
              <p>{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <h3>Insiders sell far more often than they buy</h3>
        <p className="muted">
          Open-market purchases and sales reported each year. Sales include many pre-planned
          trades and diversification, which say little about the insider's view; purchases are
          rarer and more informative.
        </p>
        <div className="chart">
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={perYear} margin={{ top: 10, right: 10, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis dataKey="year" tickLine={false} axisLine={false} fontSize={12} />
              <YAxis
                tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                tickLine={false}
                axisLine={false}
                fontSize={12}
                width={44}
              />
              <Tooltip formatter={(v) => num(Number(v))} />
              <Legend />
              <Line dataKey="sales" name="Sales" stroke="var(--neg)" strokeWidth={2} dot={false} />
              <Line dataKey="purchases" name="Purchases" stroke="var(--pos)" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>
    </>
  );
}
