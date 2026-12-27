/** The rules for every text about a passage. A cause that breaks one of them does not get onto the site. */
import { expect, it } from "vitest";
import { STORIES, type Source } from "./stories";

const site = (s: Source) => new URL(s.url).hostname.split(".").slice(-2).join(".");
const real = (d: string) => /^\d{4}-\d\d(-\d\d)?$/.test(d) && !isNaN(Date.parse(d));
const all = Object.entries(STORIES);

it("knows all 28 passages", () => expect(all).toHaveLength(28));

it.each(all)("%s keeps the rules", (_, s) => {
  const { why, cargo, weight, checked } = s;
  const claims = [cargo, weight && { ...weight, from: [weight.from] }, why?.other, ...(why?.events ?? [])].filter((x) => !!x);
  for (const c of claims) for (const f of c.from) {
    expect(f.url).toMatch(/^https:\/\//);
    expect(f.name.length).toBeGreaterThan(2);
  }
  for (const text of [s.joins, why?.short, ...claims.map((c) => c.text)]) if (text) {
    expect(text.length).toBeLessThanOrEqual(330);
    expect(text).toMatch(/\.$/);
    expect(text).not.toMatch(/[<>"“”]|https?:/); // our own words: no markup, no quotations
    expect(text).not.toMatch(/\b(will (rise|fall|jump|crash)|should (buy|sell)|buy now|sell now)\b/i);
  }
  if (cargo) expect(cargo.from.length).toBeGreaterThan(0);
  if (checked) expect(real(checked) && checked.length === 10 && Date.parse(checked) <= Date.now() + 864e5).toBe(true);
  if (!why) return;
  expect(checked, "a cause needs the day it was read").toBeTruthy();
  expect(why.short.length).toBeLessThanOrEqual(140);
  expect(why.events.length).toBeGreaterThan(0);
  const dates = why.events.map((e) => e.date);
  expect([...dates].sort()).toEqual(dates);
  for (const d of [why.start, ...(why.ended ? [why.ended] : []), ...dates]) expect(real(d) && d <= checked!, d).toBe(true);
  if (why.ended) expect(why.ended >= why.start).toBe(true);
  for (const e of why.events) {
    expect(e.from.length, e.text).toBeGreaterThan(0);
    expect(new Set(e.from.map(site)).size, `two reports of one site are not independent: ${e.text}`).toBe(e.from.length);
  }
  expect(why.events.some((e) => e.from.length > 1), "at least one step needs two independent reports").toBe(true);
});
