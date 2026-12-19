import { useMemo, useState } from "react";
import type { SignalRow } from "../types";
import { edgarUrl, money, num } from "../format";

const PAGE = 50;

export default function Signals({ rows }: { rows: SignalRow[] | null }) {
  const [query, setQuery] = useState("");
  const [minInsiders, setMinInsiders] = useState(3);
  const [ceoOnly, setCeoOnly] = useState(false);
  const [year, setYear] = useState("all");
  const [page, setPage] = useState(0);

  const years = useMemo(
    () =>
      rows ? Array.from(new Set(rows.map((r) => r.signal_date.slice(0, 4)))).sort().reverse() : [],
    [rows],
  );

  const filtered = useMemo(() => {
    if (!rows) return [];
    const q = query.trim().toLowerCase();
    return rows.filter(
      (r) =>
        r.n_insiders >= minInsiders &&
        (!ceoOnly || r.includes_ceo_or_cfo) &&
        (year === "all" || r.signal_date.startsWith(year)) &&
        (!q || (r.ticker ?? "").toLowerCase().includes(q) || r.name.toLowerCase().includes(q)),
    );
  }, [rows, query, minInsiders, ceoOnly, year]);

  if (!rows) return <p className="muted">Loading signals…</p>;
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const shown = filtered.slice(page * PAGE, (page + 1) * PAGE);
  const reset = () => setPage(0);

  return (
    <section className="panel">
      <h3>Every cluster-buy signal, 2006–2026</h3>
      <p className="muted">
        Three or more directors or officers buying their company's stock with their own money
        (at least $10k each) within 30 days, after removing employee-plan purchases,
        pre-planned trades and data errors. The date is when the cluster became public.
      </p>
      <div className="controls">
        <input
          type="search"
          placeholder="Search ticker or company"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            reset();
          }}
        />
        <select
          value={year}
          onChange={(e) => {
            setYear(e.target.value);
            reset();
          }}
        >
          <option value="all">All years</option>
          {years.map((y) => (
            <option key={y}>{y}</option>
          ))}
        </select>
        <select
          value={minInsiders}
          onChange={(e) => {
            setMinInsiders(Number(e.target.value));
            reset();
          }}
        >
          {[3, 4, 5, 7, 10].map((n) => (
            <option key={n} value={n}>
              {n}+ insiders
            </option>
          ))}
        </select>
        <label className="check">
          <input
            type="checkbox"
            checked={ceoOnly}
            onChange={(e) => {
              setCeoOnly(e.target.checked);
              reset();
            }}
          />
          CEO or CFO bought
        </label>
        <span className="muted count">{num(filtered.length)} signals</span>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Public on</th>
              <th>Company</th>
              <th>Insiders</th>
              <th>Total bought</th>
              <th>CEO/CFO</th>
              <th>Filings</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id}>
                <td className="nowrap">{r.signal_date}</td>
                <td>
                  <span className="ticker">{r.ticker}</span> {r.name}
                </td>
                <td>{r.n_insiders}</td>
                <td>{money(r.total_value)}</td>
                <td>{r.includes_ceo_or_cfo ? "yes" : ""}</td>
                <td>
                  <a href={edgarUrl(r.cik)} target="_blank" rel="noreferrer">
                    SEC ↗
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="pager">
        <button disabled={page === 0} onClick={() => setPage(page - 1)}>
          ← Newer
        </button>
        <span className="muted">
          Page {page + 1} of {pages}
        </span>
        <button disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
          Older →
        </button>
      </div>
      <p className="note">
        A signal is information, not a recommendation: on average these signals did not beat
        the market in recent years (see Findings).
      </p>
    </section>
  );
}
