"""Schema tests.

They run on in-memory SQLite, so they need no Docker. CI also runs them on Postgres.
"""

import os
from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy import inspect, select
from sqlalchemy.exc import IntegrityError

from public_edge.db.models import (
    Company,
    Direction,
    Filing,
    FilingOwner,
    Insider,
    Market,
    Transaction,
)
from public_edge.db.session import init_db, make_engine, session_scope

TEST_DB_URL = os.environ.get("PE_TEST_DATABASE_URL", "sqlite+pysqlite:///:memory:")


@pytest.fixture
def engine():
    eng = make_engine(TEST_DB_URL)
    init_db(eng)
    yield eng
    from public_edge.db.models import Base

    Base.metadata.drop_all(eng)


def _sample_filing(market: Market = Market.US, accession: str = "0001-26-000001") -> Filing:
    company = Company(market=market, external_id="320193", ticker="AAPL", name="Apple Inc.")
    insider = Insider(market=market, external_id="1214156", name="Jane Doe")
    filing = Filing(
        market=market,
        accession_number=accession,
        form_type="4",
        filed_at=date(2026, 12, 1),
        company=company,
        is_planned_trade=False,
    )
    filing.owners.append(FilingOwner(insider=insider, is_officer=True, officer_title="CFO"))
    filing.transactions.append(
        Transaction(
            trade_date=date(2026, 11, 28),
            raw_code="P",
            direction=Direction.BUY,
            shares=Decimal("1000"),
            price=Decimal("150.25"),
        )
    )
    return filing


def test_all_tables_created(engine):
    tables = set(inspect(engine).get_table_names())
    assert {
        "companies",
        "insiders",
        "filings",
        "filing_owners",
        "transactions",
        "daily_prices",
    } <= tables


def test_filing_round_trip_and_value(engine):
    with session_scope(engine) as s:
        s.add(_sample_filing())

    with session_scope(engine) as s:
        tx = s.scalars(select(Transaction)).one()
        assert tx.direction is Direction.BUY
        assert tx.value == Decimal("150250.00")
        assert tx.filing.company.ticker == "AAPL"
        assert tx.filing.owners[0].officer_title == "CFO"


def test_same_accession_number_rejected_within_a_market(engine):
    with session_scope(engine) as s:
        s.add(_sample_filing())
    with pytest.raises(IntegrityError), session_scope(engine) as s:
        first = s.scalars(select(Filing)).one()
        s.add(
            Filing(
                market=Market.US,
                accession_number=first.accession_number,
                form_type="4",
                filed_at=date(2026, 12, 2),
                company_id=first.company_id,
            )
        )


def test_markets_are_independent(engine):
    """A Spanish filing may reuse the same number as a US one: uniqueness is per market."""
    with session_scope(engine) as s:
        s.add(_sample_filing(Market.US, "2026152834"))
        s.add(_sample_filing(Market.ES, "2026152834"))
    with session_scope(engine) as s:
        assert len(s.scalars(select(Filing)).all()) == 2
