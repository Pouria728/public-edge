import type { FilterRow, Overview } from "../types";
import { num, pct, share, tone } from "../format";

const TITLES: Record<string, string> = {
  size: "Company size (daily trading volume before the signal)",
  prior_move: "Stock move in the 3 months before, vs the market",
  purchase: "Total amount the insiders bought",
  speed: "Days from the last insider trade to the public signal",
  ceo_cfo: "CEO or CFO among the buyers",
};

export default function Filters({ data }: { data: Overview }) {
  const f = data.filters;
  const features = Array.from(new Set(f.singles.map((r) => r.feature)));
  const split = f.holdout_start;

  return (
    <>
      <section className="panel">
        <h3>Can a smarter filter rescue the signal?</h3>
        <p>
          We split signals into groups and judged each group twice: on{" "}
          <strong>2006–{split - 1}</strong> data, where an analyst would have discovered it, and
          on <strong>{split}–2026</strong> data it had never seen. A group only{" "}
          <strong>survives</strong> if its typical (median) signal beats the S&amp;P 500 in both
          periods. Testing many groups finds some winners by pure chance, so this second check
          matters.
        </p>
        <div className="answer">
          <span className="answer-label">Result</span>
          <p>
            Of {num(f.tested)} groups tested, <strong>no single filter survived</strong> and only{" "}
            {f.survivors.length} combination did, roughly what chance alone would produce.
          </p>
        </div>
      </section>

      {f.survivors.length > 0 && (
        <section className="panel">
          <h3>The only surviving combination (a lead, not a strategy)</h3>
          <FilterTable rows={f.survivors} split={split} />
        </section>
      )}

      {features.map((feat) => (
        <section className="panel" key={feat}>
          <h3>{TITLES[feat] ?? feat}</h3>
          <FilterTable rows={f.singles.filter((r) => r.feature === feat)} split={split} />
        </section>
      ))}
    </>
  );
}

function FilterTable({ rows, split }: { rows: FilterRow[]; split: number }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th rowSpan={2}>Group</th>
            <th colSpan={3} className="center">
              2006–{split - 1} (discovery)
            </th>
            <th colSpan={3} className="center">
              {split}–2026 (unseen)
            </th>
            <th rowSpan={2}>Survives</th>
          </tr>
          <tr>
            <th>Signals</th>
            <th>Typical</th>
            <th>Beat mkt</th>
            <th>Signals</th>
            <th>Typical</th>
            <th>Beat mkt</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.group}>
              <td>{r.group}</td>
              <td>{num(r.disc_n)}</td>
              <td className={tone(r.disc_median)}>{pct(r.disc_median)}</td>
              <td>{share(r.disc_hit_rate)}</td>
              <td>{num(r.hold_n)}</td>
              <td className={tone(r.hold_median)}>{pct(r.hold_median)}</td>
              <td>{share(r.hold_hit_rate)}</td>
              <td>{r.survives ? <span className="badge pos">yes</span> : <span className="muted">no</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
