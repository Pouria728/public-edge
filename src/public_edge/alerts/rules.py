"""Rules that decide which insider purchases are unusual enough to show.

One table goes in (one row per purchase filing), one row per alert comes out. The 20-year
study and the daily update both call `find_alerts`, so the numbers printed on the site
describe exactly the alerts that the site shows.

Input columns (see COLUMNS): filed, cik, ticker, company, owner_cik, owner, title, is_ten,
planned, trade_date, shares, value, owned_after, accession, sic.

Rules
    top_exec    the CEO or CFO bought at least $1M in one filing
    record      the largest purchase by any insider in the company's history on file
                (5+ years of history, at least $500k, buyer is not a 10% owner)
    group       3+ insiders bought within 14 days, together at least $500k
    comeback    the first insider purchase in 3+ years, at least $250k

Only information that was public on the filing day is used.
"""

from __future__ import annotations

import re
from collections import defaultdict, deque

import pandas as pd

COLUMNS = [
    "accession",
    "filed",
    "cik",
    "ticker",
    "company",
    "sic",
    "owner_cik",
    "owner",
    "title",
    "is_ten",
    "planned",
    "trade_date",
    "shares",
    "value",
    "owned_after",
]

TOP_EXEC_MIN = 1_000_000
RECORD_MIN = 500_000
RECORD_HISTORY_DAYS = 5 * 365
GROUP_WINDOW_DAYS = 14
GROUP_MIN_INSIDERS = 3
GROUP_MIN_EACH = 10_000
GROUP_MIN_TOTAL = 500_000
COMEBACK_DAYS = 3 * 365
COMEBACK_MIN = 250_000

MIN_COMPANY_AGE_DAYS = 365  # skips purchases made as part of a stock-market debut
SAME_PRICE_INSIDERS = 3  # same day, same price: an offering or a company plan, not a choice
MAX_VALUE = 500_000_000  # above this, a personal purchase is a typing error
PRICE_JUMP = 100  # times the usual price: the total was typed where the price belongs
JUMP_VALUE, JUMP_FROM = 50_000_000, 5_000_000  # see _implausible
MERGE_DAYS = 30  # one card per company per episode

CEO = re.compile(r"\b(ceo|chief executive|principal executive)\b", re.I)
CFO = re.compile(r"\b(cfo|chief financial|principal financial)\b", re.I)
# Funds and blank-check companies: their "insider purchases" say nothing about a business.
_NOT_A_BUSINESS = re.compile(
    r"\b(fund|funds|etf|municipal|income trust|acquisition corp\w*|acquisition co|"
    r"acquisition inc|acquisition ltd|acquisition limited|capital trust|bdc|"
    r"(?:credit|lending|private|direct) (?:income|lending|credit)\w*)\b",
    re.I,
)
_FUND_SICS = {"6726", "6770", "6221"}


def role(title: str | None) -> str:
    title = title or ""
    if CEO.search(title):
        return "CEO"
    if CFO.search(title):
        return "CFO"
    return "officer" if title.strip() else "director"


def is_business(company: str, sic: str | None = None) -> bool:
    return str(sic or "") not in _FUND_SICS and not _NOT_A_BUSINESS.search(company or "")


def _implausible(value: float, previous_best: float) -> bool:
    """A sudden $50M+ purchase at a company whose insiders never spent $5M is almost always
    shares issued for something else (a merger, a loan conversion), reported as a purchase."""
    return value >= JUMP_VALUE and previous_best < JUMP_FROM


def joint_reports(df: pd.DataFrame) -> pd.Series:
    """True for a repeat of one purchase. A fund and its manager, or a couple, each report the same
    shares: same company, day, number, price and holding afterwards. It is still one purchase."""
    same = ["cik", "trade_date", "shares", "value", "owned_after"]
    # Someone who owned nothing before may match a colleague by chance, so those are kept.
    return df.duplicated(same) & (df["owned_after"] > df["shares"])


def eligible(buys: pd.DataFrame, first_seen: dict[int, pd.Timestamp]) -> pd.DataFrame:
    """Keep purchases that look like a personal decision to invest. Column `business` is False for
    funds and blank-check companies: they never raise an alert, but a company that used to be one
    (Energy Services Acquisition Corp.) keeps those years in its history."""
    df = buys.copy()
    for col in ("filed", "trade_date"):
        df[col] = pd.to_datetime(df[col])
    # Whole dollars, as people read them: 249,999.99 is a purchase of $250,000.
    df["value"] = df["value"].astype(float).round()
    df["title"] = df["title"].fillna("").astype(str)
    ticker = df["ticker"].fillna("").astype(str).str.strip().str.upper()
    df = df[
        ~ticker.isin({"", "NONE", "N/A", "NA"})
        & (df["planned"].astype("Int64").fillna(0) != 1)
        & df["value"].between(GROUP_MIN_EACH, MAX_VALUE)
    ]
    names = {n: is_business(n) for n in df["company"].unique()}
    fund = df["sic"].fillna("").astype(str).isin(_FUND_SICS)
    df["business"] = df["company"].map(names).astype(bool) & ~fund
    age = (df["filed"] - df["cik"].map(first_seen)).dt.days
    df = df[age >= MIN_COMPANY_AGE_DAYS]
    df = df.sort_values(["filed", "accession"])
    df = df[~joint_reports(df)]
    price = (df["value"] / df["shares"]).round(2)
    # Against the company's earlier purchases only, so nothing later is used.
    usual = price.groupby(df["cik"]).transform(lambda p: p.expanding().median().shift())
    typed_total = price > PRICE_JUMP * usual.where(usual > 0)
    df, price = df[~typed_total], price[~typed_total]
    same = df.assign(price=price).groupby(["cik", "trade_date", "price"])["owner_cik"]
    df = df[same.transform("nunique") < SAME_PRICE_INSIDERS]
    return df.reset_index(drop=True)


def find_alerts(
    buys: pd.DataFrame,
    first_seen: dict[int, pd.Timestamp],
    prior_max: dict[int, float] | None = None,
    prior_last: dict[int, pd.Timestamp] | None = None,
) -> pd.DataFrame:
    """Return one row per alert.

    prior_max / prior_last: largest and latest eligible purchase per company BEFORE the first
    row of `buys`. The daily update passes them so it does not need 20 years of rows.
    """
    df = eligible(buys, first_seen)
    best = defaultdict(float, prior_max or {})
    last = dict(prior_last or {})
    recent: dict[int, deque] = defaultdict(deque)
    open_alert: dict[int, dict] = {}
    alerts: list[dict] = []

    for row in df.itertuples(index=False):
        cik, filed, value = row.cik, row.filed, float(row.value)
        if _implausible(value, best[cik]):
            continue
        if not row.business:
            best[cik], last[cik] = max(best[cik], value), filed
            continue
        age = (filed - first_seen[cik]).days
        window = recent[cik]
        window.append(row)
        while (filed - window[0].filed).days > GROUP_WINDOW_DAYS:
            window.popleft()

        rules = []
        if value >= TOP_EXEC_MIN and role(row.title) in {"CEO", "CFO"}:
            rules.append("top_exec")
        if (
            age >= RECORD_HISTORY_DAYS
            and value >= RECORD_MIN
            and not row.is_ten
            and value > best[cik] > 0
        ):
            rules.append("record")
        if (
            len({r.owner_cik for r in window}) >= GROUP_MIN_INSIDERS
            and sum(r.value for r in window) >= GROUP_MIN_TOTAL
        ):
            rules.append("group")
        quiet_since = last.get(cik, first_seen[cik])
        if value >= COMEBACK_MIN and (filed - quiet_since).days >= COMEBACK_DAYS:
            rules.append("comeback")

        current = open_alert.get(cik)
        still_open = current is not None and (filed - current["date"]).days <= MERGE_DAYS
        if still_open:
            # A group brings in those who bought just before the alert opened.
            _add(current, list(window) if "group" in rules else [row], rules)
        elif rules:
            current = {
                "cik": cik,
                "ticker": row.ticker,
                "company": row.company,
                "date": filed,  # the day the event became unusual AND public
                "rules": [],
                "previous_record": best[cik] or None,
                "quiet_years": (filed - quiet_since).days / 365.25 if cik in last else None,
                "purchases": [],
            }
            members = list(window) if "group" in rules else [row]
            _add(current, members, rules)
            open_alert[cik] = current
            alerts.append(current)

        best[cik] = max(best[cik], value)
        last[cik] = filed

    return pd.DataFrame(alerts)


def carry_over(
    buys: pd.DataFrame, first_seen: dict[int, pd.Timestamp], before: pd.Timestamp
) -> pd.DataFrame:
    """Largest and latest eligible purchase per company before a date (columns best, last)."""
    df = eligible(buys, first_seen)
    df = df[df["filed"] < before]
    best: dict[int, float] = {}
    last: dict[int, pd.Timestamp] = {}
    for cik, filed, value in zip(df["cik"], df["filed"], df["value"], strict=True):
        if _implausible(value, best.get(cik, 0.0)):
            continue
        best[cik] = max(best.get(cik, 0.0), float(value))
        last[cik] = filed
    return pd.DataFrame({"best": pd.Series(best, dtype=float), "last": pd.Series(last)})


def _add(alert: dict, rows: list, rules: list[str]) -> None:
    alert["rules"] += [r for r in rules if r not in alert["rules"]]
    known = {p["accession"] for p in alert["purchases"]}
    for r in rows:
        if r.accession in known:
            continue
        alert["purchases"].append(
            {
                "accession": r.accession,
                "owner_cik": r.owner_cik,
                "owner": r.owner,
                "role": role(r.title),
                "title": r.title or "",
                "filed": r.filed,
                "trade_date": r.trade_date,
                "shares": float(r.shares),
                "value": float(r.value),
                "owned_after": None if pd.isna(r.owned_after) else float(r.owned_after),
            }
        )
