import { passageHeat } from "../core/heat";
import { useMemo } from "react";
import { ActionIcon, Button, Select, type ComboboxItem, type OptionsFilter } from "@mantine/core";
import { IconArrowsSort } from "@tabler/icons-react";
import { count, fewer, nearDay, percent, portName, signed } from "../core/format";
import type { Port } from "../core/model";
import { KNOTS, approach, daysAtSea, ends, far, time, useVoyage, verdict, type Stop } from "../core/route";
import { usePortCalls } from "../core/sources";
import { useStore } from "../core/store";
import { weekly } from "../core/unusual";
import { usePicture } from "../core/useWorld";
import { lastingFor } from "../core/words";
import { Out, Section, SignalRow } from "./parts";

const TRY: [string, string][] = [
  ["China to Spain", "port1188,port1348"], ["Gulf oil to Europe", "port1091,port1114"], ["China to New York", "port1188,port815"], ["Brazil to China", "port1160,port1188"], ["Black Sea to Egypt", "port833,port23"],
];

/** The list is given with the busiest port first, and that order is kept within each kind of match. */
const byName: OptionsFilter = ({ options, search, limit }) => {
  const s = search.trim().toLowerCase();
  const rank = (o: ComboboxItem) => { const [name, country] = o.label.toLowerCase().split(", "); return name.startsWith(s) ? 0 : country?.startsWith(s) ? 1 : o.label.toLowerCase().includes(s) ? 2 : 9; };
  return (options as ComboboxItem[]).map((o) => [rank(o), o] as const).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0]).slice(0, limit).map(([, o]) => o);
};

function End({ port, word }: { port: Port; word: string }) {
  const { asOf } = usePicture();
  const { select } = useStore();
  const calls = usePortCalls(port.id);
  const { now, year, through } = useMemo(() => { const d = (calls.data ?? []).filter((x) => x.date <= asOf), w = weekly(d); return { now: w.length > 6 ? w.at(-1) : undefined, year: w.at(-365), through: d.at(-1)?.date }; }, [calls.data, asOf]);
  return (
    <li>
      <b><button className="link same" onClick={() => select(`port:${port.id}`)}>{word} {portName(port.name)}</button></b>
      <p>{now === undefined ? (calls.isPending ? "Loading its ship counts." : "No daily counts for this port.") : `${count(now)} ships a day in the week to ${nearDay(through!, asOf)}${year ? `, ${signed(now / year - 1)} on a year earlier` : ""}.`}</p>
    </li>
  );
}

function Itinerary({ from, to, stops }: { from: Port; to: Port; stops: Stop[] }) {
  const { select } = useStore();
  return (
    <ol className="chain">
      <End port={from} word="Leave" />
      {stops.map((s) => (
        <li key={s.id} className={s.state?.level ? `yes h${passageHeat(s.state)}` : ""}>
          <b><button className="link same" onClick={() => select(`passage:${s.id}`)}>{s.name}</button></b>
          <p>
            Day {Math.max(1, Math.round(daysAtSea(s.at)))}. {!s.state ? "No ship counts for this day." : (
              <>{count(s.state.now)} ships a day, {s.state.level ? <span className={`l${passageHeat(s.state)}`}>{fewer(s.state.change)} than {s.state.lasting ? `normal ${lastingFor(s.state.lasting.since)}` : "usual"}</span> : "about as usual"}.</>
            )}
          </p>
        </li>
      ))}
      <End port={to} word="Arrive at" />
    </ol>
  );
}

/** Is the sea route I depend on disturbed? */
export default function Route({ id }: { id: string }) {
  const pic = usePicture();
  const { refine } = useStore();
  const { ports } = pic.q;
  const [a = "", b = ""] = ends(id);
  const { from, to, direct, stops, stuck, other, around } = useVoyage(id, pic);
  const options = useMemo(() => [...(ports.data ?? [])].sort((x, y) => y.ships - x.ships).map((p) => ({ value: p.id, label: `${p.name}, ${p.country}` })), [ports.data]);
  const go = (x: string | null, y: string | null) => refine(`route:${x ?? ""},${y ?? ""}`);
  const line = direct.data?.line;
  const nature = useMemo(() => (line ? pic.signals.filter((s) => s.layer === "earth" && s.level && s.lat != null).map((s) => ({ s, off: approach(line, { lat: s.lat!, lon: s.lon! }).off })).filter((x) => x.off < 500).sort((x, y) => x.off - y.off).slice(0, 5) : []), [line, pic.signals]);
  const checks = [pic.q.quakes, pic.q.nature], failed = checks.some((c) => c.isError), waiting = checks.some((c) => c.isPending);
  const extra = other.data && direct.data ? other.data.km - direct.data.km : undefined;
  const pick = (label: string, value: string, change: (v: string | null) => void) => (
    <Select size="xs" label={label} placeholder="Port or country" searchable selectFirstOptionOnChange limit={40} filter={byName} data={options} value={options.length ? value || null : null} onChange={change} disabled={!options.length} nothingFoundMessage="No port by that name" />
  );
  return (
    <>
      <header className="subject">
        <p>Sea route</p>
        <h2>{from && to ? `${from.name} to ${to.name}` : "Is my sea route disturbed?"}</h2>
        {direct.data && <p className="sub">{far(direct.data.km)}, about {time(direct.data.km)} at {KNOTS} knots without stops</p>}
      </header>
      <div className="ends">
        {pick("From", a, (v) => go(v, b))}
        <ActionIcon variant="default" size={30} aria-label="Turn the route around" onClick={() => go(b, a)}><IconArrowsSort size={14} style={{ transform: "rotate(90deg)" }} /></ActionIcon>
        {pick("To", b, (v) => go(a, v))}
      </div>
      {ports.isError ? <p className="empty">IMF PortWatch did not send its list of ports. <button className="link" onClick={() => void ports.refetch()}>Try again</button></p>
        : ports.isPending ? <p className="empty" role="status">Loading ports</p>
        : a && b && a === b ? <p className="empty">Choose two different ports.</p>
        : (a && !from) || (b && !to) ? <p className="empty">One of these ports is not in the list. Choose it again above.</p>
        : !from || !to ? (
          <>
            <p className="empty">Choose where the goods leave and where they arrive. You then see every strait and canal on the way, and whether ships still use it.</p>
            <p className="starters">Or look at: {TRY.map(([label, pair]) => <Button key={pair} size="compact-xs" variant="default" onClick={() => refine(`route:${pair}`)}>{label}</Button>)}</p>
          </>
        ) : direct.isError ? <p className="empty">The map of sea routes could not be loaded. <button className="link" onClick={() => void direct.refetch()}>Try again</button></p>
        : direct.isPending ? <p className="empty" role="status">Finding the way</p>
        : !direct.data ? <p className="empty">We found no way by sea between these ports.</p>
        : (
          <>
            <p className="read" role="status">{pic.q.passages.isPending ? "Loading the ship counts" : other.busy ? "Looking for a way around" : verdict(stops, extra, stuck)}</p>
            <div className="columns">
              <Section title="The shortest way"><Itinerary from={from} to={to} stops={stops} /></Section>
              {other.data && direct.data && (
                <Section title="The way around" aside={<span>Dashed on the globe</span>}>
                  <p>{far(other.data.km)}, about {time(other.data.km)}. That is {percent(other.data.km / direct.data.km - 1)} longer.</p>
                  <Itinerary from={from} to={to} stops={around} />
                </Section>
              )}
              <Section title="Storms and earthquakes near the way">
                {nature.map(({ s, off }) => <SignalRow key={s.id} s={s} aside={`${Math.round(off)} km from the way`} />)}
                {!nature.length && <p className="empty">{failed ? "We could not check: the earthquake or storm source did not answer." : waiting ? "Checking" : "No strong one within 500 km in this period."}</p>}
              </Section>
            </div>
            {direct.data.gap > 100 && <p className="hint">The map of sea routes starts {far(direct.data.gap)} from one of these ports, so the distance is rough.</p>}
          </>
        )}
      <p className="hint">This is the shortest way on a map of sea lanes, not the track of a certain ship. Carriers choose for safety, price and other stops, so ask yours. Ship counts: <Out href="https://portwatch.imf.org">IMF PortWatch</Out>. Sea lanes: <Out href="https://github.com/eurostat/searoute">Eurostat SeaRoute</Out>.</p>
    </>
  );
}

