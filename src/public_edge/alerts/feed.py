"""The live feed: small state files in the repository, updated every day, exported as JSON.

data/feed/
    companies.csv   every company: name, ticker, first filing, and its largest and latest
                    insider purchase before CUTOFF (distilled from the 20-year database)
    buys.csv        every insider purchase filing since CUTOFF
    sellers.csv     who sold in which month (only since the monthly history ends)
    months.csv      monthly number of insiders buying and selling, from 2006
    places.csv      head-office city of each company, for the map
    past.csv, sales.csv, books.json: see case.py
    days.txt        days already collected from EDGAR
    rounded.txt     purchases filed up to this day still have prices rounded to the cent

With these files the daily job needs neither the database nor any price data.
"""

from __future__ import annotations

import json
import logging
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict
from datetime import date, datetime, timedelta
from email.utils import format_datetime
from pathlib import Path
from xml.sax.saxutils import escape

import pandas as pd

from public_edge.alerts import case, industry, places, rules, wording
from public_edge.alerts.edgar_daily import Edgar, parse_filing, parse_sic
from public_edge.signals.quality import SYNC_MIN_INSIDERS
from public_edge.signals.radar import radar_from_counts

log = logging.getLogger(__name__)

FEED_DAYS = 375  # the timeline of the site goes back a year
WORKERS = 6  # they share one speed limit, see Edgar
COMPANY_COLUMNS = ["cik", "ticker", "company", "first_filed", "best", "last", "sic"]
PLACE_COLUMNS = ["cik", "city", "state", "zip", "source"]
FILES = ("companies", "buys", "sellers", "months", "places")


class State:
    def __init__(self, folder: Path):
        self.folder = folder
        text = {"ticker": str, "company": str, "owner": str, "title": str, "sic": str, "month": str}
        text |= {"city": str, "state": str, "zip": str, "source": str}
        for name in FILES:
            frame = pd.read_csv(
                folder / f"{name}.csv",
                dtype=text,
                keep_default_na=False,
                na_values={"best": [""], "last": [""], "owned_after": [""], "planned": [""]},
            )
            setattr(self, name, frame)
        if "sic" not in self.companies:
            self.companies["sic"] = ""
        for name, columns in (("past", case.PAST_COLUMNS), ("sales", case.SALE_COLUMNS)):
            path = folder / f"{name}.csv"
            there = pd.read_csv(path, dtype={"owner": str, "title": str}) if path.exists() else None
            setattr(self, name, pd.DataFrame(columns=columns) if there is None else there)
        self.days = set((folder / "days.txt").read_text().split())

    def save(self) -> None:
        for name in FILES:
            write_csv(getattr(self, name), self.folder / f"{name}.csv")
        write_csv(self.sales, self.folder / "sales.csv")  # past.csv never changes
        (self.folder / "days.txt").write_text("\n".join(sorted(self.days)) + "\n")

    def alerts(self) -> pd.DataFrame:
        c = self.companies
        known = c.dropna(subset=["last"])
        return rules.find_alerts(
            self.buys,
            first_seen=dict(zip(c["cik"], pd.to_datetime(c["first_filed"]), strict=True)),
            prior_max=dict(zip(known["cik"], known["best"].astype(float), strict=True)),
            prior_last=dict(zip(known["cik"], pd.to_datetime(known["last"]), strict=True)),
        )


def write_csv(frame: pd.DataFrame, path: Path) -> None:
    frame.to_csv(path, index=False, lineterminator="\n", float_format="%.10g")


# --------------------------------------------------------------------------- daily update


def update(state: State, edgar: Edgar, today: date, budget_s: float = 5 * 3600) -> int:
    """Collect every missing weekday up to yesterday. Saves after each day, so a stopped run
    continues where it left off. Returns the number of days added."""
    deadline = time.monotonic() + budget_s
    day = date.fromisoformat(max(state.days)) + timedelta(days=1)
    added = 0
    while day < today and time.monotonic() < deadline:
        if day.weekday() < 5:
            paths = edgar.form4_paths(day)
            if paths is None and (today - day).days <= 3:
                break  # not published yet: try again tomorrow rather than skip it for good
            trades = []
            with ThreadPoolExecutor(WORKERS) as pool:
                texts = list(pool.map(edgar.get, paths or []))
            for path, raw in zip(paths or [], texts, strict=True):
                try:
                    trades += parse_filing(raw) if raw else []
                except Exception:  # one malformed filing must not stop the day
                    log.exception("could not read %s", path)
            add_day(state, day, trades)
            state.save()
            added += 1
            log.info("%s: %d filings, %d with trades", day, len(paths or []), len(trades))
        day += timedelta(days=1)
    return added


def exact_prices(state: State, edgar: Edgar, budget_s: float) -> int:
    """Read reports again whose prices were rounded. The SEC's quarterly files, where the first
    year came from, cut every price to the cent, which is 3% of a share that costs 19 cents.
    Goes back day by day and remembers where it stopped. Returns the number of reports read."""
    note = state.folder / "rounded.txt"
    if not note.exists():
        return 0
    deadline = time.monotonic() + budget_s
    read = odd = 0
    b = state.buys
    todo = b[b["filed"] <= note.read_text().strip()]
    for day in sorted(todo["filed"].unique(), reverse=True):
        if time.monotonic() >= deadline:
            break
        rows = todo[todo["filed"] == day]
        paths = [f"edgar/data/{r.cik}/{r.accession}.txt" for r in rows.itertuples()]
        with ThreadPoolExecutor(WORKERS) as pool:
            texts = list(pool.map(edgar.get, paths))
        for r, raw in zip(rows.itertuples(), texts, strict=True):
            try:
                bought = [t for t in parse_filing(raw or "") if t.side == "BUY"]
            except Exception:  # keep the rounded price rather than stop
                log.exception("could not read %s", r.accession)
                bought = []
            # Only the rounding may differ. Anything more has another reason: leave it alone.
            if bought and abs(bought[0].value - r.value) <= 0.0051 * r.shares + 1:
                b.loc[r.Index, "value"] = bought[0].value
            else:
                odd += 1
        read += len(rows)
        note.write_text(f"{date.fromisoformat(day) - timedelta(days=1)}\n")
        state.save()
    else:
        note.unlink()
    log.info("read %d reports again for exact prices, %d left as they were", read, odd)
    return read


def add_day(state: State, day: date, trades: list) -> None:
    rows = pd.DataFrame([asdict(t) for t in trades])
    state.days.add(day.isoformat())
    if rows.empty:
        return
    # New companies, and current names and tickers for known ones.
    c = state.companies.set_index("cik")
    for r in rows.drop_duplicates("cik", keep="last").itertuples():
        if r.cik not in c.index:
            c.loc[r.cik, ["first_filed", "sic"]] = [day.isoformat(), ""]
        c.loc[r.cik, ["ticker", "company"]] = [r.ticker, r.company]
        if r.sic:
            c.loc[r.cik, "sic"] = r.sic
    state.companies = c.reset_index()[COMPANY_COLUMNS]

    buys = rows[rows["side"] == "BUY"]
    state.buys = (
        pd.concat([state.buys, buys.astype({"filed": str})[rules.COLUMNS]], ignore_index=True)
        .drop_duplicates("accession")
        .reset_index(drop=True)
    )
    state.sales = case.add_sales(state.sales, rows, day, set(state.buys["cik"]))
    sells = rows[(rows["side"] == "SELL") & (rows["planned"] == 0)]
    sellers = pd.DataFrame({"month": f"{day:%Y-%m}", "owner_cik": sells["owner_cik"]})
    state.sellers = pd.concat([state.sellers, sellers], ignore_index=True).drop_duplicates()


def fill_places(state: State, edgar: Edgar) -> int:
    """Read the head-office address of every company in the feed from one of its own filings.
    Until then the map uses the address its executives report ("owner" in places.csv)."""
    known = set(state.places.loc[state.places["source"] == "filing", "cik"])
    since = pd.Timestamp(max(state.days)) - pd.Timedelta(days=FEED_DAYS)
    found = []
    for a in state.alerts().to_dict("records"):
        if a["date"] < since or a["cik"] in known:
            continue
        known.add(a["cik"])
        accession = a["purchases"][0]["accession"]
        raw = edgar.get(f"edgar/data/{a['cik']}/{accession}.txt")
        address = places.parse_address(raw) if raw else None
        if raw and (sic := parse_sic(raw)):
            state.companies.loc[state.companies["cik"] == a["cik"], "sic"] = sic
        if address:
            found.append({"cik": a["cik"], **address, "source": "filing"})
    if found:
        state.places = (
            pd.concat([state.places, pd.DataFrame(found)], ignore_index=True)
            .drop_duplicates("cik", keep="last")
            .sort_values("cik")[PLACE_COLUMNS]
        )
        state.save()
    return len(found)


def _start(name: str) -> str:
    return "".join(ch for ch in name.lower() if ch.isalnum())[:6]


def _industry(submissions: dict) -> str:
    """The industry code. Investment companies have none, but report under the Investment Company
    Act, whose file numbers start with 811 (funds) or 814 (business development companies)."""
    if sic := str(submissions.get("sic") or ""):
        return sic
    numbers = submissions.get("filings", {}).get("recent", {}).get("fileNumber", [])
    return industry.FUND if any(n.startswith(("811-", "814-")) for n in numbers) else ""


def fill_industries(state: State, edgar: Edgar, limit: int = 1500) -> int:
    """Industry codes for the companies without one, the largest first, a part each night.
    The insider filings only name the industry of companies that happened to trade."""
    listed = json.loads(edgar.get("https://www.sec.gov/files/company_tickers.json") or "{}")
    c = state.companies.set_index("cik")
    missing = set(c.index[c["sic"].fillna("") == ""])
    # A company that reorganised is listed under a new number: find ours by its ticker.
    ours = {t: k for k, t in c["ticker"].items() if k in missing and isinstance(t, str) and t}
    pairs: dict[int, int] = {}
    for x in listed.values():
        own = number = x["cik_str"]
        if number not in c.index:
            own = ours.get(x.get("ticker"))
            # The ticker may have gone to somebody else: the names must start alike too.
            if own is None or _start(c.at[own, "company"]) != _start(x["title"]):
                continue
        if own in missing:
            pairs.setdefault(own, number)
    todo = list(pairs)[:limit]
    urls = [f"https://data.sec.gov/submissions/CIK{pairs[k]:010d}.json" for k in todo]
    found = 0
    with ThreadPoolExecutor(WORKERS) as pool:
        for cik, raw in zip(todo, pool.map(edgar.get, urls), strict=True):
            if raw and (sic := _industry(json.loads(raw))):
                c.loc[cik, "sic"] = sic
                found += 1
    listed_here = [k for k in {x["cik_str"] for x in listed.values()} | set(pairs) if k in c.index]
    named = sum(industry.group(c.at[k, "sic"]) is not None for k in listed_here)
    log.info("%d of %d companies still listed have an industry", named, len(listed_here))
    state.companies = c.reset_index()[COMPANY_COLUMNS]
    state.save()
    return found


# --------------------------------------------------------------------------- export


def market(state: State, today: date) -> dict:
    """Are insiders across the whole market buying more than usual? Last complete month."""
    done = state.months["month"].max()
    b = state.buys.assign(month=state.buys["filed"].str[:7])
    b = b[(b["month"] > done) & (b["planned"].fillna(0) != 1)]
    # Company share plans are left out here as they are in the 20-year history.
    same = b.assign(price=(b["value"] / b["shares"]).round(2))
    same = same.groupby(["cik", "trade_date", "price"])["owner_cik"].transform("nunique")
    b = b[same < SYNC_MIN_INSIDERS]
    live = pd.DataFrame(
        {
            "buyers": b.groupby("month")["owner_cik"].nunique(),
            "sellers": state.sellers.groupby("month")["owner_cik"].nunique(),
        }
    ).fillna(0)
    live = live.rename_axis("month").reset_index()
    collected = pd.Timestamp(max(state.days))
    ends = pd.PeriodIndex(live["month"], freq="M").end_time.normalize()
    # A month counts once its last weekday has been collected.
    live = live[[collected >= pd.offsets.BDay().rollback(e) for e in ends]]
    counts = pd.concat([state.months, live], ignore_index=True)
    r = radar_from_counts(counts.astype({"buyers": int, "sellers": int}))
    x = r.iloc[-1]
    return {
        "month": x["month"],
        "status": x["status"],
        "direction": x["direction"],
        "buyer_share": round(float(x["buyer_share"]), 4),
        "usual": round(float(x["baseline"]), 4),
        "history": [
            {"month": m, "share": round(float(s), 4), "status": st}
            for m, s, st in zip(r["month"], r["buyer_share"], r["status"], strict=True)
            if st != "n/a"
        ],
    }


def export(state: State, evidence: dict, today: date) -> dict:
    names = dict(zip(state.companies["cik"], state.companies["company"], strict=True))
    tickers = dict(zip(state.companies["cik"], state.companies["ticker"], strict=True))
    address = state.places.set_index("cik")[["city", "state", "zip"]].to_dict("index")
    collected = max(state.days)
    since = pd.Timestamp(collected) - pd.Timedelta(days=FEED_DAYS)
    items = []
    for a in state.alerts().to_dict("records"):
        if a["date"] < since:
            continue
        company = wording.company_name(names.get(a["cik"], a["company"]))
        purchases = sorted(a["purchases"], key=lambda p: -p["value"])
        items.append(
            {
                "id": f"{a['cik']}-{a['date']:%Y%m%d}",
                "date": f"{a['date']:%Y-%m-%d}",
                # Later purchases join the same alert, so it can be newer than its first day.
                "last": f"{max(p['filed'] for p in purchases):%Y-%m-%d}",
                "ticker": tickers.get(a["cik"], a["ticker"]),
                "company": company,
                "place": places.locate(**_address(address.get(a["cik"]))),
                "headline": wording.headline(company, purchases),
                "reasons": wording.reasons(a),
                "rules": a["rules"],
                "rare": len(a["rules"]) >= 2,
                "total": round(sum(p["value"] for p in purchases)),
                "purchases": [
                    {
                        "name": wording.person_name(p["owner"]),
                        "role": wording.role_label(p["title"]),
                        "bought": f"{p['trade_date']:%Y-%m-%d}",
                        "filed": f"{p['filed']:%Y-%m-%d}",
                        "value": round(p["value"]),
                        "price": round(p["value"] / p["shares"], 2),
                        "url": filing_url(a["cik"], p["accession"]),
                    }
                    for p in purchases
                ],
            }
        )
    items.sort(key=lambda x: (x["date"], x["total"]), reverse=True)
    return {
        "updated": today.isoformat(),
        "data_through": collected,
        "market": market(state, today),
        "evidence": evidence,
        "alerts": items,
    }


def _today(state: State) -> pd.DataFrame:
    """The company behind each ticker now. Tickers are handed on to other companies: only those
    seen lately have an industry code, so they come first; then the one seen last."""
    c = state.companies
    seen = c["last"].fillna("").astype(str).str[:10].combine(c["first_filed"].astype(str), max)
    c = c.assign(live=c["sic"].fillna("") != "", seen=seen).sort_values(["live", "seen"])
    usable = c["ticker"].str.fullmatch(r"[A-Z]{1,5}(\.[A-Z])?") & ~c["ticker"].isin(["NONE", "NA"])
    return c[usable].drop_duplicates("ticker", keep="last")


def companies(state: State) -> dict:
    """Every US company with insider reports: ticker -> name, last purchase, largest one."""
    b = _shown(state)
    # One report at a time, as in the 20-year history: adding up a day would not compare.
    recent = b.groupby("cik").agg(last=("filed", "max"), best=("value", "max"))
    c = _today(state)
    rows = {}
    for cik, ticker, name, best, last in zip(
        c["cik"], c["ticker"], c["company"], c["best"], c["last"], strict=True
    ):
        lasts, bests = [last] if pd.notna(last) else [], [best] if pd.notna(best) else []
        if cik in recent.index:
            lasts.append(recent.at[cik, "last"])
            bests.append(recent.at[cik, "best"])
        found = [str(max(lasts))[:10], round(float(max(bests)))] if lasts and bests else []
        rows[ticker] = [wording.company_name(name), *found]
    groups = {t: g for t, s in zip(c["ticker"], c["sic"], strict=True) if (g := industry.group(s))}
    return {
        "through": max(state.days),
        "companies": dict(sorted(rows.items())),
        "groups": dict(sorted(groups.items())),
    }


PURCHASE_MIN = 10_000
PURCHASE_COLUMNS = ["filed", "traded", "ticker", "company", "industry", "person", "role"]
PURCHASE_COLUMNS += ["value", "price", "unusual", "cik", "accession"]


def _shown(state: State) -> pd.DataFrame:
    """The purchases the site lists: each once, under the right company, without typing errors."""
    b = state.buys
    b = b[(b["planned"].fillna(0) != 1) & (b["value"] >= PURCHASE_MIN) & (b["shares"] > 0)]
    b = b[b["value"] <= rules.MAX_VALUE]
    b = b[b["company"].map(rules.is_business).astype(bool)]
    best = dict(zip(state.companies["cik"], state.companies["best"].fillna(0), strict=True))
    price = b["value"] / b["shares"]
    sudden = [
        rules._implausible(v, best.get(k, 0)) for k, v in zip(b["cik"], b["value"], strict=True)
    ]
    berkshire = b["cik"] == 1067983  # the one share that really costs hundreds of thousands
    b = b[
        ~((price > 20_000) & ~berkshire)
        & ~((price > 1_000) & pd.Series(sudden, b.index, dtype=bool))
    ]
    # Some reports carry another company's ticker by mistake, so the company number decides.
    names = dict(zip(state.companies["cik"], state.companies["company"], strict=True))
    ours = dict(zip(state.companies["cik"], state.companies["ticker"].fillna(""), strict=True))
    owner = _today(state).set_index("ticker")["company"].to_dict()
    b = b.assign(
        ticker=[ours.get(k) or t for k, t in zip(b["cik"], b["ticker"].fillna(""), strict=True)]
    )
    same = [
        t in owner and _start(owner[t]) == _start(names.get(k, n))
        for k, t, n in zip(b["cik"], b["ticker"], b["company"], strict=True)
    ]
    b = b[pd.Series(same, b.index, dtype=bool)].sort_values(["filed", "accession"])
    return b[~rules.joint_reports(b)]


def purchases(state: State) -> dict:
    """Every insider purchase of at least $10,000 since the daily files begin, for the table on
    the site and the company pages. Rows are lists, because there are thousands of them."""
    b = _shown(state).sort_values(["filed", "value"], ascending=False)
    shown = {p["accession"] for a in state.alerts().to_dict("records") for p in a["purchases"]}
    sic = dict(zip(state.companies["cik"], state.companies["sic"], strict=True))
    names = dict(zip(state.companies["cik"], state.companies["company"], strict=True))
    return {
        "since": str(b["filed"].min())[:10] if len(b) else min(state.days),
        "through": max(state.days),
        "columns": PURCHASE_COLUMNS,
        "rows": [
            [
                str(r.filed)[:10],
                str(r.trade_date)[:10],
                r.ticker,
                wording.company_name(names.get(r.cik, r.company)),
                industry.group(sic.get(r.cik) or ""),
                wording.person_name(r.owner),
                wording.role_label(r.title if isinstance(r.title, str) else ""),
                round(r.value),
                round(r.value / r.shares, 2),
                int(r.accession in shown),
                r.cik,
                r.accession,
            ]
            for r in b.itertuples()
        ],
    }


SITE = "https://pouria728.github.io/public-edge/"


def rss(data: dict) -> str:
    """The newest alerts for feed readers, so nobody has to visit the site to hear of one."""
    items = "".join(
        f"<item><title>{escape(a['headline'])}</title>"
        f"<link>{SITE}#/insider:{a['id']}</link>"
        f'<guid isPermaLink="false">{a["id"]}</guid>'
        f"<pubDate>{format_datetime(datetime.fromisoformat(a['date'] + 'T22:00Z'))}</pubDate>"
        f"<description>{escape('. '.join(a['reasons']))}</description></item>"
        for a in data["alerts"][:40]
    )
    return (
        '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>'
        f"<title>Public Edge: unusual insider buying</title><link>{SITE}</link>"
        "<description>Only purchases that stand out. Not investment advice.</description>"
        f"{items}</channel></rss>"
    )


def _address(row: dict | None) -> dict:
    row = row or {"city": "", "state": "", "zip": ""}
    return {"city": row["city"], "state": row["state"], "zipcode": row["zip"]}


def filing_url(cik: int, accession: str) -> str:
    folder = accession.replace("-", "")
    return f"https://www.sec.gov/Archives/edgar/data/{cik}/{folder}/{accession}-index.htm"


def write_json(data: dict, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
