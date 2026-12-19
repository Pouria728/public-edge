import { useEffect, useState } from "react";
import type { Overview, SignalRow } from "./types";
import Findings from "./pages/Findings";
import Signals from "./pages/Signals";
import Filters from "./pages/Filters";
import DataQuality from "./pages/DataQuality";
import Method from "./pages/Method";

const TABS = [
  { id: "findings", label: "Findings" },
  { id: "signals", label: "Signals" },
  { id: "filters", label: "Can filters help?" },
  { id: "quality", label: "Data quality" },
  { id: "method", label: "Method" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const base = import.meta.env.BASE_URL;

function useHashTab(): [TabId, (t: TabId) => void] {
  const read = () => {
    const h = window.location.hash.replace("#", "");
    return (TABS.some((t) => t.id === h) ? h : "findings") as TabId;
  };
  const [tab, setTab] = useState<TabId>(read);
  useEffect(() => {
    const on = () => setTab(read());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return [tab, (t) => (window.location.hash = t)];
}

export default function App() {
  const [tab, setTab] = useHashTab();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [signals, setSignals] = useState<SignalRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${base}data/overview.json`)
      .then((r) => r.json())
      .then(setOverview)
      .catch(() => setError("Could not load the data."));
  }, []);
  useEffect(() => {
    if (tab === "signals" && !signals) {
      fetch(`${base}data/signals.json`)
        .then((r) => r.json())
        .then(setSignals)
        .catch(() => setError("Could not load the signals."));
    }
  }, [tab, signals]);

  return (
    <div className="page">
      <header className="masthead">
        <div className="brand">
          <span className="logo" aria-hidden>
            ◢
          </span>
          <div>
            <h1>Public Edge</h1>
            <p className="tagline">
              The public data professionals watch, in plain language, with honest evidence of
              whether it works.
            </p>
          </div>
        </div>
        <nav className="tabs" aria-label="Sections">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={t.id === tab ? "tab active" : "tab"}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>

      <main>
        {error && <p className="error">{error}</p>}
        {!overview && !error && <p className="muted">Loading…</p>}
        {overview && tab === "findings" && <Findings data={overview} />}
        {overview && tab === "signals" && <Signals rows={signals} />}
        {overview && tab === "filters" && <Filters data={overview} />}
        {overview && tab === "quality" && <DataQuality data={overview} />}
        {overview && tab === "method" && <Method data={overview} />}
      </main>

      <footer>
        <p>
          Built by Pouria Tarchani ·{" "}
          <a href="https://github.com/Pouria728/public-edge">source code on GitHub</a> · data:
          SEC EDGAR insider filings{overview ? ` ${overview.counts.first_filing.slice(0, 4)}–${overview.counts.last_filing.slice(0, 4)}` : ""}
        </p>
        <p className="muted">Educational research, not investment advice.</p>
      </footer>
    </div>
  );
}
