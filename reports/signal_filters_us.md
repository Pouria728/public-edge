# Which insider cluster buys still work? (12m excess return vs S&P 500)

**Method.** Every filter is judged on two separate periods: *discovery* (signals 2006-2018) and *holdout* (2019-2026, never used to choose anything). A filter **survives** only if the *median* signal beats the S&P 500 in both periods. Medians are used because a few extreme winners distort averages.

**Baseline (all measured signals):** discovery median -0.4% (2,843 signals), holdout median -10.3% (2,706 signals).

## Company size (average daily dollar volume before the signal)

| group | discovery n | discovery median | discovery beats S&P | holdout n | holdout median | holdout beats S&P | holdout capped mean | survives |
|---|---|---|---|---|---|---|---|---|
| micro (<$1M/day) | 747 | -0.4% | 49% | 700 | -13.6% | 39% | +7.5% | — |
| small ($1-10M/day) | 988 | +1.8% | 52% | 937 | -9.8% | 41% | +6.1% | — |
| mid ($10-100M/day) | 716 | -1.9% | 48% | 719 | -7.5% | 43% | +7.9% | — |
| large (>$100M/day) | 273 | -4.9% | 45% | 234 | -7.4% | 42% | -0.9% | — |

## Stock move in the 3 months before the signal, vs the market

| group | discovery n | discovery median | discovery beats S&P | holdout n | holdout median | holdout beats S&P | holdout capped mean | survives |
|---|---|---|---|---|---|---|---|---|
| fell >20% vs market | 775 | +4.8% | 54% | 1,080 | -6.8% | 46% | +15.4% | — |
| fell 0-20% | 1,264 | -0.1% | 50% | 978 | -11.1% | 37% | +0.9% | — |
| rose 0-20% | 541 | -3.0% | 44% | 355 | -7.8% | 39% | -5.4% | — |
| rose >20% | 146 | -9.4% | 41% | 178 | -14.9% | 40% | +8.0% | — |

## Total amount bought by the cluster

| group | discovery n | discovery median | discovery beats S&P | holdout n | holdout median | holdout beats S&P | holdout capped mean | survives |
|---|---|---|---|---|---|---|---|---|
| <$250k | 1,105 | -0.6% | 49% | 862 | -10.9% | 40% | +5.4% | — |
| $250k-1M | 1,082 | +1.6% | 53% | 1,046 | -10.4% | 42% | +9.2% | — |
| $1-5M | 491 | -2.7% | 48% | 592 | -7.8% | 42% | +5.5% | — |
| >$5M | 165 | -10.4% | 38% | 206 | -13.4% | 39% | -3.8% | — |

## Days from the last insider trade to the public signal

| group | discovery n | discovery median | discovery beats S&P | holdout n | holdout median | holdout beats S&P | holdout capped mean | survives |
|---|---|---|---|---|---|---|---|---|
| up to 3 days | 2,466 | -0.4% | 50% | 2,343 | -10.4% | 41% | +5.9% | — |
| 4-10 days | 298 | -0.0% | 50% | 297 | -8.7% | 42% | +9.2% | — |
| >10 days | 79 | -0.2% | 49% | 66 | -12.4% | 39% | -3.5% | — |

## CEO or CFO among the buyers

| group | discovery n | discovery median | discovery beats S&P | holdout n | holdout median | holdout beats S&P | holdout capped mean | survives |
|---|---|---|---|---|---|---|---|---|
| CEO/CFO bought | 1,840 | -0.5% | 49% | 1,796 | -11.1% | 40% | +6.3% | — |
| no CEO/CFO | 1,003 | -0.1% | 50% | 910 | -6.8% | 42% | +6.2% | — |

## Two filters combined: the ones that survive

| group | discovery n | discovery median | discovery beats S&P | holdout n | holdout median | holdout beats S&P | holdout capped mean | survives |
|---|---|---|---|---|---|---|---|---|
| fell >20% vs market & no CEO/CFO | 230 | +7.3% | 58% | 291 | +0.9% | 50% | +17.1% | ✅ |

## How much to trust this

- 111 groups were tested; 0 single-filter and 1 combined groups survived. With this many tests, a few survivors are expected by chance alone, so a survivor is a lead to investigate, not a proven strategy.
- Holdout groups are small; one or two extreme stocks can move a median of 30-60 signals.
- Same caveats as the main report: missing delisted companies, no trading costs (which hit micro-caps hardest), possible ticker mismatches.

_Educational research, not investment advice._
