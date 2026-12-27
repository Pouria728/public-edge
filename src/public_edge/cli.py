"""Command-line entry point: `public-edge --help`."""

import logging
from pathlib import Path

import typer
from sqlalchemy import inspect

from public_edge import __version__
from public_edge.backtest import event_study, filters, report
from public_edge.config import get_settings
from public_edge.db.session import init_db, make_engine, session_scope
from public_edge.ingest import sec_form345, stooq_prices
from public_edge.signals import clusters, quality

app = typer.Typer(help="Public Edge command-line tools.", no_args_is_help=True)
RAW_DIR = Path("data/raw/sec")


@app.callback()
def _setup(verbose: bool = typer.Option(False, "--verbose", "-v")) -> None:
    logging.basicConfig(
        level=logging.DEBUG if verbose else logging.INFO, format="%(levelname)s %(message)s"
    )


@app.command()
def version() -> None:
    """Print the installed version."""
    typer.echo(__version__)


@app.command("init-db")
def init_db_command() -> None:
    """Create the database tables."""
    engine = make_engine()
    init_db(engine)
    tables = sorted(inspect(engine).get_table_names())
    typer.echo(f"Database ready. Tables: {', '.join(tables)}")


@app.command("sec-download")
def sec_download(
    start: str = typer.Option(sec_form345.FIRST_QUARTER, help="First quarter, e.g. 2006q1"),
    end: str = typer.Option(..., help="Last quarter, e.g. 2026q3"),
    dest: Path = typer.Option(RAW_DIR, help="Where to store the zip files"),
) -> None:
    """Download SEC insider-transaction data sets (one zip per quarter)."""
    user_agent = get_settings().sec_user_agent
    for quarter in sec_form345.quarter_range(start, end):
        try:
            sec_form345.download_quarter(quarter, dest, user_agent)
        except FileNotFoundError as exc:
            typer.echo(f"skip {quarter}: {exc}", err=True)
        except sec_form345.SecBlockedError as exc:
            typer.echo(f"Stopped at {quarter}: {exc}", err=True)
            raise typer.Exit(1) from exc


@app.command("sec-ingest")
def sec_ingest(
    source: Path = typer.Option(RAW_DIR, help="A quarterly zip, or a folder of them"),
) -> None:
    """Load downloaded SEC data sets into the database. Safe to re-run."""
    files = sorted(source.glob("*_form345.zip")) if source.is_dir() else [source]
    if not files:
        raise typer.BadParameter(f"No *_form345.zip files in {source}")
    engine = make_engine()
    init_db(engine)
    for path in files:
        with session_scope(engine) as session:
            stats = sec_form345.load_filings(session, sec_form345.parse_dataset(path))
        typer.echo(
            f"{path.name}: +{stats.filings_added} filings, "
            f"+{stats.transactions_added} transactions, {stats.filings_skipped} already loaded"
        )


@app.command("build-signals")
def build_signals() -> None:
    """Run data-quality checks, then detect cluster buys. Safe to re-run."""
    engine = make_engine()
    init_db(engine)
    flagged = quality.run_quality_checks(engine)
    for flag, n in sorted(flagged.items()):
        typer.echo(f"flagged {n:>8} transactions: {flag}")
    n_signals = clusters.build_cluster_signals(engine)
    typer.echo(f"cluster-buy signals: {n_signals}")


@app.command("prices-load")
def prices_load(
    source: Path = typer.Option(
        Path("data/raw/prices/stooq_d_us_txt.zip"), help="Stooq U.S. daily ASCII zip"
    ),
) -> None:
    """Load daily prices for companies with signals, plus the SPY benchmark."""
    engine = make_engine()
    init_db(engine)
    stats = stooq_prices.load_prices(engine, source)
    typer.echo(
        f"prices: {stats['matched']:,} of {stats['companies']:,} companies matched, "
        f"{stats['rows']:,} daily rows"
    )


@app.command()
def backtest(
    out: Path = typer.Option(Path("reports/backtest_cluster_buy_us.md"), help="Report path"),
) -> None:
    """Event study of cluster-buy signals vs the S&P 500. Writes a Markdown report."""
    engine = make_engine()
    results = event_study.run_event_study(engine)
    path = report.write_report(results, out, "Backtest: insider cluster buys, US (2006-2026)")
    typer.echo(event_study.summarize(results).to_string(index=False))
    typer.echo(f"report written to {path}")


@app.command("filter-study")
def filter_study(
    out: Path = typer.Option(Path("reports/signal_filters_us.md"), help="Report path"),
) -> None:
    """Which kinds of cluster buys still beat the market? Discovery vs holdout periods."""
    df = filters.run_filter_study(make_engine())
    path = filters.write_filter_report(df, out)
    typer.echo(f"{len(df):,} measured signals; report written to {path}")


@app.command()
def serve(host: str = "127.0.0.1", port: int = 8000) -> None:
    """Run the HTTP API (docs at /docs)."""
    import uvicorn

    uvicorn.run("public_edge.api.app:create_app", factory=True, host=host, port=port)


FEED_DIR = Path("data/feed")
EVIDENCE = Path("reports/alert_evidence.json")


@app.command("alerts-seed")
def alerts_seed() -> None:
    """One-time: distil the 20-year database into the small files in data/feed/."""
    from public_edge.alerts.seed import seed

    typer.echo(seed(make_engine(), RAW_DIR, FEED_DIR))


@app.command("alerts-study")
def alerts_study(
    prices: Path = typer.Option(Path("data/raw/prices/stooq_d_us_txt.zip"), help="Stooq zip"),
) -> None:
    """Test the alert rules on 20 years of prices. Writes reports/alert_evidence.json."""
    from public_edge.alerts.study import run_study

    typer.echo(run_study(make_engine(), prices, EVIDENCE).to_string(index=False))


@app.command("alerts-update")
def alerts_update(
    out: Path = typer.Option(Path("web/public/data/feed.json"), help="Feed used by the website"),
    fetch: bool = typer.Option(True, help="Collect new filings from SEC EDGAR first"),
) -> None:
    """Collect new filings, find unusual purchases and write the website's feed."""
    import json
    from datetime import UTC, datetime

    from public_edge.alerts import bigmoney, case, economy, feed
    from public_edge.alerts.edgar_daily import Edgar

    today = datetime.now(UTC).date()
    state = feed.State(FEED_DIR)
    if fetch:
        edgar = Edgar(get_settings().sec_user_agent)
        days = feed.update(state, edgar, today)
        typer.echo(f"collected {days} new days, {feed.fill_places(state, edgar)} new addresses")
        try:  # a nice extra: it may never stop the alerts
            typer.echo(f"{feed.fill_industries(state, edgar)} new industry codes")
        except (OSError, RuntimeError, ValueError) as exc:
            typer.echo(f"industry codes left for tomorrow: {exc}")
    big = bigmoney.update(FEED_DIR / "bigmoney.json", edgar if fetch else None, today)
    big["economy"] = economy.update(FEED_DIR / "economy.json", today)
    data = feed.export(state, json.loads(EVIDENCE.read_text(encoding="utf-8")), today)
    economy.update_prices(out.with_name("prices.json"))
    economy.update_goods(out.with_name("goods.json"))
    listed = feed.companies(state)
    known = [row[0] for row in listed["companies"].values()]
    big["investors"] = bigmoney.with_full_names(big["investors"], known)
    feed.write_json(data | big, out)
    shown = {a["id"] for a in data["alerts"]}
    alerts = [
        a for a in state.alerts().to_dict("records") if f"{a['cik']}-{a['date']:%Y%m%d}" in shown
    ]
    newest = list(dict.fromkeys(a["cik"] for a in reversed(alerts)))
    try:  # may never stop the alerts
        books = case.update_books(FEED_DIR / "books.json", edgar if fetch else None, newest, today)
    except (OSError, RuntimeError) as exc:
        typer.echo(f"company books left for tomorrow: {exc}")
        books = case.update_books(FEED_DIR / "books.json", None, newest, today)
    feed.write_json(case.export(state, alerts, books), out.with_name("cases.json"))
    feed.write_json(listed, out.with_name("companies.json"))
    feed.write_json(feed.purchases(state), out.with_name("purchases.json"))
    out.with_name("alerts.xml").write_text(feed.rss(data), encoding="utf-8")
    typer.echo(f"{len(data['alerts'])} alerts, data through {data['data_through']}")


@app.command("alerts-collect")
def alerts_collect(
    minutes: int = typer.Option(15, help="Stop after about this long; the next call goes on"),
) -> None:
    """Only collect missing days, in short rounds, so the workflow can save between them."""
    import time
    from datetime import UTC, datetime

    from public_edge.alerts import case, feed
    from public_edge.alerts.edgar_daily import Edgar

    state = feed.State(FEED_DIR)
    edgar = Edgar(get_settings().sec_user_agent)
    started = time.monotonic()
    days = feed.update(state, edgar, datetime.now(UTC).date(), budget_s=minutes * 60)
    try:  # may never stop the alerts
        feed.exact_prices(state, edgar, minutes * 60 - (time.monotonic() - started))
        case.read_missing_sales(state, edgar, minutes * 60 - (time.monotonic() - started))
    except (OSError, RuntimeError) as exc:
        typer.echo(f"older reports left for the next run: {exc}")
    typer.echo(f"collected {days} days, now through {max(state.days)}")


@app.command("world-update")
def world_update(
    latest: int = typer.Option(..., help="Newest trade year to look for, e.g. 2025"),
    out: Path = typer.Option(Path("web/public/data/world.json")),
) -> None:
    """Refresh the country snapshot (UN Comtrade and World Bank). Takes about half an hour."""
    from public_edge.trade import world

    data = world.update(out, latest)
    typer.echo(f"{len(data['trade'])} countries with trade partners")


if __name__ == "__main__":
    app()
