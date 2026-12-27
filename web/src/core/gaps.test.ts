import { expect, it } from "vitest";
import { gaps } from "./gaps";
import type { Story } from "./stories";

const passage = { id: "p", name: "Test Strait", lat: 0, lon: 0, industries: [] };
const days = (last: number, n = 14) => Array.from({ length: 450 }, (_, i) => ({ date: new Date(Date.UTC(2026, 11, 20) - (449 - i) * 864e5).toISOString().slice(0, 10), total: i >= 450 - n ? last : 50 + (i % 5), tanker: 0, container: 0 }));
const from = [{ name: "One", url: "https://one.org" }, { name: "Two", url: "https://two.org" }];
const cargo = { text: "Oil.", from };
const why = { start: "2026-12-01", short: "Storm.", events: [{ date: "2026-12-01", text: "Storm.", from }], other: { text: "None.", from } };
const need = (story: Partial<Story>, last: number, today = "2026-12-27", n?: number) => gaps([{ passage, days: days(last, n), years: [] }], { "Test Strait": { joins: "A.", cargo, ...story } }, today).map((g) => g.need);

it("asks for a cause when traffic is unusual and none is known", () => {
  expect(need({}, 20)).toEqual(["cause"]);
  expect(need({}, 52)).toEqual([]);
  expect(need({ why: { ...why, ended: "2026-12-10" }, checked: "2026-12-10" }, 20)).toEqual(["cause"]);
});
it("does not search again for a week unless traffic jumps", () => {
  expect(need({ checked: "2026-12-24" }, 20, "2026-12-27")).toEqual([]);
  expect(need({ checked: "2026-12-24" }, 20, "2027-01-02")).toEqual(["cause"]);
  expect(need({ checked: "2026-12-16" }, 20, "2026-12-20", 8)).toEqual(["cause"]);
});
it("reads a known cause again after two weeks, or when traffic changes", () => {
  expect(need({ why, checked: "2026-12-26" }, 20)).toEqual([]);
  expect(need({ why, checked: "2026-12-10" }, 20)).toEqual(["again"]);
  expect(need({ why, checked: "2026-12-01" }, 52)).toEqual(["over"]);
});
it("asks what passes when no report says so", () => expect(need({ cargo: undefined }, 52)).toEqual(["cargo"]));
