import { useEffect, useState } from "react";
import { ActionIcon, Button, Slider } from "@mantine/core";
import { IconPlayerPauseFilled, IconPlayerPlayFilled } from "@tabler/icons-react";
import { day, shortDay } from "../core/format";
import { HISTORY } from "../core/sources";
import { useStore } from "../core/store";
import { usePicture } from "../core/useWorld";

/** Ninety days, one bar each: how many unusual things began that day. Moves the whole screen. */
export default function Timeline() {
  const { back, window, set } = useStore();
  const { timeline, asOf } = usePicture();
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => (back > 0 ? set({ back: back - 1 }) : setPlaying(false)), 350);
    return () => clearTimeout(t);
  }, [playing, back, set]);
  const top = Math.max(4, ...timeline.map((d) => d.n[0] + d.n[1]));
  const at = HISTORY - back;
  return (
    <div className="timeline">
      <ActionIcon variant="default" size={30} aria-label={playing ? "Pause" : "Replay the last 90 days"} title={playing ? "Pause" : "Replay the last 90 days"}
        onClick={() => { if (!playing && back === 0) set({ back: HISTORY }); setPlaying(!playing); }}>
        {playing ? <IconPlayerPauseFilled size={14} /> : <IconPlayerPlayFilled size={14} />}
      </ActionIcon>
      <div className="track">
        <div className="bars" aria-hidden="true">
          {timeline.map((d, i) => (
            <span key={d.date} className={i <= at && i > at - window ? "in" : ""}>
              <i className="b2" style={{ height: `${(d.n[1] / top) * 100}%` }} />
              <i className="b1" style={{ height: `${(d.n[0] / top) * 100}%` }} />
            </span>
          ))}
        </div>
        <Slider size={2} thumbSize={12} min={0} max={HISTORY} value={at} label={(v) => shortDay(timeline[v].date)} thumbLabel="Date shown"
          onChange={(v) => { setPlaying(false); set({ back: HISTORY - v }); }} />
      </div>
      <div className="clock">
        <b>{day(asOf)}</b>
        {back ? <Button size="compact-xs" variant="subtle" onClick={() => { setPlaying(false); set({ back: 0 }); }}>Back to today</Button> : <span>Today</span>}
      </div>
    </div>
  );
}
