import { describe, expect, it } from "vitest";
import type { PassageState, Port } from "./model";
import { closures, findWay, portFor, stopsOn, verdict } from "./route";

const place = (id: string, name: string, lat: number, lon: number) => ({ id, name, lat, lon, industries: [] });
const PASSAGES = [
  place("1", "Suez Canal", 30.59, 32.44), place("2", "Panama Canal", 9.12, -79.77), place("4", "Bab el-Mandeb Strait", 12.79, 43.35), place("5", "Malacca Strait", 1.52, 102.67),
  place("6", "Strait of Hormuz", 26.3, 56.86), place("7", "Cape of Good Hope", -34.93, 20.88), place("8", "Gibraltar Strait", 35.94, -5.75), place("9", "Dover Strait", 51.03, 1.51), place("28", "Kerch Strait", 45.27, 36.54),
];
const port = (name: string, country: string, lat: number, lon: number, ships = 1) => ({ id: name, name, country, iso3: "", lat, lon, ships, industries: [] }) as unknown as Port;
const shanghai = port("Shanghai", "China", 31.23, 121.6, 41000), rotterdam = port("Rotterdam", "The Netherlands", 51.95, 4.1, 32000), rasTanura = port("Ras Tanura", "Saudi Arabia", 26.64, 50.16), angeles = port("Los Angeles-Long Beach", "United States", 33.74, -118.2);
const state = (id: string, change: number, level: 0 | 1 | 2 = change ? 1 : 0) => ({ passage: PASSAGES.find((p) => p.id === id)!, change, level }) as unknown as PassageState;
const names = (line: [number, number][], states: PassageState[] = []) => stopsOn(line, PASSAGES, states).map((s) => s.name);

describe("sea routes", () => {
  it("lists the passages from Shanghai to Rotterdam in the order a ship meets them", async () => {
    const way = (await findWay(shanghai, rotterdam, []))!;
    expect(way.km).toBeGreaterThan(19000);
    expect(way.km).toBeLessThan(20500);
    expect(names(way.line)).toEqual(["Malacca Strait", "Bab el-Mandeb Strait", "Suez Canal", "Gibraltar Strait", "Dover Strait"]);
  });
  it("goes around Africa, not through Panama, when the Red Sea is avoided", async () => {
    const stops = stopsOn((await findWay(shanghai, rotterdam, []))!.line, PASSAGES, [state("4", -0.5)]);
    const around = (await findWay(shanghai, rotterdam, closures(stops)))!;
    expect(names(around.line)).toContain("Cape of Good Hope");
    expect(names(around.line)).not.toContain("Panama Canal");
    expect(around.km).toBeGreaterThan(25000);
  });
  it("knows that nothing leads around Hormuz", async () => {
    expect(await findWay(rasTanura, rotterdam, ["ormuz"])).toBeNull();
  });
  it("draws one unbroken line across the date line", async () => {
    const { line } = (await findWay(shanghai, angeles, []))!;
    expect(Math.max(...line.slice(1).map((p, i) => Math.abs(p[0] - line[i][0])))).toBeLessThan(180);
  });
  it("sails around only where most ships stay away", () => {
    const stop = (id: string, change: number) => ({ id, name: PASSAGES.find((p) => p.id === id)!.name, at: 0, state: state(id, change) });
    expect(closures([stop("8", -0.17)])).toEqual([]);
    expect(closures([stop("7", 0.49)])).toEqual([]);
    expect(closures([stop("1", -0.5)])).toEqual(["babelmandeb", "panama", "suez"]);
    expect(verdict([stop("8", -0.17)])).toBe("1 of 1 passage on this way is unusual. Gibraltar Strait has somewhat fewer ships than usual.");
    expect(verdict([stop("6", -0.96), stop("4", -0.5)], 8800, true)).toMatch(/no way by sea around Strait of Hormuz\. The way around Bab el-Mandeb Strait is 8,800 km longer/);
    expect(verdict([stop("5", 0)])).toBe("Malacca Strait, the one passage on this way, looks normal.");
  });
  it("finds a port by its name, or the busiest one of a country", () => {
    const ports = [port("Dongguan LNG Terminal", "China", 0, 0, 5), port("China - Offshore Oil Terminal 4", "China", 0, 0, 90000), shanghai, rotterdam];
    expect(portFor("china", ports)?.name).toBe("Shanghai");
    expect(portFor("rotter", ports)?.name).toBe("Rotterdam");
    expect(portFor("ab", ports)).toBeUndefined();
  });
});
