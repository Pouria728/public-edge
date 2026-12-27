import { expect, it } from "vitest";
import { effect, type Good } from "./effect";
import { STORIES } from "./stories";

const good = (...p: number[]): Good => ({ name: "Wheat", unit: "a tonne", months: p.map((v, i) => [`2026-${String(i + 5).padStart(2, "0")}`, v]) });

it("compares with the last month before the block and says when a rise has gone again", () => {
  const e = effect(good(221, 200, 229, 238, 247, 217, 196), "2026-07-10", "2026-12-27", good(216, 196, 213, 221, 237, 217, 210))!;
  expect([e.before, e.peak, e.now]).toEqual([["2026-06", 200], ["2026-09", 247], ["2026-11", 196]]);
  expect(e.verdict).toBe("passed");
  expect(e.other).toBeCloseTo(0.21, 2);
});
it("tells a lasting rise from hardly any", () => {
  expect(effect(good(100, 100, 150, 140), "2026-07-10", "2026-12-27")!.verdict).toBe("stayed");
  expect(effect(good(100, 100, 104, 97), "2026-07-10", "2026-12-27")!.verdict).toBe("small");
});
it("keeps a month that was over when it began, and never looks past the day shown", () => {
  expect(effect(good(100, 100, 150, 140), "2026-06-28", "2026-12-27")!.before[0]).toBe("2026-06");
  expect(effect(good(100, 100, 150, 140), "2026-07-10", "2026-07-20")).toBeNull();
});
it("gives a source for every cause and claim", () => {
  expect(Object.keys(STORIES)).toHaveLength(28);
  for (const s of Object.values(STORIES)) {
    for (const x of [s.weight, ...(s.why?.events ?? [])]) if (x) expect(x.from.url).toMatch(/^https:/);
    if (s.cargo) expect(s.cargo.from.length).toBeGreaterThan(0);
    const dates = s.why?.events.map((e) => e.date) ?? [];
    expect([...dates].sort()).toEqual(dates);
  }
});
