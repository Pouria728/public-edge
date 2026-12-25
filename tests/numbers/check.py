"""Works out numbers that the live page showed again, each from its original source.

Uses nothing from the site's own code, so that a mistake there cannot hide itself.
    python tests/numbers/check.py shown.json [report.md]
The SEC answers only visitors who name a contact: set PE_SEC_USER_AGENT.
"""

import csv
import io
import json
import os
import re
import statistics
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from functools import cache
from pathlib import Path

PORTWATCH = "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services"
UNITS = {"k": 1e3, "M": 1e6, "B": 1e9, "T": 1e12, "million": 1e6, "billion": 1e9}


@cache
def get(url: str) -> str:
    sec = "sec.gov" in url
    agent = os.environ.get("PE_SEC_USER_AGENT", "") if sec else "PublicEdge research/0.1"
    if sec and not agent:
        raise PermissionError("the SEC needs PE_SEC_USER_AGENT")
    for attempt in range(3):
        time.sleep(0.2 if sec else 0)
        try:
            request = urllib.request.Request(url, headers={"User-Agent": agent, "Accept": "*/*"})
            with urllib.request.urlopen(request, timeout=40) as answer:
                return answer.read().decode("utf-8", "replace")
        except OSError as exc:
            if attempt == 2 or getattr(exc, "code", 0) in (403, 404):
                raise
            time.sleep(3)
    raise AssertionError


def read(shown: str) -> tuple[float, float]:
    """The number on the page, and half of its last digit: how far rounding may have moved it."""
    number, unit = re.search(r"([\d,]*\.?\d+) ?(million|billion|[kMBT]\b)?", shown).groups()
    digits = len(number.split(".")[1]) if "." in number else 0
    scale = UNITS.get(unit or "", 1)
    sign = -1 if re.search(r"fewer|less|down|fall", shown) else 1
    return sign * float(number.replace(",", "")) * scale, 0.5 * 10**-digits * scale


# ---- SEC: the filed documents themselves


def filing(cik: str | int, accession: str) -> str:
    folder = accession.replace("-", "")
    return get(f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{folder}/{accession}.txt")


def bought(text: str) -> tuple[float, float]:
    """Dollars and shares bought (code P) in the main table of a Form 4."""
    form = ET.fromstring(re.search(r"<ownershipDocument>.*?</ownershipDocument>", text, re.S)[0])
    dollars = shares = 0.0
    for row in form.iter("nonDerivativeTransaction"):
        if row.findtext(".//transactionCode") != "P":
            continue
        n = float(row.findtext(".//transactionShares/value"))
        dollars += n * float(row.findtext(".//transactionPricePerShare/value") or 0)
        shares += n
    return dollars, shares


def purchase(key: dict) -> tuple[float, float]:
    return bought(filing(key["cik"], key["accession"]))


def alert_total(key: dict) -> float:
    return sum(bought(filing(key["cik"], u.split("/")[-1][:20]))[0] for u in key["reports"])


@cache
def portfolio(url: str) -> dict[str, tuple[str, float]]:
    """Company (the first six signs of a CUSIP) -> its name and dollars held in shares."""
    *_, cik, name = url.split("/")
    text = filing(cik, name[:20])
    table = re.search(r"<((?:\w+:)?)informationTable\b.*?</\1informationTable>", text, re.S)[0]
    total: dict[str, tuple[str, float]] = {}
    price = []
    for row in ET.fromstring(table):
        cell = {e.tag.split("}")[-1]: (e.text or "").strip() for e in row.iter()}
        if cell.get("putCall") or cell["sshPrnamtType"] != "SH":
            continue
        value = float(cell["value"])
        if float(cell["sshPrnamt"]):
            price.append(value / float(cell["sshPrnamt"]))
        issuer = cell["cusip"].upper()[:6]
        total[issuer] = (cell["nameOfIssuer"], total.get(issuer, ("", 0.0))[1] + value)
    thousands = 1000 if statistics.median(price) < 1 else 1
    return {k: (n, v * thousands) for k, (n, v) in total.items()}


LEGAL = re.compile(
    r"the|inc|corp|corporation|co|company|ltd|plc|llc|lp|nv|sa|ag|se|holdings?|group|grp|new|del|cl|class|com|[abc]"
)


def holding(key: dict) -> float:
    words = re.findall(r"\w+", key["name"].lower())
    fit = {}
    for issuer, (name, value) in portfolio(key["url"]).items():
        theirs = re.findall(r"\w+", name.lower())
        same = sum(a == b or b.startswith(a[:4]) for a, b in zip(words, theirs, strict=False))
        if theirs and theirs[0] == words[0]:
            extra = any(not LEGAL.fullmatch(w) for w in theirs[len(words) :])
            fit[issuer] = (same, not extra, value, name)
    best = max(f[:2] for f in fit.values())
    # "Goldman Sachs" is the bank, not Goldman Sachs BDC, which is another company on the exchange.
    for same, _, value, name in fit.values():
        if same == best[0] and len(fit) > 1:
            print(f"{key['name']}: {name} holds {value:,.0f}")
    return sum(f[2] for f in fit.values() if f[:2] == best)


# ---- everything else


def ships(table: str, field: str, place: str) -> list[tuple[str, float]]:
    since = date.today() - timedelta(days=460)
    where = f"portid='{place}' AND date >= DATE '{since}'"
    query = {"where": where, "outFields": f"date,{field}", "orderByFields": "date", "f": "json"}
    answer = json.loads(
        get(f"{PORTWATCH}/{table}/FeatureServer/0/query?{urllib.parse.urlencode(query)}")
    )
    return [(str(f["attributes"]["date"]), f["attributes"][field]) for f in answer["features"]]


def last_week(days: list[tuple[str, float]]) -> float:
    return statistics.mean(n for _, n in days[-7:])


def passage_change(key: dict) -> float:
    days = [n for _, n in ships("Daily_Chokepoints_Data", "n_total", key["id"])]
    # Every week that ended in the year before the last week.
    ends = range(len(days) - 1 - 371, len(days) - 1 - 6)
    usual = statistics.median(statistics.mean(days[i - 6 : i + 1]) for i in ends)
    recent = 100 * (statistics.mean(days[-7:]) / usual - 1)
    query = {
        "where": f"portid='{key['id']}'",
        "groupByFieldsForStatistics": "year",
        "outStatistics": '[{"statisticType":"avg","onStatisticField":"n_total",'
        '"outStatisticFieldName":"a"}]',
        "f": "json",
    }
    url = f"{PORTWATCH}/Daily_Chokepoints_Data/FeatureServer/0/query"
    years = json.loads(get(f"{url}?{urllib.parse.urlencode(query)}"))["features"]
    newest = date.today().year - 2
    old = [y["attributes"]["a"] for y in years if y["attributes"]["year"] <= newest]
    lasting = 100 * (statistics.mean(days[-7:]) / statistics.median(old) - 1)
    # The method page: when the whole past year is a quarter off, earlier years are the measure.
    year_off = abs(usual / statistics.median(old) - 1)
    return lasting if min(year_off, abs(lasting) / 100) >= 0.25 else recent


def bet(key: dict) -> float:
    """The CFTC's own weekly text files, not the database that the site reads."""
    for name, long in (("f_disagg.txt", 13), ("FinFutWk.txt", 14)):
        for row in csv.reader(io.StringIO(get(f"https://www.cftc.gov/dea/newcot/{name}"))):
            if row[3].strip() == key["code"]:
                return 100 * (int(row[long]) - int(row[long + 1])) / int(row[7])
    raise LookupError(key["code"])


SCALE = {"RSAFS": 1e6, "DGORDER": 1e6, "TOTALSA": 1e6, "HOUST": 1e3, "WALCL": 1e6}
SCALE |= dict.fromkeys(("WRMFNS", "DPSACBW027SBOG", "BUSLOANS", "M2SL"), 1e9)


def month_mean(key: dict, year_back: int = 0) -> float:
    text = get(f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={key['id']}")
    month = f"{int(key['month'][:4]) - year_back}{key['month'][4:]}"
    values = [r.split(",")[1] for r in text.splitlines() if r.startswith(month)]
    return statistics.mean(float(v) for v in values if v not in ("", ".")) * SCALE.get(key["id"], 1)


def interest(key: dict) -> float:
    year, month, day = key["day"].split("-")
    text = get(
        "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/"
        f"daily-treasury-rates.csv/{year}/all?type=daily_treasury_yield_curve"
        f"&field_tdr_date_value={year}&page&_format=csv"
    )
    [row] = [r for r in csv.DictReader(io.StringIO(text)) if r["Date"] == f"{month}/{day}/{year}"]
    return float(row[key["column"]])


def earthquake(key: dict) -> float:
    url = "https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&eventid="
    return json.loads(get(url + key["id"]))["properties"]["mag"]


WORLD_BANK = {
    "gdp": "NY.GDP.MKTP.CD",
    "growth": "NY.GDP.MKTP.KD.ZG",
    "inflation": "FP.CPI.TOTL.ZG",
    "trade_share": "NE.TRD.GNFS.ZS",
    "population": "SP.POP.TOTL",
}


def country(key: dict) -> float:
    path = f"{key['iso3']}/indicator/{WORLD_BANK[key['indicator']]}?date={key['year']}&format=json"
    return json.loads(get(f"https://api.worldbank.org/v2/country/{path}"))[1][0]["value"]


# The UN counts these with their overseas parts, under numbers of their own.
UN_NUMBER = {"USA": "842", "FRA": "251", "CHE": "757", "NOR": "579", "IND": "699"}


def trade(key: dict) -> float:
    reporter = UN_NUMBER.get(key["iso3"], str(int(key["from"])))
    partner = UN_NUMBER.get(key["to"], str(int(key["code"])))
    query = {
        "reporterCode": reporter,
        "partnerCode": partner,
        "period": key["year"],
        "cmdCode": "TOTAL",
        "flowCode": "X",
        "partner2Code": 0,
        "customsCode": "C00",
        "motCode": 0,
    }
    url = "https://comtradeapi.un.org/public/v1/preview/C/A/HS?"
    [row] = json.loads(get(url + urllib.parse.urlencode(query)))["data"]
    return row["primaryValue"]


def original(kind: str, key: dict) -> float:
    match kind:
        case "purchase value":
            return purchase(key)[0]
        case "purchase price":
            dollars, shares = purchase(key)
            return dollars / shares
        case "alert total":
            return alert_total(key)
        case "holding":
            return holding(key)
        case "portfolio total":
            return sum(v for _, v in portfolio(key["url"]).values())
        case "passage now":
            return last_week(ships("Daily_Chokepoints_Data", "n_total", key["id"]))
        case "passage change":
            return passage_change(key)
        case "port now":
            return last_week(ships("Daily_Ports_Data", "portcalls", key["id"]))
        case "bet":
            return bet(key)
        case "economy value":
            return month_mean(key)
        case "economy change":
            return 100 * (month_mean(key) / month_mean(key, 1) - 1)
        case "interest":
            return interest(key)
        case "earthquake":
            return earthquake(key)
        case "country":
            return country(key)
        case "trade":
            return trade(key)
    raise ValueError(kind)


def judge(x: dict) -> tuple[str, str]:
    """(what the source says, the outcome)"""
    try:
        if x["shown"] is None:
            raise LookupError(x["trouble"])
        true = original(x["kind"], x["key"])
        value, rounding = read(x["shown"])
        if x["kind"] == "purchase price":
            rounding = 0.005  # "$31" is written for 31.00: prices are shown to the cent
    except Exception as exc:  # one source that is down must not hide the other answers
        return f"{type(exc).__name__}: {exc}"[:90], "not checked"
    source = f"{true:,.6g}" if abs(true) < 1e4 else f"{true:,.0f}"
    return source, "matches" if abs(true - value) <= rounding * 1.001 else "WRONG"


def main() -> int:
    data = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    # The SEC one after another, to stay polite; the others do not wait for it.
    sec = [x for x in data["numbers"] if "accession" in str(x["key"]) or "sec.gov" in str(x["key"])]
    rest = [x for x in data["numbers"] if x not in sec]
    with ThreadPoolExecutor(6) as pool:
        first = pool.submit(lambda: [judge(x) for x in sec])
        outcomes = list(zip(rest, pool.map(judge, rest), strict=True))
        outcomes = [*zip(sec, first.result(), strict=True), *outcomes]
    lines, count = [], {"matches": 0, "WRONG": 0, "not checked": 0}
    for x, (source, result) in outcomes:
        count[result] += 1
        lines.append(f"| {x['kind']} | {x['about'][:80]} | {x['shown']} | {source} | {result} |")
    summary = ", ".join(f"{n} {k}" for k, n in count.items())
    report = "\n".join(
        [
            f"### {len(lines)} numbers against their original source: {summary}",
            "",
            f"Picked with the word `{data['seed']}`, read from {data['site']} at {data['read'][:16]}"  # noqa: E501
            f" UTC, checked on {datetime.now(UTC):%Y-%m-%d}.",
            "",
            "| What | About | On the page | At the source | |",
            "|---|---|---|---|---|",
            *lines,
            "",
        ]
    )
    print(report)
    if len(sys.argv) > 2:
        Path(sys.argv[2]).write_text(report, encoding="utf-8")
    # A check that hardly checked anything must not look like a good result.
    return 1 if count["WRONG"] or count["not checked"] > len(lines) / 10 else 0


if __name__ == "__main__":
    sys.exit(main())
