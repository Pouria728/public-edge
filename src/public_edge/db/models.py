"""Database schema.

Design rule: every table that holds market data has a `market` column ("US", "ES", ...).
Adding a new market (Spain's CNMV, other EU regulators) means adding a new ingest module,
not changing the schema.
"""

from __future__ import annotations

import enum
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Numeric,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class Market(enum.StrEnum):
    US = "US"  # SEC EDGAR
    ES = "ES"  # CNMV (Spain)


class Direction(enum.StrEnum):
    """What the transaction means economically. Raw codes (e.g. SEC 'P', 'S', 'M') are kept too."""

    BUY = "BUY"  # open-market or private purchase with the insider's own money
    SELL = "SELL"  # open-market or private sale
    OTHER = "OTHER"  # grants, option exercises, gifts, tax withholding... usually not a signal


class Company(Base):
    __tablename__ = "companies"
    __table_args__ = (UniqueConstraint("market", "external_id", name="uq_company_market_ext"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    market: Mapped[Market] = mapped_column(Enum(Market, native_enum=False, length=8))
    # SEC CIK for US, LEI or CNMV id for Spain.
    external_id: Mapped[str] = mapped_column(String(64))
    ticker: Mapped[str | None] = mapped_column(String(16), index=True)
    name: Mapped[str] = mapped_column(String(255))

    filings: Mapped[list[Filing]] = relationship(back_populates="company")


class Insider(Base):
    __tablename__ = "insiders"
    __table_args__ = (UniqueConstraint("market", "external_id", name="uq_insider_market_ext"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    market: Mapped[Market] = mapped_column(Enum(Market, native_enum=False, length=8))
    # SEC reporting-owner CIK for US; for Spain a normalised name is used until a better id exists.
    external_id: Mapped[str] = mapped_column(String(128))
    name: Mapped[str] = mapped_column(String(255))


class Filing(Base):
    """One public notification (SEC Form 4, CNMV directivos notification, ...)."""

    __tablename__ = "filings"
    __table_args__ = (
        UniqueConstraint("market", "accession_number", name="uq_filing_market_accession"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    market: Mapped[Market] = mapped_column(Enum(Market, native_enum=False, length=8))
    # SEC accession number or CNMV registration number.
    accession_number: Mapped[str] = mapped_column(String(64))
    form_type: Mapped[str] = mapped_column(String(16))
    # When the information became PUBLIC. Every backtest starts from this moment,
    # never from the trade date: that is the honest "what could an ordinary person do" view.
    filed_at: Mapped[date] = mapped_column(Date, index=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)
    # True when the trade was made under a pre-arranged plan (SEC Rule 10b5-1): not a signal.
    # None when the filing does not say.
    is_planned_trade: Mapped[bool | None] = mapped_column(Boolean)
    source_url: Mapped[str | None] = mapped_column(String(512))
    ingested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    company: Mapped[Company] = relationship(back_populates="filings")
    owners: Mapped[list[FilingOwner]] = relationship(
        back_populates="filing", cascade="all, delete-orphan"
    )
    transactions: Mapped[list[Transaction]] = relationship(
        back_populates="filing", cascade="all, delete-orphan"
    )


class FilingOwner(Base):
    """A reporting person on a filing, with their role at that time.

    One filing can have several owners (e.g. a fund and its general partner filing jointly).
    For signal detection a joint filing counts once.
    """

    __tablename__ = "filing_owners"

    filing_id: Mapped[int] = mapped_column(
        ForeignKey("filings.id", ondelete="CASCADE"), primary_key=True
    )
    insider_id: Mapped[int] = mapped_column(ForeignKey("insiders.id"), primary_key=True)
    is_director: Mapped[bool] = mapped_column(Boolean, default=False)
    is_officer: Mapped[bool] = mapped_column(Boolean, default=False)
    is_ten_percent_owner: Mapped[bool] = mapped_column(Boolean, default=False)
    is_other: Mapped[bool] = mapped_column(Boolean, default=False)
    officer_title: Mapped[str | None] = mapped_column(String(255))

    filing: Mapped[Filing] = relationship(back_populates="owners")
    insider: Mapped[Insider] = relationship()


class Transaction(Base):
    __tablename__ = "transactions"
    __table_args__ = (Index("ix_tx_trade_date_direction", "trade_date", "direction"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    filing_id: Mapped[int] = mapped_column(ForeignKey("filings.id", ondelete="CASCADE"))
    trade_date: Mapped[date] = mapped_column(Date)
    raw_code: Mapped[str] = mapped_column(String(8))  # e.g. SEC transaction code "P"
    direction: Mapped[Direction] = mapped_column(Enum(Direction, native_enum=False, length=8))
    shares: Mapped[Decimal | None] = mapped_column(Numeric(20, 4))
    price: Mapped[Decimal | None] = mapped_column(Numeric(20, 6))
    shares_owned_after: Mapped[Decimal | None] = mapped_column(Numeric(20, 4))
    currency: Mapped[str] = mapped_column(String(3), default="USD")

    filing: Mapped[Filing] = relationship(back_populates="transactions")

    @property
    def value(self) -> Decimal | None:
        if self.shares is None or self.price is None:
            return None
        return self.shares * self.price


class TransactionFlag(Base):
    """A data-quality problem found in a transaction. Flagged rows are kept but never used
    for signals, so every exclusion is visible and explainable."""

    __tablename__ = "transaction_flags"

    transaction_id: Mapped[int] = mapped_column(
        ForeignKey("transactions.id", ondelete="CASCADE"), primary_key=True
    )
    flag: Mapped[str] = mapped_column(String(32), primary_key=True)
    detail: Mapped[str | None] = mapped_column(String(255))


class Signal(Base):
    """A detected event, e.g. several insiders buying the same stock within a few weeks."""

    __tablename__ = "signals"
    __table_args__ = (Index("ix_signal_kind_date", "kind", "signal_date"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    market: Mapped[Market] = mapped_column(Enum(Market, native_enum=False, length=8))
    kind: Mapped[str] = mapped_column(String(32))  # e.g. "cluster_buy"
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)
    first_trade_date: Mapped[date] = mapped_column(Date)
    last_trade_date: Mapped[date] = mapped_column(Date)
    # The day the signal became visible to the public: the backtest starts here.
    signal_date: Mapped[date] = mapped_column(Date)
    n_insiders: Mapped[int] = mapped_column()
    total_value: Mapped[Decimal] = mapped_column(Numeric(20, 2))
    includes_ceo_or_cfo: Mapped[bool] = mapped_column(Boolean, default=False)

    company: Mapped[Company] = relationship()


class DailyPrice(Base):
    __tablename__ = "daily_prices"

    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    close: Mapped[Decimal] = mapped_column(Numeric(20, 6))
    adj_close: Mapped[Decimal | None] = mapped_column(Numeric(20, 6))
    volume: Mapped[int | None] = mapped_column()
