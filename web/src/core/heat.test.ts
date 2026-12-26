import { expect, it } from "vitest";
import { heatOf, loudest } from "./heat";
import type { Signal } from "./model";
import { HEAT } from "../map/shapes";

const strait = (id: string, usual: number, now: number, level: 0 | 1 | 2) => ({ id, layer: "shipping", level, data: { usual, now, level } }) as unknown as Signal;
const alert = { id: "a", layer: "insider", level: 2, data: {} } as unknown as Signal;

it("turns red only where almost everything stopped, or came at once", () => {
  expect([strait("Hormuz", 86, 3.7, 2), strait("Bab", 70, 35, 2), strait("Cape", 40, 170, 2), strait("Small", 2, 0.4, 1), alert].map(heatOf)).toEqual([3, 2, 3, 1, 2]);
});
it("moves at most two marks, the furthest from normal first", () => {
  const all = [strait("a", 100, 20, 2), strait("b", 100, 4, 2), strait("c", 100, 3, 2), strait("d", 100, 50, 2), alert];
  expect(loudest(all).map((s) => s.id)).toEqual(["c", "b"]);
  expect(loudest([alert])).toEqual([]);
});

it("has one colour for each level: the words use the same as the marks", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync("src/styles.css", "utf8");
  for (const n of [1, 2, 3]) expect(css).toContain(`--l${n}: ${HEAT[n]};`);
});
