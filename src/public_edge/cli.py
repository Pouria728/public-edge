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


@app.command("export-site")
def export_site(
    out: Path = typer.Option(Path("web/public/data"), help="Where the dashboard reads its data"),
) -> None:
    """Write the dashboard's JSON files (public SEC data + aggregated results only)."""
    from public_edge.export import export_site_data

    stats = export_site_data(make_engine(), out)
    typer.echo(f"exported {stats['signals']:,} signals to {out}")


@app.command()
def serve(host: str = "127.0.0.1", port: int = 8000) -> None:
    """Run the HTTP API (docs at /docs)."""
    import uvicorn

    uvicorn.run("public_edge.api.app:create_app", factory=True, host=host, port=port)


if __name__ == "__main__":
    app()
