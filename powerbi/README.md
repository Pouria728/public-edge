# The Power BI report

Two pages built from the same tables as the [database](../warehouse/README.md).

| 20-year test | Who is buying |
|---|---|
| ![Did copying insiders pay? 72% did better on the news day, 51% a year later](../docs/powerbi-test.png) | ![People who bought, by kind of business and company](../docs/powerbi-buying.png) |

**To open it:** install the free Power BI Desktop, download this repository, open `PublicEdge.pbip` and press
**Refresh now**. If it asks how to connect, choose **Anonymous**: the tables are public and need no password.

- The report is saved as text (PBIP: TMDL for the model, JSON for the pages), so every change can be read on GitHub.
- The model is a small star: purchases linked to companies, with the measures written in DAX.
- `data/` is a copy made by `warehouse/export.py`. It is **not** renewed every night; page two shows the date of
  its newest filing.
- Values above $500 million are left out, as on the website: nearly all are typing errors in filings.
- Purchases only. Older sales are kept just for some companies, so the two must not be compared.
