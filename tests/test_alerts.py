"""Tests for the alert feed: rules, wording, EDGAR parsing and the daily update."""

import json
from datetime import date, timedelta

import numpy as np
import pandas as pd
import pytest

from public_edge.alerts import case, feed, rules, study, wording
from public_edge.alerts.edgar_daily import parse_filing, parse_index

D0 = pd.Timestamp("2026-03-02")
OLD = {1: pd.Timestamp("2010-01-01")}


def buy(day=0, owner=1, value=50_000.0, title="", cik=1, **extra):
    filed = D0 + timedelta(days=day)
    row = {
        "accession": f"{cik}-{owner}-{day}-{value}",
        "filed": filed,
        "cik": cik,
        "ticker": "ACME",
        "company": "Acme Corp",
        "sic": "",
        "owner_cik": owner,
        "owner": f"DOE JANE {owner}",
        "title": title,
        "is_ten": 0,
        "planned": 0,
        "trade_date": filed - timedelta(days=1),
        "shares": value / (10 + owner),
        "value": value,
        "owned_after": None,
    }
    return {**row, **extra}


def found(rows, first_seen=OLD, **kw):
    a = rules.find_alerts(pd.DataFrame(rows), first_seen, **kw)
    return [] if a.empty else a.to_dict("records")


QUIET = {"prior_max": {1: 3e6}, "prior_last": {1: pd.Timestamp("2026-01-15")}}


# ----------------------------------------------------------------- rules


def test_ordinary_purchase_is_not_an_alert():
    assert found([buy()], **QUIET) == []


def test_big_ceo_purchase():
    [a] = found([buy(value=1.5e6, title="President and CEO")], **QUIET)
    assert a["rules"] == ["top_exec"]
    assert found([buy(value=1.5e6, title="Director")], **QUIET) == []


def test_record_purchase_needs_a_previous_one_and_not_a_fund():
    big = buy(value=4e6)
    assert found([big], **QUIET)[0]["rules"] == ["record"]
    assert found([buy(value=4e6, is_ten=1)], **QUIET) == []


def test_first_purchase_in_years():
    prior = {"prior_max": {1: 9e6}, "prior_last": {1: pd.Timestamp("2020-03-02")}}
    [a] = found([buy(value=300_000)], **prior)
    assert a["rules"] == ["comeback"]
    assert a["quiet_years"] == pytest.approx(6, abs=0.05)


def test_a_missing_cent_does_not_hide_an_alert():
    prior = {"prior_max": {1: 9e6}, "prior_last": {1: pd.Timestamp("2020-03-02")}}
    assert found([buy(value=249_999.9888)], **prior)[0]["rules"] == ["comeback"]
    assert found([buy(value=249_998.4)], **prior) == []


def test_group_is_one_alert_dated_when_it_completed():
    rows = [buy(day=i * 3, owner=i, value=200_000) for i in range(1, 5)]
    [a] = found(rows, **QUIET)
    assert a["rules"] == ["group"]
    assert a["date"] == D0 + timedelta(days=9)  # third buyer
    assert len(a["purchases"]) == 4  # the fourth joins the same card


def test_same_price_same_day_is_a_company_plan():
    rows = [buy(owner=i, value=400_000, shares=40_000) for i in range(1, 6)]
    assert found(rows, **QUIET) == []


def test_planned_young_fund_and_absurd_purchases_are_ignored():
    ceo = {"value": 2e6, "title": "CEO"}
    assert found([buy(**ceo, planned=1)], **QUIET) == []
    assert found([buy(**ceo)], first_seen={1: D0 - timedelta(days=90)}) == []
    assert found([buy(**ceo, company="Total Income Real Estate Fund")], **QUIET) == []
    assert found([buy(**ceo, sic="6770")], **QUIET) == []
    assert found([buy(value=1e8, title="CEO")], **QUIET) == []


def test_total_typed_as_price_is_ignored():
    ceo = {"title": "CEO"}
    usual = buy(value=50_000, shares=10_000)
    typo = buy(day=3, value=20e6, shares=4_000, **ceo)  # $5,000 a share at a $5 company
    real = buy(day=3, value=20e6, shares=3_000_000, **ceo)
    assert found([usual, typo], **QUIET) == []
    assert found([usual, real], **QUIET)[0]["rules"][0] == "top_exec"
    # An expensive share with no earlier purchase to compare with stays.
    assert len(found([typo], **QUIET)) == 1


def test_carried_history_gives_the_same_alerts_as_full_history():
    rng = np.random.default_rng(1)
    rows = [
        buy(
            day=int(d),
            owner=int(o),
            cik=int(c),
            value=float(v),
            title="CEO" if o == 1 else "",
        )
        for d, o, c, v in zip(
            np.sort(rng.integers(0, 2500, 600)),
            rng.integers(1, 6, 600),
            rng.integers(1, 20, 600),
            np.exp(rng.normal(12.5, 1.3, 600)),
            strict=True,
        )
    ]
    buys = pd.DataFrame(rows).drop_duplicates("accession")
    seen = {c: pd.Timestamp("2010-01-01") for c in range(1, 20)}
    cut = D0 + timedelta(days=1500)
    carried = rules.carry_over(buys, seen, cut)
    full = rules.find_alerts(buys, seen)
    part = rules.find_alerts(
        buys[buys["filed"] >= cut], seen, carried["best"].to_dict(), carried["last"].to_dict()
    )
    settled = cut + timedelta(days=60)  # alerts still open at the cut may differ
    a = full[full["date"] > settled].reset_index(drop=True)
    b = part[part["date"] > settled].reset_index(drop=True)
    assert len(a) > 10
    assert a[["cik", "date"]].equals(b[["cik", "date"]])
    assert list(a["rules"]) == list(b["rules"])


# ----------------------------------------------------------------- wording


@pytest.mark.parametrize(
    ("raw", "nice"),
    [
        ("UBER TECHNOLOGIES, INC", "Uber Technologies"),
        ("PHILLIPS VAN HEUSEN CORP /DE/", "Phillips Van Heusen"),
        ("GameStop Corp.", "GameStop"),
        ("FMC CORP", "FMC"),
    ],
)
def test_company_names(raw, nice):
    assert wording.company_name(raw) == nice


def test_a_record_without_an_earlier_purchase_has_a_plain_reason():
    # Two purchases in a row at a company with none on file: the second one is the record.
    rows = [buy(value=638_389), buy(day=1, value=729_119)]
    [a] = found(rows, first_seen={1: pd.Timestamp("2013-01-01")})
    assert a["rules"] == ["comeback", "record"]
    for missing in (None, float("nan")):
        first = wording.reasons({**a, "previous_record": missing})[0]
        assert first == "Biggest insider purchase at this company in our records"


def test_headlines_are_plain_sentences():
    one = [{"owner_cik": 1, "role": "CEO", "value": 1.001e7}]
    assert (
        wording.headline("Uber", one)
        == "The CEO of Uber bought $10.0 million of the company's stock"
    )
    three = [
        {"owner_cik": i, "role": r, "value": 2e5} for i, r in enumerate(["CEO", "director", "CFO"])
    ]
    assert (
        wording.headline("Acme", three)
        == "3 insiders at Acme, including the CEO, bought $600k of its stock"
    )
    assert wording.money(999_900) == "$1.0 million"


# ----------------------------------------------------------------- EDGAR


def filing(
    code="P", owner=7, title="Chief Executive Officer", planned="0", price="20.5", filed="20261005"
):
    return f"""<SEC-DOCUMENT>x.txt
ACCESSION NUMBER:\t\t0000000001-26-{owner:06d}
FILED AS OF DATE:\t\t{filed}
REPORTING-OWNER:
\t\tCENTRAL INDEX KEY:\t\t\t{owner}
ISSUER:
\t\tCOMPANY CONFORMED NAME:\t\t\tACME CORP
\t\tSTANDARD INDUSTRIAL CLASSIFICATION:\tSERVICES-PREPACKAGED SOFTWARE [7372]
<XML>
<?xml version="1.0"?>
<ownershipDocument><documentType>4</documentType>
<issuer><issuerCik>0000000001</issuerCik><issuerName>ACME CORP</issuerName>
<issuerTradingSymbol>acme</issuerTradingSymbol></issuer>
<reportingOwner><reportingOwnerId><rptOwnerCik>{owner:010d}</rptOwnerCik>
<rptOwnerName>DOE JANE</rptOwnerName></reportingOwnerId><reportingOwnerRelationship>
<isDirector>0</isDirector><isOfficer>true</isOfficer><isTenPercentOwner>0</isTenPercentOwner>
<officerTitle>{title}</officerTitle></reportingOwnerRelationship></reportingOwner>
<aff10b5One>{planned}</aff10b5One><nonDerivativeTable><nonDerivativeTransaction>
<transactionDate><value>2026-10-02</value></transactionDate>
<transactionCoding><transactionCode>{code}</transactionCode></transactionCoding>
<transactionAmounts><transactionShares><value>100000</value></transactionShares>
<transactionPricePerShare><value>{price}</value></transactionPricePerShare></transactionAmounts>
<postTransactionAmounts><sharesOwnedFollowingTransaction><value>300000</value>
</sharesOwnedFollowingTransaction></postTransactionAmounts>
</nonDerivativeTransaction></nonDerivativeTable></ownershipDocument>
</XML>"""


def test_parse_filing():
    [t] = parse_filing(filing())
    assert (t.cik, t.ticker, t.sic, t.owner_cik) == (1, "ACME", "7372", 7)
    assert t.side == "BUY" and t.value == 2_050_000 and t.owned_after == 300_000
    assert t.filed == date(2026, 10, 5) and t.trade_date == "2026-10-02"
    assert parse_filing(filing("S"))[0].side == "SELL"
    assert parse_filing(filing("A")) == []  # a stock grant is not a purchase
    assert parse_filing("not a filing") == []


def test_parse_index_keeps_each_filing_once():
    index = (
        "Form Type   Company Name      CIK   Date Filed  File Name\n"
        "4           ACME CORP         1     20261005    edgar/data/1/0000000001-26-000007.txt \n"
        "4           DOE JANE          7     20261005    edgar/data/7/0000000001-26-000007.txt \n"
        "4/A         OTHER             9     20261005    edgar/data/9/0000000009-26-000001.txt \n"
        "424B2       BANK              8     20261005    edgar/data/8/0000000008-26-000001.txt \n"
    )
    assert parse_index(index) == ["edgar/data/1/0000000001-26-000007.txt"]


class FakeEdgar:
    """Friday Oct 2 and Monday Oct 5 have an index; Tuesday's is not published yet."""

    files = {
        "a": filing(owner=7, filed="20261002"),
        "b": filing("S", owner=8, title="CFO", filed="20261005"),
        "broken": "ACCESSION NUMBER: 1\nFILED AS OF DATE: 20261005\n"
        "<ownershipDocument><x></ownershipDocument>",
    }

    def form4_paths(self, day):
        return {date(2026, 10, 2): ["a"], date(2026, 10, 5): ["b", "broken"]}.get(day)

    def get(self, path):
        return self.files[path]


@pytest.fixture
def folder(tmp_path):
    (tmp_path / "companies.csv").write_text(
        "cik,ticker,company,first_filed,best,last\n"
        "1,ACME,OLD NAME INC,2010-01-01,3000000,2026-01-15\n"
    )
    (tmp_path / "buys.csv").write_text(",".join(rules.COLUMNS) + "\n")
    (tmp_path / "sellers.csv").write_text("month,owner_cik\n")
    months = pd.period_range("2020-01", "2026-09", freq="M")
    rows = "".join(f"{m},{300 + i % 7},700\n" for i, m in enumerate(months))
    (tmp_path / "months.csv").write_text("month,buyers,sellers\n" + rows)
    (tmp_path / "places.csv").write_text("cik,city,state,zip,source\n1,MIAMI,FL,33131,owner\n")
    (tmp_path / "days.txt").write_text("2026-10-01\n")
    return tmp_path


def test_daily_update_end_to_end(folder):
    state = feed.State(folder)
    today = date(2026, 10, 7)
    assert feed.update(state, FakeEdgar(), today) == 2
    assert state.days == {"2026-10-01", "2026-10-02", "2026-10-05"}

    again = feed.State(folder)  # everything was saved; a second run adds nothing
    assert feed.update(again, FakeEdgar(), today) == 0
    data = feed.export(again, {}, today)
    [a] = data["alerts"]
    assert a["headline"] == "The CEO of Acme bought $2.0 million of the company's stock"
    assert a["date"] == "2026-10-02" and a["ticker"] == "ACME"
    assert a["place"]["city"] == "Miami, FL"
    assert a["purchases"][0]["url"].startswith("https://www.sec.gov/Archives/edgar/data/1/")
    assert data["market"]["month"] == "2026-09"  # October is not complete yet


def test_rounded_prices_are_read_again_from_the_report(folder):
    day = {"filed": "2026-09-08", "cik": 1, "ticker": "ACME", "company": "ACME CORP"}
    rows = [  # exact, not only rounded, and no longer to be found
        {**day, "accession": "a", "shares": 100_000, "value": 19_000},
        {**day, "accession": "b", "shares": 100_000, "value": 50_000, "filed": "2026-09-04"},
        {**day, "accession": "c", "shares": 100_000, "value": 19_000, "filed": "2026-10-05"},
    ]
    pd.DataFrame(rows).reindex(columns=rules.COLUMNS).to_csv(folder / "buys.csv", index=False)
    (folder / "rounded.txt").write_text("2026-09-30\n")
    asked = []

    class Sec:
        def get(self, path):
            asked.append(path)
            return filing(price="0.1892")

    assert feed.exact_prices(feed.State(folder), Sec(), budget_s=0) == 0  # no time: nothing lost
    assert (folder / "rounded.txt").read_text() == "2026-09-30\n"
    assert feed.exact_prices(feed.State(folder), Sec(), budget_s=60) == 2
    assert asked == ["edgar/data/1/a.txt", "edgar/data/1/b.txt"]
    assert list(feed.State(folder).buys["value"]) == [18_920, 50_000, 19_000]
    assert not (folder / "rounded.txt").exists()  # done, never again
    assert feed.exact_prices(feed.State(folder), Sec(), budget_s=60) == 0


def test_market_uses_a_month_only_when_complete(folder):
    (folder / "days.txt").write_text("2026-10-29\n")
    (folder / "sellers.csv").write_text("month,owner_cik\n2026-10,1\n2026-10,2\n")
    assert feed.market(feed.State(folder), date(2026, 10, 30))["month"] == "2026-09"
    (folder / "days.txt").write_text("2026-10-30\n")  # the last weekday of October
    assert feed.market(feed.State(folder), date(2026, 10, 31))["month"] == "2026-10"


# ----------------------------------------------------------------- study


def test_market_leaves_company_plans_out_like_the_history_does(folder):
    state = feed.State(folder)
    plan = [
        buy(owner=i, value=100.0 * i, shares=i, filed=date(2026, 10, 5), trade_date="2026-10-02")
        for i in range(1, 7)
    ]
    own = buy(owner=9, filed=date(2026, 10, 6))
    state.buys = pd.DataFrame([*plan, own]).astype({"filed": str})
    state.sellers = pd.DataFrame({"month": ["2026-10"] * 3, "owner_cik": [20, 21, 22]})
    state.days.add("2026-10-30")
    assert feed.market(state, date(2026, 11, 2))["buyer_share"] == 0.25  # 1 buyer, 3 sellers


def test_missing_industries_are_filled_largest_first(folder):
    asked = []

    class Sec:
        def get(self, path):
            asked.append(path)
            if path.endswith("company_tickers.json"):
                return '{"0": {"cik_str": 777}, "1": {"cik_str": 1}, "2": {"cik_str": 1}}'
            return '{"sic": "1311"}'

    state = feed.State(folder)
    assert feed.fill_industries(state, Sec()) == 1
    assert asked[1:] == ["https://data.sec.gov/submissions/CIK0000000001.json"]
    assert feed.companies(feed.State(folder))["groups"] == {"ACME": "oil"}
    assert feed.fill_industries(feed.State(folder), Sec()) == 0  # known now


@pytest.mark.parametrize(("title", "found"), [("Acme Corp Holdings", 1), ("Other Inc", 0)])
def test_a_reorganised_company_is_found_by_its_ticker(folder, title, found):
    class Sec:
        def get(self, path):
            if path.endswith("company_tickers.json"):
                return json.dumps({"0": {"cik_str": 999, "ticker": "ACME", "title": title}})
            assert path == "https://data.sec.gov/submissions/CIK0000000999.json"
            return '{"sic": "2911"}'

    state = feed.State(folder)
    state.companies["company"] = "ACMECORP INC"
    assert feed.fill_industries(state, Sec()) == found


def test_a_ticker_belongs_to_the_company_using_it_now(folder):
    state = feed.State(folder)
    old = {"cik": 5, "company": "Great Wolf Resorts", "first_filed": "2020-01-01", "sic": ""}
    now = {"cik": 6, "company": "Wolfspeed", "first_filed": "2006-01-01", "sic": "3674"}
    state.companies = pd.DataFrame([now, old]).assign(ticker="WOLF", best=1.0, last="2010-01-01")
    assert feed.companies(state)["companies"]["WOLF"][0] == "Wolfspeed"


def test_study_measures_against_similar_stocks():
    rng = np.random.default_rng(0)
    n_days, n = 500, 40
    days = pd.bdate_range("2020-01-01", periods=n_days)
    ret = rng.normal(0, 0.01, (n_days, n))
    ret[300, 0] += 0.10  # company 0 jumps 10% on the first trading day after the filing
    close = (20 * np.exp(np.cumsum(ret, axis=0))).astype("float32")
    panel = study.Panel(
        days.strftime("%Y%m%d").astype(int).to_numpy(), close, close * 1e6, np.arange(n)
    )
    alerts = pd.DataFrame([{"cik": 0, "date": days[299], "rules": ["record"]}])
    m = study.measure(alerts, panel).set_index("window")
    assert m.loc["reaction", "excess"] == pytest.approx(0.10, abs=0.05)
    assert abs(m.loc["1w", "excess"]) < 0.08  # the jump is not counted as a later gain


def test_making_money_is_counted_apart_from_beating_similar_stocks():
    def row(ret, twins, window="12m"):
        date = pd.Timestamp("2020-01-15")
        return {"window": window, "date": date, "ret": ret, "twin_rets": np.array(twins)}

    m = pd.DataFrame(
        [
            row(0.05, [0.30, 0.10]),  # made money, although its twins did better
            row(-0.30, [-0.10, 0.25]),
            row(0.50, [0.50, 0.50], "reaction"),  # nobody could still have this gain
        ]
    )
    out = study.profit_table(m)
    assert list(out) == ["12m"] and out["12m"]["n"] == 2
    assert out["12m"]["alerts"]["gained"] == 0.5 and out["12m"]["twins"]["gained"] == 0.75
    for who in ("alerts", "twins"):
        assert sum(out["12m"][who][k] for k in study.PARTS) == pytest.approx(1)


def test_the_gap_to_similar_stocks_is_only_real_when_its_interval_leaves_out_zero():
    rng = np.random.default_rng(1)
    dates = pd.date_range("2008-01-15", periods=1500, freq="3D")

    def gap(extra):
        twins = rng.normal(0.05, 0.3, (len(dates), 10))
        own = rng.normal(0.05 + extra, 0.3, len(dates))
        rows = {"window": "12m", "date": dates, "ret": own, "twin_rets": list(twins)}
        return study.profit_table(pd.DataFrame(rows))["12m"]["difference"]

    none, large = gap(0.0), gap(0.2)
    for by in ("by_month", "by_year"):
        assert none[by]["median"][0] < 0 < none[by]["median"][1]
        assert large[by]["median"][0] > 0.1 and large[by]["gained"][0] > 0.1


def test_edgar_reads_gzip_and_explains_a_refusal(monkeypatch):
    import gzip
    import io
    import urllib.error

    from public_edge.alerts import edgar_daily

    monkeypatch.setattr(edgar_daily.time, "sleep", lambda s: None)
    monkeypatch.setattr(
        edgar_daily.urllib.request, "urlopen", lambda *a, **k: io.BytesIO(gzip.compress(b"hello"))
    )
    edgar = edgar_daily.Edgar("Test test@example.com")
    assert edgar.get("x") == "hello"

    def refuse(body):
        def urlopen(*args, **kwargs):
            raise urllib.error.HTTPError("u", 403, "Forbidden", {}, io.BytesIO(body))

        return urlopen

    monkeypatch.setattr(edgar_daily.urllib.request, "urlopen", refuse(b"<Code>AccessDenied</Code>"))
    assert edgar.get("x") is None  # a day without an index
    monkeypatch.setattr(edgar_daily.urllib.request, "urlopen", refuse(b"<h1>Undeclared Tool</h1>"))
    with pytest.raises(RuntimeError, match="Undeclared Tool"):
        edgar.get("x")


HEADER = """ISSUER:
	COMPANY DATA:
		COMPANY CONFORMED NAME:	ACME
	BUSINESS ADDRESS:
		STREET 1:	1 MAIN ST
		CITY:	TEL AVIV
		STATE:	L3
		ZIP:	61000
	MAIL ADDRESS:
		CITY:	NEW YORK
		STATE:	NY
"""


def test_places():
    from public_edge.alerts import places

    assert places.parse_address(HEADER) == {"city": "TEL AVIV", "state": "L3", "zip": "61000"}
    assert places.parse_address("no header") is None
    assert places.locate("PALO ALTO", "CA", "94301-1234")["city"] == "Palo Alto, CA"
    assert abs(places.locate("Toronto", "A6", "M5H")["lat"] - 43.7) < 0.2
    assert abs(places.locate("Tel Aviv", "L3", "")["lat"] - 32.08) < 0.2
    assert places.locate("Nowhere", "Z9", "") is None
    # A ZIP code that contradicts the state is ignored in favour of the city's own position.
    assert abs(places.locate("Miami", "FL", "94301")["lat"] - 25.8) < 0.3


def test_fill_places_reads_the_company_header_once(folder):
    state = feed.State(folder)
    feed.update(state, FakeEdgar(), date(2026, 10, 7))

    class Header:
        calls = 0

        def get(self, path):
            assert path.startswith("edgar/data/1/")
            self.calls += 1
            return HEADER

    edgar = Header()
    assert feed.fill_places(state, edgar) == 1
    assert feed.fill_places(feed.State(folder), edgar) == 0 and edgar.calls == 1
    assert feed.State(folder).places.iloc[0]["city"] == "TEL AVIV"


@pytest.mark.parametrize(
    ("sec", "shown"),
    [
        ("Stinnett David", "David Stinnett"),
        ("RAKOLTA JOHN JR", "John Rakolta Jr"),
        ("Holding Frank B JR", "Frank B Holding Jr"),
        ("VAN DER BERG ANNA M", "Anna M Van Der Berg"),
        ("Smith Family Trust", "Smith Family Trust"),
        ("O'NEIL MARY", "Mary O'neil"),
    ],
)
def test_person_name(sec, shown):
    assert wording.person_name(sec) == shown


def test_company_list_joins_old_history_with_new_purchases(folder):
    state = feed.State(folder)
    feed.update(state, FakeEdgar(), date(2026, 10, 7))
    data = feed.companies(state)
    assert data["through"] == "2026-10-05"
    # Last purchase is the new one; the largest is still the one from the carried history.
    assert data["companies"]["ACME"][1:] == ["2026-10-02", 3000000]


def test_every_purchase_is_listed_and_alerts_say_when_they_grew(folder):
    state = feed.State(folder)
    feed.update(state, FakeEdgar(), date(2026, 10, 7))
    table = feed.purchases(state)
    rows = [dict(zip(table["columns"], r, strict=True)) for r in table["rows"]]
    assert rows and rows == sorted(rows, key=lambda r: (r["filed"], r["value"]), reverse=True)
    alerts = feed.export(state, {}, date(2026, 10, 7))["alerts"]
    linked = {p["url"].split("/")[-1][:20] for a in alerts for p in a["purchases"]}
    assert {r["accession"] for r in rows if r["unusual"]} == linked
    assert all(a["last"] == max(p["filed"] for p in a["purchases"]) for a in alerts)


@pytest.mark.parametrize(
    ("answer", "group"),
    [
        ({"sic": "", "filings": {"recent": {"fileNumber": ["", "814-00702"]}}}, "funds"),
        ({"sic": "", "filings": {"recent": {"fileNumber": ["001-12345"]}}}, None),
        ({"sic": "2834", "filings": {"recent": {"fileNumber": ["811-1"]}}}, "drugs"),
    ],
)
def test_investment_companies_are_known_by_the_law_they_report_under(answer, group):
    from public_edge.alerts import industry

    assert industry.group(feed._industry(answer)) == group


def test_no_code_belongs_to_two_industries():
    from public_edge.alerts import industry

    spans = sorted(s for g in industry.GROUPS.values() for s in g)
    assert all(a[1] < b[0] for a, b in zip(spans, spans[1:], strict=False)), spans


def test_industry_is_kept_and_linked_only_when_clear(folder):
    from public_edge.alerts import industry

    assert [industry.group(s) for s in ("1311", "3674", "9995", "")] == ["oil", "chips", None, None]
    state = feed.State(folder)  # the stored file has no industry column yet
    feed.update(state, FakeEdgar(), date(2026, 10, 7))
    state.companies.loc[state.companies["cik"] == 1, "sic"] = "1311"
    state.save()
    again = feed.State(folder)
    assert feed.companies(again)["groups"] == {"ACME": "oil"}


def test_threads_share_one_speed_limit(monkeypatch):
    from concurrent.futures import ThreadPoolExecutor

    from public_edge.alerts import edgar_daily

    clock, waits = [100.0], []
    monkeypatch.setattr(edgar_daily.time, "monotonic", lambda: clock[0])
    monkeypatch.setattr(edgar_daily.time, "sleep", waits.append)
    edgar = edgar_daily.Edgar("test")
    with ThreadPoolExecutor(6) as pool:
        list(pool.map(lambda _: edgar._wait(), range(12)))
    assert sorted(waits) == pytest.approx([i * edgar_daily.MIN_INTERVAL_S for i in range(12)])


def test_rss_is_valid_and_escaped():
    import xml.etree.ElementTree as ET

    alert = {"id": "1-20261002", "date": "2026-10-02", "headline": "A & B <Co>", "reasons": ["x"]}
    [item] = ET.fromstring(feed.rss({"alerts": [alert]})).iter("item")
    assert item.findtext("title") == "A & B <Co>"
    assert item.findtext("pubDate").startswith("Fri, 02 Oct 2026")


def test_one_purchase_reported_by_two_people_counts_once():
    couple = [
        buy(day=400, owner=o, value=1_500_000.0, title="CEO", shares=1000, owned_after=9000)
        for o in (1, 2)
    ]
    (alert,) = found(couple)
    assert len(alert["purchases"]) == 1
    # Two newcomers with the same small package are two people.
    assert not rules.joint_reports(pd.DataFrame([c | {"owned_after": 1000} for c in couple])).any()


def test_years_as_a_blank_check_company_stay_in_its_history():
    rows = [
        buy(day=400, value=900_000.0, company="Acme Acquisition Corp."),
        buy(day=3000, owner=2, value=800_000.0),
    ]
    got = found(rows)
    assert not any("record" in a["rules"] for a in got)
    assert all(a["company"] == "Acme Corp" for a in got)


def test_a_month_that_has_only_begun_is_not_compared():
    from public_edge.alerts import economy

    weeks = [((date(2025, 1, 4) + timedelta(days=7 * i)).isoformat(), 1.0) for i in range(50)]
    assert economy.whole_months(weeks)[-1][0] == "2025-11-29"
    monthly = [(f"2025-{m:02}-01", 1.0) for m in range(1, 13)]
    assert economy.whole_months(monthly) == monthly


# ------------------------------------------------------------------ the case for a purchase


def test_a_person_is_compared_with_what_they_did_before():
    day = pd.Timestamp("2026-04-10")
    p = {"owner": "COOK TIMOTHY D", "trade_date": "2026-04-10", "shares": 25_000.0}
    p |= {"value": 1_060_750.0, "owned_after": 130_480.0}
    last = (pd.Timestamp("2025-12-22"), 58.97)
    got = case.person(p, [last, (day - pd.Timedelta(days=3), 42.0), (day, 42.43)])
    assert got["grew"] == 0.237 and got["earlier"] == [["2025-12-22", 58.97]]  # days apart: one
    assert not got["habit"]
    assert case.person(p | {"owned_after": 25_000.0}, [])["grew"] is None  # owned nothing before
    assert "grew" not in case.person(p | {"owned_after": None}, [])  # the report did not say
    split = case.person(p, [(pd.Timestamp("2025-12-22"), 589.7)])
    assert split["earlier"] == [] and split["apart"] == 1  # perhaps a share split


def test_a_habit_is_the_same_month_every_year_or_most_months():
    day = pd.Timestamp("2026-05-10")
    years = [(pd.Timestamp(f"{y}-05-02"), 1.0) for y in (2023, 2024, 2025)]
    assert case.is_habit(years, day) and not case.is_habit(years[1:], day)
    assert case.is_habit([(day - pd.DateOffset(months=k), 1.0) for k in range(1, 7)], day)


def sale(day, value=1000, owner=5, planned=0, cik=1, side="SELL"):
    row = {"accession": f"{day}{owner}", "filed": day, "cik": cik, "owner_cik": owner}
    row |= {"owner": "DOE JANE", "title": "CFO", "planned": planned, "trade_date": day}
    return row | {"shares": 100.0, "value": float(value), "side": side}


def test_sales_near_the_alert_and_later_prices():
    rows = pd.DataFrame([sale("2026-01-05"), sale("2026-03-01"), sale("2026-08-01", planned=1)])
    s = case.add_sales(pd.DataFrame(), rows, date(2026, 8, 1), {1})
    assert len(s) == 3 and len(case.add_sales(s, rows, date(2026, 8, 1), {1})) == 3
    assert len(case.add_sales(s, rows, date(2026, 8, 1), set())) == 1  # nobody bought there
    assert [x[0] for x in case.sales_around(s, 1, pd.Timestamp("2026-04-01"))] == [
        "2026-03-01",
        "2026-01-05",
    ]
    t = s.assign(price=[20.0, 9.0, 8.0], filed=pd.to_datetime(s["filed"]))
    t["trade_date"] = t["filed"]
    after = pd.Timestamp("2026-01-20")
    assert case.later_prices(t, after, 10) == [
        ["2026-03-01", "2026-03-01", 9.0],
        ["2026-08-01", "2026-08-01", 8.0],
    ]
    assert case.later_prices(t, after, 100) == []  # ten times less: a split, not a fall


def test_missing_sales_are_read_once_and_only_for_our_companies(folder):
    (folder / "unread_sales.txt").write_text("2026-10-01\n")
    state = feed.State(folder)
    state.days |= {"2026-10-01", "2026-10-02"}
    state.buys = pd.DataFrame([buy()])
    asked = []

    class Sec:
        def form4_paths(self, day, only=None):
            asked.append((day.isoformat(), only))
            return ["edgar/data/1/x.txt"]

        def get(self, path):
            return filing(code="S")

    assert case.read_missing_sales(state, Sec(), 0) == 0 and asked == []  # no time: nothing lost
    assert case.read_missing_sales(state, Sec(), 60) == 2
    assert asked == [("2026-10-01", {1}), ("2026-10-02", {1})]
    assert len(feed.State(folder).sales) == 1  # the same report twice counts once
    assert not (folder / "unread_sales.txt").exists()


def fact(end, val, days=91, filed="2026-12-20", form="10-Q"):
    start = date.fromisoformat(end) - timedelta(days=days)
    return {"start": start.isoformat(), "end": end, "val": val, "filed": filed, "form": form}


def test_books_compare_the_same_quarter_of_two_years():
    held = {"end": "2026-11-30", "filed": "2026-12-20", "form": "10-Q"}
    tags = {
        "Revenues": [
            fact("2026-11-30", 110),
            fact("2025-11-30", 90, filed="2025-12-20"),
            fact("2025-11-30", 100),  # corrected a year later
            fact("2026-11-30", 230, days=183),  # half a year: another thing
            fact("2026-05-31", 400, days=364, form="10-K"),
        ],
        "NetIncomeLoss": [fact("2026-11-30", -5), fact("2025-11-30", 7)],
        "CashAndCashEquivalentsAtCarryingValue": [held | {"val": 60}],
        "LongTermDebtNoncurrent": [held | {"val": 80}],
        "LongTermDebtCurrent": [held | {"val": 5}],
    }
    facts = {k: {"units": {"USD": v}} for k, v in tags.items()}
    raw = json.dumps({"facts": {"us-gaap": facts}})
    got = case.read_books(raw, date(2026, 12, 25))
    assert got["sales"] == [110, 100] and got["profit"] == [-5, 7] and got["span"] == "quarter"
    assert (got["cash"], got["debt"], got["end"]) == (60, 85, "2026-11-30")
    assert case.read_books(raw, date(2029, 1, 1)) is None  # stopped reporting
    assert case.read_books("{}", date(2026, 12, 25)) is None


def test_books_are_read_again_only_after_weeks(tmp_path):
    asked = []

    class Sec:
        def get(self, url):
            asked.append(url)
            return None

    path, today = tmp_path / "books.json", date(2026, 12, 25)
    case.update_books(path, Sec(), [1, 2], today, limit=1)
    case.update_books(path, Sec(), [1, 2], today)
    assert asked == [
        "https://data.sec.gov/api/xbrl/companyfacts/CIK0000000001.json",
        "https://data.sec.gov/api/xbrl/companyfacts/CIK0000000002.json",
    ]
    assert case.update_books(path, None, [1], today) == {
        "1": {"read": "2026-12-25"},
        "2": {"read": "2026-12-25"},
    }


def test_a_group_brings_in_who_bought_just_before_the_alert_opened():
    rows = [
        buy(0, owner=1, value=500_000),
        buy(0, owner=2, value=2_900_000, title="CEO"),
        buy(7, owner=3, value=1_000_000),
    ]
    [a] = found(rows)
    assert "group" in a["rules"] and {p["owner_cik"] for p in a["purchases"]} == {1, 2, 3}


def test_case_facts_use_only_what_was_known_that_day():
    rows = [buy(0, owner=1, value=2_000_000, title="CEO", shares=100_000.0, owned_after=4e6)]
    alerts = pd.DataFrame(found(rows))
    day = alerts["date"][0]
    sales = pd.DataFrame({"cik": [1], "filed": [day + pd.Timedelta(days=1)]})
    facts = study.case_facts(alerts, pd.DataFrame(rows), sales)
    assert facts.loc[0, ["small", "nobody_sold"]].all()  # the sale came a day later
    assert not facts.loc[0, ["habit", "several", "large"]].any()
    m = pd.concat([facts[["cik", "date"]].assign(window="12m", excess=0.1)] * 40)
    table = study.case_table(m, facts)
    assert table["small"]["n"] == 40 and table["small"]["beat"] == 1 and "habit" not in table


def test_old_sales_never_stand_beside_a_newer_quarter():
    def q(end, start, val):
        return {"start": start, "end": end, "val": val, "form": "10-Q", "filed": end}

    old = [q("2025-03-31", "2025-01-01", 90), q("2026-03-31", "2026-01-01", 100)]
    late = [q("2025-09-30", "2025-07-01", 5), q("2026-09-30", "2026-07-01", 8)]
    sales = {"Revenues": {"units": {"USD": old}}}
    both = sales | {"NetIncomeLoss": {"units": {"USD": late}}}
    got = case.read_books(json.dumps({"facts": {"us-gaap": both}}), date(2026, 12, 26))
    assert got["end"] == "2026-09-30" and got["profit"] == [8, 5] and "sales" not in got
    # Nothing newer at all: say that we do not know.
    assert case.read_books(json.dumps({"facts": {"us-gaap": sales}}), date(2026, 12, 26)) is None


def test_out_of_date_books_are_read_again(tmp_path):
    path, asked = tmp_path / "books.json", []
    path.write_text(json.dumps({"1": {"read": "2026-12-26", "end": "2026-03-31"}}))

    class Sec:
        def get(self, url):
            asked.append(url)

    case.update_books(path, Sec(), [1], date(2026, 12, 26))
    case.update_books(path, Sec(), [1], date(2026, 12, 26))
    assert len(asked) == 1
