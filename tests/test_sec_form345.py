"""Tests for the SEC ingest, on a small sample cut from the real 2026 Q3 data set."""

from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest
from sqlalchemy import func, select

from public_edge.db.models import Base, Direction, Filing, FilingOwner, Transaction
from public_edge.db.session import init_db, make_engine, session_scope
from public_edge.ingest.sec_form345 import load_filings, parse_dataset, quarter_range

SAMPLE = Path(__file__).parent / "fixtures" / "sample_form345.zip"


@pytest.fixture
def engine():
    eng = make_engine("sqlite+pysqlite:///:memory:")
    init_db(eng)
    yield eng
    Base.metadata.drop_all(eng)


@pytest.fixture
def parsed():
    return {f.accession_number: f for f in parse_dataset(SAMPLE)}


def test_quarter_range_crosses_years():
    assert quarter_range("2025q3", "2026q2") == ["2025q3", "2025q4", "2026q1", "2026q2"]
    with pytest.raises(ValueError):
        quarter_range("2025q5", "2026q1")


def test_form3_without_transactions_is_skipped(parsed):
    assert "0000947871-26-000739" not in parsed  # TPG Form 3
    assert len(parsed) == 10


def test_open_market_purchase(parsed):
    f = parsed["0001193125-26-328240"]  # BMI, single purchase
    assert f.ticker == "BMI"
    assert f.form_type == "4"
    assert f.is_planned_trade is False
    assert [t.direction for t in f.transactions] == [Direction.BUY]
    assert isinstance(f.filed_at, date)


def test_planned_sale_flag(parsed):
    assert parsed["0001786299-26-000009"].is_planned_trade is True  # DBX, coded "1"
    assert parsed["0002073592-26-000029"].is_planned_trade is True  # FIG, coded "true"


def test_non_signal_codes_are_other(parsed):
    codes = {t.code: t.direction for t in parsed["0001437749-26-025288"].transactions}
    assert set(codes) == {"F", "G", "M"}
    assert set(codes.values()) == {Direction.OTHER}


def test_joint_filing_has_several_owners(parsed):
    assert len(parsed["0001231919-26-000817"].owners) == 6  # ARTV


def test_load_is_idempotent(engine, parsed):
    with session_scope(engine) as s:
        first = load_filings(s, parsed.values())
    with session_scope(engine) as s:
        second = load_filings(s, parse_dataset(SAMPLE))
        n_filings = s.scalar(select(func.count()).select_from(Filing))
        n_tx = s.scalar(select(func.count()).select_from(Transaction))
        n_owners = s.scalar(select(func.count()).select_from(FilingOwner))

    assert first.filings_added == 10 and first.filings_skipped == 0
    assert second.filings_added == 0 and second.filings_skipped == 10
    assert n_filings == 10
    assert n_tx == first.transactions_added == 32
    assert n_owners >= 15


def test_loaded_values(engine, parsed):
    with session_scope(engine) as s:
        load_filings(s, parsed.values())
    with session_scope(engine) as s:
        buys = s.scalars(select(Transaction).where(Transaction.direction == Direction.BUY)).all()
        assert buys, "sample contains purchases"
        assert all(isinstance(t.shares, Decimal) for t in buys if t.shares is not None)
        bmi = s.scalars(
            select(Filing).where(Filing.accession_number == "0001193125-26-328240")
        ).one()
        assert bmi.company.ticker == "BMI"
        assert bmi.source_url.startswith("https://www.sec.gov/Archives/edgar/data/")


def test_download_skips_existing_file(tmp_path):
    from public_edge.ingest.sec_form345 import download_quarter

    existing = tmp_path / "2026q3_form345.zip"
    existing.write_bytes(b"PK already here")
    # No network call happens: the file is already present.
    assert download_quarter("2026q3", tmp_path, "test agent") == existing
