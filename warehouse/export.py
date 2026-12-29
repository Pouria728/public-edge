"""Writes the report tables as CSV files, for Power BI, Excel or anything else: python export.py"""

from pathlib import Path

import duckdb

HERE = Path(__file__).parent
TABLES = (
    "dim_company",
    "dim_date",
    "fact_trades",
    "report_group_buying",
    "report_monthly",
    "report_alert_test",
    "report_alerts",
    "report_test_size",
)

out = HERE / "target" / "report"
out.mkdir(parents=True, exist_ok=True)
with duckdb.connect(str(HERE / "target" / "public_edge.duckdb"), read_only=True) as db:
    for table in TABLES:
        path = (out / f"{table}.csv").as_posix()
        rows = db.execute(f"copy main_report.{table} to '{path}' (header)").fetchone()[0]
        print(f"{table}: {rows:,} rows")

# A smaller copy for the Power BI report, which reads it from GitHub: unplanned purchases, no names.
# Like the website it leaves out values above $500 million: nearly all are typing errors in filings.
small = HERE.parent / "powerbi" / "data"
small.mkdir(parents=True, exist_ok=True)
QUERIES = {
    "purchases": """
        select company_id, traded_on, filed_on, person_id, round(value_usd) as value_usd
        from main_report.fact_trades
        where side = 'buy' and not is_planned and value_usd <= 500000000
        order by filed_on, trade_key""",
    "companies": """
        select company_id, ticker, company_name, state, division from main_report.dim_company
        where company_id in (select company_id from main_report.fact_trades where side = 'buy')
        order by company_id""",
    "months": """
        select month || '-01' as month, buyers, sellers, buyers_per_seller, usual_year_before
        from main_report.report_monthly order by month""",
    "alert_test": """
        select * from main_report.report_alert_test order by rule_name, years, time_order""",
    "alerts": "select * from main_report.report_alerts order by alert_on, alert_id",
    "test_size": "select * from main_report.report_test_size",
}
with duckdb.connect(str(HERE / "target" / "public_edge.duckdb"), read_only=True) as db:
    for name, query in QUERIES.items():
        db.execute(f"copy ({query}) to '{(small / f'{name}.csv').as_posix()}' (header)")
