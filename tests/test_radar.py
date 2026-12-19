"""Tests for the market-wide insider radar."""

import math

import pandas as pd
import pytest

from public_edge.signals.radar import (
    MIN_HISTORY,
    alerts_with_outcomes,
    base_rates,
    radar_from_counts,
    status_for,
)


def _months(n, start="2015-01"):
    return [str(p) for p in pd.period_range(start, periods=n, freq="M")]


def _counts(shares):
    """Build counts with the given buyer shares (out of 1000 insiders a month)."""
    return pd.DataFrame(
        {
            "month": _months(len(shares)),
            "buyers": [round(s * 1000) for s in shares],
            "sellers": [1000 - round(s * 1000) for s in shares],
        }
    )


def test_status_thresholds():
    assert status_for(0.5) == "normal"
    assert status_for(-2.1) == "unusual"
    assert status_for(3.5) == "extreme"
    assert status_for(math.nan) == "n/a"


def test_spike_after_calm_history_is_extreme():
    calm = [0.30 + 0.01 * ((i % 3) - 1) for i in range(MIN_HISTORY + 5)]
    radar = radar_from_counts(_counts([*calm, 0.60]))
    last = radar.iloc[-1]
    assert last["status"] == "extreme" and last["direction"] == "buying"
    assert radar.iloc[:MIN_HISTORY]["status"].eq("n/a").all()  # not enough history yet
    assert radar.iloc[MIN_HISTORY : MIN_HISTORY + 5]["status"].eq("normal").all()


def test_current_month_not_in_its_own_baseline():
    calm = [0.30] * (MIN_HISTORY - 1) + [0.31]
    radar = radar_from_counts(_counts([*calm, 0.90]))
    assert radar.iloc[-1]["baseline"] == pytest.approx(sum(calm) / len(calm))


def test_alert_outcomes_and_base_rates():
    radar = pd.DataFrame(
        {
            "month": ["2020-01", "2020-02"],
            "status": ["normal", "extreme"],
            "direction": ["buying", "buying"],
            "z": [0.1, 3.4],
            "buyer_share": [0.3, 0.6],
        }
    )
    months = _months(20, "2020-01")
    closes = pd.Series([100.0 + i for i in range(20)], index=months)
    [alert] = alerts_with_outcomes(radar, closes)
    assert alert.month == "2020-02"
    assert alert.spx_6m == pytest.approx(107 / 101 - 1)
    assert alert.spx_12m == pytest.approx(113 / 101 - 1)
    rates = base_rates(closes)
    assert rates["share_up_12m"] == 1.0
