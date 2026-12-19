import type { Overview } from "../types";
import { num } from "../format";

export default function Method({ data }: { data: Overview }) {
  const c = data.counts;
  return (
    <section className="panel prose">
      <h3>How this was built</h3>
      <ol>
        <li>
          <strong>Data.</strong> All SEC insider filings (Forms 3, 4, 5) from{" "}
          {c.first_filing} to {c.last_filing}: {num(c.filings)} filings and{" "}
          {num(c.transactions)} transactions by {num(c.insiders)} insiders in{" "}
          {num(c.companies)} companies, from the SEC's quarterly data sets.
        </li>
        <li>
          <strong>Cleaning.</strong> Employee-plan purchases, impossible values and price
          outliers are flagged and excluded (see Data quality). Pre-planned 10b5-1 trades are
          excluded using the SEC's own flag.
        </li>
        <li>
          <strong>Signal.</strong> A cluster buy is 3+ directors or officers buying the stock on
          the open market within 30 days, at least $10,000 each, on original Form 4 filings, in
          companies with a stock ticker.
        </li>
        <li>
          <strong>Timing.</strong> The signal date is when the last filing needed to complete
          the cluster became public: on average 14 days after the first insider bought. An
          ordinary investor could not have acted earlier.
        </li>
        <li>
          <strong>Backtest.</strong> Buy at the close of the first trading day after the signal
          date. Compare returns over 1, 3, 6 and 12 months with the S&amp;P 500 (SPY) and with
          small companies (Russell 2000, IWM) over exactly the same days.
        </li>
        <li>
          <strong>Honesty checks.</strong> Medians and capped averages next to plain averages;
          every signal gets a status so missing data is visible; filters are chosen on
          2006–2018 and confirmed on unseen 2019–2026 data.
        </li>
      </ol>
      <h3>Limits</h3>
      <ul>
        <li>The free price data misses most delisted companies, which usually biases results upwards.</li>
        <li>A ticker can be reused by another company over the years.</li>
        <li>No trading costs, taxes or spreads; small companies are costly to trade.</li>
        <li>Price data is used for research only and is not published here.</li>
      </ul>
      <h3>Tech</h3>
      <p>
        Python, SQLAlchemy, pandas, FastAPI, PostgreSQL/SQLite, React + TypeScript + Recharts,
        Docker, GitHub Actions (tests on every push, this site rebuilt automatically).
      </p>
      <p className="muted">
        Data generated {data.generated}. This is educational research, not investment advice.
      </p>
    </section>
  );
}
