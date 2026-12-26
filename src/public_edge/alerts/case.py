"""What to know about an insider purchase before following it: facts for and against, no verdict.

data/feed/
    past.csv          who bought where, when and at what price in the three years before CUTOFF
    sales.csv         sales by insiders in the past year or so
    unread_sales.txt  first day whose sales still have to be read (gone once that is done)
    books.json        sales, profit, cash and debt from each company's own reports

Prices come from the insiders' reports themselves, so no paid or restricted price data is used.
"""

from __future__ import annotations

import json
import logging
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

import pandas as pd

from public_edge.alerts import rules, wording
from public_edge.alerts.edgar_daily import Edgar, parse_filing

log = logging.getLogger(__name__)

SALE_COLUMNS = ["accession", "filed", "cik", "owner_cik", "owner", "title", "planned"]
SALE_COLUMNS += ["trade_date", "shares", "value"]
PAST_COLUMNS = ["cik", "owner_cik", "trade_date", "price"]
AROUND_DAYS = 90  # sales this long before and after the alert belong to its story
KEEP_DAYS = 375 + AROUND_DAYS
SAME_EVENT_DAYS = 30  # purchases this close together are one decision, not an earlier one
HABIT_MONTHS = 6  # buying in this many different months of a year is a routine
SPLIT = 2.5  # prices further apart than this may be a share split: do not compare
WORKERS = 6


# ------------------------------------------------------------------ the person who bought


def history(past: pd.DataFrame, buys: pd.DataFrame) -> dict[tuple[int, int], list]:
    """(company, person) -> every purchase as (day, price), oldest first."""
    b = buys[(buys["shares"] > 0) & (buys["value"] > 0)]
    b = b.assign(price=b["value"] / b["shares"])
    rows = pd.concat([past[PAST_COLUMNS], b[PAST_COLUMNS]], ignore_index=True)
    rows["trade_date"] = pd.to_datetime(rows["trade_date"], errors="coerce")
    rows = rows.dropna().sort_values("trade_date")
    out: dict[tuple[int, int], list] = {}
    for r in rows.itertuples(index=False):
        out.setdefault((int(r.cik), int(r.owner_cik)), []).append((r.trade_date, float(r.price)))
    return out


def is_habit(earlier: list, day: pd.Timestamp) -> bool:
    """Bought in this month in each of the three years before (Cohen, Malloy and Pomorski call
    that routine and found that it says nothing), or in half of the past twelve months."""
    months = {(d.year, d.month) for d, _ in earlier}
    if all((day.year - k, day.month) in months for k in (1, 2, 3)):
        return True
    year = {(d.year, d.month) for d, _ in earlier if (day - d).days <= 365}
    return len(year - {(day.year, day.month)}) >= HABIT_MONTHS


def person(p: dict, earlier: list) -> dict:
    """How this purchase compares with what the same person did before."""
    day = pd.Timestamp(p["trade_date"])
    before = [x for x in earlier if x[0] < day and x[0] >= day - pd.DateOffset(years=3)]
    separate = [x for x in before if (day - x[0]).days > SAME_EVENT_DAYS]
    after, shares = p.get("owned_after"), float(p["shares"])
    held = float(after) - shares if after is not None and pd.notna(after) else None
    out = {
        "name": wording.person_name(p["owner"]),
        "habit": is_habit(before, day),
        "earlier": [[f"{d:%Y-%m-%d}", round(x, 2)] for d, x in separate[-6:]],
    }
    paid = float(p["value"]) / shares
    if not all(1 / SPLIT < x / paid < SPLIT for _, x in separate):
        out |= {"earlier": [], "apart": len(separate)}
    if held is not None and held > 0:
        out["grew"] = round(shares / held, 4)
    elif held is not None and abs(held) < 1:
        out["grew"] = None  # owned nothing before
    return out


# ------------------------------------------------------------------------------ sales


def sales_around(sales: pd.DataFrame, cik: int, first: pd.Timestamp) -> list:
    """Open-market sales by insiders of this company around an alert, newest first."""
    s = sales[sales["cik"] == cik]
    near = (pd.to_datetime(s["filed"]) - first).dt.days.between(-AROUND_DAYS, AROUND_DAYS)
    rows = s[near].sort_values(["filed", "value"], ascending=False)
    return [
        [
            str(r.filed)[:10],
            wording.person_name(r.owner),
            wording.role_label(r.title if isinstance(r.title, str) else ""),
            round(r.value),
            None if pd.isna(r.planned) else int(r.planned),
        ]
        for r in rows.itertuples(index=False)
    ]


def later_prices(trades: pd.DataFrame, last: pd.Timestamp, paid: float) -> list:
    """What insiders of the company themselves paid or got after the alert, one price a month:
    [made public, day of the trade, price]. Empty where a share split may lie in between."""
    t = trades[trades["trade_date"] > last + pd.Timedelta(days=SAME_EVENT_DAYS)]
    t = t.sort_values(["trade_date", "filed"])
    t = t.groupby(t["trade_date"].dt.strftime("%Y-%m")).tail(1)
    rows = [
        [f"{r.filed:%Y-%m-%d}", f"{r.trade_date:%Y-%m-%d}", round(r.price, 2)]
        for r in t.itertuples(index=False)
    ]
    return rows if all(1 / SPLIT < x[2] / paid < SPLIT for x in rows) else []


def add_sales(sales: pd.DataFrame, trades: pd.DataFrame, newest: date, ours: set) -> pd.DataFrame:
    """Older sales are kept only for companies whose insiders also bought: no other can matter."""
    rows = trades[trades["side"] == "SELL"].astype({"filed": str})[SALE_COLUMNS]
    s = pd.concat([sales, rows], ignore_index=True) if len(sales) else rows
    s = s.drop_duplicates("accession")
    filed = s["filed"].astype(str)
    kept = filed >= (newest - timedelta(days=KEEP_DAYS)).isoformat()
    fresh = filed >= (newest - timedelta(days=AROUND_DAYS + 30)).isoformat()
    s = s[kept & (fresh | s["cik"].isin(ours))]
    return s.assign(
        value=s["value"].astype(float).round(), shares=s["shares"].astype(float).round(2)
    )


def read_missing_sales(state, edgar: Edgar, budget_s: float) -> int:
    """Until December 2026 the nightly job kept purchases only. Read the reports of those days
    again, for companies whose insiders bought. Goes on where it stopped."""
    note = state.folder / "unread_sales.txt"
    if not note.exists():
        return 0
    deadline = time.monotonic() + budget_s
    first, *until = note.read_text().split()
    days = [d for d in sorted(state.days) if first <= d <= (until[0] if until else max(state.days))]
    ours = set(state.buys["cik"].astype(int))
    read = 0
    for i, day in enumerate(days):
        if time.monotonic() >= deadline:
            return read
        paths = edgar.form4_paths(date.fromisoformat(day), only=ours) or []
        with ThreadPoolExecutor(WORKERS) as pool:
            texts = list(pool.map(edgar.get, paths))
        found = []
        for path, raw in zip(paths, texts, strict=True):
            try:
                found += parse_filing(raw or "")
            except Exception:  # one malformed filing must not stop the day
                log.exception("could not read %s", path)
        if found:
            rows = pd.DataFrame([t.__dict__ for t in found])
            newest = date.fromisoformat(max(state.days))
            state.sales = add_sales(state.sales, rows, newest, ours)
        read += len(paths)
        state.save()
        if i + 1 < len(days):
            note.write_text(f"{days[i + 1]} {days[-1]}\n")
    note.unlink()
    log.info("read %d reports again for sales", read)
    return read


# ---------------------------------------------------------------- the company's own books

REVENUE = [
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "Revenues",
    "RevenueFromContractWithCustomerIncludingAssessedTax",
    "RevenuesNetOfInterestExpense",
    "SalesRevenueNet",
]
PROFIT = ["NetIncomeLoss", "ProfitLoss"]
CASH = ["CashAndCashEquivalentsAtCarryingValue"]
CASH += ["CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents"]


def _days(x: dict) -> int:
    return (date.fromisoformat(x["end"]) - date.fromisoformat(x["start"])).days


def _rows(facts: dict, tag: str) -> list[dict]:
    rows = facts.get(tag, {}).get("units", {}).get("USD", [])
    return [x for x in rows if x.get("form", "").startswith(("10-Q", "10-K"))]


def _span(facts: dict, tags: list[str], end: str | None = None, long: bool | None = None):
    """Newest quarter (or year, where that is newer) and the same one a year before:
    (row, row a year before, is it a year). Later reports correct earlier ones."""
    best = None
    for tag in tags:
        kept: dict[tuple, dict] = {}
        for x in sorted(_rows(facts, tag), key=lambda x: x["filed"]):
            if "start" in x and (80 <= _days(x) <= 100 or 350 <= _days(x) <= 380):
                kept[(x["end"], _days(x) > 200)] = x
        for (stop, year), x in kept.items():
            if (end and stop != end) or (long is not None and year != long):
                continue
            ago = [
                y
                for (e, w), y in kept.items()
                if w == year
                and 350 <= (date.fromisoformat(stop) - date.fromisoformat(e)).days <= 380
            ]
            rank = (stop, not year)  # the quarter says more about now than the year
            if ago and (best is None or rank > best[0]):
                best = (rank, x, ago[0], year)
    return best and best[1:]


def _at(facts: dict, tags: list[str], end: str) -> float | None:
    for tag in tags:
        found = [x for x in _rows(facts, tag) if x["end"] == end and "start" not in x]
        if found:
            return max(found, key=lambda x: x["filed"])["val"]
    return None


def _apart(older: str, newer: str) -> int:
    return (date.fromisoformat(newer) - date.fromisoformat(older)).days


def _stale(today: date) -> str:
    """Quarters are reported within weeks. Figures that ended before this day are out of date."""
    return (today - timedelta(days=200)).isoformat()


def read_books(raw: str, today: date) -> dict | None:
    """The few numbers a beginner needs, from the SEC's "company facts" of one company."""
    facts = json.loads(raw).get("facts", {}).get("us-gaap", {})
    out: dict = {}
    sold, newest = _span(facts, REVENUE), _span(facts, PROFIT)
    if sold and newest and _apart(sold[0]["end"], newest[0]["end"]) > 45:
        sold = None  # sales now reported under another name: old ones would mislead
    earned = _span(facts, PROFIT, sold[0]["end"], sold[2]) if sold else newest
    main = sold or earned
    if not main or main[0]["end"] < _stale(today):
        return None  # nothing, or nothing recent
    out |= {"end": main[0]["end"], "filed": main[0]["filed"]}
    out["span"] = "year" if main[2] else "quarter"
    if sold and sold[1]["val"] > 0:
        out["sales"] = [sold[0]["val"], sold[1]["val"]]
    if earned:
        out["profit"] = [earned[0]["val"], earned[1]["val"]]
    end = main[0]["end"]
    cash = _at(facts, CASH, end)
    debt = _at(facts, ["LongTermDebt"], end)
    if debt is None and (later := _at(facts, ["LongTermDebtNoncurrent"], end)) is not None:
        debt = later + (_at(facts, ["LongTermDebtCurrent"], end) or 0)
    if cash is not None and debt is not None:
        out |= {"cash": cash, "debt": debt}
    return out


def update_books(path: Path, edgar: Edgar | None, ciks: list[int], today: date, limit=120) -> dict:
    """Read the books of companies with an alert, those never read or read long ago first."""
    books = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    if edgar is None:
        return books
    old = (today - timedelta(days=21)).isoformat()

    def due(b: dict) -> bool:
        return b.get("read", "") < old or b.get("end", "9") < _stale(today)

    todo = [k for k in ciks if due(books.get(str(k), {}))]
    todo.sort(key=lambda k: books.get(str(k), {}).get("read", ""))
    urls = [f"https://data.sec.gov/api/xbrl/companyfacts/CIK{k:010d}.json" for k in todo[:limit]]
    with ThreadPoolExecutor(2) as pool:  # large files: never hold many at once
        found = pool.map(lambda u: _books_or_none(edgar, u, today), urls)
        for k, b in zip(todo, found, strict=False):
            books[str(k)] = {"read": today.isoformat(), **(b or {})}
    keep = {str(k) for k in ciks}
    books = {k: b for k, b in books.items() if k in keep}
    path.write_text(json.dumps(books, separators=(",", ":"), sort_keys=True), encoding="utf-8")
    return books


def _books_or_none(edgar: Edgar, url: str, today: date) -> dict | None:
    raw = edgar.get(url)
    try:
        return read_books(raw, today) if raw else None
    except (ValueError, KeyError, TypeError):  # an odd file: say that we do not know
        log.exception("could not read %s", url)
        return None


# ----------------------------------------------------------------------------- export


def export(state, alerts: list[dict], books: dict) -> dict:
    """Alert id -> everything the site needs to lay out the case. Loaded only when opened."""
    known = history(state.past, state.buys)
    b = state.buys[(state.buys["shares"] > 0) & (state.buys["planned"].fillna(0) != 1)]
    b = b[(b["value"] >= 1000) & (b["value"] <= rules.MAX_VALUE)]
    trades = pd.concat([b, state.sales[state.sales["shares"] > 0]], ignore_index=True)
    trades["price"] = trades["value"] / trades["shares"]
    trades["filed"] = pd.to_datetime(trades["filed"])
    trades["trade_date"] = pd.to_datetime(trades["trade_date"], errors="coerce")
    by_company = dict(iter(trades.groupby("cik")))
    note = state.folder / "unread_sales.txt"
    gap = note.read_text().split()[0] if note.exists() else None
    cases = {}
    for a in alerts:
        cik, bought = a["cik"], a["purchases"]
        last = max(pd.Timestamp(p["trade_date"]) for p in bought)
        paid = sum(p["value"] for p in bought) / sum(p["shares"] for p in bought)
        top = sorted(bought, key=lambda p: -p["value"])
        case = {
            "people": [person(p, known.get((cik, int(p["owner_cik"])), [])) for p in top[:8]],
            "paid": round(paid, 2),
            "sales": sales_around(state.sales, cik, a["date"]),
            "later": later_prices(by_company[cik], last, paid) if cik in by_company else [],
        }
        if gap and f"{a['date'] + pd.Timedelta(days=AROUND_DAYS):%Y-%m-%d}" >= gap:
            case["unread"] = gap
        if "end" in (own := books.get(str(cik), {})):
            case["books"] = {k: v for k, v in own.items() if k != "read"}
        cases[f"{cik}-{a['date']:%Y%m%d}"] = case
    return {"through": max(state.days), "since": str(state.sales["filed"].min()), "cases": cases}
