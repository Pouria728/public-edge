"""Data-quality checks.

Official filings contain mistakes, and some "purchases" are not decisions at all. Rows that
fail a check are flagged, not deleted, so every exclusion can be counted and explained.

Checks:
    PRICE_OUTLIER          price per share is >= 20x away from the company's median price that
                           year. Typical cause: the filer typed the total value as the price.
    VALUE_IMPOSSIBLE       one transaction worth more than $5 billion. No insider trade that size
                           exists in practice; it is a data-entry error even when the company has
                           too few trades to compute a median.
    SYNCHRONIZED_PURCHASE  >= 5 insiders bought the same stock on the same day at the same
                           price. Typical cause: an employee stock purchase plan, not a choice.
"""

from __future__ import annotations

import pandas as pd
from sqlalchemy import delete, insert, text
from sqlalchemy.engine import Engine

from public_edge.db.models import TransactionFlag

PRICE_OUTLIER = "PRICE_OUTLIER"
VALUE_IMPOSSIBLE = "VALUE_IMPOSSIBLE"
SYNCHRONIZED_PURCHASE = "SYNCHRONIZED_PURCHASE"

OUTLIER_RATIO = 20.0
MIN_ROWS_FOR_MEDIAN = 5
SYNC_MIN_INSIDERS = 5
MAX_PLAUSIBLE_VALUE = 5e9


def find_price_outliers(tx: pd.DataFrame) -> pd.DataFrame:
    """tx columns: transaction_id, company_id, trade_date, price. Returns flagged rows."""
    priced = tx[tx["price"] > 0].copy()
    priced["year"] = pd.to_datetime(priced["trade_date"]).dt.year
    groups = priced.groupby(["company_id", "year"])["price"]
    priced["median"] = groups.transform("median")
    priced["n"] = groups.transform("size")
    ratio = priced["price"] / priced["median"]
    bad = priced[
        (priced["n"] >= MIN_ROWS_FOR_MEDIAN)
        & ((ratio >= OUTLIER_RATIO) | (ratio <= 1 / OUTLIER_RATIO))
    ]
    return pd.DataFrame(
        {
            "transaction_id": bad["transaction_id"],
            "flag": PRICE_OUTLIER,
            "detail": [
                f"price {p:g} vs median {m:g}"[:255]
                for p, m in zip(bad["price"], bad["median"], strict=True)
            ],
        }
    )


def find_impossible_values(tx: pd.DataFrame) -> pd.DataFrame:
    """tx columns: transaction_id, shares, price."""
    value = tx["shares"] * tx["price"]
    bad = tx[value > MAX_PLAUSIBLE_VALUE]
    return pd.DataFrame(
        {
            "transaction_id": bad["transaction_id"],
            "flag": VALUE_IMPOSSIBLE,
            "detail": [f"value {v:,.0f}" for v in value[value > MAX_PLAUSIBLE_VALUE]],
        }
    )


def find_synchronized_purchases(buys: pd.DataFrame) -> pd.DataFrame:
    """buys columns: transaction_id, company_id, insider_id, trade_date, price."""
    keys = ["company_id", "trade_date", "price"]
    n_insiders = buys.groupby(keys)["insider_id"].transform("nunique")
    bad = buys[n_insiders >= SYNC_MIN_INSIDERS]
    bad = bad.drop_duplicates("transaction_id")
    return pd.DataFrame(
        {
            "transaction_id": bad["transaction_id"],
            "flag": SYNCHRONIZED_PURCHASE,
            "detail": "same day and price as other insiders: likely a company plan",
        }
    )


_PRICED_SQL = """
SELECT t.id AS transaction_id, f.company_id, t.trade_date, CAST(t.price AS FLOAT) AS price,
       CAST(t.shares AS FLOAT) AS shares
FROM transactions t JOIN filings f ON f.id = t.filing_id
WHERE t.direction IN ('BUY', 'SELL') AND t.price > 0
"""

_BUYS_SQL = """
SELECT t.id AS transaction_id, f.company_id, fo.insider_id, t.trade_date,
       CAST(t.price AS FLOAT) AS price
FROM transactions t
JOIN filings f ON f.id = t.filing_id
JOIN filing_owners fo ON fo.filing_id = f.id
WHERE t.direction = 'BUY' AND t.price > 0
"""


def run_quality_checks(engine: Engine) -> dict[str, int]:
    """Recompute all flags from scratch. Returns the number of rows flagged per check."""
    with engine.connect() as conn:
        priced = pd.read_sql(text(_PRICED_SQL), conn)
        buys = pd.read_sql(text(_BUYS_SQL), conn)

    flags = pd.concat(
        [
            find_price_outliers(priced),
            find_impossible_values(priced),
            find_synchronized_purchases(buys),
        ],
        ignore_index=True,
    ).drop_duplicates(["transaction_id", "flag"])
    with engine.begin() as conn:
        conn.execute(delete(TransactionFlag))
        records = flags.to_dict("records")
        for start in range(0, len(records), 50_000):
            conn.execute(insert(TransactionFlag), records[start : start + 50_000])
    return flags["flag"].value_counts().to_dict()
