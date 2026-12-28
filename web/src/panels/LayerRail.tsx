import { SegmentedControl, Switch, Tooltip } from "@mantine/core";
import type { LayerId } from "../core/model";
import { has } from "../core/off";
import { isLate, SOURCES, USED, type SourceId } from "../core/sources";
import { useStore, type View } from "../core/store";
import { usePicture } from "../core/useWorld";
import { ago, day, monthName, shortDay } from "../core/format";
import { heatOf, type Heat } from "../core/heat";
import { Glyph, HEAT } from "../map/shapes";

/** The newest day a source has, whatever day the timeline shows. */
export const useNewest = () => {
  const { q } = usePicture();
  return {
    insider: q.insider.data?.data_through,
    bets: q.bets.data?.map((m) => m.weeks.at(-1)?.date ?? "").sort().at(-1),
    passages: q.passages.data?.map((p) => p.days.at(-1)?.date ?? "").sort().at(-1),
  };
};

export const lateOnes = (newest: ReturnType<typeof useNewest>): SourceId[] => (["insider", "bets", "passages"] as const).filter((id) => isLate(id, newest[id]));

const ALL_LAYERS: { id: LayerId; name: string; hint: string; sources: SourceId[] }[] = [
  { id: "insider", name: "Insider buying", hint: "Bosses buying their own company's shares", sources: ["insider"] },
  { id: "money", name: "Funds' bets", hint: "What hedge funds hold in oil, gold, currencies and shares", sources: ["bets"] },
  { id: "shipping", name: "Shipping passages", hint: "Ships through 28 straits and canals", sources: ["passages"] },
  { id: "trade", name: "Trade flows", hint: "Largest flows, and the ones that moved most", sources: ["world"] },
  { id: "news", name: "World events", hint: "Reported in the last two hours", sources: ["news"] },
  { id: "earth", name: "Earth", hint: "Earthquakes, storms, fires, volcanoes", sources: ["quakes", "nature"] },
  { id: "ports", name: "Ports", hint: "2,000 harbours, sized by ship traffic", sources: ["ports"] },
];
const LAYERS = ALL_LAYERS.filter((l) => (l.id === "trade" ? has("trade") : l.sources.every((s) => USED.includes(s))));

export default function LayerRail() {
  const { layers, toggle, only, view, set, back, waves } = useStore();
  const { signals, q, shifts, insiderThrough, states, bets, asOf } = usePicture();
  const note = (id: LayerId) => {
    if (id === "insider" && q.insider.data && insiderThrough < asOf) return `to ${shortDay(insiderThrough)}`;
    if (id === "shipping" && states[0]) return `to ${shortDay(states[0].through)}`;
    if (id === "money" && bets[0]) return `to ${shortDay(bets[0].now.date)}`;
    if (id === "trade" && shifts[0]) return `year ${shifts[0].year}`;
    if (id === "news" && back) return "live only";
    if (id === "ports") return "";
    return "";
  };
  const newest = useNewest();
  const late: Partial<Record<LayerId, boolean>> = back ? {} : { insider: isLate("insider", newest.insider), money: isLate("bets", newest.bets), shipping: isLate("passages", newest.passages) };
  return (
    <div className="rail">
      <h2>Colours</h2>
      <ul className="legend">
        <li><i style={{ background: HEAT[0] }} /> Normal</li>
        <li><i style={{ background: HEAT[1] }} /> Unusual</li>
        <li><i style={{ background: HEAT[2] }} /> Very unusual</li>
        <li><i style={{ background: HEAT[3] }} /> Extreme: a quarter of the usual ships or fewer, or four times as many</li>
      </ul>
      <h2>On the globe</h2>
      {LAYERS.map((l) => {
        const list = signals.filter((s) => s.layer === l.id);
        const odd = l.id === "trade" ? shifts.filter((s) => s.level).length : list.filter((s) => s.level).length;
        const total = l.id === "trade" ? shifts.length : l.id === "ports" ? (q.ports.data?.length ?? 0) : list.length;
        const failed = l.sources.some((s) => q[s].isError && !q[s].data);
        const loading = l.sources.every((s) => q[s].isPending);
        return (
          <div key={l.id} className={`layer${layers[l.id] ? "" : " off"}`}>
            <Tooltip label={`${l.hint}. Click to show only this`} position="right" openDelay={300}>
              <button className="layer-name" onClick={() => only(l.id)}>
                <Glyph layer={l.id} level={(l.id === "trade" ? +!!odd : Math.max(0, ...list.map(heatOf))) as Heat} />
                {l.name}
              </button>
            </Tooltip>
            <Switch size="xs" checked={layers[l.id]} onChange={() => toggle(l.id)} aria-label={`Show ${l.name}`} />
            <div className="layer-state">
              {failed ? <b className="bad">Not available now</b> : loading ? "Loading" : (
                <>
                  {odd > 0 && <b>{odd} unusual</b>}
                  <span>{total.toLocaleString("en-US")} in all</span>
                  {late[l.id] ? <b className="bad">{note(l.id)}, late</b> : <span>{note(l.id)}</span>}
                </>
              )}
            </div>
          </div>
        );
      })}
      <h2>Surface</h2>
      <SegmentedControl
        size="xs" fullWidth value={view} onChange={(v) => set({ view: v as View })}
        data={[{ value: "graphite", label: "Plain" }, { value: "night", label: "City lights" }, { value: "satellite", label: "Satellite" }]}
      />
      <p className="hint">
        {view === "satellite" ? `NASA satellite picture of ${shortDay(back ? asOf : new Date(Date.now() - 864e5).toISOString())}. The far north is dark in winter.` : view === "night" ? "City lights photographed by NASA, 2016." : "Base map without pictures."}
      </p>
      <Switch size="xs" mt={10} checked={waves} onChange={() => useStore.setState({ waves: !waves })} label="Slow wave around the most extreme" />
    </div>
  );
}

export function SourceList() {
  const { q, insiderThrough, states, shifts } = usePicture();
  const feed = q.insider.data;
  const newest = useNewest();
  const also = feed && [["Interest rates", "US Treasury", feed.yields.at(-1)?.[0], "rates"], ["US economy", "Federal Reserve and Census", feed.economy.map((g) => g.month).sort()[0], "economy"], ["Big investors", "SEC EDGAR, form 13F", feed.investors.map((f) => f.period).sort()[0], "investors"]] as const;
  return (
    <div className="sources">
      {USED.map((id) => {
        const s = SOURCES[id];
        const x = q[id];
        const through = id === "insider" && x.data ? insiderThrough : id === "passages" ? states[0]?.through : id === "bets" ? newest.bets : null;
        const old = lateOnes(newest).includes(id);
        return (
          <div key={id}>
            <i className={`dot ${x.isError || old ? "bad" : x.isPending ? "wait" : "ok"}`} />
            <div>
              <b>{s.covers}</b> <a href={s.url} target="_blank" rel="noreferrer">{s.name}</a>
              <p>
                {x.isError ? `Not answering${x.data ? ", showing the last copy" : ""}.` : x.isPending ? "Loading." : `Read ${ago(new Date(x.dataUpdatedAt).toISOString())}.`}
                {through && ` Data to ${shortDay(through)}.`}{old && <b className="bad"> Later than usual, so it may miss what happened since.</b>}{id === "world" && shifts[0] && ` Figures for ${shifts[0].year}.`} {s.cadence}.
              </p>
              <p>{s.note}</p>
            </div>
            {x.isError && <button className="link" onClick={() => void x.refetch()}>Try again</button>}
          </div>
        );
      })}
      {also?.map(([what, who, to, limit]) => to && <div key={what}><i className={`dot ${isLate(limit, to) ? "bad" : "ok"}`} /><div><b>{what}</b> <span>{who}</span><p>In our nightly file. Data to {to.length > 7 ? day(to) : monthName(to)}{limit === "rates" ? "" : " or later"}.{isLate(limit, to) && <b className="bad"> Later than usual.</b>}</p></div></div>)}
    </div>
  );
}
