# Public Edge

> The same public data professional investors watch, in language anyone can read,
> with honest evidence of whether it actually works.

**Live dashboard: https://pouria728.github.io/public-edge/**

Company insiders, large funds and short sellers must disclose what they do with their money.
These filings are **public and free**, but they are scattered across regulator websites, buried in
XML and PDF files, and hard to interpret. Professionals read them; most ordinary investors never do.

**Public Edge** collects these filings, cleans them, and turns them into clear signals, then
measures, with 20 years of data, whether an ordinary person acting *after* the information
becomes public could actually have profited.

## The question this project answers

> Can an ordinary investor, acting only after a disclosure is public, earn excess returns
> by following insider buying? Does the answer differ between the US and Spain?

## Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 | Project foundation: schema (multi-market), Docker, tests, CI | ✅ |
| 2 | US insider trades: SEC Form 3/4/5 data sets (2006 →) | ✅ |
| 3 | Data-quality checks + cluster-buy signals | ✅ |
| 4 | Backtest: returns after the **public filing date** vs the S&P 500 | ✅ |
| 5 | API (FastAPI) + dashboard (React), live on GitHub Pages | ✅ |
| 6 | Spain (CNMV): managers' transactions, short positions, fund holdings | |
| 7 | AI layer: plain-language summaries with source links, MCP server, weekly brief | |

## The radar

The dashboard's home page is an **insider radar**: each month, what share of company
executives and directors who traded their own stock were *buyers*, compared with the
previous 5 years. When the share jumps far above normal (2+ standard deviations), the radar
lights up.

Since 2009 it lit up 9 times (March 2009, March 2020, April 2025, ...). The S&P 500 was
higher 12 months later **every time**, by +27% on average, versus +12% after an ordinary
month. Nine alerts is a small sample, so this is shown as a historical pattern, not a
forecast.

## Headline result

> **Following insider cluster buys looked profitable on average, but the typical signal lost
> to the S&P 500, and in 2021-2026 the edge disappeared.**

Buying at the close of the first trading day after a cluster became public and holding
12 months ([full report](reports/backtest_cluster_buy_us.md)):

| Period | Signals measured | Mean excess vs S&P 500 | Median excess | Signals that beat S&P 500 |
|---|---|---|---|---|
| 2006-2026 | 5,549 | +11.2% | -3.9% | 45% |
| 2006-2010 | 1,002 | +30.4% | +3.2% | 53% |
| 2021-2026 | 1,853 | -1.8% | -13.8% | 37% |

- The average is driven by a few extreme winners: capping the top and bottom 1% of results
  cuts the 12-month average from +11.2% to +7.4%.
- Only 46% of signals could be measured: the free price source lacks most delisted
  companies, which usually biases results **upwards**. The real numbers are probably worse.
- This matches recent research finding that most of the gain happens *before* the public
  can act. For an ordinary investor, "insiders are buying" is not, by itself, an edge today.

### Can a smarter filter rescue the signal?

[Filter study](reports/signal_filters_us.md): 111 groups (company size, prior price move,
amount bought, filing speed, CEO/CFO involvement, and pairs of these) were tested. Each was
chosen on **2006-2018** data and then checked on **2019-2026** data it had never seen.

- **No single filter survived.** Every group's typical signal lost to the S&P 500 in 2019-2026.
- **Not a small-cap effect.** Compared with the Russell 2000 small-company index instead,
  the 2019-2026 typical signal still lost about 8%.
- **The one lead:** insiders buying after their stock had already fallen more than 20% vs the
  market (without the CEO/CFO) beat the market in both periods, but only just (+0.9% median
  in 2019-2026), and 1 survivor out of 111 tests is about what chance alone produces.

## What the data shows so far

From 20 years of SEC filings (Q1 2006 to Q3 2026):

| | |
|---|---|
| Filings loaded | 3,312,697 |
| Transactions | 7,353,707 |
| Open-market purchases by insiders | 867,331 |
| Companies / insiders | 17,807 / 210,576 |
| Cluster-buy signals (3+ insiders, 30 days) | 11,959 |

**Raw filings are noisy. Three examples found while building this:**

- **Fake clusters.** 160,556 "purchases" were made by 5+ insiders of the same company on the
  same day at the same price: employee stock plans, not decisions. In Sept 2026 one large chip
  maker shows 31 executives "buying" about $4,000 each. Without this filter it would look like
  the strongest signal of the quarter.
- **Typing errors in official data.** 1,961 transactions are worth more than $5 billion each,
  and 3,308 have a price 20x away from the company's normal price that year. One 2006 filing
  reports a price of $935,000 per share: the total value was typed in the price column.
- **Planned sales.** In Q3 2026, about half of all filings with sales were made under
  pre-arranged 10b5-1 plans, which say nothing about the insider's view.
- **The public sees it late.** On average a cluster becomes fully public **14 days** after the
  first insider bought. Every backtest here starts from the public date.

## Design decisions

- **One schema, many markets.** Every table carries a `market` column (`US`, `ES`, ...). A new
  market is a new ingest module, not a schema change.
- **Public date, not trade date.** Backtests start from `filed_at`, the moment the information
  became public, because that is when an ordinary investor could act.
- **Signals are not all equal.** Option exercises, grants and pre-planned (Rule 10b5-1) sales are
  stored but flagged, so they do not appear as fake signals.

## Quick start

```bash
# 1. Start Postgres
docker compose up -d db

# 2. Install (Python 3.11+)
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -e ".[dev]"

# 3. Configure and create tables
cp .env.example .env               # Windows: copy .env.example .env
public-edge init-db

# 4. Load SEC data and build signals
public-edge sec-download --end 2026q3   # ~83 zip files, ~400 MB
public-edge sec-ingest                  # ~20 minutes, idempotent
public-edge build-signals               # quality checks + cluster buys, ~20 seconds
# prices: download the U.S. daily ASCII zip from https://stooq.com/db/h/ (personal use only)
public-edge prices-load --source data/raw/prices/stooq_d_us_txt.zip
public-edge backtest                    # writes reports/backtest_cluster_buy_us.md
public-edge filter-study                # writes reports/signal_filters_us.md
public-edge export-site                 # JSON for the dashboard (public data + aggregates only)
public-edge serve                       # API at http://127.0.0.1:8000/docs

# 6. Dashboard (React + TypeScript + Recharts)
cd web && npm install && npm run dev

# 5. Run tests
pytest
```

## Data sources

| Source | Data | Access |
|---|---|---|
| SEC EDGAR | Insider transactions (Forms 3, 4, 5) | Quarterly data sets + EDGAR API |
| Stooq | Daily adjusted prices, U.S. stocks and ETFs | Free bulk file, personal use only (not redistributed here) |
| CNMV (Spain) | Managers' transactions, net short positions, fund portfolios | Public registers and download files |

All data comes from official public sources. The regulators do not guarantee its accuracy and
neither does this project.

## Disclaimer

Public Edge is an educational and research project. It provides information, not investment
advice. Past results do not guarantee future returns.

## License

MIT
