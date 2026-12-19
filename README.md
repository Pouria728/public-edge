# Public Edge

> The same public data professional investors watch, in language anyone can read,
> with honest evidence of whether it actually works.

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
| 2 | US insider trades: SEC Form 3/4/5 data sets (2006 →) + daily filings | ⏳ |
| 3 | Signals: cluster buying, filtering of pre-planned (10b5-1) trades | |
| 4 | Backtest: returns after the **public filing date**, buys vs sells, cluster vs single, small vs large caps | |
| 5 | API (FastAPI) + dashboard (React), live deployment | |
| 6 | Spain (CNMV): managers' transactions, short positions, fund holdings | |
| 7 | AI layer: plain-language summaries with source links, MCP server, weekly brief | |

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

# 4. Run tests
pytest
```

## Data sources

| Source | Data | Access |
|---|---|---|
| SEC EDGAR | Insider transactions (Forms 3, 4, 5) | Quarterly data sets + EDGAR API |
| CNMV (Spain) | Managers' transactions, net short positions, fund portfolios | Public registers and download files |

All data comes from official public sources. The regulators do not guarantee its accuracy and
neither does this project.

## Disclaimer

Public Edge is an educational and research project. It provides information, not investment
advice. Past results do not guarantee future returns.

## License

MIT
