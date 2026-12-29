# The Power BI report

**The question:** when a company's bosses buy its shares, should you buy too?

**The answer:** no. On the day the news comes out, 72 of 100 of these shares rise more than similar ones, but that
happens before you can buy. If you buy the next day and wait a year, 51 of 100 do better: a coin flip.

That does not mean the shares lose money. After a year 60 of 100 had gained, but so had 60 of 100 similar shares.

| Is it worth copying them? | Who is buying now? |
|---|---|
| ![Page one: the jump comes before you can buy, afterwards it is a coin flip](../docs/powerbi-test.png) | ![Page two: the unusual purchases of the last 12 months, by business and reason](../docs/powerbi-buying.png) |

**To open it:** install the free Power BI Desktop, download this repository, open `PublicEdge.pbip` and press
**Refresh now**. If it asks how to connect, choose **Anonymous**: the tables are public and need no password.

- The report is saved as text (PBIP: TMDL for the model, JSON for the pages), so every change can be read on GitHub.
- The measures are written in DAX. The unusual purchases are the ones on the website, linked to a company table.
- `data/` is a copy made by `warehouse/export.py`. It is **not** renewed every night; page two shows the date of
  the newest purchase.
- "Typical" is the middle case (the median): half did better, half did worse. Trading costs are not counted, and
  companies that no longer trade are missing.
