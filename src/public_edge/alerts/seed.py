"""One-time step: distil the 20-year database into the small state files in data/feed/."""

from __future__ import annotations

import csv
import io
import zipfile
from pathlib import Path

import pandas as pd
from sqlalchemy.engine import Engine

from public_edge.alerts import history, rules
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
    return {"companies": len(c), "recent_buys": len(recent), "months": len(months)}
