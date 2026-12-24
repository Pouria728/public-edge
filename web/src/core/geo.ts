import { geoContains, geoDistance, geoInterpolate } from "d3-geo";
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";

export type CountryShape = Feature<Polygon | MultiPolygon, { name: string; iso3: string }>;

export const km = (a: { lat: number | null; lon: number | null }, b: { lat: number | null; lon: number | null }) =>
  geoDistance([a.lon ?? 0, a.lat ?? 0], [b.lon ?? 0, b.lat ?? 0]) * 6371;

/** The shortest line over the globe, with longitudes kept continuous across the date line. */
export function arc(from: [number, number], to: [number, number]): [number, number][] {
  const at = geoInterpolate(from, to);
  const steps = Math.max(8, Math.round(geoDistance(from, to) * 24));
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const [x, y] = at(i / steps);
    const last = out.at(-1)?.[0] ?? x;
    out.push([x + 360 * Math.round((last - x) / 360), y]);
  }
  return out;
}

export async function loadCountries(iso3ByNum: Map<string, string>): Promise<FeatureCollection<Polygon | MultiPolygon, { name: string; iso3: string }>> {
  const [{ default: topo }, { feature }] = await Promise.all([import("world-atlas/countries-50m.json"), import("topojson-client")]);
  const all = feature(topo as never, (topo as never as { objects: { countries: never } }).objects.countries) as unknown as FeatureCollection<Polygon | MultiPolygon, { name: string }>;
  return {
    type: "FeatureCollection",
    features: all.features.map((f) => ({ ...f, properties: { name: f.properties.name, iso3: iso3ByNum.get(String(f.id)) ?? "" } })),
  };
}

export const countryAt = (shapes: CountryShape[], lat: number, lon: number) =>
  shapes.find((s) => s.properties.iso3 && geoContains(s, [lon, lat]))?.properties.iso3;

/** Middle of the largest part, so France is not placed near Guiana. */
export function anchor(shape: CountryShape): [number, number] {
  const rings = shape.geometry.type === "Polygon" ? [shape.geometry.coordinates[0]] : shape.geometry.coordinates.map((p) => p[0]);
  let best: [number, number] = [0, 0];
  let size = -1;
  for (const r of rings) {
    let a = 0, x = 0, y = 0;
    for (let i = 0; i < r.length - 1; i++) {
      const c = r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
      a += c; x += (r[i][0] + r[i + 1][0]) * c; y += (r[i][1] + r[i + 1][1]) * c;
    }
    if (Math.abs(a) > size && a) { size = Math.abs(a); best = [x / (3 * a), y / (3 * a)]; }
  }
  return best;
}

const patterns = new Map<string, RegExp>(); // building one is slow, and every headline asks for all of them
const names = (c: string) => {
  let p = patterns.get(c);
  if (!p) patterns.set(c, (p = new RegExp(`\\b${c.toLowerCase().replace(/[^a-z ]/g, ".")}(n|ian|i|ese)?\\b`)));
  return p;
};

/** Machines pin "tankers off Iraq" to Dubai. When the headline names another country, show no place. */
export function misplaced(title: string, place: string, countries: string[]) {
  const text = title.toLowerCase(), here = place.toLowerCase();
  // "... off Sri Lanka" says where, even when the place we were given is named too.
  const said = text.match(/\b(?:off|in|near|inside|outside) (.+)$/)?.[1];
  if (said && countries.some((c) => said.startsWith(c.toLowerCase()) && !here.includes(c.toLowerCase()))) return true;
  return countries.some((c) => names(c).test(text) && !here.includes(c.toLowerCase())) && !countries.some((c) => here.includes(c.toLowerCase()) && names(c).test(text));
}
