# Backtest: insider cluster buys, US (2006-2026)

_Generated 2026-12-19 by `public-edge backtest`._

**Rule:** buy at the close of the first trading day after the signal became public, hold for N trading days. **Excess return** = stock return minus the S&P 500 (SPY) return over exactly the same days. 'Median vs small caps' repeats the comparison against the Russell 2000 (IWM), because most of these companies are small. No trading costs are included.

## Main result

| horizon | signals | mean excess | mean w/o extremes | median excess | beats S&P 500 | median vs small caps | t-stat |
|---|---|---|---|---|---|---|---|
| 1m | 5,907 | +1.18% | +0.89% | +0.05% | 50.2% | +0.08% | 5.03 |
| 3m | 5,898 | +2.52% | +1.84% | -0.57% | 48.3% | -0.45% | 5.96 |
| 6m | 5,801 | +3.44% | +2.19% | -2.14% | 46.1% | -1.34% | 5.22 |
| 12m | 5,549 | +11.22% | +7.39% | -3.94% | 45.4% | -2.18% | 6.44 |

**How to read this:** the average is pulled up by a small number of huge winners. The typical (median) signal does slightly *worse* than the S&P 500, and fewer than half of signals beat it. 'Mean w/o extremes' caps the top and bottom 1% of results.

## By number of insiders buying (12 months)

| horizon | insiders | signals | mean excess | mean w/o extremes | median excess | beats S&P 500 | median vs small caps | t-stat |
|---|---|---|---|---|---|---|---|---|
| 12m | 3 | 3,013 | +8.08% | +5.79% | -3.84% | 45.3% | -2.29% | 5.18 |
| 12m | 4 | 1,316 | +15.64% | +8.30% | -3.99% | 45.7% | -1.17% | 2.72 |
| 12m | 5+ | 1,220 | +14.23% | +10.54% | -3.76% | 45.4% | -2.98% | 4.61 |

## When the CEO or CFO is among the buyers (12 months)

| horizon | CEO or CFO bought | signals | mean excess | mean w/o extremes | median excess | beats S&P 500 | median vs small caps | t-stat |
|---|---|---|---|---|---|---|---|---|
| 12m | no | 1,913 | +8.58% | +6.10% | -2.98% | 46.3% | -0.88% | 4.41 |
| 12m | yes | 3,636 | +12.61% | +8.16% | -4.41% | 44.9% | -2.96% | 5.14 |

## By period (12 months)

| horizon | period | signals | mean excess | mean w/o extremes | median excess | beats S&P 500 | median vs small caps | t-stat |
|---|---|---|---|---|---|---|---|---|
| 12m | 2006-10 | 1,002 | +30.35% | +21.18% | +3.20% | 53.3% | +1.65% | 4.03 |
| 12m | 2011-15 | 1,090 | +3.29% | +2.05% | -0.91% | 48.3% | +1.92% | 2.30 |
| 12m | 2016-20 | 1,604 | +19.74% | +17.19% | -2.24% | 48.4% | -3.23% | 7.45 |
| 12m | 2021-26 | 1,853 | -1.83% | -4.91% | -13.76% | 36.8% | -7.81% | -0.87 |

## What was measured, and what was not

Of 11,959 signals, the 12-month result could be measured for 5,549 (46%).

| status | signals | share |
|---|---|---|
| measured | 5,549 | 46.4% |
| no price data (often delisted / renamed) | 5,340 | 44.7% |
| ticker not trading at signal date | 712 | 6.0% |
| 12 months not over yet | 358 | 3.0% |

**Honest caveats**

- The free price source only covers companies that still trade. Companies that went bankrupt or were taken over are missing (rows above marked 'no price data' or 'stopped trading'). Bankruptcies tend to have very negative returns, so the true average is probably **lower** than shown.
- A ticker can be reused by another company over the years; some matches may be wrong.
- Adjusted prices can contain errors around reverse splits; a few extreme results (e.g. +6,000% in a year) are almost certainly such errors, which is why the capped mean is shown.
- Signals overlap in time, so the t-statistic overstates certainty somewhat.
- No trading costs, taxes or bid-ask spreads. Small companies are expensive to trade.

Horizons in trading days: 1m = 21, 3m = 63, 6m = 126, 12m = 252.

_Educational research, not investment advice._
