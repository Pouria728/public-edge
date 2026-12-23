import { useEffect, useMemo, useRef, useState } from "react";
import Globe, { type GlobeMethods } from "react-globe.gl";
import { useElementSize, useReducedMotion } from "@mantine/hooks";
import { Color, MeshPhongMaterial, SRGBColorSpace, TextureLoader } from "three";
import { mesh } from "topojson-client";
import type { MultiLineString } from "geojson";
import land from "world-atlas/countries-110m.json";
import states from "us-atlas/states-10m.json";
import night from "../assets/earth-night.jpg";
import type { Alert } from "../types";
import { money } from "../format";
import { CALM, FLARE } from "./colors";

const HOME = { lat: 36, lng: -95, altitude: 1.45 };

type Pin = { alert: Alert; lat: number; lng: number };
type Line = { points: [number, number][]; state: boolean };

const lines = (m: MultiLineString, state: boolean): Line[] =>
  m.coordinates.map((c) => ({ points: c.map(([x, y]) => [y, x] as [number, number]), state }));

const BORDERS: Line[] = [
  ...lines(mesh(land as never, (land as never as { objects: { countries: never } }).objects.countries), false),
  ...lines(
    mesh(states as never, (states as never as { objects: { states: never } }).objects.states, (a, b) => a !== b),
    true,
  ),
];

const color = (a: Alert) => (a.rare ? FLARE : CALM);
/** $250k is a short beam, $100M a tall one. */
const height = (a: Alert) => 0.02 + 0.055 * Math.max(0, Math.log10(a.total / 1e5));

/** One pin per alert; companies in the same city stand side by side instead of on one spot. */
export function pinsOf(alerts: Alert[]): Map<string, Pin> {
  const used = new Map<string, number>();
  const out = new Map<string, Pin>();
  for (const a of alerts) {
    if (!a.place) continue;
    const key = `${a.place.lat.toFixed(0)},${a.place.lon.toFixed(0)}`;
    const n = used.get(key) ?? 0;
    used.set(key, n + 1);
    const r = 0.36 * Math.sqrt(n);
    out.set(a.id, { alert: a, lat: a.place.lat + r * Math.sin(n * 2.4), lng: a.place.lon + r * Math.cos(n * 2.4) });
  }
  return out;
}

/** Biggest purchases first, skipping any whose name would cover another. */
function tagged(pins: Pin[], selected: string | null, wide: boolean): Pin[] {
  if (selected) return pins.filter((p) => p.alert.id === selected);
  const out: Pin[] = [];
  for (const p of [...pins].sort((a, b) => b.alert.total - a.alert.total)) {
    if (out.length === (wide ? 7 : 3)) break;
    const apart = wide ? [3.4, 19] : [9, 60];
    if (out.every((q) => Math.abs(p.lat - q.lat) > apart[0] || Math.abs(p.lng - q.lng) > apart[1])) out.push(p);
  }
  return out;
}

type Props = {
  all: Alert[];
  shown: Alert[];
  selected: string | null;
  onSelect: (id: string) => void;
};

export default function GlobeView({ all, shown, selected, onSelect }: Props) {
  const globe = useRef<GlobeMethods | undefined>(undefined);
  const { ref, width, height: h } = useElementSize();
  const still = useReducedMotion();
  const [ready, setReady] = useState(false);
  const wide = width > 860;

  const pins = useMemo(() => pinsOf(all), [all]);
  const visible = useMemo(() => shown.flatMap((a) => pins.get(a.id) ?? []), [shown, pins]);
  const tags = useMemo(() => tagged(visible, selected, wide), [visible, selected, wide]);
  const rings = useMemo(
    () => visible.filter((p) => (selected ? p.alert.id === selected : p.alert.rare)),
    [visible, selected],
  );

  const material = useMemo(() => {
    const map = new TextureLoader().load(night);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    // The photo lights itself, so city lights stay visible on every side of the globe.
    return new MeshPhongMaterial({ map, emissiveMap: map, emissive: new Color("#ffffff"), emissiveIntensity: 1.5, shininess: 4 });
  }, []);

  useEffect(() => {
    const g = globe.current;
    if (!ready || !g) return;
    const c = g.controls();
    c.enableZoom = wide; // on a phone the page itself scrolls
    c.minDistance = 125;
    c.maxDistance = 420;
    g.pointOfView({ lat: 18, lng: -60, altitude: still ? HOME.altitude : 3.2 }, 0);
    g.pointOfView({ ...HOME, altitude: wide ? HOME.altitude : 1.9 }, still ? 0 : 2600);
  }, [ready, wide, still]);

  useEffect(() => {
    const g = globe.current;
    if (!ready || !g) return;
    const p = selected ? pins.get(selected) : null;
    if (p) g.pointOfView({ lat: p.lat - 2, lng: p.lng, altitude: 0.62 }, still ? 0 : 1400);
    else if (g.pointOfView().altitude < 0.9) g.pointOfView({ ...HOME, altitude: wide ? HOME.altitude : 1.9 }, still ? 0 : 1200);
  }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="globe" ref={ref} aria-hidden="true">
      {width > 0 && (
        <Globe
          ref={globe}
          width={width}
          height={h}
          globeOffset={wide ? [200, -28] : [0, 0]}
          backgroundColor="rgba(0,0,0,0)"
          globeMaterial={material}
          atmosphereColor="#5fb4ff"
          atmosphereAltitude={0.19}
          onGlobeReady={() => setReady(true)}
          pathsData={BORDERS}
          pathPoints="points"
          pathColor={(l: object) => ((l as Line).state ? "rgba(143,214,255,0.16)" : "rgba(143,214,255,0.3)")}
          pathTransitionDuration={0}
          pointsData={visible}
          pointColor={(p) => color((p as Pin).alert) + (selected && (p as Pin).alert.id !== selected ? "55" : "ff")}
          pointAltitude={(p) => height((p as Pin).alert)}
          pointRadius={(p) => ((p as Pin).alert.id === selected ? 0.2 : 0.13)}
          pointResolution={10}
          pointsTransitionDuration={still ? 0 : 500}
          pointLabel={(p) => {
            const a = (p as Pin).alert;
            const d = document.createElement("div");
            d.className = "tip";
            d.textContent = a.headline;
            return d.outerHTML;
          }}
          onPointClick={(p) => onSelect((p as Pin).alert.id)}
          ringsData={still ? [] : rings}
          ringColor={(p: object) => (t: number) => {
            const c = new Color(color((p as Pin).alert));
            return `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${(1 - t) * 0.8})`;
          }}
          ringMaxRadius={2.6}
          ringPropagationSpeed={1.3}
          ringRepeatPeriod={1900}
          htmlElementsData={tags}
          htmlAltitude={(p) => height((p as Pin).alert)}
          htmlTransitionDuration={0}
          htmlElement={(p) => {
            const a = (p as Pin).alert;
            const box = document.createElement("div");
            const el = document.createElement("div");
            el.className = "tag";
            el.style.setProperty("--c", color(a));
            el.textContent = a.company;
            const b = document.createElement("b");
            b.textContent = money(a.total);
            el.append(b);
            el.onclick = () => onSelect(a.id);
            // The library centres the element on the beam; keep the name to its right.
            box.style.width = "0";
            box.append(el);
            return box;
          }}
          htmlElementVisibilityModifier={(el, on) => {
            el.style.opacity = on ? "1" : "0";
            el.style.pointerEvents = on ? "auto" : "none";
          }}
        />
      )}
    </div>
  );
}
