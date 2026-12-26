import { useEffect, useMemo, useRef, useState } from "react";
import { geoDistance, geoGraticule10, geoOrthographic, geoPath, type GeoPermissibleObjects } from "d3-geo";
import { useElementSize } from "@mantine/hooks";
import { heatOf, loudest } from "../core/heat";
import { useStore } from "../core/store";
import { useMarks } from "../core/today";
import { usePicture } from "../core/useWorld";
import { HEAT, HOT_WORDS, SHAPES } from "./shapes";
import { nameOf, says } from "./says";

const CENTER: [number, number] = [-10, 24];
const wake = () => useStore.setState({ globe: true });

/** The same view and the same marks as the full globe, drawn once. It stands in until the full one is wanted,
 *  which costs a phone several seconds and more than a megabyte. */
export default function LightGlobe({ waiting = false }: { waiting?: boolean }) {
  const { signals } = usePicture();
  const { select } = useStore();
  const { show, named } = useMarks();
  const { ref, width, height } = useElementSize();
  const from = useRef(0);
  const [land, setLand] = useState<GeoPermissibleObjects | null>(null);
  useEffect(() => {
    void Promise.all([import("world-atlas/land-110m.json"), import("topojson-client")]).then(([{ default: topo }, { feature }]) =>
      setLand(feature(topo as never, (topo as never as { objects: { land: never } }).objects.land) as unknown as GeoPermissibleObjects));
  }, []);
  const r = 0.47 * Math.min(width, height);
  const project = useMemo(() => geoOrthographic().rotate([-CENTER[0], -CENTER[1]]).translate([width / 2, height / 2]).scale(Math.max(r, 1)).clipAngle(90), [width, height, r]);
  const drawn = useMemo(() => { const path = geoPath(project); return { land: land ? (path(land) ?? "") : "", lines: path(geoGraticule10()) ?? "" }; }, [project, land]);
  const marks = useMemo(() => {
    const taken: [number, number, number, number][] = [];
    return signals
      .filter((s) => s.level && show(s) && geoDistance([s.lon!, s.lat!], CENTER) < 1.5)
      .sort((a, b) => heatOf(b) - heatOf(a) || +(b.layer === "shipping") - +(a.layer === "shipping"))
      .map((s) => {
        const [x, y] = project([s.lon!, s.lat!])!;
        const name = named(s) ? nameOf(s) : "", wide = Math.max(name.length, says(s).length) * 7.4;
        // Near the right edge the words go to the left of the mark, so they are never cut off.
        const left = x + 14 + wide > width, from = left ? x - 14 - wide : x + 14;
        const free = !!name && from > 0 && !taken.some(([a, b, c, d]) => from < c && from + wide > a && y - 14 < d && y + 14 > b);
        if (free) taken.push([from, y - 14, from + wide, y + 14]);
        return { s, x, y, left, name: free ? name : "" };
      });
  }, [signals, show, named, project, width]);
  const waves = useStore((s) => s.waves), loud = loudest(marks.map((m) => m.s));
  return (
    <div className="map light" ref={ref} onClick={wake}
      // A sideways swipe means turning; up and down scrolls the page. Waking on the first touch would lose the tap on a mark.
      onPointerDown={(e) => { from.current = e.clientX; }} onPointerMove={(e) => { if (e.buttons && Math.abs(e.clientX - from.current) > 12) wake(); }}>
      {width > 0 && (
        <svg width={width} height={height} aria-hidden="true">
          <circle cx={width / 2} cy={height / 2} r={r} fill="#0a0d14" stroke="#39435a" />
          <path d={drawn.lines} fill="none" stroke="#fff" strokeOpacity={0.045} />
          <path d={drawn.land} fill="#1b2233" stroke="#3a4560" strokeWidth={0.6} />
          {marks.map(({ s, x, y, left, name }) => (
            <g key={s.id} transform={`translate(${x},${y})`} onClick={() => select(s.id)}>
              <circle r={heatOf(s) === 3 ? 20 : 16} fill={HEAT[heatOf(s)]} fillOpacity={s.level === 2 ? 0.18 : 0} />
              <path d={SHAPES[s.layer].d} transform={heatOf(s) === 3 ? "translate(-9.5,-9.5) scale(0.95)" : "translate(-7.5,-7.5) scale(0.75)"} fill={SHAPES[s.layer].hollow ? "none" : HEAT[heatOf(s)]} stroke={SHAPES[s.layer].hollow ? HEAT[heatOf(s)] : "none"} strokeWidth={2.6} />
              {name && <text x={left ? -13 : 13} textAnchor={left ? "end" : "start"}><tspan y={-3}>{name}</tspan><tspan x={left ? -13 : 13} y={13} fill={heatOf(s) === 3 ? HOT_WORDS : HEAT[s.level]}>{says(s)}</tspan></text>}
            </g>
          ))}
        </svg>
      )}
      {marks.filter((m) => loud.includes(m.s)).map(({ s, x, y }) => <i key={s.id} className={`wave${waves ? "" : " still"}`} style={{ position: "absolute", left: x - 13, top: y - 13 }} />)}
      <button className="wake" onClick={wake}>{waiting ? "Loading the full globe" : "Turn the globe"}</button>
    </div>
  );
}
