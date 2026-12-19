"""API tests on a small in-memory database."""

from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.pool import StaticPool

from public_edge.api.app import create_app
from public_edge.db.models import (
    Company,
    Direction,
    Filing,
    FilingOwner,
    Insider,
    Market,
    Signal,
    Transaction,
)
from public_edge.db.session import init_db, session_scope


@pytest.fixture
def client():
    engine = create_engine(
        "sqlite+pysqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    init_db(engine)
    with session_scope(engine) as s:
        acme = Company(market=Market.US, external_id="1", ticker="ACME", name="Acme Corp")
        other = Company(market=Market.US, external_id="2", ticker="OTHR", name="Other Inc")
        for i, (who, title) in enumerate([("Ann", "CEO"), ("Bob", "Director"), ("Cy", None)]):
            f = Filing(
                market=Market.US,
                accession_number=f"a{i}",
                form_type="4",
                filed_at=date(2026, 3, 3 + i),
                company=acme,
                source_url=f"https://sec.example/{i}",
            )
            f.owners.append(
                FilingOwner(
                    insider=Insider(market=Market.US, external_id=str(i), name=who),
                    is_officer=True,
                    officer_title=title,
                )
            )
            f.transactions.append(
                Transaction(
                    trade_date=date(2026, 3, 1 + i),
                    raw_code="P",
                    direction=Direction.BUY,
                    shares=Decimal(1000),
                    price=Decimal("20"),
                )
            )
            s.add(f)
        s.add_all(
            [
                Signal(
                    market=Market.US,
                    kind="cluster_buy",
                    company=acme,
                    first_trade_date=date(2026, 3, 1),
                    last_trade_date=date(2026, 3, 3),
                    signal_date=date(2026, 3, 5),
                    n_insiders=3,
                    total_value=60000,
                    includes_ceo_or_cfo=True,
                ),
                Signal(
                    market=Market.US,
                    kind="cluster_buy",
                    company=other,
                    first_trade_date=date(2020, 1, 1),
                    last_trade_date=date(2020, 1, 9),
                    signal_date=date(2020, 1, 10),
                    n_insiders=4,
                    total_value=90000,
                    includes_ceo_or_cfo=False,
                ),
            ]
        )
    return TestClient(create_app(engine))


def test_health(client):
    assert client.get("/health").json()["status"] == "ok"


def test_list_newest_first_and_filters(client):
    page = client.get("/signals").json()
    assert page["total"] == 2
    assert [s["ticker"] for s in page["items"]] == ["ACME", "OTHR"]
    assert client.get("/signals", params={"ticker": "othr"}).json()["total"] == 1
    assert client.get("/signals", params={"since": "2025-01-01"}).json()["total"] == 1
    assert client.get("/signals", params={"min_insiders": 4}).json()["total"] == 1
    assert client.get("/signals", params={"ceo_or_cfo": True}).json()["total"] == 1


def test_signal_detail_shows_trades(client):
    acme_id = client.get("/signals", params={"ticker": "ACME"}).json()["items"][0]["id"]
    detail = client.get(f"/signals/{acme_id}").json()
    assert [t["insider"] for t in detail["trades"]] == ["Ann", "Bob", "Cy"]
    assert detail["trades"][0]["value"] == 20000.0
    assert detail["trades"][0]["source_url"].startswith("https://")
    assert client.get("/signals/9999").status_code == 404


def test_company_and_overview(client):
    company = client.get("/companies/acme").json()
    assert company["name"] == "Acme Corp" and len(company["signals"]) == 1
    assert client.get("/companies/NOPE").status_code == 404
    ov = client.get("/stats/overview").json()
    assert ov["signals"] == 2 and ov["purchases"] == 3 and ov["filings"] == 3
