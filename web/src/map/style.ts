import type { StyleSpecification } from "maplibre-gl";

const label = ["coalesce", ["get", "name:en"], ["get", "name:latin"], ["get", "name"]] as never;
const place = (id: string, classes: string[], more: object, minzoom = 0, maxzoom = 24, rank: number = 99) =>
  ({
    id, type: "symbol", source: "osm", "source-layer": "place", minzoom, maxzoom,
    filter: ["all", ["in", ["get", "class"], ["literal", classes]], ["<=", ["coalesce", ["get", "rank"], 50], rank]],
    layout: { "text-field": label, "text-font": ["Noto Sans Regular"], "text-size": 11, "text-max-width": 8, ...more },
    paint: { "text-color": "#7f8693", "text-halo-color": "rgba(9,10,12,0.85)", "text-halo-width": 1.2 },
  }) as never;
const road = (id: string, classes: string[], color: string, minzoom: number, width: [number, number]) =>
  ({
    id, type: "line", source: "osm", "source-layer": "transportation", minzoom,
    filter: ["in", ["get", "class"], ["literal", classes]],
    paint: { "line-color": color, "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], minzoom, width[0], 16, width[1]] },
  }) as never;

/** Graphite base map from OpenFreeMap vector tiles (OpenStreetMap data, no key). */
export const BASE_STYLE: StyleSpecification = {
  version: 8,
  projection: { type: "globe" },
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: { osm: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
  sky: {
    "sky-color": "#0d1626", "horizon-color": "#5f7fae", "fog-color": "#18202c",
    "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.8, 5, 0.35, 7, 0],
  },
  layers: [
    { id: "land", type: "background", paint: { "background-color": "#20242c" } },
    { id: "water", type: "fill", source: "osm", "source-layer": "water", paint: { "fill-color": "#0c1119" } },
    { id: "states", type: "line", source: "osm", "source-layer": "boundary", minzoom: 3.5, filter: ["==", ["get", "admin_level"], 4], paint: { "line-color": "#30353e", "line-width": 0.6 } },
    { id: "borders", type: "line", source: "osm", "source-layer": "boundary", filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]], paint: { "line-color": "#566071", "line-width": ["interpolate", ["linear"], ["zoom"], 0, 0.5, 6, 1.2] } },
    { id: "runways", type: "line", source: "osm", "source-layer": "aeroway", minzoom: 10, paint: { "line-color": "#343a44", "line-width": 2 } },
    { id: "buildings", type: "fill", source: "osm", "source-layer": "building", minzoom: 13, paint: { "fill-color": "#262a32" } },
    road("streets", ["minor", "service", "tertiary"], "#282c34", 12, [0.4, 5]),
    road("rail", ["rail"], "#3a404b", 9, [0.4, 2]),
    road("roads", ["primary", "secondary"], "#30353e", 8, [0.4, 7]),
    road("motorways", ["motorway", "trunk"], "#434a56", 5, [0.4, 9]),
    place("cities-small", ["town"], {}, 8),
    place("cities", ["city"], {}, 3.2, 24, 8),
    place("countries", ["country"], { "text-size": ["interpolate", ["linear"], ["zoom"], 1, 9.5, 5, 13], "text-transform": "uppercase", "text-letter-spacing": 0.08 }, 1, 7, ["step", ["zoom"], 1, 2.4, 2, 3.4, 9] as never),
  ],
};
