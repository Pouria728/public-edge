from datetime import date

from public_edge.alerts import economy


def months(last_growth, years=11):
    """Grows 2 to 4 percent a year, then a chosen change in the last month."""
    rows, value = [], {}
    for i in range(years * 12):
        y, m = 2015 + i // 12, i % 12 + 1
        before = value.get((y - 1, m), 100.0)
        growth = last_growth if i == years * 12 - 1 else 0.02 + 0.01 * (i % 3)
        value[y, m] = before * (1 + growth) if y > 2015 else 100.0
        rows.append((f"{y}-{m:02d}-01", value[y, m]))
    return rows


def test_normal_unusual_and_record():
    assert economy.judge(months(0.03))["level"] == 0
    assert economy.judge(months(0.09))["level"] == 2
    assert economy.judge(months(-0.05))["change"] == -0.05


def test_needs_five_years():
    assert economy.judge(months(0.03, years=4)) is None


def test_weekly_figures_become_months_and_gaps_are_skipped():
    rows = economy.parse("date,X\n2026-01-03,10\n2026-01-10,20\n2026-01-17,.\n2026-02-07,5\n")
    assert economy.by_month(rows) == [("2026-01", 15.0), ("2026-02", 5.0)]


def test_a_failed_series_keeps_its_last_copy(tmp_path, monkeypatch):
    path = tmp_path / "e.json"
    path.write_text('[{"id":"RSAFS","value":1}]')

    def fail(*_, **__):
        raise OSError("down")

    monkeypatch.setattr(economy.urllib.request, "urlopen", fail)
    assert economy.update(path, date(2026, 12, 23)) == [{"id": "RSAFS", "value": 1}]


def test_spanish_months_are_read_and_other_periods_left_out():
    text = """{"Data":[{"Anyo":2026,"FK_Periodo":9,"Valor":3.5},
        {"Anyo":2026,"FK_Periodo":28,"Valor":40},{"Anyo":2026,"FK_Periodo":10,"Valor":null}]}"""
    assert economy.parse_spain(text) == [("2026-09-01", 3.5)]


def test_weekly_prices_start_each_week_and_skip_impossible_values():
    rows = [("2020-04-20", -36.98), ("2020-04-21", 8.0), ("2020-04-22", 9.0), ("2020-04-27", 12.5)]
    assert economy.by_week(rows) == [["2020-04-20", 8.0], ["2020-04-27", 12.5]]
    assert economy.by_week([("2026-01-05", 160.0)], invert=True) == [["2026-01-05", 0.00625]]


def test_a_goods_price_that_cannot_be_read_stays_as_it_was(tmp_path, monkeypatch):
    path = tmp_path / "goods.json"
    monkeypatch.setattr(
        economy, "read", lambda key, since: "d,v\n2026-10-01,217.491\n2026-11-01,196.351\n"
    )
    assert economy.update_goods(path)["wheat"]["months"] == [
        ["2026-10", 217.49],
        ["2026-11", 196.35],
    ]

    def fail(key, since):
        raise OSError("no answer")

    monkeypatch.setattr(economy, "read", fail)
    assert economy.update_goods(path)["wheat"]["months"][-1] == ["2026-11", 196.35]
