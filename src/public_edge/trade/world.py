"""Country snapshot for the website: who trades with whom, plus a few World Bank indicators.

Output (web/public/data/world.json):
    countries: ISO3 -> name, codes, indicators {key: [value, year]}
    trade:     ISO3 -> year, totals and main partners, with the year before for comparison

Goods only, national statistics in current US dollars. A missing partner means the source had no
row, not that there was no trade.
"""

from __future__ import annotations

import json
import logging
import time
from datetime import UTC, datetime
from pathlib import Path
from urllib.request import Request, urlopen

from public_edge.trade.comtrade import ComtradeError, ComtradePreviewClient, TradeQuery
from public_edge.trade.m49 import COUNTRIES

log = logging.getLogger(__name__)

# UN Comtrade uses its own codes for a few areas. 490 is "Other Asia", in practice Taiwan.
COMTRADE_CODES = {
    "842": "USA",
    "699": "IND",
    "251": "FRA",
    "757": "CHE",
    "579": "NOR",
    "490": "TWN",
}
ISO3 = {code: iso3 for code, (_, _, iso3) in COUNTRIES.items() if iso3} | COMTRADE_CODES
REPORTERS = [
    "842",
    "156",
    "276",
    "392",
    "251",
    "528",
    "380",
    "826",
    "410",
    "124",
    "699",
    "484",
    "724",
    "56",
    "702",
    "757",
    "36",
    "76",
    "616",
    "704",
    "764",
    "360",
    "458",
    "792",
    "784",
    "682",
    "372",
    "752",
    "40",
    "203",
    "579",
    "710",
    "152",
    "348",
    "208",
    "642",
    "604",
    "818",
    "566",
    "32",
]
INDICATORS = {
    "gdp": "NY.GDP.MKTP.CD",
    "growth": "NY.GDP.MKTP.KD.ZG",
    "inflation": "FP.CPI.TOTL.ZG",
    "trade_share": "NE.TRD.GNFS.ZS",
    "population": "SP.POP.TOTL",
}
TOP = 15


def partner_values(records: list[dict]) -> dict[str, float]:
    """Partner ISO3 -> dollars. 'WLD' is the reported world total."""
    out: dict[str, float] = {}
    for r in records:
        if any(str(r.get(k, 0)) != "0" for k in ("partner2Code", "motCode")):
            continue
        if r.get("customsCode", "C00") != "C00" or not r.get("primaryValue"):
            continue
        code = str(r["partnerCode"])
        iso3 = "WLD" if code == "0" else ISO3.get(code)
        if iso3:
            out[iso3] = float(r["primaryValue"])
    return out


def summarise(now: dict[str, dict], before: dict[str, dict], year: int) -> dict:
    """Merge this year's and last year's exports (X) and imports (M) into one compact record."""

    def pair(flow: str, iso3: str) -> list[int | None]:
        return [round(v) if (v := y[flow].get(iso3)) else None for y in (now, before)]

    size = {p: now["X"].get(p, 0) + now["M"].get(p, 0) for p in {*now["X"], *now["M"]} - {"WLD"}}
    # Some countries file oil and secret cargo under "Other Asia", the code that normally means
    # Taiwan. A jump of more than ten times is that, not trade with Taiwan.
    x_now, x_before = now["X"].get("TWN", 0), before["X"].get("TWN", 0)
    if x_now > 1e9 and x_now > 10 * x_before:
        size.pop("TWN", None)
    top = sorted(size, key=size.__getitem__, reverse=True)[:TOP]
    return {
        "year": year,
        "exports": pair("X", "WLD"),
        "imports": pair("M", "WLD"),
        "partners": [{"iso3": p, "x": pair("X", p), "m": pair("M", p)} for p in top],
    }


def fetch_trade(client: ComtradePreviewClient, reporter: str, latest: int) -> dict | None:
    def flows(year: int) -> dict[str, dict]:
        out = {}
        for flow in "XM":
            query = TradeQuery(
                str(year), reporter_codes=(reporter,), flow_codes=(flow,), commodity_code="TOTAL"
            )
            for attempt in range(3):
                try:
                    out[flow] = partner_values(list(client.fetch(query).records))
                    break
                except ComtradeError as exc:
                    log.warning("%s %s %s: %s", reporter, year, flow, str(exc)[:120])
                    if attempt == 2:
                        raise
                    time.sleep(20)
        return out

    for year in (latest, latest - 1):
        now = flows(year)
        if now["X"].get("WLD") and now["M"].get("WLD"):
            return summarise(now, flows(year - 1), year)
    return None


def fetch_indicators() -> dict[str, dict]:
    out: dict[str, dict] = {}
    for key, code in INDICATORS.items():
        url = (
            f"https://api.worldbank.org/v2/country/all/indicator/{code}"
            "?format=json&mrnev=1&per_page=400"
        )
        for attempt in range(4):
            try:
                req = Request(url, headers={"User-Agent": "PublicEdge research/0.1"})
                with urlopen(req, timeout=40) as r:
                    rows = json.load(r)[1]
                break
            except (OSError, ValueError, IndexError) as exc:
                log.warning("World Bank %s: %s", key, exc)
                if attempt == 3:
                    raise
                time.sleep(5)
        for row in rows:
            if row["countryiso3code"] and row["value"] is not None:
                out.setdefault(row["countryiso3code"], {})[key] = [
                    round(row["value"], 2),
                    int(row["date"]),
                ]
    return out


def update(path: Path, latest: int) -> dict:
    """Refresh the snapshot. A country that fails keeps its previous record."""
    old = json.loads(path.read_text("utf-8")) if path.exists() else {"trade": {}}
    indicators = fetch_indicators()
    countries = {
        iso3: {
            "name": name,
            "iso2": iso2,
            "num": code.zfill(3),
            "indicators": indicators.get(iso3, {}),
        }
        for code, (name, iso2, iso3) in COUNTRIES.items()
        if iso3
    }
    countries["TWN"] = {"name": "Taiwan", "iso2": "TW", "num": "158", "indicators": {}}
    client, trade = ComtradePreviewClient(), dict(old["trade"])
    for reporter in REPORTERS:
        try:
            if record := fetch_trade(client, reporter, latest):
                trade[ISO3[reporter]] = record
                log.info("%s %s", ISO3[reporter], record["year"])
        except ComtradeError:
            log.error("%s kept as it was", ISO3[reporter])
    data = {"updated": datetime.now(UTC).date().isoformat(), "countries": countries, "trade": trade}
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), "utf-8")
    return data
