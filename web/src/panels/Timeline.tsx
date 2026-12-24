import { useEffect, useState } from "react";
import { ActionIcon, Button, SegmentedControl, Slider } from "@mantine/core";
import { IconPlayerPauseFilled, IconPlayerPlayFilled } from "@tabler/icons-react";
import { addDays, day, shortDay } from "../core/format";
import { LONG, SHORT, type Span } from "../core/address";
import { useStore } from "../core/store";
import { usePicture } from "../core/useWorld";

/** One bar a day: how many unusual things began. Moves the whole screen. */
export default function Timeline() {
  const { back, window, span, selected, set, select } = useStore();
  const { timeline, asOf, widening } = usePicture();
  const [playing, setPlaying] = useState(false);
  const step = span === LONG ? 3 : 1;
  useEffect(() => {
    if (!playing || widening) return;
    const t = setTimeout(() => (back > 0 ? set({ back: Math.max(0, back - step) }) : setPlaying(false)), 350);
    return () => clearTimeout(t);
  }, [playing, back, set, step, widening]);
  const top = Math.max(4, ...timeline.map((d) => d.n[0] + d.n[1]));
  const at = span - back;
  const replay = playing ? "Pause" : `Replay the last ${span === LONG ? "year" : "90 days"}`;
  const stretch = (v: Span) => { setPlaying(false); set({ span: v, back: Math.min(back, v) }); };
  return (
    <div className="timeline">
      <ActionIcon variant="default" size={30} aria-label={replay} title={replay}
        onClick={() => { if (!playing && back === 0) set({ back: span }); setPlaying(!playing); }}>
        {playing ? <IconPlayerPauseFilled size={14} /> : <IconPlayerPlayFilled size={14} />}
      </ActionIcon>
      <SegmentedControl className="span" size="xs" orientation="vertical" aria-label="Length of the timeline" value={String(span)} onChange={(v) => stretch(Number(v) as Span)} data={[{ value: String(SHORT), label: "90d" }, { value: String(LONG), label: "1y" }]} />
      <div className="track">
        <div className={`bars${span === LONG ? " long" : ""}${widening ? " wait" : ""}`} aria-hidden="true">
          {timeline.map((d, i) => (
            <span key={d.date} className={i <= at && i > at - window ? "in" : ""}>
              <i className="b2" style={{ height: `${(d.n[1] / top) * 100}%` }} />
              <i className="b1" style={{ height: `${(d.n[0] / top) * 100}%` }} />
            </span>
          ))}
        </div>
        <Slider size={2} thumbSize={12} min={0} max={span} value={at} label={(v) => shortDay(timeline[v]?.date ?? asOf)} thumbLabel="Date shown"
          onChange={(v) => { setPlaying(false); set({ back: span - v }); }} />
      </div>
      <div className="clock">
        <b>{day(asOf)}</b>
        {widening ? <span role="status">Reading the year</span> : back ? <Button size="compact-xs" variant="subtle" onClick={() => { setPlaying(false); set({ back: 0 }); }}>Back to today</Button> : <span>Today</span>}
        {!selected?.startsWith("change:") && <button className="link" onClick={() => { setPlaying(false); select(`change:${addDays(asOf, -30)}`); }}>What changed?</button>}
      </div>
    </div>
  );
}
