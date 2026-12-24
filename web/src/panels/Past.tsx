import { useMemo } from "react";
import { BarChart } from "@mantine/charts";
import type { BetState, PassageState, YearShips } from "../core/model";
import { day, fewer, percent, signed } from "../core/format";
import { BET_GAP, betEpisodes, middle, priceRecord, SHIP_GAP, shipEpisodes, split, type Episode } from "../core/past";
import { useBetHistory, usePassageHistory, usePrices } from "../core/sources";
import { side } from "../core/words";
import { Fact, Section } from "./parts";

const time = (days: number) => (days < 14 ? `${Math.round(days)} ${Math.round(days) === 1 ? "day" : "days"}` : days < 70 ? `${Math.round(days / 7)} weeks` : `${Math.round(days / 30)} months`);
const month = (d: string) => new Date(d).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const FEW = 8;

function Lasted({ earlier, current, since }: { earlier: Episode[]; current: Episode | null; since: string }) {
  return (
    <dl className="facts">
      <Fact label={`Times since ${since}`}>{earlier.length}</Fact>
      <Fact label="Typically lasted">{earlier.length ? time(middle(earlier.map((e) => e.days))) : "No example"}</Fact>
      <Fact label="Longest">{earlier.length ? time(Math.max(...earlier.map((e) => e.days))) : "No example"}</Fact>
      <Fact label="This one so far">{current ? time(current.days) : "Not running"}</Fact>
    </dl>
  );
}

export function PassagePast({ p }: { p: PassageState }) {
  const h = usePassageHistory(p.passage.id);
  const up = p.change > 0;
  const found = useMemo(() => h.data && split(shipEpisodes(p.passage, h.data.filter((d) => d.date <= p.through)), up, p.through, SHIP_GAP), [h.data, p, up]);
  if (!p.level || p.lasting) return null;
  return (
    <Section title={`Earlier times with ${up ? "more" : "fewer"} ships`}>
      {!found ? <p className="empty">{h.isError ? "The long history could not be loaded." : "Reading the years before"}</p> : (
        <>
          <Lasted {...found} since={h.data![186]?.date.slice(0, 4) ?? "2019"} />
          {found.earlier.slice(-4).reverse().map((e) => (
            <div key={e.start} className="pair"><span>{month(e.start)}<small>Lasted {time(e.days)}</small></span><span className="num">{fewer(e.peak)}<small>at its strongest</small></span></div>
          ))}
          <p className="hint">{found.earlier.length < FEW ? "Few examples, so read this as history, not as a rule. " : ""}A pause shorter than a week counts as the same episode. The cause may have been different each time.</p>
        </>
      )}
    </Section>
  );
}

/** Years side by side show a change that a single year cannot. */
export function PassageYears({ years, lasting }: { years: YearShips[]; lasting: PassageState["lasting"] }) {
  if (years.length < 3) return null;
  return (
    <Section title="Ships a day, year by year" aside={<span>{years.at(-1)!.year} so far</span>}>
      <BarChart h={150} data={years.map((y) => ({ year: String(y.year), Ships: +y.total.toFixed(1) }))} dataKey="year" gridAxis="none" series={[{ name: "Ships", color: "gray.5" }]} yAxisProps={{ width: 34 }} />
      {lasting && <p className="hint">Compared with the middle of {lasting.from} to {lasting.to}, because the past year itself is no longer normal.</p>}
    </Section>
  );
}

export function BetPast({ b }: { b: BetState }) {
  const h = useBetHistory(b.market.code);
  const prices = usePrices().data?.[b.market.code];
  const up = b.now.net > b.usual;
  const found = useMemo(() => {
    if (!h.data) return null;
    const market = { ...h.data, weeks: h.data.weeks.filter((w) => w.date <= b.now.date) };
    const s = split(betEpisodes(market), up, b.now.date, BET_GAP);
    return { ...s, price: prices ? priceRecord(market, s.earlier, prices.weeks.filter((w) => w[0] <= b.now.date)) : null };
  }, [h.data, prices, b, up]);
  if (!b.level) return null;
  const r = found?.price;
  return (
    <Section title={`Earlier times the bet stood out as ${up ? "high" : "low"}`}>
      {!found ? <p className="empty">{h.isError ? "The long history could not be loaded." : "Reading the years before"}</p> : (
        <>
          <Lasted {...found} since={h.data!.weeks[100]?.date.slice(0, 4) ?? ""} />
          {r && (
            <>
              <p className="read"><b>What the price did next.</b> Three months later {b.market.name} was higher {r.rose} of {r.n} times. In any three months of those years it was higher {percent(r.usualRose)} of the time. The middle result was {signed(r.typical)}.</p>
              {r.list.slice(-4).reverse().map((x) => <div key={x.start} className="pair"><span>{month(x.start)}<small>Bets were {side(x.net)}, now {side(b.now.net)}</small></span><span className="num">{signed(x.move)}<small>three months later</small></span></div>)}
            </>
          )}
          <p className="hint">{found.earlier.length < FEW ? "Few examples, so this can easily be chance. " : ""}Each time is judged against the three years before it, so the level itself can differ a lot from today. A pause shorter than three months counts as the same episode. {r ? `Counted from the first Monday after each report came out. Prices: ${prices!.source}, to ${day(prices!.weeks.at(-1)![0])}.` : "No free official price exists for this market, so only the length is shown."}</p>
        </>
      )}
    </Section>
  );
}
