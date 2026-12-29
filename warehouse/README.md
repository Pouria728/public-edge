# The database behind the numbers

The nightly job writes plain CSV files. This folder turns them into a small database in three layers, with
[dbt](https://docs.getdbt.com) and [DuckDB](https://duckdb.org). Everything is SQL, and it runs in a few seconds.

| Layer | What is in it | Rule |
|---|---|---|
| **raw** | The files, read as they are | Nothing is changed, every column is text |
| **clean** | `clean_trades`, `clean_companies`, `clean_alerts` | Real types, one spelling, one row per thing |
| **report** | `fact_trades`, `dim_company`, `dim_date`, `report_group_buying`, `report_monthly`, `report_alert_test`, `report_alerts`, `report_profit`, `report_test_size` | A star schema, used by the [Power BI report](../powerbi/README.md) |

**Quality tests** run with every build. Besides unique keys and links between tables, they check that

- every purchase shown on the website is in the filings, with the same date and value;
- no trade is dated after its filing or in the future;
- no purchase is without an amount, and at most one sale in a thousand has no price;
- no month of the last twenty years is missing;
- every trade with a price reaches the report;
- the gap in the 20-year test lies inside its own interval and agrees with the table beside it.

```
pip install -r requirements.txt
dbt build --profiles-dir .     # builds the tables and runs every test
python export.py               # writes the report tables to target/report, and a small copy to powerbi/data
```

**Read with care:** older sales are only kept for companies whose insiders also bought. So do not compare the
sum of sales with the sum of purchases. `report_monthly` counts all buyers and sellers, and can be compared.

The website itself does not need this database. If a test fails, a public report opens on GitHub.
