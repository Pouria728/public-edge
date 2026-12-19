"""Write backtest results as a Markdown report that can be committed to the repository.

Only aggregated statistics go into the report: no raw price data (the price source is
licensed for personal use only).
"""

from __future__ import annotations

from datetime import date
from pathlib import Path

import pandas as pd

from public_edge.backtest.event_study import HORIZONS, coverage, summarize

_STATUS_TEXT = {
    "ok": "measured",
    "no_prices": "no price data (often delisted / renamed)",
    "not_trading": "ticker not trading at signal date",
    "ended_early": "stopped trading before 12 months (often delisted)",
    "too_recent": "12 months not over yet",
}


def _pct(x: float) -> str:
    return f"{x * 100:+.2f}%"


def _pct_or_na(x: float) -> str:
    return "n/a" if x != x else _pct(x)


def _table(df: pd.DataFrame, label_cols: list[str]) -> str:
    head = [
        *label_cols,
        "signals",
        "mean excess",
        "mean w/o extremes",
        "median excess",
        "beats S&P 500",
        "median vs small caps",
        "t-stat",
    ]
    lines = ["| " + " | ".join(head) + " |", "|" + "---|" * len(head)]
    for d in df.to_dict("records"):
        cells = [str(d[c]) for c in label_cols] + [
            f"{d['n']:,}",
            _pct(d["mean_excess"]),
            _pct(d["winsorized_mean"]),
            _pct(d["median_excess"]),
            f"{d['hit_rate'] * 100:.1f}%",
            "n/a"
            if d["median_vs_smallcap"] != d["median_vs_smallcap"]
            else _pct(d["median_vs_smallcap"]),
            f"{d['t_stat']:.2f}",
        ]
        lines.append("| " + " | ".join(cells) + " |")
    return "\n".join(lines)


def write_report(results: pd.DataFrame, path: Path, title: str) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    cov = coverage(results, "12m")
    total = int(cov.sum())

    results = results.copy()
    results["insiders"] = (
        results["n_insiders"].clip(upper=5).map(lambda n: "5+" if n >= 5 else str(n))
    )
    results["CEO or CFO bought"] = results["includes_ceo_or_cfo"].map({True: "yes", False: "no"})
    results["period"] = pd.cut(
        results["signal_year"],
        [2005, 2010, 2015, 2020, 2027],
        labels=["2006-10", "2011-15", "2016-20", "2021-26"],
    ).astype(str)
    twelve = results[results["horizon"] == "12m"]

    parts = [
        f"# {title}",
        "",
        f"_Generated {date.today().isoformat()} by `public-edge backtest`._",
        "",
        "**Rule:** buy at the close of the first trading day after the signal became public, "
        "hold for N trading days. **Excess return** = stock return minus the S&P 500 (SPY) "
        "return over exactly the same days. 'Median vs small caps' repeats the comparison against "
        "the Russell 2000 (IWM), because most of these companies are small. "
        "No trading costs are included.",
        "",
        "## Main result",
        "",
        _table(summarize(results), ["horizon"]),
        "",
        "**How to read this:** the average is pulled up by a small number of huge winners. "
        "The typical (median) signal does slightly *worse* than the S&P 500, and fewer than "
        "half of signals beat it. 'Mean w/o extremes' caps the top and bottom 1% of results.",
        "",
        "## By number of insiders buying (12 months)",
        "",
        _table(summarize(twelve, "insiders"), ["horizon", "insiders"]),
        "",
        "## When the CEO or CFO is among the buyers (12 months)",
        "",
        _table(summarize(twelve, "CEO or CFO bought"), ["horizon", "CEO or CFO bought"]),
        "",
        "## By period (12 months)",
        "",
        _table(summarize(twelve, "period"), ["horizon", "period"]),
        "",
        "## What was measured, and what was not",
        "",
        f"Of {total:,} signals, the 12-month result could be measured for "
        f"{int(cov.get('ok', 0)):,} ({cov.get('ok', 0) / total * 100:.0f}%).",
        "",
        "| status | signals | share |",
        "|---|---|---|",
        *[
            f"| {_STATUS_TEXT.get(s, s)} | {int(n):,} | {n / total * 100:.1f}% |"
            for s, n in cov.items()
        ],
        "",
        "**Honest caveats**",
        "",
        "- The free price source only covers companies that still trade. Companies that went "
        "bankrupt or were taken over are missing (rows above marked 'no price data' or "
        "'stopped trading'). Bankruptcies tend to have very negative returns, so the true "
        "average is probably **lower** than shown.",
        "- A ticker can be reused by another company over the years; some matches may be wrong.",
        "- Adjusted prices can contain errors around reverse splits; a few extreme results "
        "(e.g. +6,000% in a year) are almost certainly such errors, which is why the capped "
        "mean is shown.",
        "- Signals overlap in time, so the t-statistic overstates certainty somewhat.",
        "- No trading costs, taxes or bid-ask spreads. Small companies are expensive to trade.",
        "",
        f"Horizons in trading days: {', '.join(f'{k} = {v}' for k, v in HORIZONS.items())}.",
        "",
        "_Educational research, not investment advice._",
        "",
    ]
    path.write_text("\n".join(parts), encoding="utf-8")
    return path
