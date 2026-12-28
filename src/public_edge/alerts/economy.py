"""Supply, demand and where money sits: official figures, each compared with its own past.

Spain comes from the statistics office INE (CC BY 4.0). The US figures are read from FRED
(Federal Reserve Bank of St. Louis): series published by US government agencies and the
Federal Reserve, and the monthly commodity prices of the IMF.
Runs with the nightly alerts job.
"""

from __future__ import annotations

import json
import logging
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

log = logging.getLogger(__name__)

URL = "https://fred.stlouisfed.org/graph/fredgraph.csv?id={id}&cosd={since}"
YEARS = 11  # ten years of year-on-year changes

# id: (group, name, source, multiplier, unit)
SERIES = {
    "RSAFS": ("demand", "Shop sales", "US Census Bureau", 1e6, "$"),
    "DGORDER": ("demand", "Orders for lasting goods", "US Census Bureau", 1e6, "$"),
    "TOTALSA": ("demand", "Car sales", "US BEA", 1e6, ""),
    "HOUST": ("demand", "New homes started", "US Census Bureau", 1e3, ""),
    "INDPRO": ("supply", "Factory and mine output", "Federal Reserve", 1, "index"),
    "ISRATIO": ("supply", "Months of goods in stock", "US Census Bureau", 1, "months"),
    "ICSA": ("jobs", "New jobless claims a week", "US Labor Department", 1, ""),
    "WRMFNS": ("money", "Savers' money funds", "Federal Reserve", 1e9, "$"),
    "DPSACBW027SBOG": ("money", "Bank deposits", "Federal Reserve", 1e9, "$"),
    "BUSLOANS": ("money", "Bank loans to companies", "Federal Reserve", 1e9, "$"),
    "M2SL": ("money", "Cash and savings, all (M2)", "Federal Reserve", 1e9, "$"),
    "WALCL": ("money", "Held by the central bank", "Federal Reserve", 1e6, "$"),
}


# Spain's statistics office. The website carries the credit INE asks for.
SPAIN_URL = "https://servicios.ine.es/wstempus/js/EN/DATOS_SERIE/{id}?nult={months}"
SPAIN = {
    "ICM3821": ("Shop sales, without inflation", "index"),
    "IPI15360": ("Factory and mine output", "index"),
    "IPC290751": ("Cost of living", "index"),
    "FREG651": ("Visitors from abroad", ""),
    "ETDP1826": ("Homes sold", ""),
}


def parse(text: str) -> list[tuple[str, float]]:
    rows = (line.split(",") for line in text.splitlines()[1:])
    return [(r[0], float(r[1])) for r in rows if len(r) == 2 and r[1] not in ("", ".")]


def by_month(rows: list[tuple[str, float]]) -> list[tuple[str, float]]:
    """Average of each month, so weekly and monthly figures are judged the same way."""
    months: dict[str, list[float]] = {}
    for day, value in rows:
        months.setdefault(day[:7], []).append(value)
    return [(m, sum(v) / len(v)) for m, v in sorted(months.items())]


def whole_months(rows: list[tuple[str, float]]) -> list[tuple[str, float]]:
    """Without a newest month that has only begun: two weeks of December against a whole December
    compares different things. Weekly figures have at least four values in every month."""
    last = rows[-1][0][:7] if rows else ""
    weekly = len(rows) > 3 * len({day[:7] for day, _ in rows})
    if weekly and sum(day[:7] == last for day, _ in rows) < 4:
        return [r for r in rows if r[0][:7] != last]
    return rows


def judge(rows: list[tuple[str, float]]) -> dict | None:
    """Compare the newest year-on-year change with those of the ten years before."""
    months = by_month(whole_months(rows))
    value = dict(months)
    changes = []
    for m, v in months:
        year_before = value.get(f"{int(m[:4]) - 1}{m[4:]}")
        if year_before:
            changes.append((m, v / year_before - 1))
    if len(changes) < 60:
        return None
    (month, now), past = changes[-1], sorted(c for _, c in changes[:-1])
    low, usual, high = (past[round((len(past) - 1) * q)] for q in (0.025, 0.5, 0.975))
    level = 2 if now < past[0] or now > past[-1] else 1 if now < low or now > high else 0
    return {
        "month": month,
        "value": round(value[month], 4),
        "change": round(now, 4),
        "usual": round(usual, 4),
        "low": round(low, 4),
        "high": round(high, 4),
        "level": level,
        "history": [[m, round(v, 4)] for m, v in months[-61:]],
    }


def read(key: str, since: str) -> str:
    # Without an Accept header FRED never answers.
    headers = {"User-Agent": "PublicEdge research/0.1", "Accept": "*/*"}
    req = urllib.request.Request(URL.format(id=key, since=since), headers=headers)
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read().decode("utf-8")


def fetch(key: str, since: str) -> dict | None:
    group, name, source, scale, unit = SERIES[key]
    try:
        found = judge([(d, v * scale) for d, v in parse(read(key, since))])
    except (OSError, ValueError) as exc:
        log.warning("%s kept as it was: %s", key, exc)
        return None
    head = {"id": key, "group": group, "name": name, "source": source, "unit": unit}
    return head | found if found else None


def parse_spain(text: str) -> list[tuple[str, float]]:
    """Months only: INE also files years and quarters under other period numbers."""
    return [
        (f"{r['Anyo']}-{r['FK_Periodo']:02d}-01", float(r["Valor"]))
        for r in json.loads(text)["Data"]
        if r["Valor"] is not None and 1 <= r["FK_Periodo"] <= 12
    ]


def fetch_spain(key: str) -> dict | None:
    name, unit = SPAIN[key]
    headers = {"User-Agent": "PublicEdge research/0.1", "Accept": "*/*"}
    url = SPAIN_URL.format(id=key, months=YEARS * 12 + 1)
    try:
        with urllib.request.urlopen(
            urllib.request.Request(url, headers=headers), timeout=30
        ) as resp:
            found = judge(parse_spain(resp.read().decode("utf-8")))
    except (OSError, ValueError, KeyError, TypeError) as exc:
        log.warning("%s kept as it was: %s", key, exc)
        return None
    head = {"id": key, "group": "spain", "name": name, "source": "INE", "unit": unit}
    return head | found if found else None


def update(path: Path, today: date) -> list[dict]:
    old = {g["id"]: g for g in json.loads(path.read_text("utf-8"))} if path.exists() else {}
    since = f"{today.year - YEARS}-{today:%m}-01"
    with ThreadPoolExecutor(4) as pool:
        new = dict(zip(SERIES, pool.map(lambda key: fetch(key, since), SERIES), strict=True))
        new |= dict(zip(SPAIN, pool.map(fetch_spain, SPAIN), strict=True))
    out = [found for key in new if (found := new[key] or old.get(key))]
    path.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), "utf-8")
    return out


# Futures market code -> official price series. Yen is quoted per dollar, so it is turned around.
PRICES = {
    "067651": ("DCOILWTICO", "US Energy Department", False),
    "023651": ("DHHNGSP", "US Energy Department", False),
    "099741": ("DEXUSEU", "Federal Reserve", False),
    "097741": ("DEXJPUS", "Federal Reserve", True),
}


def by_week(rows: list[tuple[str, float]], invert: bool = False) -> list[list]:
    """First price of each week, dated by its Monday."""
    weeks: dict[str, float] = {}
    for day, value in rows:
        if value > 0:  # US oil closed below zero on one day in April 2020
            d = date.fromisoformat(day)
            monday = (d - timedelta(days=d.weekday())).isoformat()
            weeks.setdefault(monday, round(1 / value if invert else value, 6))
    return [[d, v] for d, v in weeks.items()]


def update_prices(path: Path) -> dict:
    """Weekly prices since 2006, so a past bet can be compared with what the price did next."""
    old = json.loads(path.read_text("utf-8")) if path.exists() else {}
    for code, (key, source, invert) in PRICES.items():
        try:
            rows = parse(read(key, "2006-01-01"))
            if weeks := by_week(rows, invert):
                old[code] = {"source": source, "weeks": weeks}
        except (OSError, ValueError) as exc:
            log.warning("%s kept as it was: %s", key, exc)
    path.write_text(json.dumps(old, separators=(",", ":")), "utf-8")
    return old


# World prices of goods that ships carry: IMF Primary Commodity Prices, monthly averages.
GOODS = {
    "wheat": ("PWHEAMTUSDM", "Wheat", "a tonne"),
    "corn": ("PMAIZMTUSDM", "Corn", "a tonne"),
    "sunflower": ("PSUNOUSDM", "Sunflower oil", "a tonne"),
    "oil": ("POILBREUSDM", "Brent oil", "a barrel"),
    "gas_asia": ("PNGASJPUSDM", "Liquefied gas in Asia", "per million BTU"),
    "coal": ("PCOALAUUSDM", "Coal", "a tonne"),
    "copper": ("PCOPPUSDM", "Copper", "a tonne"),
}


def update_goods(path: Path) -> dict:
    """Monthly prices, so a blocked passage can be compared with what the price really did."""
    old = json.loads(path.read_text("utf-8")) if path.exists() else {}
    for key, (series, name, unit) in GOODS.items():
        try:
            if rows := parse(read(series, "2021-01-01")):
                months = [[d[:7], round(v, 2)] for d, v in rows]
                old[key] = {"name": name, "unit": unit, "months": months}
        except (OSError, ValueError) as exc:
            log.warning("%s kept as it was: %s", series, exc)
    path.write_text(json.dumps(old, separators=(",", ":")), "utf-8")
    return old
