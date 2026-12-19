"""Tests for data-quality checks and cluster-buy detection, on small hand-made data."""

from datetime import date, timedelta
from decimal import Decimal

import pandas as pd
import pytest
from sqlalchemy import select

from public_edge.db.models import (
    Base,
    Company,
    Direction,
    Filing,
    FilingOwner,
    Insider,
    Market,
    Signal,
    Transaction,
    TransactionFlag,
)
from public_edge.db.session import init_db, make_engine, session_scope
from public_edge.signals.clusters import build_cluster_signals, find_clusters
from public_edge.signals.quality import (
    PRICE_OUTLIER,
    SYNCHRONIZED_PURCHASE,
    VALUE_IMPOSSIBLE,
    find_impossible_values,
    find_price_outliers,
    find_synchronized_purchases,
    run_quality_checks,
)

D0 = date(2025, 3, 3)


# ----------------------------------------------------------------- pure functions


def test_price_outlier_found():
    tx = pd.DataFrame(
        {
            "transaction_id": range(6),
            "company_id": 1,
            "trade_date": [D0] * 6,
            "price": [10.0, 10.5, 9.8, 10.2, 10.1, 935_000.0],
        }
    )
    flagged = find_price_outliers(tx)
    assert list(flagged["transaction_id"]) == [5]
    assert set(flagged["flag"]) == {PRICE_OUTLIER}


def test_no_outlier_check_with_too_few_rows():
    tx = pd.DataFrame(
        {"transaction_id": [1, 2], "company_id": 1, "trade_date": [D0] * 2, "price": [1.0, 99.0]}
    )
    assert find_price_outliers(tx).empty


def test_impossible_value_found_even_without_median():
    tx = pd.DataFrame({"transaction_id": [1, 2], "shares": [275_000, 100], "price": [935_000, 10]})
    flagged = find_impossible_values(tx)
    assert list(flagged["transaction_id"]) == [1]
    assert set(flagged["flag"]) == {VALUE_IMPOSSIBLE}


def test_synchronized_purchase():
    buys = pd.DataFrame(
        {
            "transaction_id": range(6),
            "company_id": 1,
            "insider_id": range(6),
            "trade_date": [D0] * 6,
            "price": [76.2] * 5 + [80.0],
        }
    )
    flagged = find_synchronized_purchases(buys)
    assert sorted(flagged["transaction_id"]) == [0, 1, 2, 3, 4]
    assert set(flagged["flag"]) == {SYNCHRONIZED_PURCHASE}


def _buy(company, insider, day, value=50_000.0, filed_lag=2, title=""):
    return {
        "company_id": company,
        "insider_id": insider,
        "trade_date": D0 + timedelta(days=day),
        "filed_at": D0 + timedelta(days=day + filed_lag),
        "value": value,
        "title": title,
    }


def test_three_insiders_within_window_is_a_cluster():
    buys = pd.DataFrame([_buy(1, 10, 0, title="CEO"), _buy(1, 11, 5), _buy(1, 12, 20)])
    [event] = find_clusters(buys)
    assert event.n_insiders == 3
    assert event.includes_ceo_or_cfo
    assert event.signal_date == D0 + timedelta(days=22)  # third insider's filing date


def test_two_insiders_or_too_far_apart_is_not_a_cluster():
    two = pd.DataFrame([_buy(1, 10, 0), _buy(1, 11, 1), _buy(1, 10, 2)])
    apart = pd.DataFrame([_buy(2, 10, 0), _buy(2, 11, 10), _buy(2, 12, 45)])
    assert find_clusters(two) == []
    assert find_clusters(apart) == []


def test_small_purchases_do_not_count():
    buys = pd.DataFrame([_buy(1, 10, 0), _buy(1, 11, 1), _buy(1, 12, 2, value=4_000)])
    assert find_clusters(buys) == []


def test_signal_date_uses_filing_order_not_trade_order():
    # The third insider traded first but filed last: the cluster is public only then.
    buys = pd.DataFrame([_buy(1, 10, 0, filed_lag=25), _buy(1, 11, 3), _buy(1, 12, 6)])
    [event] = find_clusters(buys)
    assert event.signal_date == D0 + timedelta(days=25)


# ----------------------------------------------------------------- end to end on a database


@pytest.fixture
def engine():
    eng = make_engine("sqlite+pysqlite:///:memory:")
    init_db(eng)
    yield eng
    Base.metadata.drop_all(eng)


def _filing(session, company, insider, day, price, shares, n, planned=False, director=True):
    f = Filing(
        market=Market.US,
        accession_number=f"acc-{n}",
        form_type="4",
        filed_at=D0 + timedelta(days=day + 2),
        company=company,
        is_planned_trade=planned,
    )
    f.owners.append(FilingOwner(insider=insider, is_director=director))
    f.transactions.append(
        Transaction(
            trade_date=D0 + timedelta(days=day),
            raw_code="P",
            direction=Direction.BUY,
            shares=Decimal(shares),
            price=Decimal(str(price)),
        )
    )
    session.add(f)


def test_end_to_end_flags_and_signals(engine):
    with session_scope(engine) as s:
        good = Company(market=Market.US, external_id="1", ticker="GOOD", name="Good Co")
        plan = Company(market=Market.US, external_id="2", ticker="PLAN", name="Plan Co")
        fund = Company(market=Market.US, external_id="3", ticker=None, name="Private Fund LP")
        people = [Insider(market=Market.US, external_id=str(i), name=f"P{i}") for i in range(8)]
        # GOOD: three directors buy ~$50k each within 10 days -> one signal
        for n, (who, day) in enumerate([(0, 0), (1, 4), (2, 9)]):
            _filing(s, good, people[who], day, 25.0, 2000, n)
        # PLAN: six insiders, same day, same price -> flagged, no signal
        for k in range(6):
            _filing(s, plan, people[k], 0, 76.2, 1000, 100 + k)
        # Unlisted fund: three directors buy, but it cannot be traded -> no signal
        for n, who in enumerate([3, 4, 5]):
            _filing(s, fund, people[who], n, 10.0, 10000, 300 + n)
        # A planned (10b5-1) purchase never counts
        _filing(s, good, people[7], 5, 25.0, 2000, 200, planned=True)

    counts = run_quality_checks(engine)
    assert counts == {SYNCHRONIZED_PURCHASE: 6}
    assert build_cluster_signals(engine) == 1

    with session_scope(engine) as s:
        [sig] = s.scalars(select(Signal)).all()
        assert sig.company.ticker == "GOOD"
        assert sig.n_insiders == 3
        assert len(s.scalars(select(TransactionFlag)).all()) == 6

    # Re-running gives the same result (no duplicates).
    run_quality_checks(engine)
    assert build_cluster_signals(engine) == 1
