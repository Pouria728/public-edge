"""Event study for signals.

For each signal:
    entry  = close of the first trading day AFTER the signal date (the day the information
             became public; filings often arrive after the market closes, so the same day's
             close would not have been reachable).
    exit   = close N trading days after entry, for N in HORIZONS.
    excess = stock return - SPY return over exactly the same days.

Every signal gets a status, so nothing silently disappears:
    ok            full window available
    no_prices     the ticker is not in the price data (often delisted or renamed)
    not_trading   prices exist but not around the signal date (ticker gone or reused)
    ended_early   the stock stopped trading before the window ended (often delisting)
    too_recent    the window has not finished yet
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
import pandas as pd
from sqlalchemy import text
from sqlalchemy.engine import Engine

from public_edge.ingest.stooq_prices import BENCHMARK_EXTERNAL_ID, SMALLCAP_EXTERNAL_ID

HORIZONS = {"1m": 21, "3m": 63, "6m": 126, "12m": 252}
MAX_ENTRY_GAP_DAYS = 7  # entry must be within a week of the signal (else the ticker wasn't trading)


@dataclass
class EventResult:
    signal_id: int
    horizon: str
    status: str
    entry_date: object = None
    stock_return: float | None = None
    bench_return: float | None = None
    smallcap_return: float | None = None

    @property
    def excess(self) -> float | None:
        if self.stock_return is None or self.bench_return is None:
            return None
        return self.stock_return - self.bench_return


def evaluate_signal(
    signal_id: int,
    signal_date,
    prices: pd.Series | None,
    bench: pd.Series,
    smallcap: pd.Series | None = None,
) -> list[EventResult]:
    """prices / bench: close prices indexed by date (ascending)."""
    if prices is None or prices.empty:
        return [EventResult(signal_id, h, "no_prices") for h in HORIZONS]

    after = prices[prices.index > signal_date]
    if after.empty or (after.index[0] - signal_date).days > MAX_ENTRY_GAP_DAYS:
        return [EventResult(signal_id, h, "not_trading") for h in HORIZONS]

    entry_date = after.index[0]
    entry = after.iloc[0]
    bench_after = bench[bench.index >= entry_date]
    out = []
    for name, n in HORIZONS.items():
        if len(bench_after) <= n:
            out.append(EventResult(signal_id, name, "too_recent", entry_date))
            continue
        exit_date = bench_after.index[n]
        if after.index[-1] < exit_date:
            out.append(EventResult(signal_id, name, "ended_early", entry_date))
            continue
        exit_price = after[after.index <= exit_date].iloc[-1]
        small_ret = None
        if smallcap is not None:
            sc = smallcap[(smallcap.index >= entry_date) & (smallcap.index <= exit_date)]
            if len(sc) > 1 and sc.index[-1] == exit_date:
                small_ret = float(sc.iloc[-1] / sc.iloc[0] - 1)
        out.append(
            EventResult(
                signal_id,
                name,
                "ok",
                entry_date,
                stock_return=float(exit_price / entry - 1),
                bench_return=float(bench_after.iloc[n] / bench_after.iloc[0] - 1),
                smallcap_return=small_ret,
            )
        )
    return out


def run_event_study(engine: Engine, kind: str = "cluster_buy") -> pd.DataFrame:
    """Evaluate every signal of one kind. Returns one row per (signal, horizon)."""
    with engine.connect() as conn:
        signals = pd.read_sql(
            text(
                "SELECT s.id, s.company_id, s.signal_date, s.n_insiders, s.total_value,"
                " s.includes_ceo_or_cfo FROM signals s WHERE s.kind = :kind"
            ),
            conn,
            params={"kind": kind},
        )
        prices = pd.read_sql(
            text(
                "SELECT p.company_id, p.day, CAST(p.close AS FLOAT) AS close FROM daily_prices p"
                " WHERE p.company_id IN (SELECT company_id FROM signals WHERE kind = :kind)"
                " OR p.company_id IN (SELECT id FROM companies WHERE external_id IN (:b1, :b2))"
            ),
            conn,
            params={"kind": kind, "b1": BENCHMARK_EXTERNAL_ID, "b2": SMALLCAP_EXTERNAL_ID},
        )
        ids = dict(
            conn.execute(
                text("SELECT external_id, id FROM companies WHERE external_id IN (:b1, :b2)"),
                {"b1": BENCHMARK_EXTERNAL_ID, "b2": SMALLCAP_EXTERNAL_ID},
            ).all()
        )
        bench_id, small_id = ids.get(BENCHMARK_EXTERNAL_ID), ids.get(SMALLCAP_EXTERNAL_ID)

    prices["day"] = pd.to_datetime(prices["day"]).dt.date
    by_company = {
        cid: g.set_index("day")["close"].sort_index() for cid, g in prices.groupby("company_id")
    }
    bench = by_company.get(bench_id)
    if bench is None:
        raise RuntimeError(
            "Benchmark prices (SPY) are missing: run `public-edge prices-load` first"
        )
    smallcap = by_company.get(small_id)

    signals["signal_date"] = pd.to_datetime(signals["signal_date"]).dt.date
    results = []
    for row in signals.itertuples(index=False):
        company_prices = by_company.get(row.company_id)
        for r in evaluate_signal(row.id, row.signal_date, company_prices, bench, smallcap):
            results.append(
                {
                    "signal_id": r.signal_id,
                    "horizon": r.horizon,
                    "status": r.status,
                    "entry_date": r.entry_date,
                    "stock_return": r.stock_return,
                    "bench_return": r.bench_return,
                    "excess": r.excess,
                    "smallcap_excess": (
                        r.stock_return - r.smallcap_return
                        if r.stock_return is not None and r.smallcap_return is not None
                        else None
                    ),
                    "signal_year": row.signal_date.year,
                    "n_insiders": row.n_insiders,
                    "total_value": float(row.total_value),
                    "includes_ceo_or_cfo": bool(row.includes_ceo_or_cfo),
                }
            )
    return pd.DataFrame(results)


def summarize(results: pd.DataFrame, by: str | None = None) -> pd.DataFrame:
    """Mean/median excess return, hit rate and t-statistic per horizon (and optional group)."""
    ok = results[results["status"] == "ok"]
    keys = ["horizon"] + ([by] if by else [])
    rows = []
    for key, g in ok.groupby(keys, sort=False):
        x = g["excess"].to_numpy()
        n = len(x)
        sd = float(np.std(x, ddof=1)) if n > 1 else math.nan
        rows.append(
            {
                **dict(zip(keys, key if isinstance(key, tuple) else (key,), strict=True)),
                "n": n,
                "mean_excess": float(np.mean(x)),
                "median_excess": float(np.median(x)),
                # Mean after capping the 1% most extreme results on each side: shows how much
                # of the average comes from a few huge winners (or price-data errors).
                "winsorized_mean": float(np.mean(np.clip(x, *np.quantile(x, [0.01, 0.99])))),
                "hit_rate": float(np.mean(x > 0)),
                "median_vs_smallcap": (
                    float(g["smallcap_excess"].median())
                    if "smallcap_excess" in g and g["smallcap_excess"].notna().any()
                    else math.nan
                ),
                "t_stat": float(np.mean(x) / (sd / math.sqrt(n))) if n > 1 and sd > 0 else math.nan,
            }
        )
    out = pd.DataFrame(rows)
    order = {h: i for i, h in enumerate(HORIZONS)}
    return out.sort_values(keys, key=lambda s: s.map(order) if s.name == "horizon" else s)


def coverage(results: pd.DataFrame, horizon: str = "12m") -> pd.Series:
    """Share of signals by status for one horizon: how much did we really measure?"""
    return results[results["horizon"] == horizon]["status"].value_counts()
