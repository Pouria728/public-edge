"""Where a company sits on the map: business address -> city label and coordinates.

Coordinates come from two bundled open data sets (US ZIP codes, GeoNames cities), so nothing
is looked up online. An address that cannot be placed safely gets no pin.
"""

from __future__ import annotations

import re
from functools import lru_cache

import geonamescache
import zipcodes

# EDGAR's own codes for places outside the US -> (ISO country, short label).
_CANADA = {
    "A0": "Alberta", "A1": "British Columbia", "A2": "Manitoba", "A3": "New Brunswick",
    "A4": "Newfoundland", "A5": "Nova Scotia", "A6": "Ontario", "A8": "Quebec",
}  # fmt: skip
_COUNTRY = {
    "2M": ("DE", "Germany"), "C1": ("AR", "Argentina"), "C3": ("AU", "Australia"),
    "C9": ("BE", "Belgium"), "D0": ("BM", "Bermuda"), "D5": ("BR", "Brazil"),
    "E9": ("KY", "Cayman Islands"), "F4": ("CN", "China"), "F5": ("TW", "Taiwan"),
    "G7": ("DK", "Denmark"), "I0": ("FR", "France"), "J3": ("GR", "Greece"),
    "K3": ("HK", "Hong Kong"), "K7": ("IN", "India"), "L2": ("IE", "Ireland"),
    "L3": ("IL", "Israel"), "L6": ("IT", "Italy"), "M0": ("JP", "Japan"),
    "M5": ("KR", "South Korea"), "N4": ("LU", "Luxembourg"), "N8": ("MY", "Malaysia"),
    "O5": ("MX", "Mexico"), "P7": ("NL", "Netherlands"), "Q8": ("NO", "Norway"),
    "T3": ("ZA", "South Africa"), "U0": ("SG", "Singapore"), "U3": ("ES", "Spain"),
    "V7": ("SE", "Sweden"), "V8": ("CH", "Switzerland"), "X0": ("GB", "United Kingdom"),
}  # fmt: skip


@lru_cache(maxsize=1)
def _cities() -> dict[tuple[str, str], tuple[float, float]]:
    """(country, lower-case name) -> coordinates of the largest city with that name."""
    out: dict[tuple[str, str], tuple[float, float]] = {}
    for c in sorted(
        geonamescache.GeonamesCache().get_cities().values(), key=lambda c: c["population"]
    ):
        out[(c["countrycode"], c["name"].lower())] = (c["latitude"], c["longitude"])
        if c["countrycode"] == "US":
            out[(f"US-{c['admin1code']}", c["name"].lower())] = (c["latitude"], c["longitude"])
    return out


def _title(city: str) -> str:
    return re.sub(r"[A-Za-z']+", lambda m: m.group(0).capitalize(), city.strip())


def locate(city: str, state: str, zipcode: str) -> dict | None:
    """{"city": "Miami, FL", "lat": 25.76, "lon": -80.19}, or None when unsure."""
    name, state = _title(city), state.strip().upper()
    if not name:
        return None
    if re.fullmatch(r"[A-Z]{2}", state):
        label = f"{name}, {state}"
        digits = zipcode.strip()[:5]
        hits = zipcodes.matching(digits) if re.fullmatch(r"\d{5}", digits) else []
        hit = next((h for h in hits if h["state"] == state and h["lat"]), None)
        spot = (
            (float(hit["lat"]), float(hit["long"]))
            if hit
            else _cities().get((f"US-{state}", name.lower()))
        )
    elif state in _CANADA:
        label, spot = f"{name}, Canada", _cities().get(("CA", name.lower()))
    elif state in _COUNTRY:
        iso, country = _COUNTRY[state]
        label = name if name == country else f"{name}, {country}"
        spot = _cities().get((iso, name.lower()))
    else:
        return None
    return {"city": label, "lat": round(spot[0], 3), "lon": round(spot[1], 3)} if spot else None


def parse_address(raw: str) -> dict | None:
    """City, state and ZIP of the issuer's business address in a filing's header."""
    issuer = raw.split("ISSUER:", 1)
    if len(issuer) < 2:
        return None
    block = re.search(
        r"BUSINESS ADDRESS:(.*?)(?:MAIL ADDRESS:|FORMER|REPORTING-OWNER:|</SEC-HEADER>|\Z)",
        issuer[1].split("REPORTING-OWNER:", 1)[0],
        re.S,
    )
    if not block:
        return None
    found = dict(re.findall(r"^\s*(CITY|STATE|ZIP):[ \t]*(\S.*?)\s*$", block.group(1), re.M))
    if "CITY" not in found:
        return None
    return {"city": found["CITY"], "state": found.get("STATE", ""), "zip": found.get("ZIP", "")}
