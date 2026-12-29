# Goal, and when it is finished

## The goal

**Anyone who invests their own money can find out in a minute what is unusual in the world, why it
may matter to what they own, and where the original source is.**

Today that takes hours: the facts are public, but spread over the SEC, the CFTC, the IMF, the
Federal Reserve, the UN and others, each in its own format and jargon. Most people never look. The
median US individual investor spends [about six minutes](https://www.nber.org/papers/w33625) on
research before a trade. Public Edge has to be useful inside those six minutes.

**For:** people who choose their own shares or funds and have no analyst, no terminal and little
time. Journalists, students and purchasing managers may use it too, but do not decide what we build.

**What only this site has to do well:** join the sources. Single sources already have good free
sites. The value is one event followed through ships, money, companies and history, in plain words.

## Finished means: ten questions

Each must be answered from the first screen, on a phone, **in under a minute, by someone who has
never seen the site**, with a link to the original source.

| # | Question | Works |
|---|---|---|
| 1 | What is unusual in the world today? | yes |
| 2 | Why is it happening, and which companies does it touch? | yes |
| 3 | Has it happened before, how long did it last? | yes |
| 4 | Are the bosses of this company buying its shares, and does that mean anything? | yes; since 25 Dec 2026 with the facts for and against each unusual purchase |
| 5 | Which large investors own it, and did they buy or sell? | yes |
| 6 | What moves this company's business? | yes: 5,605 of the 5,723 companies still listed, and 362 of the 369 with an alert in the past year (24 Dec 2026). Where nothing we measure applies, the page says so |
| 7 | How do two companies compare? | yes |
| 8 | What changed since I last looked, or since a date? | yes |
| 9 | Where are demand and money heading? | yes, for the United States and, since 28 Dec 2026, Spain |
| 10 | Is the sea route I depend on disturbed? | yes, for 28 passages and about 2,000 ports; the shortest way on a map, not the track of a ship |

"Works" means we tried it ourselves. The one-minute test with real people is gate 7.

## Finished means: eight gates

| # | Gate | How it is measured | Now |
|---|---|---|---|
| 1 | Correct | 50 numbers picked at random match their original source, none wrong | **yes**: 50 of 50 on 24 Dec 2026, on GitHub's computer, after one wrong number was traced and mended (prices the SEC's quarterly files round to the cent; 9,810 reports were read again). `numbers.yml` repeats it every month with other numbers. Records from before Oct 2025 still use rounded prices |
| 2 | Reliable | 10 scheduled nightly updates in a row without help | 4 of 10 (29 Dec 2026); counted in public on the [status page](https://pouria728.github.io/public-edge/#/status) |
| 3 | Honest when it fails | old data is marked on the page, and we are told by message | sources that fail or come late are marked on the page; `watch.yml` opens a GitHub issue for a failed run or late data and closes it afterwards. **yes**: on 25 December 2026 a trial message arrived by e-mail and its issue was closed by the program |
| 4 | Fast | largest content within 2.5 s on Lighthouse's phone test, performance 80 or more | yes: median of five on the live site 99 and 0.8 s, worst run 90 and 2.3 s, measured on GitHub's computer on 24 Dec 2026 (was 31 and 8.4 s). `speed.yml` repeats it after every release |
| 5 | Usable by everyone | Lighthouse accessibility 100, keyboard and screen reader tests pass, readable at larger text | 100 before the new layout, tests pass; since 25 Dec 2026 text is 15 px (was 13) and the smallest 12.5 px (was 10.5). **yes**: measured on the live site that day, 100 on Today, Ships and Money, and nothing falls outside the screen at twice the text size |
| 6 | Allowed | written terms for every source; privacy and legal page | privacy and legal page made on 25 Dec 2026, with a switch for TradingView and a button that erases what the browser keeps. Still open: two sources to confirm in writing that a free site is fine. If one says no, its part can be switched off in `off.json`, tested on 28 Dec 2026 |
| 7 | Understood | 5 real people, no help: at least 8 of the 10 questions each | 0 of 5 (tests so far were by AI readers) |
| 8 | Tested | every push passes all automated tests | yes |

**Version 1.0 is the day all ten questions and all eight gates say yes.** Not before, and nothing
else is needed for it.

## Order of work

1. **Fast** (gate 4): the first impression on a phone, and the weakest number we have.
2. **Sea route page** (question 10) and **missing industries** (question 6).
3. **Trust** (gates 1, 3, 5, 6): the 50-number check, a message when an update fails, larger text,
   privacy and legal page, terms confirmed.
4. **Real people** (gate 7), then fix what stopped them and repeat with new people.

Gate 2 runs by itself meanwhile; the tenth night is 6 January 2027 at the earliest.

## What we do not build

- Advice to buy or sell, price predictions or trading. Our own 20-year test found that buying after
  an insider alert did no better than a coin flip.
- Live prices and full charts of our own: TradingView does that.
- A newsletter, a chat room or accounts.
- New data layers before 1.0. One exception, asked for on 28 Dec 2026: five monthly figures for Spain (INE).

**Test for every new idea:** does it answer one of the ten questions faster, or move a gate to yes?
If not, it goes below.

## After 1.0

A download of all alerts; European companies (Spain's CNMV first); demand figures beyond the United
States; testing the shipping signal against prices; other languages; an own web address.

## Terms to confirm

**The site stays free for good** (decided 25 December 2026): no subscription, no paid data, no sale
of what we show. The terms below were read again that day with this in mind. This is our reading,
not a lawyer's.

- **IMF PortWatch:** the IMF's [general terms](https://www.imf.org/en/About/copyright-and-terms)
  let people publish its data and figures worked out from it, with credit and a note that we changed
  them. Commercial use and bulk downloads by a program need permission. We found no separate
  PortWatch terms. To be asked in writing: does our regular reading count as bulk?
- **UN Comtrade:** its [rules on passing data on](https://uncomtrade.org/docs/re-dissemination-of-data/)
  name free public charts and small amounts as needing neither permission nor a fee. We publish
  about 2,300 figures; the page's limit for a small amount is 100,000. Its older
  [licence](https://comtrade.un.org/en/license-agreement) is stricter, so we ask them to confirm.
  If the answer is no, this layer goes.
- **NASA:** its [science data](https://science.data.nasa.gov/about/license) is free to use, and
  [GIBS](https://nasa-gibs.github.io/gibs-api-docs/) asks for one sentence of credit, which is on our
  legal page. [EONET](https://eonet.gsfc.nasa.gov/what-is-eonet) states no licence, only that its
  places are approximate and not official; we say so too.
- **TradingView:** widgets are free while their name [stays visible](https://www.tradingview.com/policies/).
