"""Export the data behind the public dashboard as static JSON files.

What is exported (safe to publish):
    - signals and counts derived from SEC filings (public data)
    - AGGREGATED backtest statistics (no individual prices or price series)

What is never exported: raw prices from the price source, whose license is personal use only.
"""

from __future__ import annotations

import json
import math
from datetime import date
from pathlib import Path

import pandas as pd
from sqlalchemy import text
from sqlalchemy.engine import Engine

from public_edge import __version__
from public_edge.backtest import event_study, filters
from public_edge.ingest.stooq_prices import BENCHMARK_EXTERNAL_ID
from public_edge.signals import radar as radar_mod


def _clean(obj):
    """Make pandas/numpy values JSON-friendly (NaN -> None, dates -> ISO strings)."""
    if isinstance(obj, dict):
        return {str(k): _clean(v) for k, v in obj.items()}
    if isinstance(obj, list | tuple):
        return [_clean(v) for v in obj]
    if isinstance(obj, float) and math.isnan(obj):
        return None
    if isinstance(obj, date):
        return obj.isoformat()
    if hasattr(obj, "item"):  # numpy scalar
        return _clean(obj.item())
    return obj


def _write(path: Path, data) -> None:
    path.write_text(json.dumps(_clean(data), separators=(",", ":")), encoding="utf-8")


def export_site_data(engine: Engine, out_dir: Path) -> dict[str, int]:
    out_dir.mkdir(parents=True, exist_ok=True)
    with engine.connect() as conn:
        q = lambda sql: pd.read_sql(text(sql), conn)  # noqa: E731
        signals = q(
            "SELECT s.id, c.ticker, c.name, c.external_id AS cik, s.signal_date,"
            " s.first_trade_date, s.last_trade_date, s.n_insiders,"
            " CAST(s.total_value AS FLOAT) AS total_value, s.includes_ceo_or_cfo"
            " FROM signals s JOIN companies c ON c.id = s.company_id"
            " WHERE s.kind = 'cluster_buy' ORDER BY s.signal_date DESC, s.id DESC"
        )
        counts = (
            q(
                "SELECT (SELECT COUNT(*) FROM filings) AS filings,"
                " (SELECT COUNT(*) FROM transactions) AS transactions,"
                " (SELECT COUNT(*) FROM transactions WHERE direction = 'BUY') AS purchases,"
                " (SELECT COUNT(*) FROM transactions WHERE direction = 'SELL') AS sales,"
                " (SELECT COUNT(*) FROM companies"
                " WHERE external_id NOT LIKE 'INDEX:%') AS companies,"
                " (SELECT COUNT(*) FROM insiders) AS insiders,"
                " (SELECT MIN(filed_at) FROM filings) AS first_filing,"
                " (SELECT MAX(filed_at) FROM filings) AS last_filing"
            )
            .iloc[0]
            .to_dict()
        )
        flags = q("SELECT flag, COUNT(*) AS n FROM transaction_flags GROUP BY flag")
        per_year = q(
            "SELECT CAST(strftime('%Y', f.filed_at) AS INTEGER) AS year,"
            " SUM(CASE WHEN t.direction = 'BUY' THEN 1 ELSE 0 END) AS purchases,"
            " SUM(CASE WHEN t.direction = 'SELL' THEN 1 ELSE 0 END) AS sales"
            " FROM transactions t JOIN filings f ON f.id = t.filing_id GROUP BY 1 ORDER BY 1"
        )

    signals["signal_year"] = pd.to_datetime(signals["signal_date"]).dt.year
    sig_per_year = signals.groupby("signal_year").size().rename("signals").reset_index()
    per_year = per_year.merge(sig_per_year, left_on="year", right_on="signal_year", how="left")
    per_year["signals"] = per_year["signals"].fillna(0).astype(int)

    # ---- aggregated backtest results
    results = event_study.run_event_study(engine)
    main = event_study.summarize(results)
    twelve = results[results["horizon"] == "12m"].copy()
    twelve["period"] = pd.cut(
        twelve["signal_year"],
        [2005, 2010, 2015, 2020, 2027],
        labels=["2006-10", "2011-15", "2016-20", "2021-26"],
    ).astype(str)
    by_period = event_study.summarize(twelve, "period")
    by_year = event_study.summarize(twelve, "signal_year")
    coverage = event_study.coverage(results, "12m")

    study = filters.run_filter_study(engine)
    singles = pd.concat([filters.filter_table(study, f) for f in filters.FEATURES])
    combos = filters.combined_table(study)

    _write(
        out_dir / "overview.json",
        {
            "generated": date.today(),
            "version": __version__,
            "counts": {**counts, "signals": len(signals)},
            "flags": dict(zip(flags["flag"], flags["n"], strict=True)),
            "per_year": per_year[["year", "purchases", "sales", "signals"]].to_dict("records"),
            "backtest": {
                "main": main.to_dict("records"),
                "by_period": by_period.to_dict("records"),
                "by_year": by_year.to_dict("records"),
                "coverage": coverage.to_dict(),
            },
            "filters": {
                "holdout_start": filters.HOLDOUT_START,
                "tested": len(singles) + len(combos),
                "singles": singles.to_dict("records"),
                "survivors": combos[combos["survives"]].to_dict("records"),
            },
        },
    )
    _write(
        out_dir / "signals.json",
        signals[
            [
                "id",
                "ticker",
                "name",
                "cik",
                "signal_date",
                "first_trade_date",
                "n_insiders",
                "total_value",
                "includes_ceo_or_cfo",
            ]
        ].to_dict("records"),
    )
    _write(out_dir / "radar.json", build_radar(engine))
    return {"signals": len(signals), "years": len(per_year)}


def build_radar(engine: Engine) -> dict:
    """Monthly market-wide insider buyer share, its anomaly status, and past alerts with the
    S&P 500's following 6/12-month moves (index-level aggregates only)."""
    radar = radar_mod.radar_from_counts(radar_mod.monthly_counts(engine))
    with engine.connect() as conn:
        spx = pd.read_sql(
            text(
                "SELECT p.day, CAST(p.close AS FLOAT) AS close FROM daily_prices p"
                " JOIN companies c ON c.id = p.company_id WHERE c.external_id = :b ORDER BY p.day"
            ),
            conn,
            params={"b": BENCHMARK_EXTERNAL_ID},
        )
    spx["month"] = spx["day"].astype(str).str[:7]
    month_close = spx.groupby("month")["close"].last()
    alerts = radar_mod.alerts_with_outcomes(radar, month_close)
    latest = radar.dropna(subset=["z"]).iloc[-1]
    return {
        "generated": date.today(),
        "thresholds": {"unusual": radar_mod.UNUSUAL, "extreme": radar_mod.EXTREME},
        "window_months": radar_mod.WINDOW,
        "latest": {
            "month": latest["month"],
            "status": latest["status"],
            "direction": latest["direction"],
            "z": float(latest["z"]),
            "buyer_share": float(latest["buyer_share"]),
            "baseline": float(latest["baseline"]),
            "buyers": int(latest["buyers"]),
            "sellers": int(latest["sellers"]),
        },
        "series": radar[
            ["month", "buyers", "sellers", "buyer_share", "baseline", "z", "status"]
        ].to_dict("records"),
        "alerts": [a.__dict__ for a in alerts],
        "base_rates": radar_mod.base_rates(month_close),
    }
