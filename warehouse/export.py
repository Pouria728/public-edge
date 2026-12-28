"""Writes the report tables as CSV files, for Power BI, Excel or anything else: python export.py"""

from pathlib import Path

import duckdb

HERE = Path(__file__).parent
TABLES = ("dim_company", "dim_date", "fact_trades", "report_group_buying", "report_monthly")

out = HERE / "target" / "report"
out.mkdir(parents=True, exist_ok=True)
with duckdb.connect(str(HERE / "target" / "public_edge.duckdb"), read_only=True) as db:
    for table in TABLES:
        path = (out / f"{table}.csv").as_posix()
        rows = db.execute(f"copy main_report.{table} to '{path}' (header)").fetchone()[0]
        print(f"{table}: {rows:,} rows")
