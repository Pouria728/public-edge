"""Read-only API over the Public Edge database.

Endpoints
    GET /health                         liveness check
    GET /signals                        cluster-buy signals, newest first (filters + paging)
    GET /signals/{id}                   one signal with the insiders and trades behind it
    GET /companies/{ticker}             a company and its signals
    GET /stats/overview                 data volume and data-quality counts

Only public SEC data is served. Price-derived results live in the reports, because the
price source may not be redistributed.
"""

from __future__ import annotations

from datetime import date

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from public_edge import __version__
from public_edge.db.models import (
    Company,
    Direction,
    Filing,
    FilingOwner,
    Insider,
    Signal,
    Transaction,
    TransactionFlag,
)
from public_edge.db.session import make_engine


class SignalOut(BaseModel):
    id: int
    ticker: str | None
    company: str
    signal_date: date
    first_trade_date: date
    last_trade_date: date
    n_insiders: int
    total_value: float
    includes_ceo_or_cfo: bool


class TradeOut(BaseModel):
    insider: str
    title: str | None
    trade_date: date
    filed_at: date
    shares: float | None
    price: float | None
    value: float | None
    source_url: str | None


class SignalDetail(SignalOut):
    trades: list[TradeOut]


class SignalPage(BaseModel):
    total: int
    items: list[SignalOut]


class CompanyOut(BaseModel):
    ticker: str | None
    name: str
    market: str
    signals: list[SignalOut]


class Overview(BaseModel):
    filings: int
    transactions: int
    purchases: int
    companies: int
    insiders: int
    signals: int
    flagged: dict[str, int]
    first_filing: date | None
    last_filing: date | None


def create_app(engine: Engine | None = None) -> FastAPI:
    engine = engine or make_engine()
    app = FastAPI(
        title="Public Edge API",
        version=__version__,
        description="Insider-trading signals from public SEC filings. Not investment advice.",
    )
    app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET"])

    def db():
        with Session(engine) as session:
            yield session

    def to_out(s: Signal) -> SignalOut:
        return SignalOut(
            id=s.id,
            ticker=s.company.ticker,
            company=s.company.name,
            signal_date=s.signal_date,
            first_trade_date=s.first_trade_date,
            last_trade_date=s.last_trade_date,
            n_insiders=s.n_insiders,
            total_value=float(s.total_value),
            includes_ceo_or_cfo=s.includes_ceo_or_cfo,
        )

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "version": __version__}

    @app.get("/signals", response_model=SignalPage)
    def list_signals(
        ticker: str | None = None,
        since: date | None = None,
        until: date | None = None,
        min_insiders: int = Query(3, ge=1),
        ceo_or_cfo: bool | None = None,
        limit: int = Query(50, ge=1, le=500),
        offset: int = Query(0, ge=0),
        session: Session = Depends(db),
    ) -> SignalPage:
        q = select(Signal).join(Signal.company).where(Signal.n_insiders >= min_insiders)
        if ticker:
            q = q.where(Company.ticker == ticker.upper())
        if since:
            q = q.where(Signal.signal_date >= since)
        if until:
            q = q.where(Signal.signal_date <= until)
        if ceo_or_cfo is not None:
            q = q.where(Signal.includes_ceo_or_cfo == ceo_or_cfo)
        total = session.scalar(select(func.count()).select_from(q.subquery()))
        rows = session.scalars(
            q.order_by(Signal.signal_date.desc(), Signal.id.desc()).limit(limit).offset(offset)
        ).all()
        return SignalPage(total=total, items=[to_out(s) for s in rows])

    @app.get("/signals/{signal_id}", response_model=SignalDetail)
    def get_signal(signal_id: int, session: Session = Depends(db)) -> SignalDetail:
        s = session.get(Signal, signal_id)
        if s is None:
            raise HTTPException(404, "signal not found")
        trades_q = (
            select(Insider.name, FilingOwner.officer_title, Transaction, Filing)
            .join(Filing, Filing.id == Transaction.filing_id)
            .join(FilingOwner, FilingOwner.filing_id == Filing.id)
            .join(Insider, Insider.id == FilingOwner.insider_id)
            .where(
                Filing.company_id == s.company_id,
                Transaction.direction == Direction.BUY,
                Transaction.trade_date >= s.first_trade_date,
                Transaction.trade_date <= s.last_trade_date,
                Filing.form_type == "4",
            )
            .order_by(Transaction.trade_date)
        )
        trades = [
            TradeOut(
                insider=name,
                title=title,
                trade_date=t.trade_date,
                filed_at=f.filed_at,
                shares=float(t.shares) if t.shares is not None else None,
                price=float(t.price) if t.price is not None else None,
                value=float(t.value) if t.value is not None else None,
                source_url=f.source_url,
            )
            for name, title, t, f in session.execute(trades_q).all()
        ]
        return SignalDetail(**to_out(s).model_dump(), trades=trades)

    @app.get("/companies/{ticker}", response_model=CompanyOut)
    def get_company(ticker: str, session: Session = Depends(db)) -> CompanyOut:
        company = session.scalars(
            select(Company).where(Company.ticker == ticker.upper()).limit(1)
        ).first()
        if company is None:
            raise HTTPException(404, "company not found")
        sigs = session.scalars(
            select(Signal)
            .where(Signal.company_id == company.id)
            .order_by(Signal.signal_date.desc())
        ).all()
        return CompanyOut(
            ticker=company.ticker,
            name=company.name,
            market=company.market.value,
            signals=[to_out(s) for s in sigs],
        )

    @app.get("/stats/overview", response_model=Overview)
    def overview(session: Session = Depends(db)) -> Overview:
        def count(model) -> int:
            return session.scalar(select(func.count()).select_from(model)) or 0

        flagged = dict(
            session.execute(
                select(TransactionFlag.flag, func.count()).group_by(TransactionFlag.flag)
            ).all()
        )
        first, last = session.execute(
            select(func.min(Filing.filed_at), func.max(Filing.filed_at))
        ).one()
        purchases = session.scalar(
            select(func.count()).where(Transaction.direction == Direction.BUY)
        )
        return Overview(
            filings=count(Filing),
            transactions=count(Transaction),
            purchases=purchases or 0,
            companies=count(Company),
            insiders=count(Insider),
            signals=count(Signal),
            flagged=flagged,
            first_filing=first,
            last_filing=last,
        )

    return app
