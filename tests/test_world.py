import json

import pytest

from public_edge.trade import world
from public_edge.trade.comtrade import ComtradeError


def row(partner, value, **extra):
    return {"partnerCode": partner, "primaryValue": value, "partner2Code": 0, "motCode": 0} | extra


def test_only_totals_are_counted():
    rows = [
        row(0, 100.0),
        row(156, 60.0),
        row(156, 20.0, motCode=2100),
        row(490, 5.0),
        row(999, 7.0),
    ]
    assert world.partner_values(rows) == {"WLD": 100.0, "CHN": 60.0, "TWN": 5.0}


def test_summary_ranks_partners_and_keeps_gaps_visible():
    now = {"X": {"WLD": 100, "CHN": 10, "DEU": 40}, "M": {"WLD": 90, "CHN": 50}}
    before = {"X": {"WLD": 80, "DEU": 20}, "M": {"WLD": 90}}
    out = world.summarise(now, before, 2025)
    assert out["exports"] == [100, 80]
    assert [p["iso3"] for p in out["partners"]] == ["CHN", "DEU"]
    assert out["partners"][0] == {"iso3": "CHN", "x": [10, None], "m": [50, None]}


def test_country_numbers_match_the_map(tmp_path, monkeypatch):
    monkeypatch.setattr(world, "fetch_indicators", dict)
    monkeypatch.setattr(world, "fetch_trade", lambda *_: None)
    out = world.update(tmp_path / "w.json", 2025)["countries"]
    want = {"USA": "840", "FRA": "250", "NOR": "578", "CHE": "756", "IND": "356", "TWN": "158"}
    assert {k: out[k]["num"] for k in want} == want


def test_a_failed_country_keeps_its_last_record(tmp_path, monkeypatch):
    path = tmp_path / "w.json"
    path.write_text(json.dumps({"trade": {"USA": {"year": 2024}}}))

    def fail(*_):
        raise ComtradeError("busy")

    monkeypatch.setattr(world, "fetch_indicators", dict)
    monkeypatch.setattr(world, "fetch_trade", fail)
    assert world.update(path, 2025)["trade"] == {"USA": {"year": 2024}}


def test_unanswered_indicators_stop_the_update(monkeypatch):
    def fail(*_, **__):
        raise OSError("down")

    monkeypatch.setattr(world, "urlopen", fail)
    monkeypatch.setattr(world.time, "sleep", lambda _: None)
    with pytest.raises(OSError):
        world.fetch_indicators()


def test_unspecified_exports_are_not_shown_as_taiwan():
    now = {"X": {"WLD": 300e9, "TWN": 155e9, "CHN": 8e9}, "M": {"WLD": 1e9}}
    before = {"X": {"WLD": 300e9, "TWN": 0.6e9, "CHN": 7e9}, "M": {"WLD": 1e9}}
    assert [p["iso3"] for p in world.summarise(now, before, 2025)["partners"]] == ["CHN"]
