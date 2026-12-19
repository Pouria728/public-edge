"""Command-line entry point: `public-edge --help`."""

import typer
from sqlalchemy import inspect

from public_edge import __version__
from public_edge.db.session import init_db, make_engine

app = typer.Typer(help="Public Edge command-line tools.", no_args_is_help=True)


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


if __name__ == "__main__":
    app()
