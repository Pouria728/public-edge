# The Power BI report

**The question:** when a company's bosses buy its shares, should you buy too?

**The answer:** not for that reason alone. On the day the news comes out, 72 of 100 of these shares rise more than similar ones, but that
happens before you can buy. If you buy the next day and wait a year, 51 of 100 do better: a coin flip.

That does not mean the shares lose money. After a year 60 of 100 had gained, but so had 60 of 100 similar shares.
The gap is +0.7 in 100, and the true one probably lies between -1.1 and +2.4: it may be pure chance.

| Is it worth copying them? | Who is buying now? |
|---|---|
| ![Page one: the jump comes before you can buy, afterwards it is a coin flip](../docs/powerbi-test.png) | ![Page two: the unusual purchases of the last 12 months, by business and reason](../docs/powerbi-buying.png) |

**To open it:** install the free Power BI Desktop, download this repository, open `PublicEdge.pbip` and press
**Refresh now**. If it asks how to connect, choose **Anonymous**: the tables are public and need no password.

- The report is saved as text (PBIP: TMDL for the model, JSON for the pages), so every change can be read on GitHub.
- The measures are written in DAX. The unusual purchases are the ones on the website, linked to a company table.
- `data/` is a copy made by `warehouse/export.py`. It is **not** renewed every night; page two shows the date of
  the newest purchase.
- "Similar" shares are the 10 closest that day in money traded, price swings, price and three-month move.
- "Typical" is the middle case (the median): half did better, half did worse. Trading costs are not counted, and
  companies that no longer trade are missing.

## The measures

| Measure | What it answers | How it is written in DAX |
|---|---|---|
| Out of 100 | How many of 100 alerts did better than similar shares? | `100 * SUM('Alert test'[share_better])` |
| One year result | The same, one year after buying, whatever the reader has selected | `FORMAT(CALCULATE([Out of 100], 'Alert test'[time_order] = 6, …), "0") & " of 100"` |
| Made money | How many shares gained at all? | `FORMAT(CALCULATE([Of 100 shares], Profit[who_order] = 1, Profit[made_money] = TRUE()), "0") & " of 100"` |
| Is the gap chance | Does the interval of the gap include zero? The sentence rewrites itself with the data | `IF(SUM([gap_low]) < 0 && SUM([gap_high]) > 0, "… so it may be pure chance.", "… so it is more than chance.")` |
| In the last 30 days | How many unusual purchases before the newest one, not before today? | `VAR Newest = CALCULATE(MAX(Alerts[alert_on]), ALL(Alerts)) RETURN COUNTROWS(FILTER(Alerts, Alerts[alert_on] > Newest - 30)) + 0` |
| Buyers per 100 sellers | Are bosses buying more than usual? | `100 * DIVIDE(SUM(Months[buyers]), SUM(Months[sellers]))` |

Shortened here where marked with "…"; the full text is in [`definition/tables`](PublicEdge.SemanticModel/definition/tables).
Alerts and companies are linked in a star schema, so choosing a kind of business filters every number on page two.
