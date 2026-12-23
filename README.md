# Public Edge

> When company bosses do something unusual with their own money, you see it here, in one plain
> sentence.

**Live: https://pouria728.github.io/public-edge/**

Directors and executives of US companies must report their own trades to the SEC, usually within
two days. The reports are public, but there are hundreds a day and they are hard to read, so
professionals use them and most people never do. Public Edge reads all of them every weekday and
shows only the few that are unusual:

> **The CEO of Uber Technologies bought $10.0 million of the company's stock**
> Biggest insider purchase at this company in our records (before: $9.0 million)

About 6 of these appear per week.

## What counts as unusual

| Rule | Shown when |
|---|---|
| Record | the largest insider purchase in the company's history on file (at least $500k) |
| Group | 3 or more insiders buy within two weeks (together at least $500k) |
| Comeback | the first insider purchase in 3 or more years (at least $250k) |
| Top executive | the CEO or CFO spends more than $1 million |

Left out: trades scheduled in advance (10b5-1 plans), share plans and offerings (several people,
same day, same price), funds and blank-check companies, newly listed companies, typing errors.

## Do these alerts matter? Tested on 20 years

The same code that runs every night was run over 309,321 purchases (2006 to Q3 2026) and found
6,139 alerts. Each one with price history was compared with its **10 most similar stocks** on the
same day (trading volume, volatility, price level, past 3-month move). 50% is a coin flip.

| Window | Alerts that beat similar stocks | 95% interval |
|---|---|---|
| Around the day it became public | **72%** (n = 3,674) | 70% to 74% |
| Next month | 50% | 48% to 52% |
| Next 12 months | 51% (n = 3,381) | 49% to 52% |

- **The news moves the price, and it does so at once.** The result holds in 2007-2018 (70%) and in
  2019-2026 (74%).
- **Buying the next day has had no advantage.** An alert is a reason to look closer, not to buy.
- **Insider sales are not shown.** In a similar test prices barely reacted to them.

All numbers, per rule and period: [`reports/alert_evidence.json`](reports/alert_evidence.json).

### Corrections to earlier versions of this page

Better controls changed two earlier conclusions, and I would rather say so than delete them:

1. *"The typical insider signal loses to the S&P 500."* True, but misleading: the typical **stock**
   loses to the S&P 500, because a few giants drive the index. Against similar stocks the result is
   a coin flip, neither good nor bad.
2. *"When insiders across the whole market buy unusually, the S&P 500 was higher a year later 9
   times out of 9 (+27% on average)."* Also true, but the same happened after 96% of **all** months
   in which the market was at least 5% below its high (+22% on average). Insiders buy after falls;
   most of the effect is the rebound. The site now shows this measure only as context.

### Limits

Price history covers companies that still trade today, so failed companies are missing. No trading
costs. A stock ticker can be reused by another company; it is matched to the most recent one.

## How it works

```
SEC EDGAR ──(GitHub Actions, every weekday night)──> parse Form 4 ──> alert rules ──> feed.json ──> website
                                                                          ▲
20-year database (3.3M filings) ──> small state files (data/feed) ────────┘
```

- **One set of rules** ([`alerts/rules.py`](src/public_edge/alerts/rules.py)) for both the 20-year
  test and the nightly job, so the published numbers describe exactly what the site shows. A test
  checks that the nightly state files give the same alerts as the full history.
- **No server and no database in production.** The nightly job needs about 2 MB of CSV files.
- **Polite to the SEC:** identifies itself and stays under the 10 requests per second limit.
- **Seen from above:** every alert is a beam of light on the company's home city. The address comes
  from the filing itself; coordinates come from open data (US ZIP codes, GeoNames), and an address
  that cannot be placed safely gets no pin.
- **Ready-made UI:** [react-globe.gl](https://github.com/vasturiano/react-globe.gl) (three.js),
  [Mantine](https://mantine.dev) components and charts, TradingView's price widget. Earth at night:
  NASA. City coordinates: GeoNames, CC BY 4.0.

Python (pandas, SQLAlchemy, FastAPI, Typer), React + TypeScript + Vite, Docker, GitHub Actions.

## Run it yourself

```bash
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
cp .env.example .env                                # put your own name and email in it
pytest

public-edge alerts-update        # new filings from SEC EDGAR -> web/public/data/feed.json
cd web && npm install && npm run dev
```

<details>
<summary>Rebuild the 20-year study from scratch</summary>

```bash
public-edge sec-download --end 2026q3    # 83 zip files, ~400 MB
public-edge sec-ingest                   # ~20 minutes, safe to re-run
public-edge build-signals                # data-quality checks
public-edge alerts-seed                  # writes data/feed/
public-edge alerts-study --prices FILE   # needs Stooq's U.S. daily bulk file
```

Prices came from Stooq (personal use only, not redistributed here).
</details>

Earlier research in this repository: [cluster-buy backtest](reports/backtest_cluster_buy_us.md) and
[filter study](reports/signal_filters_us.md). Both compare with the S&P 500 only; see correction 1.

## Next

Spain (CNMV), then other signals that most people ignore, each tested the same way before it is shown.

## Disclaimer

Educational research, not investment advice. MIT license.
