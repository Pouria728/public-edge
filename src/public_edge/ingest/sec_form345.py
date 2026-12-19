"""SEC Insider Transactions Data Sets (Forms 3, 4, 5).

The SEC publishes every insider filing since 2006 as one zip file per quarter, containing
tab-separated tables (SUBMISSION, REPORTINGOWNER, NONDERIV_TRANS, ...).
Docs: https://www.sec.gov/data-research/sec-markets-data/insider-transactions-data-sets

This module has three independent steps, so each can be tested on its own:
    download_quarter()  ->  parse_dataset()  ->  load_filings()
"""

from __future__ import annotations

import csv
import io
import logging
import time
import urllib.error
import urllib.request
import zipfile
from collections import defaultdict
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from public_edge.db.models import (
    Company,
    Direction,
    Filing,
    FilingOwner,
    Insider,
    Market,
    Transaction,
)

log = logging.getLogger(__name__)

# Older quarters live under the first path, recent ones under the second.
_BASE_URLS = (
    "https://www.sec.gov/files/structureddata/data/insider-transactions-data-sets",
    "https://www.sec.gov/files/datastandardsinnovation/data/insider-transactions-data-sets",
)
FIRST_QUARTER = "2006q1"

# Only forms that report transactions. Form 3 is an initial holdings statement.
TRANSACTION_FORMS = {"4", "4/A", "5", "5/A"}

# SEC transaction codes -> economic meaning. Everything else (grants, option exercises,
# tax withholding, gifts...) is OTHER: stored, but never treated as a buy/sell signal.
_DIRECTION_BY_CODE = {"P": Direction.BUY, "S": Direction.SELL}


# --------------------------------------------------------------------------- quarters


def quarter_range(start: str, end: str) -> list[str]:
    """quarter_range("2025q3", "2026q1") -> ["2025q3", "2025q4", "2026q1"]."""
    (y0, q0), (y1, q1) = _split_quarter(start), _split_quarter(end)
    out = []
    y, q = y0, q0
    while (y, q) <= (y1, q1):
        out.append(f"{y}q{q}")
        y, q = (y + 1, 1) if q == 4 else (y, q + 1)
    return out


def _split_quarter(text: str) -> tuple[int, int]:
    year, _, q = text.lower().partition("q")
    if not (year.isdigit() and q in {"1", "2", "3", "4"}):
        raise ValueError(f"Bad quarter {text!r}, expected e.g. '2026q3'")
    return int(year), int(q)


# --------------------------------------------------------------------------- download


def download_quarter(
    quarter: str, dest_dir: Path, user_agent: str, pause_s: float = 1.0, retries: int = 3
) -> Path:
    """Download one quarter's zip into dest_dir (skipped if already there)."""
    dest_dir.mkdir(parents=True, exist_ok=True)
    target = dest_dir / f"{quarter}_form345.zip"
    if target.exists() and target.stat().st_size > 0:
        log.info("%s already downloaded", target.name)
        return target

    # The SEC blocks automated requests that do not declare who they are.
    # https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data
    headers = {"User-Agent": user_agent, "Accept-Encoding": "identity", "Accept": "*/*"}
    for base in _BASE_URLS:
        url = f"{base}/{quarter}_form345.zip"
        data = _fetch(url, headers, retries)
        if data is None:  # 404 on this path: try the other one
            continue
        tmp = target.with_suffix(".part")
        tmp.write_bytes(data)
        tmp.replace(target)
        log.info("Downloaded %s (%.1f MB)", target.name, len(data) / 1e6)
        time.sleep(pause_s)  # be polite: the SEC allows at most 10 requests per second
        return target
    raise FileNotFoundError(f"Quarter {quarter} is not published on SEC servers")


class SecBlockedError(RuntimeError):
    """The SEC refused the request (rate limit or missing identification)."""


def _fetch(url: str, headers: dict[str, str], retries: int) -> bytes | None:
    for attempt in range(1, retries + 1):
        request = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=180) as resp:
                data = resp.read()
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                return None
            if exc.code in {403, 429} and attempt < retries:
                wait = 30 * attempt
                log.warning("SEC refused %s (HTTP %s); waiting %ss", url, exc.code, wait)
                time.sleep(wait)
                continue
            raise SecBlockedError(
                f"SEC refused {url} (HTTP {exc.code}). Check PE_SEC_USER_AGENT contains a name "
                "and email, and if you use a VPN, turn it off: the SEC often blocks VPN addresses."
            ) from exc
        if not data.startswith(b"PK"):  # an HTML error page instead of a zip
            raise SecBlockedError(f"SEC returned a web page instead of a zip for {url}")
        return data
    return None


# --------------------------------------------------------------------------- parse


@dataclass
class ParsedOwner:
    cik: str
    name: str
    is_director: bool
    is_officer: bool
    is_ten_percent_owner: bool
    is_other: bool
    title: str | None


@dataclass
class ParsedTransaction:
    trade_date: date
    code: str
    direction: Direction
    shares: Decimal | None
    price: Decimal | None
    shares_owned_after: Decimal | None


@dataclass
class ParsedFiling:
    accession_number: str
    form_type: str
    filed_at: date
    issuer_cik: str
    issuer_name: str
    ticker: str | None
    is_planned_trade: bool | None
    owners: list[ParsedOwner] = field(default_factory=list)
    transactions: list[ParsedTransaction] = field(default_factory=list)


def parse_dataset(zip_path: Path) -> Iterator[ParsedFiling]:
    """Yield every transaction-bearing filing in one quarterly zip."""
    with zipfile.ZipFile(zip_path) as zf:
        owners_by_acc: dict[str, list[ParsedOwner]] = defaultdict(list)
        for row in _read_table(zf, "REPORTINGOWNER.tsv"):
            owners_by_acc[row["ACCESSION_NUMBER"]].append(_parse_owner(row))

        tx_by_acc: dict[str, list[ParsedTransaction]] = defaultdict(list)
        for row in _read_table(zf, "NONDERIV_TRANS.tsv"):
            tx = _parse_transaction(row)
            if tx is not None:
                tx_by_acc[row["ACCESSION_NUMBER"]].append(tx)

        for row in _read_table(zf, "SUBMISSION.tsv"):
            acc = row["ACCESSION_NUMBER"]
            if row["DOCUMENT_TYPE"] not in TRANSACTION_FORMS or acc not in tx_by_acc:
                continue
            filed_at = _parse_date(row["FILING_DATE"])
            if filed_at is None:
                log.warning("Skipping %s: unreadable filing date", acc)
                continue
            yield ParsedFiling(
                accession_number=acc,
                form_type=row["DOCUMENT_TYPE"],
                filed_at=filed_at,
                issuer_cik=row["ISSUERCIK"].lstrip("0") or "0",
                issuer_name=row["ISSUERNAME"].strip(),
                ticker=_clean_ticker(row["ISSUERTRADINGSYMBOL"]),
                is_planned_trade=_parse_bool(row.get("AFF10B5ONE", "")),
                owners=owners_by_acc.get(acc, []),
                transactions=tx_by_acc[acc],
            )


def _read_table(zf: zipfile.ZipFile, name: str) -> Iterator[dict[str, str]]:
    with zf.open(name) as raw:
        text = io.TextIOWrapper(raw, encoding="utf-8", errors="replace", newline="")
        yield from csv.DictReader(text, delimiter="\t", quoting=csv.QUOTE_NONE)


def _parse_owner(row: dict[str, str]) -> ParsedOwner:
    roles = {r.strip() for r in row["RPTOWNER_RELATIONSHIP"].split(",")}
    return ParsedOwner(
        cik=row["RPTOWNERCIK"].lstrip("0") or "0",
        name=row["RPTOWNERNAME"].strip(),
        is_director="Director" in roles,
        is_officer="Officer" in roles,
        is_ten_percent_owner="TenPercentOwner" in roles,
        is_other="Other" in roles,
        title=row["RPTOWNER_TITLE"].strip() or None,
    )


def _parse_transaction(row: dict[str, str]) -> ParsedTransaction | None:
    trade_date = _parse_date(row["TRANS_DATE"])
    code = row["TRANS_CODE"].strip().upper()
    if trade_date is None or not code:
        return None
    return ParsedTransaction(
        trade_date=trade_date,
        code=code,
        direction=_DIRECTION_BY_CODE.get(code, Direction.OTHER),
        shares=_parse_decimal(row["TRANS_SHARES"]),
        price=_parse_decimal(row["TRANS_PRICEPERSHARE"]),
        shares_owned_after=_parse_decimal(row["SHRS_OWND_FOLWNG_TRANS"]),
    )


def _parse_date(text: str) -> date | None:
    try:
        return datetime.strptime(text.strip(), "%d-%b-%Y").date()  # e.g. 31-JUL-2026
    except ValueError:
        return None


def _parse_decimal(text: str) -> Decimal | None:
    text = text.strip()
    if not text:
        return None
    try:
        return Decimal(text)
    except InvalidOperation:
        return None


def _parse_bool(text: str) -> bool | None:
    value = text.strip().lower()
    if value in {"1", "true"}:
        return True
    if value in {"0", "false"}:
        return False
    return None


def _clean_ticker(text: str) -> str | None:
    ticker = text.strip().upper()
    return None if ticker in {"", "NONE", "N/A", "NA"} else ticker[:16]


# --------------------------------------------------------------------------- load


@dataclass
class LoadStats:
    filings_added: int = 0
    filings_skipped: int = 0
    transactions_added: int = 0


def load_filings(session: Session, filings: Iterable[ParsedFiling]) -> LoadStats:
    """Insert parsed filings. Safe to re-run: filings already in the database are skipped."""
    stats = LoadStats()
    existing = set(
        session.scalars(select(Filing.accession_number).where(Filing.market == Market.US))
    )
    companies = {
        c.external_id: c
        for c in session.scalars(select(Company).where(Company.market == Market.US))
    }
    insiders = {
        i.external_id: i
        for i in session.scalars(select(Insider).where(Insider.market == Market.US))
    }

    for pf in filings:
        if pf.accession_number in existing:
            stats.filings_skipped += 1
            continue
        existing.add(pf.accession_number)

        company = companies.get(pf.issuer_cik)
        if company is None:
            company = Company(
                market=Market.US, external_id=pf.issuer_cik, name=pf.issuer_name, ticker=pf.ticker
            )
            companies[pf.issuer_cik] = company
            session.add(company)
        elif pf.ticker and company.ticker != pf.ticker:
            company.ticker = pf.ticker  # keep the most recent symbol

        filing = Filing(
            market=Market.US,
            accession_number=pf.accession_number,
            form_type=pf.form_type,
            filed_at=pf.filed_at,
            company=company,
            is_planned_trade=pf.is_planned_trade,
            source_url=_filing_index_url(pf.issuer_cik, pf.accession_number),
        )
        seen_owner_ciks: set[str] = set()
        for po in pf.owners:
            if po.cik in seen_owner_ciks:
                continue
            seen_owner_ciks.add(po.cik)
            insider = insiders.get(po.cik)
            if insider is None:
                insider = Insider(market=Market.US, external_id=po.cik, name=po.name)
                insiders[po.cik] = insider
                session.add(insider)
            filing.owners.append(
                FilingOwner(
                    insider=insider,
                    is_director=po.is_director,
                    is_officer=po.is_officer,
                    is_ten_percent_owner=po.is_ten_percent_owner,
                    is_other=po.is_other,
                    officer_title=po.title,
                )
            )
        for pt in pf.transactions:
            filing.transactions.append(
                Transaction(
                    trade_date=pt.trade_date,
                    raw_code=pt.code,
                    direction=pt.direction,
                    shares=pt.shares,
                    price=pt.price,
                    shares_owned_after=pt.shares_owned_after,
                    currency="USD",
                )
            )
            stats.transactions_added += 1
        session.add(filing)
        stats.filings_added += 1

    return stats


def _filing_index_url(issuer_cik: str, accession: str) -> str:
    return f"https://www.sec.gov/Archives/edgar/data/{issuer_cik}/{accession.replace('-', '')}/"
