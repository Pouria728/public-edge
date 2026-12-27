/** Why a passage is disturbed, what it carries, and whether prices really felt it. */
import { LineChart } from "@mantine/charts";
import type { PassageState } from "../core/model";
import { effect, type Effect, type Good } from "../core/effect";
import { day, monthName, percent } from "../core/format";
import { useGoods, useLoads, type Load } from "../core/sources";
import { KINDS, STORIES, type Source } from "../core/stories";
import { usePicture } from "../core/useWorld";
import { Out, Section } from "./parts";

const From = ({ s }: { s: Source }) => <Out href={s.url}>{s.name}</Out>;
const Froms = ({ list }: { list: Source[] }) => <>{list.map((s, i) => <span key={s.url}>{i ? ", " : ""}<From s={s} /></span>)}</>;
const when = (d: string) => (d.length === 7 ? monthName(d) : day(d));
const usd = (x: number) => `$${x < 100 ? x.toFixed(x < 20 ? 1 : 0) : Math.round(x).toLocaleString("en-US")}`;
const VERDICT = { stayed: "Yes, and it is still dearer", passed: "For a while, but that has mostly gone", small: "Hardly" } as const;

const SHORT = { stayed: "the world price rose and is still higher", passed: "the world price rose, but has mostly come back", small: "the world price hardly moved" } as const;

/** The years this passage is judged against, or else the last whole one. */
function usualLoad(rows: Load[], p: PassageState) {
  const { from, to } = p.lasting ?? { from: +p.through.slice(0, 4) - 1, to: +p.through.slice(0, 4) - 1 };
  const mean = (id: string, f: keyof Load) => {
    const v = rows.filter((r) => r.portid === id && r.year >= from && r.year <= to).map((r) => +r[f]);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
  };
  const id = p.passage.id, all = mean(id, "capacity");
  if (!all) return null;
  const kinds = (Object.keys(KINDS) as (keyof typeof KINDS)[]).map((k) => ({ k, share: mean(id, `capacity_${k}`) / all })).filter((x) => x.share >= 0.1).sort((a, b) => b.share - a.share);
  const ids = [...new Set(rows.map((r) => r.portid))].sort((a, b) => mean(b, "capacity") - mean(a, "capacity"));
  return { all, kinds, rank: ids.indexOf(id) + 1, of: ids.length, years: from === to ? `${from}` : `${from} to ${to}` };
}
const tonnes = (x: number) => (x >= 1e6 ? `${(x / 1e6).toFixed(1)} million` : `${(+x.toPrecision(2)).toLocaleString("en-US")}`);

function Price({ good, e, start, against }: { good: Good; e: Effect; start: string; against?: Good }) {
  const from = `${+start.slice(0, 4) - 1}${start.slice(4, 7)}`;
  return (
    <div className="felt">
      <p><b>{good.name}: {VERDICT[e.verdict].toLowerCase()}.</b> {usd(e.before[1])} {good.unit} in {monthName(e.before[0])}, before it began. {e.verdict === "small" ? "" : `${usd(e.peak[1])} at the highest, in ${monthName(e.peak[0])}. `}{usd(e.now[1])} in {monthName(e.now[0])}, {Math.abs(e.left) < 0.005 ? "the same as before" : `${percent(Math.abs(e.left))} ${e.left > 0 ? "above" : "below"} the start`}.</p>
      {e.verdict !== "small" && e.other != null && against && <p className="hint">{e.other >= e.rose / 2 ? `${against.name} rose ${percent(e.other)} in the same months, against ${percent(e.rose)} here, so this passage alone does not explain it.` : `${against.name} ${e.other > 0.005 ? `rose only ${percent(e.other)}` : "did not rise"} in the same months, against ${percent(e.rose)} here, so this was more than a general rise.`}</p>}
      {e.verdict !== "small" && <LineChart h={150} data={good.months.filter((m) => m[0] >= from && m[0] <= e.now[0]).map(([m, v]) => ({ month: monthName(m), Price: v }))} dataKey="month" series={[{ name: "Price", color: "gray.4" }]}
        withDots={false} gridAxis="none" strokeWidth={1.6} curveType="linear" valueFormatter={usd} yAxisProps={{ width: 48, domain: ["auto", "auto"] }} xAxisProps={{ interval: "preserveStartEnd", minTickGap: 40 }}
        referenceLines={[{ x: monthName(start.slice(0, 7)), color: "gray.5", label: "it began", labelPosition: "insideBottomLeft" }]} />}
    </div>
  );
}

export function Why({ p }: { p: PassageState }) {
  const { asOf } = usePicture();
  const story = STORIES[p.passage.name];
  const loads = useLoads();
  // On an earlier day only what had happened by then is told.
  const events = story?.why?.events.filter((e) => e.date <= asOf) ?? [];
  const told = events.length > 0 && !(story.why!.ended && asOf > story.why!.ended) && (p.level > 0 || !!p.before && p.now / p.before < 0.75);
  const goods = useGoods(told && !!story?.goods);
  if (!story) return null;
  const load = loads.data && usualLoad(loads.data, p);
  const old = told && (Date.parse(asOf) - Date.parse(story.checked!)) / 864e5 > 45;
  const felt = told ? (story.goods ?? []).flatMap(({ id, against }) => {
    const good = goods.data?.[id], other = goods.data?.[against], e = effect(good, story.why!.start, asOf, other);
    return good && e ? [{ id, good, other, e }] : [];
  }) : [];
  return (
    <>
      {(told || p.level > 0) && (
        <Section title="Why is this happening?">
          {told ? (
            <>
              {!old && <p className="gist"><b>In short.</b> {story.why!.short}{felt.map((f) => ` ${f.good.name}: ${SHORT[f.e.verdict]}.`).join("")}</p>}
              <dl className="story">{events.map((e) => <div key={e.date}><dt>{when(e.date)}</dt><dd>{e.text} <Froms list={e.from} />{e.from.length < 2 && <span className="hint"> (one report only)</span>}</dd></div>)}</dl>
              <p className={old ? "warn" : "hint"}>{old ? `We last read about this on ${day(story.checked!)}. Things may have changed since.` : `Written from these reports, last checked ${day(story.checked!)}. In a war each side tells its own story.`}</p>
            </>
          ) : (
            <p>We do not know, and we do not guess. {story.checked && story.checked <= asOf ? `We searched the news on ${day(story.checked)} and found no report that explains it.` : "We have not found a report that explains it."} Weather, a holiday or ships counted late can also do this for a week. <Out href={`https://news.google.com/search?q=${encodeURIComponent(`"${p.passage.name}" ships`)}`}>Search the news</Out></p>
          )}
        </Section>
      )}
      <Section title="What passes here, and for whom?">
        <p>{story.joins}{story.cargo && <> {story.cargo.text} <Froms list={story.cargo.from} /></>}</p>
        {story.weight && <p><b>How much it matters.</b> {story.weight.text} <From s={story.weight.from} /></p>}
        {load && <p className="hint">Usually about {tonnes(load.all)} tonnes a day ({load.years}), number {load.rank} of the {load.of} passages we count. By weight: {load.kinds.map((x) => `${percent(x.share)} on ${KINDS[x.k]}`).join(", ")}. Estimated by IMF PortWatch from the size and depth of the ships.</p>}
      </Section>
      {told && (
        <Section title="Did it move prices?">
          {felt.map((f) => <Price key={f.id} good={f.good} e={f.e} start={story.why!.start} against={f.other} />)}
          {story.goods && goods.isError && <p className="empty">The prices could not be loaded.</p>}
          <p>{story.why!.other.text} <Froms list={story.why!.other.from} /></p>
          {felt.length > 0 && <p className="hint">World prices, average of each month: International Monetary Fund, read through FRED. Many things move a price at once, so this shows what happened after, not proof of the cause.</p>}
        </Section>
      )}
    </>
  );
}
