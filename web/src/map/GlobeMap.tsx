import { has } from "../core/off";
import "maplibre-gl/dist/maplibre-gl.css";
import { setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useEffect, useMemo, useRef, useState } from "react";
import { AttributionControl, Layer, Map, Marker, NavigationControl, Source, type MapLayerMouseEvent, type MapRef } from "@vis.gl/react-maplibre";
import { useReducedMotion } from "@mantine/hooks";
import type { Feature, FeatureCollection } from "geojson";
import { heatOf, loudest, type Heat } from "../core/heat";
import type { LayerId, Level } from "../core/model";
import { addDays, iso } from "../core/format";
import { arc } from "../core/geo";
import { locate } from "../core/locate";
import { useVoyage } from "../core/route";
import { useStore } from "../core/store";
import { useMarks } from "../core/today";
import { usePicture } from "../core/useWorld";
import { HEAT, SHAPES, glyphImage } from "./shapes";
import { nameOf, says } from "./says";
import { BASE_STYLE } from "./style";
import { Tip, type TipAt } from "./Tip";

setWorkerUrl(workerUrl);

const collect = (features: Feature[]): FeatureCollection => ({ type: "FeatureCollection", features });
const point = (lon: number, lat: number, properties: object): Feature => ({ type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties });
const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best";
const CLICKABLE = ["marks", "ports", "arcs-hit", "country-fill"];

/** Zoom at which the globe just fits the space it has. */
const wholeGlobe = (el: HTMLElement) => Math.log2((0.94 * Math.max(200, Math.min(el.clientWidth, el.clientHeight))) / 132);

export default function GlobeMap({ onReady }: { onReady: () => void }) {
  const map = useRef<MapRef>(null);
  const [ready, setReady] = useState(false);
  const [tip, setTip] = useState<TipAt | null>(null);
  const [area, setArea] = useState<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState("");
  const [flipped, setFlipped] = useState("");
  const still = useReducedMotion();
  const opened = useRef(false);
  const { layers, view, selected, select, back, room } = useStore();
  const { show, named } = useMarks();
  const pic = usePicture();
  const { signals, shapes, anchors, shifts, asOf, q } = pic;
  const world = q.world.data;
  const [type, key] = selected?.split(/:(.*)/s) ?? [];
  const country = type === "country" ? key : null;

  const countries = useMemo(() => collect(shapes), [shapes]);
  const marks = useMemo(() => {
    const spots = new globalThis.Map<string, number>();
    return collect(
      signals.filter(show).map((s) => {
        // Companies in one city would hide each other: fan them out a little.
        const spot = `${s.lat!.toFixed(1)},${s.lon!.toFixed(1)}`;
        const n = spots.get(spot) ?? 0;
        spots.set(spot, n + 1);
        const r = 0.22 * Math.sqrt(n);
        return point(s.lon! + r * Math.cos(n * 2.4), s.lat! + r * Math.sin(n * 2.4), {
          id: s.id, title: s.title, detail: s.detail, level: s.level, heat: heatOf(s), icon: `${s.layer}-${heatOf(s)}`,
          name: named(s) ? nameOf(s) : "", says: named(s) ? says(s) : "", left: flipped.includes(`|${s.id}|`),
          order: -heatOf(s) * 10 - (s.layer === "shipping" ? 5 : 0),
        });
      }),
    );
  }, [signals, show, named, flipped]);
  /** Words that would run off the right edge, or under the zoom buttons, go to the left of their mark. */
  const flip = () => {
    const m = map.current;
    if (!m) return;
    const { clientWidth: w, clientHeight: h } = m.getContainer();
    const out = signals.filter((s) => {
      if (s.lat == null || !nameOf(s)) return false;
      const { x, y } = m.project([s.lon!, s.lat]);
      const wide = Math.max(nameOf(s).length, says(s).length) * 7.4 + 14;
      return x < w && x > wide && x + wide > (y > h - 100 ? w - 50 : w);
    });
    setFlipped(out.map((s) => `|${s.id}|`).join(""));
  };
  useEffect(() => { if (ready) flip(); }, [ready, signals]); // eslint-disable-line react-hooks/exhaustive-deps
  const ports = useMemo(
    () => collect((q.ports.data ?? []).map((p, i) => point(p.lon, p.lat, { id: `port:${p.id}`, title: `Port of ${p.name}`, detail: `${p.country}, about ${Math.round(p.ships / 365)} ships a day`, ships: p.ships, rank: i }))),
    [q.ports.data],
  );
  const { direct, other } = useVoyage(selected, pic);
  const way = direct.data?.line, around = other.data?.line;
  const ways = useMemo(() => collect([[way, 1], [around, 0]].flatMap(([line, main]) => (line ? [{ type: "Feature", geometry: { type: "LineString", coordinates: line as number[][] }, properties: { main } } as Feature] : []))), [way, around]);
  // Show the whole way, with its middle in front.
  useEffect(() => {
    if (!ready || !way) return;
    opened.current = true;
    const [lon, lat] = way[Math.floor(way.length / 2)];
    map.current?.flyTo({ center: [((lon + 540) % 360) - 180, lat], zoom: wholeGlobe(map.current.getContainer()), duration: still ? 0 : 1600 });
  }, [ready, way]); // eslint-disable-line react-hooks/exhaustive-deps
  const waves = useStore((s) => s.waves);
  const loud = useMemo(() => loudest(signals.filter(show)), [signals, show]);
  const arcs = useMemo(() => {
    if (!world || !anchors.size) return collect([]);
    const name = (c: string) => world.countries[c]?.name ?? c;
    const line = (from: string, to: string, now: number, change: number | null, level: Level): Feature[] => {
      const a = anchors.get(from);
      const b = anchors.get(to);
      if (!a || !b) return [];
      const how = change == null ? "" : `, ${change >= 0 ? "up" : "down"} ${Math.abs(Math.round(change * 100))}% on the year before`;
      return [{ type: "Feature", geometry: { type: "LineString", coordinates: arc(a, b) }, properties: { id: `country:${from}`, title: `${name(from)} to ${name(to)}`, detail: `$${Math.round(now / 1e9)} billion of goods in a year${how}`, now, level } }];
    };
    if (country) {
      const t = world.trade[country];
      return collect((t?.partners ?? []).flatMap((p) => (p.x[0] ? line(country, p.iso3, p.x[0], p.x[1] ? p.x[0] / p.x[1] - 1 : null, shifts.find((s) => s.from === country && s.to === p.iso3)?.level ?? 0) : [])));
    }
    if (!layers.trade) return collect([]);
    // Overview: the ten largest flows for orientation, plus the ten largest unusual moves.
    const big = [...shifts].sort((a, b) => b.now - a.now).slice(0, 10);
    const odd = shifts.filter((s) => s.level && !big.includes(s)).slice(0, 10);
    return collect([...big, ...odd].flatMap((s) => line(s.from, s.to, s.now, s.change, s.level)));
  }, [world, anchors, country, layers.trade, shifts]);

  // Fly to whatever was opened, from wherever it was opened.
  const spot = locate(selected, pic);
  const target = spot ? `${selected}|${spot.lat}` : "";
  useEffect(() => {
    if (!ready) return;
    if (!selected && opened.current) {
      opened.current = false;
      map.current?.flyTo({ zoom: wholeGlobe(map.current.getContainer()), duration: still ? 0 : 1400 });
    }
    if (!spot) return;
    opened.current = true;
    const zoom = type === "country" ? 3 : type === "port" ? 9 : type === "passage" ? 5 : 4.6;
    map.current?.flyTo({ center: [spot.lon, spot.lat], zoom, duration: still ? 0 : 1800 });
  }, [ready, target, selected]); // eslint-disable-line react-hooks/exhaustive-deps

  // The globe is hidden in rooms without a place, so its size may have changed since.
  useEffect(() => {
    if (ready && !selected) requestAnimationFrame(() => { map.current?.resize(); map.current?.jumpTo({ zoom: wholeGlobe(map.current.getContainer()) }); });
  }, [ready, room]); // eslint-disable-line react-hooks/exhaustive-deps

  /** What is under the pointer. In the empty space around the globe the map answers with the
   *  nearest land on its rim, so a country only counts where the pointer is really on the globe. */
  const under = (e: MapLayerMouseEvent) => {
    const f = e.features?.[0];
    if (f?.layer.id !== "country-fill") return f;
    const p = e.target.project(e.lngLat);
    return Math.hypot(p.x - e.point.x, p.y - e.point.y) < 4 ? f : undefined;
  };
  const onMove = (e: MapLayerMouseEvent) => {
    const f = under(e);
    setHovered(f?.layer.id === "country-fill" ? String(f.properties.iso3) : "");
    setTip(f ? { x: e.point.x, y: e.point.y, title: String(f.properties.title ?? f.properties.name), detail: String(f.properties.detail ?? "") } : null);
  };
  const onClick = (e: MapLayerMouseEvent) => {
    const f = under(e);
    if (!f) return;
    if (f.layer.id === "country-fill") f.properties.iso3 && select(`country:${f.properties.iso3}`);
    else select(String(f.properties.id));
  };

  // The day's satellite pass is complete everywhere about a day later.
  const imagery = back ? asOf : addDays(iso(Date.now()), -1);
  return (
    <div className="map" ref={setArea} role="application" aria-label="Globe. Everything on it is also in the lists beside it.">
      <Map
        ref={map}
        initialViewState={{ longitude: -10, latitude: 24, zoom: 1.75 }}
        minZoom={0.8}
        mapStyle={BASE_STYLE}
        attributionControl={false}
        interactiveLayerIds={ready ? CLICKABLE : []}
        cursor={tip ? "pointer" : "grab"}
        onStyleData={({ target: m }) => {
          // Earlier than "load", which waits for every tile of the base map.
          if (ready || !m.getLayer("states")) return;
          for (const l of Object.keys(SHAPES) as LayerId[])
            for (const n of [0, 1, 2, 3] as Heat[]) if (!m.hasImage(`${l}-${n}`)) m.addImage(`${l}-${n}`, glyphImage(l, n), { pixelRatio: 2 });
          m.jumpTo({ zoom: wholeGlobe(m.getContainer()) });
          // The credits fold into their button once they have been readable for a while.
          setTimeout(() => m.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"), 8000);
          setReady(true);
          m.once("idle", onReady);
          setTimeout(onReady, 2500); // a slow tile must not keep the drawing in front
        }}
        onMoveEnd={flip}
        onResize={flip}
        onMouseMove={onMove}
        onMouseLeave={() => { setTip(null); setHovered(""); }}
        onClick={onClick}
      >
        <NavigationControl position="bottom-right" showCompass={false} />
        <AttributionControl position="bottom-right" compact customAttribution={['Imagery <a href="https://earthdata.nasa.gov/gibs">NASA GIBS</a>', ...(has("ships") ? ['Shipping <a href="https://portwatch.imf.org">IMF PortWatch</a>'] : [])]} />
        {ready && (
          <>
            {/* Same dark floor under every tile, so half-loaded pictures do not look like patches. */}
            <Layer id="night-floor" type="background" beforeId="states" layout={{ visibility: view === "night" ? "visible" : "none" }} paint={{ "background-color": "#0b0d14", "background-opacity": ["interpolate", ["linear"], ["zoom"], 4, 0.82, 7, 0.45, 9, 0] }} />
            {view === "night" && (
              <Source id="night" type="raster" tileSize={256} maxzoom={8} tiles={[`${GIBS}/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png`]}>
                <Layer id="night" type="raster" beforeId="states" paint={{ "raster-saturation": -0.35, "raster-contrast": 0.3, "raster-brightness-min": 0.05, "raster-opacity": ["interpolate", ["linear"], ["zoom"], 4, 0.82, 7, 0.45, 9, 0] }} />
              </Source>
            )}
            {view === "satellite" && (
              <Source key={imagery} id="satellite" type="raster" tileSize={256} maxzoom={9} tiles={[`${GIBS}/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/${imagery}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`]}>
                <Layer id="satellite" type="raster" beforeId="states" paint={{ "raster-brightness-max": 0.72, "raster-saturation": -0.25 }} />
              </Source>
            )}
            <Source id="countries" type="geojson" data={countries}>
              {/* The night picture alone leaves dark land and sea the same black. */}
              <Layer id="land-lift" type="fill" beforeId="states" layout={{ visibility: view === "night" ? "visible" : "none" }} paint={{ "fill-color": "#8ea2c6", "fill-antialias": false, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 3, 0.17, 7, 0] }} />
              <Layer id="country-fill" type="fill" beforeId="states" paint={{ "fill-color": "#dfe4ee", "fill-opacity": ["case", ["==", ["get", "iso3"], country ?? "-"], 0.13, ["==", ["get", "iso3"], hovered || "-"], 0.07, 0] }} />
              <Layer id="country-line" type="line" beforeId="states" filter={["==", ["get", "iso3"], country ?? "-"]} paint={{ "line-color": "#dfe4ee", "line-width": 1.2 }} />
            </Source>
            <Source id="arcs" type="geojson" data={arcs}>
              <Layer id="arcs" type="line" layout={{ "line-cap": "round" }} paint={{ "line-color": ["match", ["get", "level"], 2, HEAT[2], 1, HEAT[1], "#a3abb9"], "line-width": ["interpolate", ["linear"], ["get", "now"], 1e10, 0.8, 5e11, 4], "line-opacity": ["match", ["get", "level"], 0, 0.42, 0.85] }} />
              <Layer id="arcs-hit" type="line" paint={{ "line-width": 12, "line-opacity": 0 }} />
            </Source>
            <Source id="ways" type="geojson" data={ways}>
              <Layer id="way-around" type="line" filter={["==", ["get", "main"], 0]} paint={{ "line-color": "#c3c8d1", "line-width": 1.6, "line-dasharray": [2, 2] }} />
              <Layer id="way" type="line" filter={["==", ["get", "main"], 1]} layout={{ "line-cap": "round", "line-join": "round" }} paint={{ "line-color": "#ffffff", "line-width": 2.4 }} />
            </Source>
            <Source id="ports" type="geojson" data={ports}>
              <Layer id="ports" type="circle" layout={{ visibility: layers.ports || type === "port" ? "visible" : "none" }}
                filter={["<", ["get", "rank"], ["step", ["zoom"], 250, 3, 700, 5, 3000]]}
                paint={{ "circle-color": "rgba(9,10,12,0.6)", "circle-stroke-width": 1.3, "circle-stroke-color": ["case", ["==", ["get", "id"], selected ?? ""], "#ffffff", "#8a919e"], "circle-radius": ["interpolate", ["linear"], ["sqrt", ["get", "ships"]], 10, 1.8, 210, 7] }} />
            </Source>
            <Source id="marks" type="geojson" data={marks}>
              <Layer id="halo" type="circle" filter={[">=", ["get", "heat"], 2]} paint={{ "circle-color": ["match", ["get", "heat"], 3, HEAT[3], HEAT[2]], "circle-opacity": ["match", ["get", "heat"], 3, 0.42, 0.24], "circle-blur": 1, "circle-radius": ["match", ["get", "heat"], 3, 30, 20] }} />
              <Layer id="chosen" type="circle" filter={["==", ["get", "id"], selected ?? ""]} paint={{ "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": "#ffffff", "circle-stroke-width": 1.5, "circle-radius": 14 }} />
              <Layer id="marks" type="symbol" layout={{ "icon-image": ["get", "icon"], "icon-size": ["interpolate", ["linear"], ["zoom"], 2, ["match", ["get", "heat"], 0, 0.42, 1, 0.76, 2, 0.9, 1.15], 5, ["match", ["get", "heat"], 0, 0.7, 1, 0.86, 2, 0.98, 1.25]], "icon-allow-overlap": true, "icon-ignore-placement": true, "symbol-sort-key": ["-", 0, ["get", "order"]] }} paint={{ "icon-opacity": ["interpolate", ["linear"], ["zoom"], 2, ["match", ["get", "level"], 0, ["case", ["==", ["get", "icon"], "earth-0"], 0.28, 0.6], 1], 5, 1] }} />
              <Layer id="mark-names" type="symbol" filter={["all", ["!=", ["get", "name"], ""], [">=", ["get", "level"], ["step", ["zoom"], 1, 4, 0]]]}
                layout={{ "text-field": ["format", ["get", "name"], {}, "\n", {}, ["get", "says"], { "font-scale": 0.94, "text-color": ["match", ["get", "heat"], 3, HEAT[3], 2, HEAT[2], 1, HEAT[1], "#8a919e"] }], "text-font": ["Noto Sans Regular"], "text-size": 13, "text-anchor": ["case", ["get", "left"], "right", "left"], "text-justify": ["case", ["get", "left"], "right", "left"], "text-max-width": 16, "text-offset": ["case", ["get", "left"], ["literal", [-1.1, 0]], ["literal", [1.1, 0]]], "symbol-sort-key": ["get", "order"], "text-optional": true }}
                paint={{ "text-color": ["match", ["get", "level"], 0, "#aab1bd", "#f4f5f7"], "text-halo-color": "rgba(9,10,12,0.92)", "text-halo-width": 1.6 }} />
            </Source>
            {/* Hidden on the far side of the globe, like the mark itself. */}
            {loud.map((s) => <Marker key={s.id} longitude={s.lon!} latitude={s.lat!} opacityWhenCovered="0" style={{ pointerEvents: "none" }}><i className={`wave${waves ? "" : " still"}`} /></Marker>)}
          </>
        )}
      </Map>
      {tip && <Tip tip={tip} area={area} />}
    </div>
  );
}
