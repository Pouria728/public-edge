"""Market-wide insider radar.

Each month: how many company insiders (directors and officers) bought their own stock on the
open market, and how many sold. The radar reading is the BUYER SHARE:

    buyer_share = buyers / (buyers + sellers)

A month is unusual when its buyer share is far from its own recent history:

    z = (buyer_share - mean of the previous 60 months) / std of the previous 60 months

    |z| < 2   normal
    |z| >= 2  unusual
    |z| >= 3  extreme

Only information available at the end of each month is used (the history window excludes the
month itself), so the readings could have been produced in real time.

Same cleaning as the signals: Form 4 only, no 10b5-1 pre-planned trades, no flagged
transactions, directors and officers only. Insiders are counted once per month and side.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd
from sqlalchemy import text
from sqlalchemy.engine import Engine

WINDOW = 60
MIN_HISTORY = 36
UNUSUAL = 2.0
EXTREME = 3.0

_MONTHLY_SQL = """
SELECT strftime('%Y-%m', f.filed_at) AS month, t.direction,
       COUNT(DISTINCT fo.insider_id) AS insiders
FROM transactions t
JOIN filings f ON f.id = t.filing_id
JOIN filing_owners fo ON fo.filing_id = f.id
WHERE t.direction IN ('BUY', 'SELL')
  AND f.form_type = '4'
  AND (f.is_planned_trade IS NULL OR f.is_planned_trade = 0)
  AND (fo.is_director = 1 OR fo.is_officer = 1)
  AND NOT EXISTS (SELECT 1 FROM transaction_flags x WHERE x.transaction_id = t.id)
GROUP BY 1, 2
"""


def status_for(z: float) -> str:
    if z != z:  # NaN: not enough history yet
        return "n/a"
    if abs(z) >= EXTREME:
        return "extreme"
    if abs(z) >= UNUSUAL:
        return "unusual"
    return "normal"


def radar_from_counts(counts: pd.DataFrame) -> pd.DataFrame:
    """counts: columns month, buyers, sellers (one row per month, sorted).
    Returns the same rows with buyer_share, z, status and direction."""
    df = counts.sort_values("month").reset_index(drop=True).copy()
    total = df["buyers"] + df["sellers"]
    df["buyer_share"] = np.where(total > 0, df["buyers"] / total.where(total > 0, 1), np.nan)
    past = df["buyer_share"].shift(1).rolling(WINDOW, min_periods=MIN_HISTORY)
    df["baseline"] = past.mean()
    df["z"] = (df["buyer_share"] - df["baseline"]) / past.std()
    df["status"] = df["z"].map(status_for)
    df["direction"] = np.where(df["z"] >= 0, "buying", "selling")
    return df


def monthly_counts(engine: Engine) -> pd.DataFrame:
    with engine.connect() as conn:
        raw = pd.read_sql(text(_MONTHLY_SQL), conn)
    wide = raw.pivot(index="month", columns="direction", values="insiders").fillna(0)
    return pd.DataFrame(
        {
            "month": wide.index,
            "buyers": wide.get("BUY", 0).astype(int).to_numpy(),
            "sellers": wide.get("SELL", 0).astype(int).to_numpy(),
        }
    )


@dataclass
class Alert:
    month: str
    status: str
    direction: str
    z: float
    buyer_share: float
    spx_6m: float | None
    spx_12m: float | None


def alerts_with_outcomes(radar: pd.DataFrame, index_month_close: pd.Series) -> list[Alert]:
    """Unusual months and what the S&P 500 did over the next 6 and 12 months.
    index_month_close: last close of each month, indexed by 'YYYY-MM'."""
    out = []
    months = list(index_month_close.index)
    pos = {m: i for i, m in enumerate(months)}
    for r in radar[radar["status"].isin(["unusual", "extreme"])].itertuples(index=False):
        i = pos.get(r.month)
        fwd = {}
        for h in (6, 12):
            if i is not None and i + h < len(months):
                fwd[h] = float(index_month_close.iloc[i + h] / index_month_close.iloc[i] - 1)
        out.append(
            Alert(
                month=r.month,
                status=r.status,
                direction=r.direction,
                z=float(r.z),
                buyer_share=float(r.buyer_share),
                spx_6m=fwd.get(6),
                spx_12m=fwd.get(12),
            )
        )
    return out


def base_rates(index_month_close: pd.Series) -> dict[str, float]:
    """How the S&P 500 did over 6/12 months starting from ANY month, for comparison."""
    s = index_month_close
    out = {}
    for h in (6, 12):
        fwd = (s.shift(-h) / s - 1).dropna()
        out[f"mean_{h}m"] = float(fwd.mean())
        out[f"share_up_{h}m"] = float((fwd > 0).mean())
    return out
