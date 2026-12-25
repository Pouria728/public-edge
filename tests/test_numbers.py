"""The check of the published numbers has to notice a wrong one, or it proves nothing."""

import importlib.util
from pathlib import Path

import pytest

spec = importlib.util.spec_from_file_location("check", Path(__file__).parent / "numbers/check.py")
check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(check)

FORM4 = """<XML><ownershipDocument><nonDerivativeTable>
{}
</nonDerivativeTable></ownershipDocument></XML>"""
TRADE = """<nonDerivativeTransaction><transactionCoding><transactionCode>{}</transactionCode>
</transactionCoding><transactionAmounts><transactionShares><value>{}</value></transactionShares>
<transactionPricePerShare><value>{}</value></transactionPricePerShare></transactionAmounts>
</nonDerivativeTransaction>"""
HELD = """<infoTable><nameOfIssuer>{}</nameOfIssuer><cusip>{}</cusip><value>{}</value>
<shrsOrPrnAmt><sshPrnamt>{}</sshPrnamt><sshPrnamtType>SH</sshPrnamtType></shrsOrPrnAmt>{}
</infoTable>"""


@pytest.fixture(autouse=True)
def documents(monkeypatch):
    trades = [("P", 100, 10), ("P", 300, 12), ("S", 50, 99)]
    form = FORM4.format("".join(TRADE.format(*t) for t in trades))
    rows = [
        ("ALPHABET INC", "02079K107", 9000, 30, ""),
        ("ALPHABET INC", "02079K305", 6000, 20, ""),
        ("ALPHA METALLURGICAL", "020764106", 700, 5, ""),
        ("ALPHABET INC", "02079K305", 5000, 20, "<putCall>Put</putCall>"),
    ]
    table = f"<informationTable>{''.join(HELD.format(*r) for r in rows)}</informationTable>"
    monkeypatch.setattr(check, "filing", lambda cik, acc: table if acc.startswith("13F") else form)
    check.portfolio.cache_clear()


BUY = {"cik": 1, "accession": "0001"}
FUND = {"url": "https://www.sec.gov/Archives/edgar/data/7/13F-index.htm", "name": "Alphabet"}


@pytest.mark.parametrize(
    ("kind", "key", "shown", "result"),
    [
        ("purchase value", BUY, "$5k", "matches"),  # 100 at 10 and 300 at 12, the sale left out
        ("purchase value", BUY, "$6k", "WRONG"),
        ("purchase price", BUY, "$11.5", "matches"),
        ("purchase price", BUY, "$11", "WRONG"),
        ("purchase price", BUY, "$12.5", "WRONG"),
        ("holding", FUND, "$15k", "matches"),  # both share classes, without the bet on a fall
        ("holding", FUND, "$9k", "WRONG"),
        ("portfolio total", FUND, "$16k", "matches"),
        ("purchase value", BUY, None, "not checked"),
    ],
)
def test_a_wrong_number_is_noticed(kind, key, shown, result):
    x = {"kind": kind, "key": key, "shown": shown, "trouble": "not on the page"}
    assert check.judge(x)[1] == result


@pytest.mark.parametrize(
    ("shown", "value", "rounding"),
    [
        ("$2.8M", 2.8e6, 0.05e6),
        ("$12.5 million", 12.5e6, 0.05e6),
        ("12% fewer", -12, 0.5),
        ("5% more on a fall", -5, 0.5),
        ("14% more on a rise", 14, 0.5),
        ("3.7 a day", 3.7, 0.05),
        ("194,000", 194000, 0.5),
    ],
)
def test_reads_what_the_page_says(shown, value, rounding):
    assert check.read(shown) == pytest.approx((value, rounding))


def test_a_company_is_not_mixed_with_others_that_begin_with_its_name(monkeypatch):
    rows = [
        ("GOLDMAN SACHS GROUP INC", "38141G104", 245, 1),
        ("GOLDMAN SACHS BDC INC", "38147U107", 11, 1),
    ]
    table = f"<informationTable>{''.join(HELD.format(*r, '') for r in rows)}</informationTable>"
    monkeypatch.setattr(check, "filing", lambda cik, acc: table)
    assert check.holding(FUND | {"name": "Goldman Sachs"}) == 245
    assert check.holding(FUND | {"name": "Goldman Sachs BDC"}) == 11
