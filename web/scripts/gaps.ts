/** Writes data/feed/unexplained.json: node web/scripts/gaps.ts (Node 24 runs TypeScript as it is). */
import { readFileSync, writeFileSync } from "node:fs";
import { gaps } from "../src/core/gaps.ts";

const PORTWATCH = "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services";
const file = (path: string) => new URL(`../../${path}`, import.meta.url);

async function read(table: string, params: Record<string, string>): Promise<any[]> {
  const q = new URLSearchParams({ where: "1=1", returnGeometry: "false", f: "json", ...params });
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(`${PORTWATCH}/${table}/FeatureServer/0/query?${q}`, { headers: { "User-Agent": "PublicEdge research/0.1" }, signal: AbortSignal.timeout(40_000) });
      const d = await r.json();
      if (!d.features?.length) throw new Error(d.error?.message ?? "no rows");
      return d.features.map((f: any) => f.attributes);
    } catch (e) {
      if (attempt === 3) throw e;
      await new Promise((go) => setTimeout(go, 5000 * attempt));
    }
  }
}

const today = new Date().toISOString().slice(0, 10);
const ago = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const avg = (field: string, name: string) => ({ statisticType: "avg", onStatisticField: field, outStatisticFieldName: name });
const day = { outFields: "date,portid,n_total,n_tanker,n_container", orderByFields: "date" };
// The service returns 10,000 rows at most, so the days come in two parts.
const [meta, years, older, newer] = await Promise.all([
  read("PortWatch_chokepoints_database", { outFields: "portid,portname,lat,lon" }),
  read("Daily_Chokepoints_Data", { groupByFieldsForStatistics: "portid,year", outStatistics: JSON.stringify([avg("n_total", "total"), avg("n_tanker", "tanker"), avg("n_container", "container")]) }),
  read("Daily_Chokepoints_Data", { ...day, where: `date >= DATE '${ago(450)}' AND date < DATE '${ago(225)}'` }),
  read("Daily_Chokepoints_Data", { ...day, where: `date >= DATE '${ago(225)}'` }),
]);
const rows = meta.map((m) => ({
  passage: { id: m.portid, name: m.portname, lat: m.lat, lon: m.lon, industries: [] },
  days: [...older, ...newer].filter((d) => d.portid === m.portid).map((d) => ({ date: d.date, total: d.n_total, tanker: d.n_tanker, container: d.n_container })),
  years: years.filter((y) => y.portid === m.portid),
}));
const list = gaps(rows, JSON.parse(readFileSync(file("web/src/core/stories.json"), "utf8")), today);
writeFileSync(file("data/feed/unexplained.json"), JSON.stringify({ made: today, list }, null, 1) + "\n");
console.log(list.map((g) => `${g.need}: ${g.passage}: ${g.reason} ${g.ships}`).join("\n") || "everything unusual is explained");
