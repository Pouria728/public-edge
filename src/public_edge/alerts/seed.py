"""One-time step: distil the 20-year database into the small state files in data/feed/."""

from __future__ import annotations

import csv
import io
import zipfile
from pathlib import Path

import pandas as pd
from sqlalchemy import text
from sqlalchemy.engine import Engine

from public_edge.alerts import case, history, rules
from public_edge.alerts.feed import COMPANY_COLUMNS, write_csv
from public_edge.signals.radar import monthly_counts

CUTOFF = "2025-10-01"


def latest_names(raw_dir: Path, quarters: int = 8) -> dict[int, tuple[str, str]]:
    """cik -> (current name, current ticker). The database keeps the first name it saw."""
    out: dict[int, tuple[str, str]] = {}
    for path in sorted(raw_dir.glob("*_form345.zip"))[-quarters:]:
        with zipfile.ZipFile(path) as zf, zf.open("SUBMISSION.tsv") as raw:
            text = io.TextIOWrapper(raw, encoding="utf-8", errors="replace", newline="")
            rows = list(csv.DictReader(text, delimiter="\t", quoting=csv.QUOTE_NONE))
        rows.sort(key=lambda r: pd.to_datetime(r["FILING_DATE"], format="%d-%b-%Y"))
        for r in rows:
            out[int(r["ISSUERCIK"])] = (r["ISSUERNAME"].strip(), r["ISSUERTRADINGSYMBOL"].strip())
    return out


_SALES_SQL = """
WITH t AS (
  SELECT filing_id, MIN(trade_date) AS trade_date, SUM(CAST(shares AS FLOAT)) AS shares,
         SUM(CAST(shares AS FLOAT) * CAST(price AS FLOAT)) AS value
  FROM transactions
  WHERE direction = 'SELL' AND price > 0 AND shares > 0 AND trade_date >= :since
    AND NOT EXISTS (SELECT 1 FROM transaction_flags x WHERE x.transaction_id = transactions.id)
  GROUP BY filing_id
)
SELECT f.accession_number AS accession, f.filed_at AS filed,
       CAST(c.external_id AS INTEGER) AS cik, CAST(i.external_id AS INTEGER) AS owner_cik,
       i.name AS owner, fo.officer_title AS title, f.is_planned_trade AS planned,
       t.trade_date, t.shares, t.value, fo.is_officer
FROM t
JOIN filings f ON f.id = t.filing_id
JOIN companies c ON c.id = f.company_id
JOIN filing_owners fo ON fo.filing_id = f.id
JOIN insiders i ON i.id = fo.insider_id
WHERE f.form_type = '4' AND f.market = 'US' AND f.filed_at >= :since
  AND (fo.is_director OR fo.is_officer)
"""


def seed_case(engine: Engine, folder: Path, buys: pd.DataFrame) -> dict[str, int]:
    """The two files behind "Before you follow them": see case.py."""
    filed = buys["filed"].astype(str)
    start = (pd.Timestamp(CUTOFF) - pd.DateOffset(years=3)).strftime("%Y-%m-%d")
    past = buys[(filed >= start) & (filed < CUTOFF) & (buys["value"] >= 1000)]
    past = past.assign(price=(past["value"] / past["shares"]).round(4))
    past = past.sort_values(["cik", "owner_cik", "trade_date"])[case.PAST_COLUMNS]
    write_csv(past, folder / "past.csv")

    since = (pd.Timestamp(CUTOFF) - pd.Timedelta(days=15)).strftime("%Y-%m-%d")
    sales = pd.read_sql(text(_SALES_SQL), engine, params={"since": since})
    sales = sales.sort_values(
        ["accession", "is_officer", "owner_cik"], ascending=[True, False, True]
    )
    sales = sales.drop_duplicates("accession").sort_values(["filed", "accession"])
    last = pd.to_datetime(sales["filed"]).max().date()
    ours = set(buys.loc[filed >= CUTOFF, "cik"])
    none = pd.DataFrame(columns=case.SALE_COLUMNS)
    sales = case.add_sales(none, sales.assign(side="SELL"), last, ours)
    write_csv(sales, folder / "sales.csv")
    return {"past": len(past), "sales": len(sales)}


def seed(engine: Engine, raw_dir: Path, folder: Path) -> dict[str, int]:
    folder.mkdir(parents=True, exist_ok=True)
    buys, first_seen = history.load_buys(engine), history.load_first_seen(engine)
    carried = rules.carry_over(buys, first_seen, pd.Timestamp(CUTOFF))

    latest = buys.sort_values("filed").drop_duplicates("cik", keep="last").set_index("cik")
    c = pd.DataFrame({"first_filed": pd.Series(first_seen).dt.strftime("%Y-%m-%d")})
    c = c.join(latest[["ticker", "company"]]).join(carried)
    names = latest_names(raw_dir)
    c["company"] = [names.get(k, (v,))[0] for k, v in c["company"].items()]
    c["ticker"] = [names.get(k, ("", v))[1] for k, v in c["ticker"].items()]
    c["last"] = pd.to_datetime(c["last"]).dt.strftime("%Y-%m-%d")
    write_csv(c.rename_axis("cik").reset_index()[COMPANY_COLUMNS], folder / "companies.csv")

    recent = buys[buys["filed"].astype(str) >= CUTOFF].sort_values(["filed", "accession"])
    write_csv(recent, folder / "buys.csv")
    months = monthly_counts(engine)
    write_csv(months, folder / "months.csv")
    write_csv(pd.DataFrame(columns=["month", "owner_cik"]), folder / "sellers.csv")
    last_day = pd.Period(months["month"].max(), freq="M").end_time.date()
    (folder / "days.txt").write_text(f"{last_day.isoformat()}\n")
    (folder / "rounded.txt").write_text(f"{last_day.isoformat()}\n")
    more = seed_case(engine, folder, buys)
    return more | {"companies": len(c), "recent_buys": len(recent), "months": len(months)}
