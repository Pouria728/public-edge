import { has } from "../core/off";
import { useMemo, useState } from "react";
import { Button, TextInput } from "@mantine/core";
import { LONG } from "../core/address";
import { betRows, shipRows, turned, type Row } from "../core/compare";
import { addDays, count, day, iso, shortDay, fewer } from "../core/format";
import { useStore } from "../core/store";
import { usePicture } from "../core/useWorld";
import { lean, side } from "../core/words";
import { Section, SignalRow } from "./parts";

const points = (x: number) => (Math.round(x) === 0 ? "no change" : `${x > 0 ? "up" : "down"} ${Math.abs(x).toFixed(0)}`);

function Rows({ rows, show, diff, first, last }: { rows: Row[]; show: (x: number) => string; diff: (x: number) => string; first: string; last: string }) {
  const { select } = useStore();
  const [all, setAll] = useState(false);
  return (
    <>
      <div className="grid4 then">
        <span /><small>{shortDay(first)}</small><small>{shortDay(last)}</small><small>Change</small>
        {rows.slice(0, all ? undefined : 8).map((r) => (
          <button key={r.id} onClick={() => select(r.id)}>
            <span>{r.name}<small className="under">{turned(r)}</small></span><span className="num">{show(r.before)}</span><span className="num">{show(r.now)}</span><span className={`num metric l${r.level}`}>{diff(r.diff)}</span>
          </button>
        ))}
      </div>
      {rows.length > 8 && <button className="link" onClick={() => setAll(!all)}>{all ? "Only the largest" : `All ${rows.length}`}</button>}
    </>
  );
}

/** What is different between two days, across the sources that measure the same thing every day or week. */
export default function Change({ since }: { since: string }) {
  const { refine, set } = useStore();
  const { q, asOf, passages, all, widening } = usePicture();
  const today = iso(Date.now()), oldest = addDays(today, -LONG);
  const ok = /^\d{4}-\d\d-\d\d$/.test(since) && since < asOf && since >= oldest;
  const ships = useMemo(() => (ok ? shipRows(passages, since, asOf) : []), [ok, passages, since, asOf]);
  const bets = useMemo(() => (ok ? betRows(q.bets.data ?? [], since, asOf) : []), [ok, q.bets.data, since, asOf]);
  const events = useMemo(() => all.filter((s) => s.level === 2 && (s.layer === "insider" || s.layer === "earth") && s.time.slice(0, 10) > since && s.time.slice(0, 10) <= asOf).sort((a, b) => b.time.localeCompare(a.time)), [all, since, asOf]);
  const yields = q.insider.data?.yields ?? [];
  const a = yields.findLast((y) => y[0] <= since), b = yields.findLast((y) => y[0] <= asOf);
  const waiting = widening || q.passages.isPending || q.bets.isPending;
  const until = (list: string[]) => list.reduce((m, d) => (d <= asOf && d > m ? d : m), "");
  const shipDay = until(passages.map((p) => p.days.findLast((d) => d.date <= asOf)?.date ?? ""));
  const betDay = until((q.bets.data ?? []).map((m) => m.weeks.findLast((w) => w.date <= asOf)?.date ?? ""));
  const small = passages.filter((p) => !ships.some((r) => r.id === `passage:${p.passage.id}`)).map((p) => p.passage.name);
  const moved = ships.filter((r) => Math.abs(r.diff) >= 0.1).length;
  const start = (d: string) => refine(`change:${d}`);
  return (
    <>
      <header className="subject">
        <p>Then and now</p>
        <h2>What changed between two days</h2>
      </header>
      <div className="dates">
        <TextInput type="date" size="xs" label="First day" min={oldest} max={addDays(asOf, -1)} value={since} onChange={(e) => e.currentTarget.value && start(e.currentTarget.value)} />
        <TextInput type="date" size="xs" label="Last day" min={addDays(oldest, 1)} max={today} value={asOf} onChange={(e) => { const v = e.currentTarget.value; if (v && v <= today && v >= oldest) set({ back: Math.round((Date.parse(today) - Date.parse(v)) / 864e5) }); }} />
        <div className="quick">{([["A month", 30], ["3 months", 91], ["A year", 364]] as const).map(([label, n]) => <Button key={n} size="compact-xs" variant="default" disabled={addDays(asOf, -n) < oldest} onClick={() => start(addDays(asOf, -n))}>{label}</Button>)}</div>
      </div>
      {!ok ? <p className="empty">Choose a first day before {day(asOf)}, up to a year ago.</p> : waiting ? <p className="empty" role="status">Reading the older numbers</p> : (
        <>
          {ships.length > 0 && <p className="read">{moved ? `${moved} of ${ships.length} sea passages changed by a tenth or more.` : "No sea passage changed by a tenth or more."} The largest change: {ships[0].name}, from {count(ships[0].before)} ships a day to {count(ships[0].now)}.{bets[0] && ` Among funds' bets, ${bets[0].name} moved most: from ${side(bets[0].before)} to ${side(bets[0].now)}.`}</p>}
          <div className="columns">
            {has("ships") && <Section title="Ships a day" aside={<span>Weekly averages, counted to {shortDay(shipDay || asOf)}</span>} take={{ about: `Ships a day, ${day(since)} and ${day(asOf)}`, name: `ships-${since}-${asOf}`, source: "IMF PortWatch", rows: ships.map((r) => ({ passage: r.name, [since]: +r.before.toFixed(1), [asOf]: +r.now.toFixed(1), change: +r.diff.toFixed(3) })) }}>
              {ships.length ? <Rows rows={ships} show={count} diff={fewer} first={since} last={asOf} /> : <p className="empty">{q.passages.isError ? "The ship counts could not be loaded." : "No ship counts for these days."}</p>}
              {ships.length > 0 && small.length > 0 && <p className="hint">Not in the list, because fewer than 5 ships a day pass or a count is missing: {small.join(", ")}.</p>}
            </Section>}
            <Section title="Funds' bets" aside={<span>In points, report of {shortDay(betDay || asOf)}</span>} take={{ about: `Funds' net bets in % of open contracts, ${day(since)} and ${day(asOf)}`, name: `bets-${since}-${asOf}`, source: "CFTC", rows: bets.map((r) => ({ market: r.name, [since]: +r.before.toFixed(1), [asOf]: +r.now.toFixed(1), points: +r.diff.toFixed(1) })) }}>
              {bets.length ? <Rows rows={bets} show={lean} diff={points} first={since} last={asOf} /> : <p className="empty">{q.bets.isError ? "The bets could not be loaded." : "No bets for these days."}</p>}
              {bets.length > 0 && <p className="hint">&quot;Fall 9%&quot; means 9% more bets on a fall than on a rise. &quot;Down&quot; means they moved towards a fall.</p>}
            </Section>
            {a && b && (
              <Section title="US interest" aside={<span>US Treasury</span>}>
                <div className="grid4 then">
                  <span /><small>{shortDay(since)}</small><small>{shortDay(asOf)}</small><small>Points</small>
                  {([["3 months", 1], ["2 years", 2], ["10 years", 3], ["30 years", 4]] as const).map(([name, i]) => <div key={name}><span>{name}</span><span className="num">{a[i].toFixed(2)}%</span><span className="num">{b[i].toFixed(2)}%</span><span className="num">{b[i] >= a[i] ? "up" : "down"} {Math.abs(b[i] - a[i]).toFixed(2)}</span></div>)}
                </div>
              </Section>
            )}
            <Section title="Very unusual in between" aside={<span>{events.length} in all</span>}>
              {events.slice(0, 10).map((s) => <SignalRow key={s.id} s={s} />)}
              {!events.length && <p className="empty">No very unusual insider purchase, storm, fire or earthquake.</p>}
            </Section>
          </div>
          <p className="hint">Two days are two snapshots: something can have come and gone between them. A colour means unusual on the last day. Things that changed at the same time need not have the same cause.</p>
        </>
      )}
    </>
  );
}
