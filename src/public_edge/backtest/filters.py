"""Do some kinds of cluster buys still work? A filter study with an out-of-sample check.

Testing many filters on the same data finds some that look good by pure chance
("data snooping"). To guard against that, every filter is judged on two separate periods:

    discovery  signals from 2006-2018: where an analyst would have found the filter
    holdout    signals from 2019-2026: data the filter was never tuned on

A filter only counts as real if it beats the S&P 500 in BOTH periods.

Features computed for each signal (all known on the signal date, so no look-ahead):
    size          average daily dollar volume over the 60 trading days before entry,
                  a proxy for company size and how easy the stock is to trade
    prior_move    stock return minus S&P 500 return over the 63 trading days before entry
                  (did insiders buy after a fall?)
    purchase      total value bought by the cluster
    speed         days between the last insider trade and the signal date
    ceo_cfo       whether the CEO or CFO is among the buyers
"""

from __future__ import annotations

import math
from datetime import date

import numpy as np
import pandas as pd

HOLDOUT_START = 2019
LOOKBACK = 63
VOLUME_WINDOW = 60


def signal_features(
    signal_date: date, close: pd.Series | None, volume: pd.Series | None, bench: pd.Series
) -> dict[str, float]:
    """Features known on the signal date. close / volume / bench are indexed by date."""
    if close is None or close.empty:
        return {"dollar_volume": math.nan, "prior_excess": math.nan}
    before = close[close.index <= signal_date]
    vol_before = volume[volume.index <= signal_date] if volume is not None else None
    out = {"dollar_volume": math.nan, "prior_excess": math.nan}
    if vol_before is not None and len(before) >= VOLUME_WINDOW:
        dv = before.iloc[-VOLUME_WINDOW:] * vol_before.reindex(before.index[-VOLUME_WINDOW:])
        out["dollar_volume"] = float(dv.mean())
    b = bench[bench.index <= signal_date]
    if len(before) > LOOKBACK and len(b) > LOOKBACK:
        stock_ret = before.iloc[-1] / before.iloc[-1 - LOOKBACK] - 1
        bench_ret = b.iloc[-1] / b.iloc[-1 - LOOKBACK] - 1
        out["prior_excess"] = float(stock_ret - bench_ret)
    return out


def bucketize(df: pd.DataFrame) -> pd.DataFrame:
    """Turn raw features into readable groups. Size cut-offs are fixed numbers, not
    quantiles of the whole sample, so the holdout period does not influence them."""
    out = df.copy()
    out["size"] = pd.cut(
        out["dollar_volume"],
        [0, 1e6, 10e6, 100e6, math.inf],
        labels=[
            "micro (<$1M/day)",
            "small ($1-10M/day)",
            "mid ($10-100M/day)",
            "large (>$100M/day)",
        ],
    )
    out["prior_move"] = pd.cut(
        out["prior_excess"],
        [-math.inf, -0.20, 0.0, 0.20, math.inf],
        labels=["fell >20% vs market", "fell 0-20%", "rose 0-20%", "rose >20%"],
    )
    out["purchase"] = pd.cut(
        out["total_value"],
        [0, 250e3, 1e6, 5e6, math.inf],
        labels=["<$250k", "$250k-1M", "$1-5M", ">$5M"],
    )
    out["speed"] = pd.cut(
        out["days_to_public"],
        [-math.inf, 3, 10, math.inf],
        labels=["up to 3 days", "4-10 days", ">10 days"],
    )
    out["ceo_cfo"] = out["includes_ceo_or_cfo"].map({True: "CEO/CFO bought", False: "no CEO/CFO"})
    out["sample"] = np.where(out["signal_year"] >= HOLDOUT_START, "holdout", "discovery")
    return out


def _stats(x: np.ndarray) -> dict[str, float]:
    n = len(x)
    if n == 0:
        return {"n": 0, "median": math.nan, "capped_mean": math.nan, "hit_rate": math.nan}
    lo, hi = np.quantile(x, [0.01, 0.99]) if n >= 100 else (x.min(), x.max())
    return {
        "n": n,
        "median": float(np.median(x)),
        "capped_mean": float(np.mean(np.clip(x, lo, hi))),
        "hit_rate": float(np.mean(x > 0)),
    }


def filter_table(df: pd.DataFrame, feature: str, min_n: int = 30) -> pd.DataFrame:
    """One row per group of `feature`, with discovery and holdout statistics side by side."""
    rows = []
    for group, g in df.groupby(feature, observed=True):
        d = _stats(g.loc[g["sample"] == "discovery", "excess"].to_numpy())
        h = _stats(g.loc[g["sample"] == "holdout", "excess"].to_numpy())
        if d["n"] < min_n or h["n"] < min_n:
            continue
        rows.append(
            {
                "feature": feature,
                "group": str(group),
                **{f"disc_{k}": v for k, v in d.items()},
                **{f"hold_{k}": v for k, v in h.items()},
                # Survives = the typical signal beats the market in both periods.
                "survives": bool(d["median"] > 0 and h["median"] > 0),
            }
        )
    return pd.DataFrame(rows)


FEATURES = ["size", "prior_move", "purchase", "speed", "ceo_cfo"]


def combined_table(df: pd.DataFrame, min_n: int = 30) -> pd.DataFrame:
    """Best single-feature groups combined, two at a time (kept small on purpose)."""
    rows = []
    for i, a in enumerate(FEATURES):
        for b in FEATURES[i + 1 :]:
            for (ga, gb), g in df.groupby([a, b], observed=True):
                d = _stats(g.loc[g["sample"] == "discovery", "excess"].to_numpy())
                h = _stats(g.loc[g["sample"] == "holdout", "excess"].to_numpy())
                if d["n"] < min_n or h["n"] < min_n:
                    continue
                rows.append(
                    {
                        "feature": f"{a} + {b}",
                        "group": f"{ga} & {gb}",
                        **{f"disc_{k}": v for k, v in d.items()},
                        **{f"hold_{k}": v for k, v in h.items()},
                        "survives": bool(d["median"] > 0 and h["median"] > 0),
                    }
                )
    return pd.DataFrame(rows)


# --------------------------------------------------------------------------- run on the db


def run_filter_study(engine, horizon: str = "12m") -> pd.DataFrame:
    """One row per measured signal: its excess return at `horizon` plus its features."""
    from sqlalchemy import text

    from public_edge.backtest.event_study import evaluate_signal
    from public_edge.ingest.stooq_prices import BENCHMARK_EXTERNAL_ID

    with engine.connect() as conn:
        signals = pd.read_sql(
            text(
                "SELECT id, company_id, signal_date, last_trade_date, n_insiders,"
                " CAST(total_value AS FLOAT) AS total_value, includes_ceo_or_cfo"
                " FROM signals WHERE kind = 'cluster_buy'"
            ),
            conn,
        )
        prices = pd.read_sql(
            text("SELECT company_id, day, CAST(close AS FLOAT) AS close, volume FROM daily_prices"),
            conn,
        )
        bench_id = conn.scalar(
            text("SELECT id FROM companies WHERE external_id = :b"), {"b": BENCHMARK_EXTERNAL_ID}
        )

    prices["day"] = pd.to_datetime(prices["day"]).dt.date
    close, volume = {}, {}
    for cid, g in prices.groupby("company_id"):
        g = g.set_index("day").sort_index()
        close[cid], volume[cid] = g["close"], g["volume"].astype(float)
    bench = close[bench_id]

    rows = []
    for s in signals.itertuples(index=False):
        sd = pd.to_datetime(s.signal_date).date()
        res = {r.horizon: r for r in evaluate_signal(s.id, sd, close.get(s.company_id), bench)}
        r = res[horizon]
        if r.status != "ok":
            continue
        feats = signal_features(sd, close.get(s.company_id), volume.get(s.company_id), bench)
        rows.append(
            {
                "signal_id": s.id,
                "signal_year": sd.year,
                "excess": r.excess,
                "total_value": s.total_value,
                "includes_ceo_or_cfo": bool(s.includes_ceo_or_cfo),
                "days_to_public": (sd - pd.to_datetime(s.last_trade_date).date()).days,
                **feats,
            }
        )
    return bucketize(pd.DataFrame(rows))


def write_filter_report(df: pd.DataFrame, path, horizon: str = "12m"):
    from pathlib import Path

    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)

    def pct(x):
        return "n/a" if x != x else f"{x * 100:+.1f}%"

    def table(t: pd.DataFrame) -> list[str]:
        head = (
            "| group | discovery n | discovery median | discovery beats S&P | "
            "holdout n | holdout median | holdout beats S&P | holdout capped mean | survives |"
        )
        lines = [head, "|---|---|---|---|---|---|---|---|---|"]
        for r in t.to_dict("records"):
            lines.append(
                f"| {r['group']} | {r['disc_n']:,} | {pct(r['disc_median'])} | "
                f"{r['disc_hit_rate'] * 100:.0f}% | {r['hold_n']:,} | {pct(r['hold_median'])} | "
                f"{r['hold_hit_rate'] * 100:.0f}% | {pct(r['hold_capped_mean'])} | "
                f"{'✅' if r['survives'] else '—'} |"
            )
        return lines

    overall_d = _stats(df.loc[df["sample"] == "discovery", "excess"].to_numpy())
    overall_h = _stats(df.loc[df["sample"] == "holdout", "excess"].to_numpy())
    singles = pd.concat([filter_table(df, f) for f in FEATURES], ignore_index=True)
    combos = combined_table(df)
    tested = len(singles) + len(combos)
    surv_s = singles[singles["survives"]]
    surv_c = combos[combos["survives"]].sort_values("hold_median", ascending=False)

    titles = {
        "size": "Company size (average daily dollar volume before the signal)",
        "prior_move": "Stock move in the 3 months before the signal, vs the market",
        "purchase": "Total amount bought by the cluster",
        "speed": "Days from the last insider trade to the public signal",
        "ceo_cfo": "CEO or CFO among the buyers",
    }
    lines = [
        f"# Which insider cluster buys still work? ({horizon} excess return vs S&P 500)",
        "",
        "**Method.** Every filter is judged on two separate periods: *discovery* (signals "
        f"2006-{HOLDOUT_START - 1}) and *holdout* ({HOLDOUT_START}-2026, never used to choose "
        "anything). A filter **survives** only if the *median* signal beats the S&P 500 in both "
        "periods. Medians are used because a few extreme winners distort averages.",
        "",
        f"**Baseline (all measured signals):** discovery median {pct(overall_d['median'])} "
        f"({overall_d['n']:,} signals), holdout median {pct(overall_h['median'])} "
        f"({overall_h['n']:,} signals).",
        "",
    ]
    for f in FEATURES:
        t = singles[singles["feature"] == f]
        if t.empty:
            continue
        lines += [f"## {titles[f]}", "", *table(t), ""]
    lines += [
        "## Two filters combined: the ones that survive",
        "",
        *(table(surv_c.head(15)) if not surv_c.empty else ["_No combination survived._"]),
        "",
        "## How much to trust this",
        "",
        f"- {tested} groups were tested; {len(surv_s)} single-filter and {len(surv_c)} combined "
        "groups survived. With this many tests, a few survivors are expected by chance alone, "
        "so a survivor is a lead to investigate, not a proven strategy.",
        "- Holdout groups are small; one or two extreme stocks can move a median of 30-60 signals.",
        "- Same caveats as the main report: missing delisted companies, no trading costs "
        "(which hit micro-caps hardest), possible ticker mismatches.",
        "",
        "_Educational research, not investment advice._",
        "",
    ]
    path.write_text("\n".join(lines), encoding="utf-8")
    return path
