"""Tests for the filter study (features, buckets, discovery/holdout split)."""

import math
from datetime import date, timedelta

import numpy as np
import pandas as pd

from public_edge.backtest.filters import bucketize, filter_table, signal_features


def _series(values, start=date(2020, 1, 1)):
    days = [start + timedelta(days=i) for i in range(len(values))]
    return pd.Series(values, index=days)


def test_features_use_only_past_data():
    close = _series([10.0] * 100 + [5.0] * 100)  # halves on day 100
    volume = _series([1000.0] * 200)
    bench = _series([100.0] * 200)
    signal_day = date(2020, 1, 1) + timedelta(days=99)  # just before the drop
    f = signal_features(signal_day, close, volume, bench)
    assert f["prior_excess"] == 0.0  # the later drop is not visible yet
    assert f["dollar_volume"] == 10_000.0


def test_features_missing_prices():
    f = signal_features(date(2020, 1, 1), None, None, _series([1.0]))
    assert math.isnan(f["dollar_volume"]) and math.isnan(f["prior_excess"])


def _frame(n, year, excess, dollar_volume):
    return pd.DataFrame(
        {
            "signal_year": year,
            "excess": excess,
            "dollar_volume": dollar_volume,
            "prior_excess": -0.3,
            "total_value": 100_000.0,
            "days_to_public": 2,
            "includes_ceo_or_cfo": True,
        },
        index=range(n),
    )


def test_survives_only_if_positive_in_both_periods():
    rng = np.random.default_rng(0)
    df = pd.concat(
        [
            _frame(50, 2010, rng.normal(0.05, 0.01, 50), 5e5),  # micro, good in discovery
            _frame(50, 2022, rng.normal(0.04, 0.01, 50), 5e5),  # micro, good in holdout
            _frame(50, 2010, rng.normal(0.05, 0.01, 50), 5e8),  # large, good in discovery
            _frame(50, 2022, rng.normal(-0.05, 0.01, 50), 5e8),  # large, bad in holdout
        ],
        ignore_index=True,
    )
    t = filter_table(bucketize(df), "size").set_index("group")
    assert t.loc["micro (<$1M/day)", "survives"]
    assert not t.loc["large (>$100M/day)", "survives"]
    assert t.loc["micro (<$1M/day)", "disc_n"] == 50
