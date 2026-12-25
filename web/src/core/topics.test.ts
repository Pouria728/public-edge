import { describe, expect, it } from "vitest";
import type { Signal } from "./model";
import { topThree, topicsOf } from "./topics";

const strait = (name: string, usual: number, change: number, level: 0 | 1 | 2, industries: string[] = []) =>
  ({ id: `passage:${name}`, layer: "shipping", level, title: name, detail: "", metric: "", time: "2026-12-20", lat: 0, lon: 0, data: { passage: { id: name, name, lat: 0, lon: 0, industries }, now: usual * (1 + change), usual, change } }) as unknown as Signal;
const bet = (code: string, level: 0 | 1 | 2) => ({ id: `bet:${code}`, layer: "money", level, title: code, detail: "", metric: "", time: "2026-12-20", lat: null, lon: null, data: { market: { code } } }) as unknown as Signal;
const quake = { id: "quake:1", layer: "earth", level: 1, title: "Quake", detail: "", metric: "", time: "2026-12-24", lat: 0, lon: 0 } as unknown as Signal;

describe("the three things on the first page", () => {
  const all = [strait("Hormuz", 86, -0.96, 2, ["Mineral Products"]), strait("Kerch", 30, -0.97, 2), strait("Mona", 11, -0.27, 2), strait("Dover", 158, -0.05, 0), bet("099741", 1), quake];
  it("takes one of each kind before a second of the same", () => {
    expect(topThree(all, []).top.map((e) => e.id)).toEqual(["passage:Hormuz", "bet:099741", "quake:1"]);
  });
  it("keeps to the chosen topics and names those that are quiet", () => {
    expect(topThree(all, ["ships"]).top.map((e) => e.id)).toEqual(["passage:Hormuz", "passage:Kerch", "passage:Mona"]);
    const { top, quiet } = topThree(all, ["energy", "metals"]);
    expect(top.map((e) => e.id)).toEqual(["passage:Hormuz"]);
    expect(quiet).toEqual(["metals"]);
  });
  it("never shows the normal as unusual", () => {
    expect(topThree([strait("Dover", 158, -0.05, 0), bet("088691", 0)], []).top).toEqual([]);
  });
  it("ties a strait to its largest cargo only", () => {
    expect(topicsOf(strait("X", 1, 0, 0, ["Metals", "Mineral Products"]))).toEqual(["ships", "metals"]);
  });
});
