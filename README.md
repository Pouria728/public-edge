# Public Edge

> One globe for the public data that professionals watch and most people never see. It stays grey
> while things are normal and takes a colour when something is not.

**Live: https://pouria728.github.io/public-edge/** · [Is everything working?](https://pouria728.github.io/public-edge/#/status)

![A short tour: the first screen, an unusual purchase with the facts for and against, Spain's figures and the 20-year test](docs/tour.gif)

[The same tour as a video](docs/tour.mp4)

## Should you copy the bosses? Not for that reason alone

- **309,321** purchases by company insiders read from SEC filings (2006 to 2026), **6,109** of them unusual.
- **72%** of 3,659 tested alerts beat 10 similar stocks around the day the news came out (95% interval 70% to 74%).
- **51%** did a year later (49% to 52%, 3,367 alerts). A coin flip: the news moves the price at once, and whoever
  buys the next day has had no advantage.

The site is built around that result: it shows what is unusual and where it comes from, and never says buy or
sell. [How it was tested](#do-these-alerts-matter-tested-on-20-years). Run again from the raw filings and prices, the test gave every
number again, to the last digit.

[![Page one of the Power BI report: 72 of 100 rise more than similar shares on the news day, 51 of 100 a year later, 60 of 100 made money and so did 60 of 100 similar ones](docs/powerbi-test.png)](powerbi/README.md)

*Page one of the [Power BI report](powerbi/README.md). Nothing to install: both pages and the DAX measures are shown there.*

## What is in this repository

| Skill | What was built | Look at |
|---|---|---|
| Data pipeline | 20 years of SEC filings (3.3 million) read once, then every weekday night by itself, with a [public record](https://pouria728.github.io/public-edge/#/status) of each night | [`update.yml`](.github/workflows/update.yml), [`alerts/`](src/public_edge/alerts) |
| SQL and data quality | Raw, clean and report tables with dbt and DuckDB, 43 tests after every update | [`warehouse/`](warehouse/README.md) |
| Dashboards | Power BI report with a star schema and DAX; a website with a globe | [`powerbi/`](powerbi/README.md), [live](https://pouria728.github.io/public-edge/) |
| Evaluation | A claim tested against a control group, with confidence intervals and a list of corrections | [`study.py`](src/public_edge/alerts/study.py) |
| Automation with AI | A daily search for causes that may only propose; every text is checked against its source | [`causes.md`](.github/causes.md), [results](reports/explanations.json) |
| Reliability | A message when a run fails, 50 random numbers checked against their source every month | [`watch.yml`](.github/workflows/watch.yml), [`numbers.yml`](.github/workflows/numbers.yml) |

## What the site shows

| Layer | What it shows | Source | Fresh |
|---|---|---|---|
| Insider buying | executives buying their own company's shares | SEC EDGAR | every weekday night |
| Funds' bets | what hedge funds hold in oil, gold, currencies and shares | CFTC | weekly |
| Big investors | what Berkshire Hathaway, Bridgewater and nine others bought and sold | SEC Form 13F | quarterly, 45 days behind |
| Shipping passages | ships through 28 straits and canals | IMF PortWatch | weekly, days behind |
| Trade flows | who sells to whom, as counted by both sides | UN Comtrade | yearly |
| World events | reported events of the last two hours | GDELT | every 15 minutes |
| Earth | earthquakes, storms, fires, volcanoes | USGS, NASA EONET | minutes to hours |
| Ports | 2,000 harbours and their ship calls | IMF PortWatch | weekly |

Four questions for investors sit around the globe: where **supply and demand** are heading (US
Census, Federal Reserve, ship traffic, trade; for Spain the statistics office INE), **where money goes** (futures positions, bank loans,
deposits, interest rates), what **big investors** do, and which free **lessons** they have left,
each linked to its original. **Ideas** lists companies and markets where several signs meet, with
the questions to ask next. It is a starting point for research, not advice.

What sets it apart is that the sources are joined. **Today in one minute** sums up all of them in a
few sentences. **Follow the chain** takes one event through the others: which ships are missing,
whether they took another route, what they usually carry, whether funds moved in those goods,
whether a storm is near. **Before you follow them** lays out, for every unusual purchase, what speaks for it, what speaks
against it and what is not known: how much the buyer already owned, whether they buy by habit, what
they paid before, who sold meanwhile, how the business does. No score: in our 20-year test, counting
these facts did not pick winners, and the page says so. **On file** gathers insider purchases, large investors' holdings, price
and accounts for any of about 12,000 US companies. The chain shows what moved together, not what
caused what.

**Earlier times** answers the next question: how often this happened before, how long it lasted and,
for oil, natural gas, the euro and the yen, what the price did in the three months after the report
was public, next to what it does in any three months. **My list** follows companies, passages,
bets, investors and countries and shows only what changed since the last look. It never leaves the
browser.

A long crisis does not fade into the background: each sea passage is also held against its older
years, so the Strait of Hormuz still counts as unusual months after its traffic collapsed.
**What moves its business** ties a company to the prices, passages and spending its industry
depends on. New insider alerts are also available as an RSS feed (`data/alerts.xml`).

Around them: market prices and company accounts (TradingView), interest rates (US Treasury), economic figures (via FRED, St. Louis Fed), country figures (World Bank), city lights and yesterday's
satellite picture (NASA GIBS). Everything opens in the same side panel, links to its original
source, and lists what else is happening nearby. The date slider moves the whole screen back up to
a year, **What changed?** puts two days side by side, and **Compare** does the same for companies. If a source does not answer, the page says so; nothing is simulated.

## What counts as unusual

| Layer | Unusual | Very unusual |
|---|---|---|
| Shipping | the week is outside the range of 95% of the weeks in the year before, and at least 10% off | also a record for the year, and at least 20% off |
| Funds' bets | outside the range of 95% of the last three years | a new three-year extreme |
| Trade | exports of $10 billion or more moved 25% in a year | 50% |
| Earthquakes | magnitude 6 | magnitude 7, or a USGS orange or red alert |
| Storms, fires | hurricane force; 25,000 acres | major hurricane; 100,000 acres |
| World events | never marked: the source is sorted by machine and too noisy to judge | |

These are plain thresholds ([`unusual.ts`](web/src/core/unusual.ts)), not predictions. Only the
insider rules below have been tested against prices.

## Insider alerts

| Rule | Shown when |
|---|---|
| Record | the largest insider purchase in the company's history on file (at least $500k) |
| Group | 3 or more insiders buy within two weeks (together at least $500k) |
| Comeback | the first insider purchase in 3 or more years (at least $250k) |
| Top executive | the CEO or CFO spends more than $1 million |

Left out: trades scheduled in advance (10b5-1 plans), share plans and offerings (several people,
same day, same price), funds and blank-check companies, newly listed companies, typing errors. A purchase reported by two people counts once.

## Do these alerts matter? Tested on 20 years

The same code that runs every night was run over 309,321 purchases (2006 to Q3 2026) and found
6,109 alerts. Each one with price history was compared with its **10 most similar stocks** on the
same day (trading volume, volatility, price level, past 3-month move). 50% is a coin flip.

| Window | Alerts that beat similar stocks | 95% interval |
|---|---|---|
| Around the day it became public | **72%** (n = 3,659) | 70% to 74% |
| Next month | 50% | 48% to 52% |
| Next 12 months | 51% (n = 3,367) | 49% to 52% |

**A similar share** is one of the 10 that were closest that day in money traded, price swings, price and
three-month move, and had no alert of their own. "Beat" means better than the middle one of the 10.

**Did they make money?** Beating similar shares and making money are different things. One year after buying:

| | Alerts | Similar shares | Gap | 95% interval, by month | 95% interval, by year |
|---|---|---|---|---|---|
| Gained | 60.4% | 59.8% | +0.7 | -1.1 to +2.4 | **-1.1 to +2.4** |
| Typical return (median) | 10.2% | 9.4% | +0.8 | -0.8 to +2.5 | **-0.8 to +2.4** |

The intervals keep each alert with its own 10 shares and draw whole months at random, because alerts of the same
month rise and fall together. One-year windows also overlap from month to month, so the last column draws
12 months in a row; that is the one to trust. Zero lies well inside, so
the gap may be pure chance: **we find no extra gain from the purchase itself.** An edge of up to about 2 points cannot be
ruled out. After one week slightly more alerts than similar shares had gained (+1.6 points, +0.2 to +2.8), but the typical
difference was 0.1%, less than trading usually costs.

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

Price history covers companies that still trade today. Those that failed or were bought are missing, so the
absolute figures (60% gained) may be too high. The comparison should suffer less, because the similar shares have the
same hole; it would still be off if bosses buy more often in companies that later disappear. We could not measure
that. No trading costs. A stock ticker can be reused by another company; it is matched to the most recent one.

## How it works

```mermaid
flowchart LR
  SEC[SEC EDGAR<br/>insider filings] --> J[Nightly job<br/>GitHub Actions, Python]
  FRED[FRED, INE<br/>economy figures] --> J
  DB20[(20-year database<br/>3.3M filings)] -- small state files --> J
  J --> F[data files in Git]
  F --> W[Website<br/>React, MapLibre]
  UN[UN Comtrade, World Bank] -- by hand --> F
  LIVE[PortWatch, CFTC, GDELT,<br/>USGS, NASA] -- read live by the browser --> W
  F --> R[(DuckDB with dbt<br/>raw, clean, report)]
  R --> T{43 data tests}
  T --> C[Power BI report]
  AI[Daily AI search<br/>for causes] -- pull request, checked by a person --> F
  J -.-> M[Watcher: message when<br/>a run fails or data is late]
```

- **One set of rules** ([`alerts/rules.py`](src/public_edge/alerts/rules.py)) for both the 20-year
  test and the nightly job, so the published numbers describe exactly what the site shows. A test
  checks that the nightly state files give the same alerts as the full history.
- **No server and no database in production.** The nightly job needs about 2 MB of CSV files.
- **SQL models** ([`warehouse/`](warehouse/README.md)): the same data as raw, clean and report tables in DuckDB,
  built with dbt and checked by 43 tests after every nightly update. Its sums match the site.
- **Power BI report** ([`powerbi/`](powerbi/README.md)): two pages on the same tables, saved as text (PBIP, TMDL, DAX).
- **Explanations are measured.** All 58 texts about sea passages were compared with their linked documents on
  28 December 2026: 53 fully supported (91%), 5 corrected ([every case](reports/explanations.json)). The judge
  was an AI too, so this is not an independent check.
- **Sources can be switched off.** If a permission falls away, `ships` or `trade` in
  [`off.json`](web/src/core/off.json) removes that part from the site and from the published files.
- **Polite to the SEC:** identifies itself and stays under the 10 requests per second limit.
- **Places:** a company's address comes from the filing itself, coordinates from open data (US ZIP
  codes; GeoNames, CC BY 4.0). An address that cannot be placed safely gets no pin.
- **Ready-made parts:** [MapLibre](https://maplibre.org) globe with
  [OpenFreeMap](https://openfreemap.org) tiles (© OpenMapTiles, © OpenStreetMap contributors),
  [Mantine](https://mantine.dev) components, charts and search,
  [TanStack](https://tanstack.com) Query and Virtual, Zustand, react-resizable-panels.
- **Sea routes:** [searoute-ts](https://github.com/mayurrawte/searoute-ts) (MIT) with the sea lanes of
  [Eurostat SeaRoute](https://github.com/eurostat/searoute) (EUPL-1.2), used unchanged. A route is the
  shortest way on that map, not the track of a ship.

Python (pandas, SQLAlchemy, FastAPI, Typer), React + TypeScript + Vite, Docker, GitHub Actions.

### The tables

```mermaid
flowchart LR
  subgraph raw [Raw: files as they are]
    B[buys, sales] ~~~ CO[companies] ~~~ AF[alerts] ~~~ EV[20-year test]
  end
  subgraph clean [Clean: real types, one row per thing]
    CT[clean_trades] ~~~ CC[clean_companies] ~~~ CA[clean_alerts]
  end
  subgraph report [Report: star schema]
    FT[fact_trades] --- DC[dim_company]
    FT --- DD[dim_date]
    RA[report_alerts] --- DC
    RT[report_alert_test, report_profit]
  end
  B --> CT --> FT
  CO --> CC --> DC
  AF --> CA --> RA
  EV --> RT
```

The tests check, among others, that every purchase on the website is in the filings with the same date and value, that
no trade lies in the future, that no month of 20 years is missing and that nothing is lost between the layers.
[All of them](warehouse/README.md).

## Decisions, and why

| Decision | Why | The price of it |
|---|---|---|
| Compare with 10 similar shares, not with the S&P 500 | A few giants drive the index, so the typical share loses to it whatever the bosses do. The first version got this wrong | Companies that no longer trade are missing |
| No score and no "buy" | Counting the good signs did not pick winners in our own test | Less exciting than a score |
| Files in Git instead of a server | Free, every night can be read and undone, nothing to keep running | Data is as fresh as the last run; not for large tables |
| One writer per file | The nightly job alone writes [these files](.github/nightly-files.txt), and a check refuses them from anyone else. Before, people and the job wrote the same file and collided | A change of the rules shows on the site only after the job has run |
| AI may propose, never publish | An invented cause would cost more trust than a missing one. "We do not know" is allowed | A person has to read each proposal |
| Say when data is late | A quiet page with old numbers looks right and is wrong | The site sometimes admits that a source is down |

## Run it yourself

```bash
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
cp .env.example .env                                # put your own name and email in it
pytest

public-edge alerts-update        # new filings from SEC EDGAR -> web/public/data/feed.json
public-edge world-update         # trade and country figures, about 30 minutes
cd web && npm install && npm run dev
npm test && npm run build && npm run test:browser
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

The goal, what counts as finished and the order of work are in [`ROADMAP.md`](ROADMAP.md).

## Disclaimer

Educational research, not investment advice. MIT license. What the site keeps, who sees a visit and whose
data it shows: [Privacy and legal](https://pouria728.github.io/public-edge/#/privacy).
