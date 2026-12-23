"""Read purchase filings from the 20-year database in the format the alert rules use."""

from __future__ import annotations

import pandas as pd
from sqlalchemy import text
from sqlalchemy.engine import Engine

from public_edge.alerts.rules import COLUMNS

_BUYS_SQL = """
WITH t AS (
  SELECT filing_id, MIN(trade_date) AS trade_date, SUM(CAST(shares AS FLOAT)) AS shares,
         SUM(CAST(shares AS FLOAT) * CAST(price AS FLOAT)) AS value,
         MAX(CAST(shares_owned_after AS FLOAT)) AS owned_after
  FROM transactions
  WHERE direction = 'BUY' AND price > 0 AND shares > 0
    AND NOT EXISTS (SELECT 1 FROM transaction_flags x
                    WHERE x.transaction_id = transactions.id AND x.flag <> 'SYNCHRONIZED_PURCHASE')
  GROUP BY filing_id
)
SELECT f.accession_number AS accession, f.filed_at AS filed,
       CAST(c.external_id AS INTEGER) AS cik, c.ticker, c.name AS company, '' AS sic,
       CAST(i.external_id AS INTEGER) AS owner_cik, i.name AS owner, fo.officer_title AS title,
       fo.is_ten_percent_owner AS is_ten, fo.is_officer, f.is_planned_trade AS planned,
       t.trade_date, t.shares, t.value, t.owned_after
FROM t
JOIN filings f ON f.id = t.filing_id
JOIN companies c ON c.id = f.company_id
JOIN filing_owners fo ON fo.filing_id = f.id
JOIN insiders i ON i.id = fo.insider_id
WHERE f.form_type = '4' AND f.market = 'US' AND (fo.is_director OR fo.is_officer)
"""

_FIRST_SQL = """
SELECT CAST(c.external_id AS INTEGER) AS cik, MIN(f.filed_at) AS first_filed
FROM filings f JOIN companies c ON c.id = f.company_id
WHERE f.market = 'US' GROUP BY c.external_id
"""


def load_buys(engine: Engine) -> pd.DataFrame:
    """One row per purchase filing. Joint filings count once: an officer is preferred."""
    with engine.connect() as conn:
        df = pd.read_sql(text(_BUYS_SQL), conn)
    df = df.sort_values(["accession", "is_officer", "owner_cik"], ascending=[True, False, True])
    return df.drop_duplicates("accession")[COLUMNS].reset_index(drop=True)


def load_first_seen(engine: Engine) -> dict[int, pd.Timestamp]:
    with engine.connect() as conn:
        df = pd.read_sql(text(_FIRST_SQL), conn)
    return dict(zip(df["cik"], pd.to_datetime(df["first_filed"]), strict=True))
