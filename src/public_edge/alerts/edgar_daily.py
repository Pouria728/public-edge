"""Fetch each day's new insider filings straight from SEC EDGAR.

    daily index  ->  list of Form 4 filings  ->  full text of each  ->  one parsed row

SEC fair-access rules: identify yourself in the User-Agent and stay under 10 requests per
second. https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data
"""

from __future__ import annotations

import gzip
import logging
import re
import threading
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from datetime import date
from urllib.parse import urljoin

log = logging.getLogger(__name__)

ARCHIVES = "https://www.sec.gov/Archives/"
MIN_INTERVAL_S = 0.13  # about 7-8 requests per second


@dataclass
class Trades:
    """The buying or selling side of one Form 4."""

    accession: str
    filed: date
    cik: int
    ticker: str
    company: str
    sic: str
    owner_cik: int
    owner: str
    title: str
    is_ten: int
    planned: int
    side: str  # BUY or SELL
    trade_date: str
    shares: float
    value: float
    owned_after: float | None


class Edgar:
    def __init__(self, user_agent: str):
        # The headers of the SEC's own "declared bot" sample, plus Accept.
        self._headers = {"User-Agent": user_agent, "Accept-Encoding": "gzip", "Accept": "*/*"}
        self._next = 0.0
        self._lock = threading.Lock()

    def _wait(self) -> None:
        """Give each request its own slot, so several threads together stay under the limit."""
        with self._lock:
            slot = max(self._next, time.monotonic())
            self._next = slot + MIN_INTERVAL_S
        time.sleep(max(0.0, slot - time.monotonic()))

    def get(self, path: str, retries: int = 4) -> str | None:
        """Text of one EDGAR file, by path or full address, or None when it does not exist."""
        for attempt in range(1, retries + 1):
            self._wait()
            try:
                req = urllib.request.Request(urljoin(ARCHIVES, path), headers=self._headers)
                with urllib.request.urlopen(req, timeout=60) as resp:
                    return _decode(resp.read())
            except urllib.error.HTTPError as exc:
                # EDGAR's storage answers 403 "AccessDenied" for index files that do not exist.
                reply = _decode(exc.read())
                if exc.code == 404 or (exc.code == 403 and "AccessDenied" in reply):
                    return None
                if attempt == retries:
                    reason = " ".join(
                        re.sub(r"<style.*?</style>|<[^>]+>", " ", reply, flags=re.S).split()
                    )
                    raise RuntimeError(
                        f"SEC refused {path}: HTTP {exc.code}: {reason[:600]}"
                    ) from exc
            except (urllib.error.URLError, TimeoutError, ConnectionError):
                if attempt == retries:
                    raise
            log.warning("retry %s for %s", attempt, path)
            time.sleep(15 * attempt)
        return None

    def form4_paths(self, day: date, only: set[int] | None = None) -> list[str] | None:
        """Paths of that day's Form 4 filings, or only those that involve certain companies.
        None: no index (weekend, holiday, not yet out)."""
        quarter = (day.month - 1) // 3 + 1
        index = self.get(f"edgar/daily-index/{day.year}/QTR{quarter}/form.{day:%Y%m%d}.idx")
        return None if index is None else parse_index(index, only)


def _decode(body: bytes) -> str:
    if body[:2] == b"\x1f\x8b":
        body = gzip.decompress(body)
    return body.decode("utf-8", errors="replace")


def parse_index(text: str, only: set[int] | None = None) -> list[str]:
    """A filing is listed once per person and company involved; keep each filing once."""
    paths: dict[str, str] = {}
    for line in text.splitlines():
        if re.match(r"4\s", line):
            path = line.split()[-1]
            if only is not None and int(path.split("/")[2]) not in only:
                continue
            paths.setdefault(path.rsplit("/", 1)[-1], path)
    return list(paths.values())


def _text(node: ET.Element | None, path: str) -> str:
    found = None if node is None else node.find(path)
    return (found.text or "").strip() if found is not None else ""


def _yes(text: str) -> int:
    return int(text.lower() in {"1", "true"})


def _number(text: str) -> float | None:
    try:
        return float(text)
    except ValueError:
        return None


def parse_sic(raw: str) -> str:
    """Industry code of the company (not of the person) in the header of a filing."""
    issuer = raw.split("ISSUER:", 1)[-1]
    sic = re.search(r"STANDARD INDUSTRIAL CLASSIFICATION:[^\[\n]*\[(\d+)\]", issuer)
    return sic.group(1) if sic else ""


def parse_filing(raw: str) -> list[Trades]:
    """Open-market purchases and sales by directors and officers in one Form 4."""
    body = re.search(r"<ownershipDocument>.*?</ownershipDocument>", raw, re.S)
    accession = re.search(r"ACCESSION NUMBER:\s*(\S+)", raw)
    filed = re.search(r"FILED AS OF DATE:\s*(\d{8})", raw)
    if not (body and accession and filed):
        return []
    root = ET.fromstring(body.group(0))
    if _text(root, "documentType") != "4":
        return []

    owners = []
    for o in root.findall("reportingOwner"):
        rel = o.find("reportingOwnerRelationship")
        officer, director = _yes(_text(rel, "isOfficer")), _yes(_text(rel, "isDirector"))
        if officer or director:
            owners.append(
                {
                    "officer": officer,
                    "owner_cik": int(_text(o, "reportingOwnerId/rptOwnerCik")),
                    "owner": _text(o, "reportingOwnerId/rptOwnerName"),
                    "title": _text(rel, "officerTitle"),
                    "is_ten": _yes(_text(rel, "isTenPercentOwner")),
                }
            )
    if not owners:
        return []
    owner = min(owners, key=lambda o: (-o["officer"], o["owner_cik"]))  # same choice as history.py
    owner.pop("officer")

    d = filed.group(1)
    common = {
        "accession": accession.group(1),
        "filed": date(int(d[:4]), int(d[4:6]), int(d[6:])),
        "cik": int(_text(root, "issuer/issuerCik")),
        "ticker": _text(root, "issuer/issuerTradingSymbol").upper(),
        "company": _text(root, "issuer/issuerName"),
        "sic": parse_sic(raw),
        "planned": _yes(_text(root, "aff10b5One")),
        **owner,
    }

    out = []
    for code, side in (("P", "BUY"), ("S", "SELL")):
        lines = []
        for t in root.findall("nonDerivativeTable/nonDerivativeTransaction"):
            shares = _number(_text(t, "transactionAmounts/transactionShares/value"))
            price = _number(_text(t, "transactionAmounts/transactionPricePerShare/value"))
            if _text(t, "transactionCoding/transactionCode") == code and shares and price:
                after = "postTransactionAmounts/sharesOwnedFollowingTransaction/value"
                lines.append(
                    (
                        _text(t, "transactionDate/value")[:10],
                        shares,
                        price,
                        _number(_text(t, after)),
                    )
                )
        if lines:
            held = [x[3] for x in lines if x[3] is not None]
            out.append(
                Trades(
                    **common,
                    side=side,
                    trade_date=min(x[0] for x in lines),
                    shares=sum(x[1] for x in lines),
                    value=sum(x[1] * x[2] for x in lines),
                    owned_after=max(held) if held else None,
                )
            )
    return out
