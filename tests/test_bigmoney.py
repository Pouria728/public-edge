import json
from datetime import date

from public_edge.alerts import bigmoney as bm


def filing(period, rows):
    table = "".join(
        f"<ns1:infoTable><ns1:nameOfIssuer>{n}</ns1:nameOfIssuer><ns1:cusip>{c}</ns1:cusip>"
        f"<ns1:value>{v}</ns1:value><ns1:shrsOrPrnAmt><ns1:sshPrnamt>{s}</ns1:sshPrnamt>"
        f"<ns1:sshPrnamtType>{t}</ns1:sshPrnamtType></ns1:shrsOrPrnAmt>"
        f"{'<ns1:putCall>Put</ns1:putCall>' if put else ''}</ns1:infoTable>"
        for n, c, v, s, t, put in rows
    )
    return (
        f"<XML><edgarSubmission><periodOfReport>{period}</periodOfReport></edgarSubmission></XML>"
        f'<XML><ns1:informationTable xmlns:ns1="x">{table}</ns1:informationTable></XML>'
    )


OLD = filing(
    "06-30-2026",
    [
        ("APPLE INC", "A", 1000, 10, "SH", False),
        ("CHIPMAKER INC", "S", 1000, 1, "SH", False),
        ("OLD BANK CORP", "B", 500, 50, "SH", False),
    ],
)
NEW = filing(
    "09-30-2026",
    [
        ("APPLE INC", "A", 600, 5, "SH", False),
        ("APPLE INC", "A", 120, 1, "SH", False),
        ("CHIPMAKER INC", "S", 1100, 10, "SH", False),
        ("NEW CO", "N", 300, 30, "SH", False),
        ("NEW CO", "N", 999, 9, "SH", True),
        ("BOND CO", "D", 999, 9, "PRN", False),
    ],
)


def test_quarters_and_deadlines():
    assert bm.quarter_end(date(2026, 12, 23)) == date(2026, 9, 30)
    assert bm.quarter_end(date(2026, 2, 1)) == date(2025, 12, 31)
    assert bm.due(date(2026, 11, 14)) == date(2026, 6, 30)
    assert bm.due(date(2026, 11, 15)) == date(2026, 9, 30)


def test_holdings_are_added_up_without_options_and_bonds():
    period, held = bm.parse_13f(NEW)
    assert period == "2026-09-30"
    assert held["A"] == {"name": "APPLE INC", "value": 720.0, "shares": 6.0}
    assert held["N"]["value"] == 300.0
    assert "D" not in held


def test_values_written_in_thousands_become_dollars():
    rows = [("APPLE INC", "A", 2500, 10_000, "SH", False), ("BANK", "B", 90, 2_000, "SH", False)]
    held = bm.parse_13f(filing("09-30-2026", rows))[1]
    assert held["A"]["value"] == 2_500_000 and held["B"]["value"] == 90_000


def test_moves_ignore_stock_splits():
    out = {m["kind"]: m for m in bm.moves(bm.parse_13f(NEW)[1], bm.parse_13f(OLD)[1])}
    assert out["less"]["value"] == -480 and out["less"]["change"] == -0.4
    assert out["new"]["value"] == 300
    assert out["sold out"]["value"] == -500
    assert "more" not in out  # the 10-for-1 split is not a purchase


class FakeEdgar:
    def __init__(self):
        self.asked = []

    def get(self, path):
        self.asked.append(path)
        if "QTR4" in path:
            return (
                "head\n1|BERKSHIRE HATHAWAY INC|13F-HR|2026-11-16|edgar/data/1/new.txt\n"
                "1|BERKSHIRE HATHAWAY INC|4|2026-11-17|edgar/data/1/x.txt\n"
                "2|SOMEONE ELSE|13F-HR|2026-11-16|edgar/data/2/y.txt"
            )
        if "QTR3" in path:
            return "1|BERKSHIRE HATHAWAY INC|13F-HR|2026-08-14|edgar/data/1/old.txt"
        return NEW if "new" in path else OLD


def test_a_known_quarter_is_not_downloaded_again(tmp_path, monkeypatch):
    monkeypatch.setattr(bm, "fetch_yields", lambda _: [["2026-12-22", 4.4, 4.8, 5.0, 5.4]])
    monkeypatch.setattr(bm, "INVESTORS", {"berkshire hathaway inc": ("Berkshire Hathaway", "")})
    path, edgar = tmp_path / "b.json", FakeEdgar()
    data = bm.update(path, edgar, date(2026, 12, 23))
    fund = data["investors"][0]
    assert (fund["period"], fund["positions"], fund["total"]) == ("2026-09-30", 3, 2120)
    assert [h[1] for h in fund["held"]] == [1100, 720, 300]
    assert ["less", -0.4] in [h[2:] for h in fund["held"]]  # what changed, next to the holding
    asked = len(edgar.asked)
    assert bm.update(path, edgar, date(2026, 12, 24)) == data
    assert len(edgar.asked) == asked


def test_a_refusal_keeps_the_last_copy(tmp_path, monkeypatch):
    def fail(*_):
        raise OSError("down")

    class Refused:
        def get(self, _):
            raise RuntimeError("SEC refused")

    monkeypatch.setattr(bm, "fetch_yields", fail)
    out = bm.update(tmp_path / "b.json", Refused(), date(2026, 12, 23))
    assert out == {"yields": [], "investors": []}


def test_yields_skip_incomplete_days():
    text = (
        'Date,"3 Mo","2 Yr","10 Yr","30 Yr"\n12/22/2026,4.45,4.85,5.02,5.41\n12/21/2026,4.4,,5,5\n'
    )
    assert bm.parse_yields(text) == [["2026-12-22", 4.45, 4.85, 5.02, 5.41]]


def test_shortened_fund_names_become_the_company_name():
    from public_edge.alerts.wording import full_names

    known = ["Occidental Petroleum", "Bank Of America", "Walt Disney", "Sirius XM", "Horton D R"]
    known += ["American Express", "American Electric Power", "Union Pacific", "Union Pacer"]
    short = ["Occidental Pete", "Bank Of Amer", "Disney Walt", "Siriusxm", "D R Horton"]
    assert list(full_names(short, known).values()) == known[:5]
    # Two companies fit, or none does: leave the name as the fund wrote it.
    assert full_names(["Union Pac", "American Intl"], known) == {}


def test_holdings_use_the_names_of_the_company_pages():
    row = {"name": "Occidental Pete", "value": 5}
    held = [["Occidental Pete", 5, "more", 0.5], ["Odd Trust", 1], ["Occidental Petroleum", 2]]
    fund = {"held": held, "moves": [row], "positions": 3, "total": 8}
    out = bm.with_full_names([fund], ["Occidental Petroleum"])[0]
    # Two lines of one company, such as two share classes, count as one holding.
    assert out["held"] == [["Occidental Petroleum", 7, "more", 0.5], ["Odd Trust", 1]]
    assert out["positions"] == 2 and out["top"][0]["share"] == 0.875
    assert out["top"][0]["name"] == out["moves"][0]["name"] == "Occidental Petroleum"


def test_share_classes_are_one_company_but_funds_of_one_provider_are_not():
    def line(name, title, cusip, value, shares):
        return (
            f"<infoTable><nameOfIssuer>{name}</nameOfIssuer><titleOfClass>{title}</titleOfClass>"
            f"<cusip>{cusip}</cusip><value>{value}</value><shrsOrPrnAmt><sshPrnamt>{shares}"
            "</sshPrnamt><sshPrnamtType>SH</sshPrnamtType></shrsOrPrnAmt></infoTable>"
        )

    def report(*lines):
        head = "<periodOfReport>09-30-2026</periodOfReport><informationTable>"
        return bm.parse_13f(head + "".join(lines) + "</informationTable>")

    a, c = line("ALPHABET INC", "CL A", "1", 300, 3), line("ALPHABET INC", "CL C", "2", 100, 1)
    gold = line("ISHARES TR", "GOLD ETF", "3", 50, 1)
    bonds = line("ISHARES TR", "BOND ETF", "4", 40, 1)
    now = report(a, c, gold, bonds)
    before = report(line("ALPHABET INC", "CL A", "1", 100, 1), c, gold, bonds)[1]
    out = bm.summarise("berkshire hathaway inc", "2026-11-16", "x.txt", now, before)
    assert out["positions"] == 3 and out["held"][0] == ["Alphabet", 400, "more", 1.0]
    assert [m["name"] for m in out["moves"]] == ["Alphabet"]


def test_portfolios_stored_without_changes_are_read_again(tmp_path, monkeypatch):
    monkeypatch.setattr(bm, "fetch_yields", lambda _: [["2026-12-22", 4.4, 4.8, 5.0, 5.4]])
    monkeypatch.setattr(bm, "INVESTORS", {"berkshire hathaway inc": ("Berkshire Hathaway", "")})
    path = tmp_path / "bigmoney.json"
    full = bm.update(path, FakeEdgar(), date(2026, 12, 23))
    old = json.loads(path.read_text("utf-8"))
    for f in old["investors"]:
        del f["compared"], f["gone"]
        f["held"] = [row[:2] for row in f["held"]]
    path.write_text(json.dumps(old), "utf-8")
    again = bm.update(path, FakeEdgar(), date(2026, 12, 24))
    assert again["investors"] == full["investors"]
    # Sold out, so it is not among the holdings, and still not lost.
    assert again["investors"][0]["gone"] == [["Old Bank", -500, None]]
    assert any(len(row) == 4 for row in again["investors"][0]["held"])
