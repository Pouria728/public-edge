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
| 4 | Are the bosses of this company buying its shares? | yes |
| 5 | Which large investors own it, and did they buy or sell? | yes |
| 6 | What moves this company's business? | yes: 5,605 of the 5,723 companies still listed, and 362 of the 369 with an alert in the past year (24 Dec 2026). Where nothing we measure applies, the page says so |
| 7 | How do two companies compare? | yes |
| 8 | What changed since I last looked, or since a date? | yes |
| 9 | Where are demand and money heading? | yes, United States only |
| 10 | Is the sea route I depend on disturbed? | yes, for 28 passages and about 2,000 ports; the shortest way on a map, not the track of a ship |

"Works" means we tried it ourselves. The one-minute test with real people is gate 7.

## Finished means: eight gates

| # | Gate | How it is measured | Now |
|---|---|---|---|
| 1 | Correct | 50 numbers picked at random match their original source, none wrong | **yes**: 50 of 50 on 24 Dec 2026, on GitHub's computer, after one wrong number was traced and mended (prices the SEC's quarterly files round to the cent; 9,810 reports were read again). `numbers.yml` repeats it every month with other numbers. Records from before Oct 2025 still use rounded prices |
| 2 | Reliable | 10 scheduled nightly updates in a row without help | 1 of 10 (24 Dec 2026) |
| 3 | Honest when it fails | old data is marked on the page, and we are told by message | sources that fail or come late are marked on the page; `watch.yml` opens a GitHub issue for a failed run or late data and closes it afterwards. **yes**: on 25 December 2026 a trial message arrived by e-mail and its issue was closed by the program |
| 4 | Fast | largest content within 2.5 s on Lighthouse's phone test, performance 80 or more | yes: median of five on the live site 99 and 0.8 s, worst run 90 and 2.3 s, measured on GitHub's computer on 24 Dec 2026 (was 31 and 8.4 s). `speed.yml` repeats it after every release |
| 5 | Usable by everyone | Lighthouse accessibility 100, keyboard and screen reader tests pass, readable at larger text | 100 before the new layout, tests pass; since 25 Dec 2026 text is 15 px (was 13) and the smallest 12.5 px (was 10.5). To be measured again on the live site |
| 6 | Allowed | written terms for every source; privacy and legal page | sources credited; no page yet, two terms to confirm |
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
- New data layers before 1.0.

**Test for every new idea:** does it answer one of the ten questions faster, or move a gate to yes?
If not, it goes below.

## After 1.0

A download of all alerts; European companies (Spain's CNMV first); demand figures beyond the United
States; testing the shipping signal against prices; other languages; an own web address.

## Terms to confirm

- **IMF PortWatch:** the IMF's [general terms](https://www.imf.org/en/About/copyright-and-terms)
  allow reuse with credit but ask for permission for commercial use. We found no separate PortWatch
  terms. Needed before the site earns anything.
- **UN Comtrade:** the UN's [shop page](https://shop.un.org/de/node/55) and
  [help pages](https://comtradewiki.azurewebsites.net/?p=893) name exceptions for small amounts and
  free public charts, but also a paid subscription for passing data on. We publish about 2,300
  figures, free of charge. To be asked in writing; if the answer is no, this layer goes.
- **TradingView:** widgets are free while their name [stays visible](https://www.tradingview.com/policies/).
