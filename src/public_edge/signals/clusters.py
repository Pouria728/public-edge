"""Cluster-buy detection.

A cluster buy is several different company insiders (directors or officers) each buying
the stock with their own money within a short window. Research finds this is more
informative than a single purchase, but only after filtering out noise.

What counts as a qualifying purchase:
    - open-market or private purchase (SEC code "P"), on an original Form 4
      (amendments and late annual Form 5 reports are left out)
    - not made under a pre-arranged 10b5-1 plan
    - made by a director or an officer (large funds holding 10% are not "insiders" in spirit)
    - no data-quality flag on the transaction
    - the company has a stock ticker (private funds and unlisted vehicles cannot be bought)
    - worth at least MIN_VALUE in that filing, so token purchases do not count

The signal date is the day the LAST insider needed to complete the cluster became public.
An ordinary investor could not have known about the cluster earlier.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date, timedelta

import pandas as pd
from sqlalchemy import delete, insert, text
from sqlalchemy.engine import Engine

from public_edge.db.models import Market, Signal

KIND = "cluster_buy"
WINDOW_DAYS = 30
MIN_INSIDERS = 3
MIN_VALUE = 10_000.0
_TOP_ROLE = re.compile(r"\b(ceo|cfo|chief executive|chief financial)\b", re.IGNORECASE)

_ELIGIBLE_SQL = """
SELECT f.company_id, fo.insider_id, f.id AS filing_id, f.filed_at,
       MIN(t.trade_date) AS trade_date,
       SUM(CAST(t.shares AS FLOAT) * CAST(t.price AS FLOAT)) AS value,
       MAX(COALESCE(fo.officer_title, '')) AS title
FROM transactions t
JOIN filings f ON f.id = t.filing_id
JOIN filing_owners fo ON fo.filing_id = f.id
JOIN companies c ON c.id = f.company_id
WHERE t.direction = 'BUY'
  AND c.ticker IS NOT NULL
  AND f.form_type = '4'
  AND f.market = :market
  AND (f.is_planned_trade IS NULL OR f.is_planned_trade = :false)
  AND (fo.is_director = :true OR fo.is_officer = :true)
  AND t.price > 0 AND t.shares > 0
  AND NOT EXISTS (SELECT 1 FROM transaction_flags tf WHERE tf.transaction_id = t.id)
GROUP BY f.company_id, fo.insider_id, f.id, f.filed_at
"""


@dataclass
class ClusterEvent:
    company_id: int
    first_trade_date: date
    last_trade_date: date
    signal_date: date
    n_insiders: int
    total_value: float
    includes_ceo_or_cfo: bool


def find_clusters(
    buys: pd.DataFrame,
    window_days: int = WINDOW_DAYS,
    min_insiders: int = MIN_INSIDERS,
    min_value: float = MIN_VALUE,
) -> list[ClusterEvent]:
    """buys columns: company_id, insider_id, trade_date, filed_at, value, title."""
    df = buys[buys["value"] >= min_value].copy()
    for col in ("trade_date", "filed_at"):
        df[col] = pd.to_datetime(df[col]).dt.date
    df = df.sort_values(["company_id", "trade_date", "filed_at"])

    events: list[ClusterEvent] = []
    window = timedelta(days=window_days)
    for company_id, group in df.groupby("company_id", sort=False):
        rows = group.to_dict("records")
        i = 0
        while i < len(rows):
            start = rows[i]["trade_date"]
            j = i
            while j < len(rows) and rows[j]["trade_date"] <= start + window:
                j += 1
            members = rows[i:j]
            if len({r["insider_id"] for r in members}) >= min_insiders:
                events.append(_make_event(int(company_id), members, min_insiders))
                i = j  # next event starts after this window
            else:
                i += 1
    return events


def _make_event(company_id: int, members: list[dict], min_insiders: int) -> ClusterEvent:
    # The cluster becomes public when the min_insiders-th distinct insider's filing is public.
    seen: set[int] = set()
    signal_date = None
    for r in sorted(members, key=lambda r: r["filed_at"]):
        seen.add(r["insider_id"])
        if len(seen) >= min_insiders:
            signal_date = r["filed_at"]
            break
    return ClusterEvent(
        company_id=company_id,
        first_trade_date=min(r["trade_date"] for r in members),
        last_trade_date=max(r["trade_date"] for r in members),
        signal_date=signal_date,
        n_insiders=len({r["insider_id"] for r in members}),
        total_value=round(sum(r["value"] for r in members), 2),
        includes_ceo_or_cfo=any(_TOP_ROLE.search(r["title"] or "") for r in members),
    )


def build_cluster_signals(engine: Engine, market: Market = Market.US) -> int:
    """Recompute cluster-buy signals for one market. Returns how many were found."""
    with engine.connect() as conn:
        buys = pd.read_sql(
            text(_ELIGIBLE_SQL),
            conn,
            params={"market": market.value, "true": True, "false": False},
        )
    events = find_clusters(buys)
    with engine.begin() as conn:
        conn.execute(delete(Signal).where(Signal.kind == KIND, Signal.market == market))
        if events:
            conn.execute(
                insert(Signal),
                [
                    {
                        "market": market,
                        "kind": KIND,
                        "company_id": e.company_id,
                        "first_trade_date": e.first_trade_date,
                        "last_trade_date": e.last_trade_date,
                        "signal_date": e.signal_date,
                        "n_insiders": e.n_insiders,
                        "total_value": e.total_value,
                        "includes_ceo_or_cfo": e.includes_ceo_or_cfo,
                    }
                    for e in events
                ],
            )
    return len(events)
