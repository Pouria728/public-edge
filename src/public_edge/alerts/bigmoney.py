"""What large investors hold (SEC Form 13F) and what money costs (US Treasury yields).

Runs with the nightly alerts job. 13F reports come out 45 days after each quarter ends, so most
nights only the yields change. They list US-listed shares held; not cash, short positions or
foreign shares, so a portfolio seen here is never the whole picture.
"""

from __future__ import annotations

import csv
import io
import json
import logging
import re
import statistics
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta
from pathlib import Path

from public_edge.alerts import wording
from public_edge.alerts.edgar_daily import Edgar

log = logging.getLogger(__name__)

# Start of the name in SEC records -> (name shown, person people know it by)
INVESTORS = {
    "berkshire hathaway inc": ("Berkshire Hathaway", "Warren Buffett's company"),
    "bridgewater associates": ("Bridgewater", "founded by Ray Dalio"),
    "renaissance technologies": ("Renaissance", "founded by Jim Simons"),
    "soros fund management": ("Soros Fund", "George Soros"),
    "pershing square": ("Pershing Square", "Bill Ackman"),
    "duquesne family office": ("Duquesne", "Stanley Druckenmiller"),
    "appaloosa": ("Appaloosa", "David Tepper"),
    "baupost group": ("Baupost", "Seth Klarman"),
    "third point": ("Third Point", "Daniel Loeb"),
    "tiger global management": ("Tiger Global", "Chase Coleman"),
    "himalaya capital management": ("Himalaya Capital", "Li Lu"),
}
# Different funds of one provider share an issuer name, so their own title has to tell them apart.
_FUND_FAMILY = re.compile(
    r"\b(etfs?|ishares|spdr|vanguard|invesco|proshares|select sector)\b", re.I
)
DEADLINE = timedelta(days=46)
GIVE_UP = timedelta(days=75)  # a fund that has not filed by then probably will not
TREASURY = (
    "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/"
    "daily-treasury-rates.csv/{year}/all?type=daily_treasury_yield_curve"
    "&field_tdr_date_value={year}&page&_format=csv"
)
YIELDS = ("3 Mo", "2 Yr", "10 Yr", "30 Yr")


def quarter_end(day: date, back: int = 0) -> date:
    """Last day of the quarter that ended before `day`, or `back` quarters earlier."""
    index = day.year * 4 + (day.month - 1) // 3 - back
    return date(index // 4, index % 4 * 3 + 1, 1) - timedelta(days=1)


def due(today: date) -> date:
    """The newest quarter whose reports should be public."""
    last = quarter_end(today)
    return last if today >= last + DEADLINE else quarter_end(today, 1)


def reports(edgar: Edgar, period: date) -> dict[str, tuple[str, str]]:
    """Investor -> (date filed, path) of the original 13F report for a quarter."""
    filed_in = period + timedelta(days=1)
    index = edgar.get(f"edgar/full-index/{filed_in.year}/QTR{(filed_in.month + 2) // 3}/master.gz")
    out: dict[str, tuple[str, str]] = {}
    for line in (index or "").splitlines():
        cols = line.split("|")
        if len(cols) != 5 or cols[2] != "13F-HR":
            continue
        for key in INVESTORS:
            if cols[1].lower().startswith(key):
                out[key] = max(out.get(key, ("", "")), (cols[3], cols[4]))
    return out


def parse_13f(text: str) -> tuple[str, dict[str, dict]]:
    """(quarter end, CUSIP -> name, value in dollars, shares). Options and bonds are left out."""
    period = re.search(r"<(?:\w+:)?periodOfReport>\s*(\d\d)-(\d\d)-(\d{4})", text)
    table = re.search(r"<((?:\w+:)?informationTable)\b.*?</\1>", text, re.S)
    if not period or not table:
        raise ValueError("no holdings table")
    month, day, year = period.groups()
    out: dict[str, dict] = {}
    for row in ET.fromstring(table.group(0)):
        cell = {e.tag.rsplit("}", 1)[-1]: (e.text or "").strip() for e in row.iter()}
        if cell.get("putCall") or cell.get("sshPrnamtType") != "SH":
            continue
        name, title = cell["nameOfIssuer"], cell.get("titleOfClass", "")
        if _FUND_FAMILY.search(f"{name} {title}"):
            name = f"{name} {title}".strip()
        held = out.setdefault(cell["cusip"].upper(), {"name": name, "value": 0.0, "shares": 0.0})
        held["value"] += float(cell["value"])
        held["shares"] += float(cell["sshPrnamt"])
    out = {k: v for k, v in out.items() if v["shares"]}
    # Since 2023 values are in dollars, but some funds still write thousands: their typical
    # share then seems to cost a few cents.
    if out and statistics.median(v["value"] / v["shares"] for v in out.values()) < 1:
        for v in out.values():
            v["value"] *= 1000
    return f"{year}-{month}-{day}", out


def moves(now: dict[str, dict], before: dict[str, dict]) -> list[dict]:
    """What was bought and sold per company, largest first, valued at the quarter-end price.
    Share classes of one company are added up, or half of Alphabet would look like all of it."""
    worth: dict[str, list[float]] = {}  # company -> value now, value of the earlier shares
    for cusip in now.keys() | before.keys():
        a, b = now.get(cusip), before.get(cusip)
        held, had = (a["shares"] if a else 0.0), (b["shares"] if b else 0.0)
        price = a["value"] / held if a else b["value"] / had
        if a and b:
            ratio = held / had
            # A stock split changes the share count and the price in opposite directions.
            if (ratio >= 1.9 or ratio <= 0.53) and abs(
                price * ratio / (b["value"] / had) - 1
            ) < 0.3:
                had *= round(ratio) if ratio > 1 else 1 / round(1 / ratio)
        pair = worth.setdefault(wording.company_name((a or b)["name"]), [0.0, 0.0])
        pair[0] += held * price
        pair[1] += had * price
    out = []
    for name, (value, earlier) in worth.items():
        both = value > 0 and earlier > 0
        if both and abs(value / earlier - 1) < 0.02:
            continue
        kind = "more" if value > earlier else "less"
        if not both:
            kind = "new" if value else "sold out"
        change = round(value / earlier - 1, 4) if both else None
        out.append({"name": name, "kind": kind, "value": round(value - earlier), "change": change})
    return sorted(out, key=lambda m: -abs(m["value"]))


def together(rows: list[list]) -> list[list]:
    """[name, value, ...] rows with the share classes of one company added up, largest first."""
    out: dict[str, list] = {}
    for name, value, *rest in rows:
        if name in out:
            out[name][1] += value
        else:
            out[name] = [name, value, *rest]
    return sorted(out.values(), key=lambda r: -r[1])


def summarise(key: str, filed: str, path: str, now: tuple, before: dict[str, dict]) -> dict:
    period, held = now
    total = sum(h["value"] for h in held.values())
    changes = moves(held, before) if before else []
    how = {m["name"]: [m["kind"], m["change"]] for m in changes}
    rows = together([[wording.company_name(h["name"]), round(h["value"])] for h in held.values()])
    name, person = INVESTORS[key]
    return {
        "id": re.sub(r"\W+", "-", name.lower()),
        "name": name,
        "person": person,
        "period": period,
        "filed": filed,
        "url": f"https://www.sec.gov/Archives/{path.removesuffix('.txt')}-index.htm",
        "total": round(total),
        "positions": len(rows),
        "compared": bool(before),
        # Enough to answer "does this investor own it, and what changed?" for every position
        # that matters: name, value, then the kind and size of the change if there was one.
        "held": [[*r, *how.get(r[0], [])] for r in rows[:150]],
        "moves": changes[:8],
        # Sold positions that the list above no longer shows: [name, dollars, change or None].
        "gone": [
            [m["name"], m["value"], m["change"]]
            for m in changes
            if m["value"] < 0 and m["name"] not in {r[0] for r in rows[:150]}
        ][:150],
    }


def with_full_names(investors: list[dict], known: list[str]) -> list[dict]:
    """Holdings under the names our company pages use, so each page finds its large owners."""
    short = [n for f in investors for n in [*(h[0] for h in f["held"]), *_named(f)]]
    full = wording.full_names(short, known)
    out = []
    for f in investors:
        held = together([[full.get(n, n), *rest] for n, *rest in f["held"]])
        merged = len(f["held"]) - len(held)
        out.append(
            f
            | {
                "held": held,
                "positions": f["positions"] - merged,
                "top": [
                    {"name": h[0], "value": h[1], "share": round(h[1] / f["total"], 4)}
                    for h in held[:8]
                ],
                "moves": [m | {"name": full.get(m["name"], m["name"])} for m in f["moves"]],
                "gone": [[full.get(n, n), *rest] for n, *rest in f.get("gone", [])],
            }
        )
    return out


def _named(f: dict) -> list[str]:
    return [*(m["name"] for m in f["moves"]), *(g[0] for g in f.get("gone", []))]


def fetch_investors(edgar: Edgar, period: date, known: list[dict]) -> list[dict]:
    have = {f["name"]: f for f in known}
    current = reports(edgar, period)
    earlier = reports(edgar, quarter_end(period))
    for key, (filed, path) in current.items():
        name = INVESTORS[key][0]
        old = have.get(name, {})
        # Copies from before the sold positions were listed are read once more.
        if old.get("period") == period.isoformat() and "gone" in old:
            continue
        try:
            now = parse_13f(edgar.get(path) or "")
            before = parse_13f(edgar.get(earlier[key][1]) or "")[1] if key in earlier else {}
            have[name] = summarise(key, filed, path, now, before)
        except (ValueError, KeyError, ET.ParseError) as exc:
            log.warning("13F of %s skipped: %s", name, exc)
    return sorted(have.values(), key=lambda f: -f["total"])


def parse_yields(text: str) -> list[list]:
    rows = []
    for r in csv.DictReader(io.StringIO(text)):
        if all(r.get(y) for y in YIELDS):
            day = datetime.strptime(r["Date"], "%m/%d/%Y").date().isoformat()
            rows.append([day, *(float(r[y]) for y in YIELDS)])
    return sorted(rows)


def fetch_yields(today: date) -> list[list]:
    rows = []
    for year in (today.year - 1, today.year):
        req = urllib.request.Request(
            TREASURY.format(year=year), headers={"User-Agent": "PublicEdge research/0.1"}
        )
        with urllib.request.urlopen(req, timeout=60) as resp:
            rows += parse_yields(resp.read().decode("utf-8-sig"))
    since = (today - timedelta(days=400)).isoformat()
    return [r for r in rows if r[0] >= since]


def update(path: Path, edgar: Edgar | None, today: date) -> dict:
    """Refresh what can be refreshed. Neither part may stop the insider alerts."""
    data = json.loads(path.read_text("utf-8")) if path.exists() else {"yields": [], "investors": []}
    try:
        data["yields"] = fetch_yields(today) or data["yields"]
    except (OSError, ValueError, KeyError) as exc:
        log.warning("yields kept as they were: %s", exc)
    period = due(today)
    late = {f["name"] for f in data["investors"] if f["period"] != period.isoformat()}
    # Some never fetched, or stored before the sold positions were listed.
    missing = len(data["investors"]) < len(INVESTORS) or any(
        "gone" not in f for f in data["investors"]
    )
    if edgar and (missing or (late and today <= period + GIVE_UP)):
        try:
            data["investors"] = fetch_investors(edgar, period, data["investors"])
        except (OSError, RuntimeError) as exc:
            log.warning("13F reports kept as they were: %s", exc)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), "utf-8")
    return data
