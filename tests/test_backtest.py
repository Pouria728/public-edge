"""Tests for price loading and the event study, on small synthetic data."""

import zipfile
from datetime import date, timedelta

import pandas as pd
import pytest
from sqlalchemy import func, select

from public_edge.backtest.event_study import (
    HORIZONS,
    evaluate_signal,
    run_event_study,
    summarize,
)
from public_edge.backtest.report import write_report
from public_edge.db.models import Base, Company, DailyPrice, Market, Signal
from public_edge.db.session import init_db, make_engine, session_scope
from public_edge.ingest.stooq_prices import load_prices, normalize_ticker

START = date(2020, 1, 1)


def _days(n, start=START):
    """n consecutive weekdays."""
    out, d = [], start
    while len(out) < n:
        if d.weekday() < 5:
            out.append(d)
        d += timedelta(days=1)
    return out


def _series(values, start=START):
    return pd.Series(values, index=_days(len(values), start))


# ----------------------------------------------------------------- evaluate_signal

BENCH = _series([100.0 * (1.0005**i) for i in range(400)])


def test_ok_and_excess_return():
    stock = _series([10.0] * 2 + [11.0] * 398)  # +10% right after entry
    res = {r.horizon: r for r in evaluate_signal(1, START, stock, BENCH)}
    r = res["1m"]
    assert r.status == "ok"
    assert r.entry_date == _days(2)[1]  # first trading day AFTER the signal date
    assert r.stock_return == pytest.approx(0.10)
    assert r.excess == pytest.approx(0.10 - (1.0005**21 - 1), rel=1e-6)


def test_missing_prices():
    assert {r.status for r in evaluate_signal(1, START, None, BENCH)} == {"no_prices"}


def test_not_trading_at_signal_date():
    later = _series([10.0] * 300, start=START + timedelta(days=60))
    assert {r.status for r in evaluate_signal(1, START, later, BENCH)} == {"not_trading"}


def test_stock_stops_trading_early():
    short = _series([10.0] * 40)  # delisted after ~2 months
    res = {r.horizon: r.status for r in evaluate_signal(1, START, short, BENCH)}
    assert res["1m"] == "ok"
    assert res["3m"] == res["12m"] == "ended_early"


def test_window_not_finished():
    short_bench = _series([100.0] * 100)
    stock = _series([10.0] * 100)
    res = {r.horizon: r.status for r in evaluate_signal(1, START, stock, short_bench)}
    assert res["1m"] == "ok" and res["12m"] == "too_recent"


def test_summarize_counts_only_measured():
    df = pd.DataFrame(
        {
            "horizon": ["1m", "1m", "1m"],
            "status": ["ok", "ok", "no_prices"],
            "excess": [0.10, -0.02, None],
        }
    )
    s = summarize(df).iloc[0]
    assert s["n"] == 2
    assert s["mean_excess"] == pytest.approx(0.04)
    assert s["hit_rate"] == pytest.approx(0.5)


# ----------------------------------------------------------------- prices + end to end


def test_normalize_ticker():
    assert normalize_ticker("brk.b") == normalize_ticker("BRK-B") == "BRK-B"


def _write_stooq_zip(path, series_by_symbol):
    with zipfile.ZipFile(path, "w") as zf:
        for symbol, closes in series_by_symbol.items():
            lines = ["<TICKER>,<PER>,<DATE>,<TIME>,<OPEN>,<HIGH>,<LOW>,<CLOSE>,<VOL>,<OPENINT>"]
            for d, c in zip(_days(len(closes)), closes, strict=True):
                lines.append(f"{symbol.upper()}.US,D,{d:%Y%m%d},000000,{c},{c},{c},{c},1000,0")
            zf.writestr(f"data/daily/us/nyse stocks/1/{symbol}.us.txt", "\n".join(lines))


@pytest.fixture
def engine():
    eng = make_engine("sqlite+pysqlite:///:memory:")
    init_db(eng)
    yield eng
    Base.metadata.drop_all(eng)


def test_end_to_end_backtest(engine, tmp_path):
    zip_path = tmp_path / "d_us.zip"
    _write_stooq_zip(
        zip_path,
        {
            "spy": [100.0 * (1.0004**i) for i in range(400)],
            "iwm": [50.0 * (1.0002**i) for i in range(400)],
            "good": [10.0 * (1.001**i) for i in range(400)],
        },
    )
    with session_scope(engine) as s:
        good = Company(market=Market.US, external_id="1", ticker="GOOD", name="Good")
        gone = Company(market=Market.US, external_id="2", ticker="GONE", name="Gone")
        for c in (good, gone):
            s.add(
                Signal(
                    market=Market.US,
                    kind="cluster_buy",
                    company=c,
                    first_trade_date=START,
                    last_trade_date=START,
                    signal_date=START + timedelta(days=3),
                    n_insiders=3,
                    total_value=100000,
                    includes_ceo_or_cfo=True,
                )
            )

    stats = load_prices(engine, zip_path, since=date(2019, 1, 1))
    assert stats["matched"] == 3  # GOOD + SPY + IWM; GONE is not in the file
    with session_scope(engine) as s:
        assert s.scalar(select(func.count()).select_from(DailyPrice)) == 1200

    results = run_event_study(engine)
    assert len(results) == 2 * len(HORIZONS)
    by = results.set_index(["horizon", "status"])
    assert ("12m", "ok") in by.index and ("12m", "no_prices") in by.index
    good_12m = results[(results.horizon == "12m") & (results.status == "ok")].iloc[0]
    assert good_12m["excess"] > 0  # GOOD grew faster than SPY
    assert good_12m["smallcap_excess"] > good_12m["excess"]  # IWM grew slower than SPY here

    report = write_report(results, tmp_path / "report.md", "Test report")
    text = report.read_text()
    assert "Main result" in text and "no price data" in text

    # loading again replaces instead of duplicating
    load_prices(engine, zip_path, since=date(2019, 1, 1))
    with session_scope(engine) as s:
        assert s.scalar(select(func.count()).select_from(DailyPrice)) == 1200
