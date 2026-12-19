"""Daily prices from Stooq's free bulk file (U.S. daily, ASCII).

Download page: https://stooq.com/db/h/  (personal use only: never commit the data).
The zip holds one CSV per symbol, e.g. data/daily/us/nasdaq stocks/1/aapl.us.txt, with
split- and dividend-adjusted prices.

Known limitation (measured and reported by the backtest): the file only covers symbols that
still trade, so companies that went bankrupt or were delisted are missing. This makes any
backtest look somewhat better than reality ("survivorship bias").
"""

from __future__ import annotations

import io
import logging
import zipfile
from datetime import date
from pathlib import Path

import pandas as pd
from sqlalchemy import delete, insert, select
from sqlalchemy.engine import Engine

from public_edge.db.models import Company, DailyPrice, Market, Signal

log = logging.getLogger(__name__)

BENCHMARK_TICKER = "SPY"
BENCHMARK_EXTERNAL_ID = "INDEX:SPY"
# Second benchmark: most insider-signal companies are small, so they are also compared
# with a small-company index, to separate "small stocks did badly" from "the signal failed".
SMALLCAP_TICKER = "IWM"
SMALLCAP_EXTERNAL_ID = "INDEX:IWM"
BENCHMARKS = {
    BENCHMARK_EXTERNAL_ID: (BENCHMARK_TICKER, "SPDR S&P 500 ETF (benchmark)"),
    SMALLCAP_EXTERNAL_ID: (SMALLCAP_TICKER, "iShares Russell 2000 ETF (small-cap benchmark)"),
}


def normalize_ticker(ticker: str) -> str:
    """SEC 'BRK.B' and Stooq 'brk-b' both become 'BRK-B'."""
    return ticker.strip().upper().replace(".", "-").replace("/", "-")


def index_zip(zf: zipfile.ZipFile) -> dict[str, str]:
    """Map normalized ticker -> file name inside the zip (stocks and ETFs)."""
    out: dict[str, str] = {}
    for name in zf.namelist():
        if not name.endswith(".us.txt"):
            continue
        ticker = normalize_ticker(name.rsplit("/", 1)[-1][: -len(".us.txt")])
        out.setdefault(ticker, name)
    return out


def read_series(zf: zipfile.ZipFile, name: str, since: date) -> pd.DataFrame:
    raw = zf.read(name)
    if not raw.strip():
        return pd.DataFrame(columns=["day", "close", "volume"])
    df = pd.read_csv(io.BytesIO(raw), usecols=["<DATE>", "<CLOSE>", "<VOL>"])
    df = df.rename(columns={"<DATE>": "day", "<CLOSE>": "close", "<VOL>": "volume"})
    df["day"] = pd.to_datetime(df["day"].astype(str), format="%Y%m%d").dt.date
    df = df[(df["day"] >= since) & (df["close"] > 0)]
    df["volume"] = df["volume"].fillna(0).round().astype("int64")
    return df.drop_duplicates("day")


def load_prices(
    engine: Engine,
    zip_path: Path,
    since: date = date(2005, 1, 1),
    market: Market = Market.US,
) -> dict[str, int]:
    """Load prices for every company that has at least one signal, plus the benchmarks.

    Replaces previously loaded prices for those companies, so it is safe to re-run.
    """
    bench_ids = {}
    with engine.begin() as conn:
        for ext_id, (ticker, name) in BENCHMARKS.items():
            cid = conn.scalar(
                select(Company.id).where(Company.market == market, Company.external_id == ext_id)
            )
            if cid is None:
                cid = conn.execute(
                    insert(Company).returning(Company.id),
                    {"market": market, "external_id": ext_id, "ticker": ticker, "name": name},
                ).scalar_one()
            bench_ids[cid] = ticker
        rows = conn.execute(
            select(Company.id, Company.ticker)
            .where(Company.market == market, Company.ticker.is_not(None))
            .where(Company.id.in_(select(Signal.company_id).distinct()))
        ).all()

    wanted = [(cid, normalize_ticker(t)) for cid, t in rows] + list(bench_ids.items())
    stats = {"companies": len(wanted), "matched": 0, "rows": 0}
    with zipfile.ZipFile(zip_path) as zf:
        files = index_zip(zf)
        for company_id, ticker in wanted:
            name = files.get(ticker)
            if name is None:
                continue
            series = read_series(zf, name, since)
            if series.empty:
                continue
            records = [
                {"company_id": company_id, "day": d, "close": c, "adj_close": c, "volume": v}
                for d, c, v in zip(series["day"], series["close"], series["volume"], strict=True)
            ]
            with engine.begin() as conn:
                conn.execute(delete(DailyPrice).where(DailyPrice.company_id == company_id))
                conn.execute(insert(DailyPrice), records)
            stats["matched"] += 1
            stats["rows"] += len(records)
    log.info("prices: %s", stats)
    return stats
