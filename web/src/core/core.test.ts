import { firstDay, spanFor } from "./address";
import { shipRows, turned } from "./compare";
import { grew } from "./format";
import type { PassageState } from "./model";
import { describe, expect, it } from "vitest";
import type { DailyShips, Passage, World } from "./model";
import { brief } from "./brief";
import { after, episodes, split } from "./past";
import { drivers } from "./drivers";
import { read } from "./saved";
import { passageChain } from "./chain";
import { ago, money, percent, signed } from "./format";
import { hashFor, parseHash } from "./address";
import { filterId, onFile, pick, readFilter, type Buy } from "./buys";
import { quarter } from "./quarter";
import { toCsv } from "./cite";
import { betMove, betTitle, lastingFor, olderGap } from "./words";
import { arc, km, misplaced } from "./geo";
import { companyIdeas, sameName } from "./ideas";
import { LESSON_FOR, LESSONS } from "./lessons";
import { headline, parseGdelt } from "./sources";
import { betState, natureLevel, passageLevel, passageState, quakeLevel, spellStart, tradeShifts, weekly, withLasting } from "./unusual";

const passage: Passage = { id: "p", name: "Test Strait", lat: 0, lon: 0, industries: [] };
/** 400 days that wobble by a few ships, then a last week at a chosen level. */
const days = (base: number, last: number): DailyShips[] =>
  Array.from({ length: 400 }, (_, i) => ({ date: new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10), total: i >= 393 ? last : base + ((i * 7) % 5) - 2, tanker: 0, container: 0 }));
const state = (base: number, last: number) => {
  const d = days(base, last);
  return passageState(passage, d, weekly(d), d.length - 1)!;
};

describe("shipping passages", () => {
  it("stays quiet in a normal week", () => expect(state(100, 100).level).toBe(0));
  it("ignores small moves even at a record", () => expect(state(100, 94)).toMatchObject({ level: 0, record: "lowest" }));
  it("marks a clear drop, and a large one more strongly", () => {
    expect(state(100, 85).level).toBe(1);
    expect(state(100, 60)).toMatchObject({ level: 2, record: "lowest" });
    expect(state(100, 60).change).toBeCloseTo(-0.4, 2);
  });
  it("does not judge passages with almost no traffic", () => expect(state(3, 0).level).toBe(0));
  it("needs half a year of history", () => {
    const d = days(100, 50).slice(-100);
    expect(passageState(passage, d, weekly(d), 99)).toBeNull();
  });
});

it("judges a bet only against its own last three years", () => {
  const weeks = Array.from({ length: 160 }, (_, i) => ({ date: new Date(Date.UTC(2023, 11, 5) + i * 7 * 864e5).toISOString().slice(0, 10), long: 0, short: 0, net: 10 + (i % 10) }));
  const at = (net: number) => betState({ code: "x", name: "Oil", weeks: [...weeks, { ...weeks[0], date: "2026-12-29", net }] }, "2026-12-30")!;
  expect([at(14).level, at(25).level, at(25).record, at(-3).record]).toEqual([0, 2, "highest", "lowest"]);
  expect(betState({ code: "x", name: "Oil", weeks: weeks.slice(0, 50) }, "2026-12-30")).toBeNull();
});

describe("chain", () => {
  const at = (name: string, change: number, level: 0 | 1 | 2 = 0): PassageState => ({ passage: { id: name, name, lat: 18, lon: -68, industries: ["Vegetable Products"] }, through: "2026-01-01", now: 10 * (1 + change), usual: 10, low: 9, high: 11, change, level, record: null }) as PassageState;
  const mona = at("Mona Passage", -0.3, 2);
  it("tells a detour from lost trade", () => {
    expect(passageChain(mona, days(10, 7), [mona, at("Windward Passage", 0.12)], [], []).read).toMatch(/change of route/);
    expect(passageChain(mona, days(10, 7), [mona, at("Windward Passage", -0.02)], [], []).read).toMatch(/one sign alone/);
  });
  it("names nature only when it is close", () => {
    const storm = (lat: number) => ({ id: "nature:x", layer: "earth", title: "Storm", detail: "", metric: "", time: "", lat, lon: -68, level: 2, data: {} }) as never;
    expect(passageChain(mona, days(10, 7), [mona], [], [storm(20)]).read).toMatch(/Nature nearby/);
    expect(passageChain(mona, days(10, 7), [mona], [], [storm(60)]).read).not.toMatch(/Nature nearby/);
  });
  it("puts the busiest disturbed passage in the brief", () => {
    const suez = { ...at("Suez Canal", -0.15, 1), usual: 60, now: 51 };
    expect(brief(undefined, [mona, suez], [], [])[0].text).toMatch(/^15% fewer ships seen than usual at Suez Canal.*1 other passage is unusual too/);
  });
});

describe("earlier times", () => {
  it("joins short pauses, keeps directions apart and leaves out the running one", () => {
    const at = (d: string, size: number) => ({ date: d, size });
    const all = episodes([at("2026-01-01", -0.2), at("2026-01-02", 0), at("2026-01-04", -0.3), at("2026-02-01", 0.4), at("2026-03-01", -0.1)], 7, 1);
    expect(all.map((e) => [e.start, e.days, e.peak])).toEqual([["2026-01-01", 4, -0.3], ["2026-02-01", 1, 0.4], ["2026-03-01", 1, -0.1]]);
    expect(split(all, false, "2026-03-05", 7)).toMatchObject({ current: { start: "2026-03-01" }, earlier: [{ start: "2026-01-01" }] });
    expect(split(all, false, "2026-04-05", 7)).toMatchObject({ current: null, earlier: { length: 2 } });
  });
  it("measures the price only from the Monday after the report was public", () => {
    // Positions of Tuesday 6 January come out on Friday the 9th; Monday the 12th is the first chance.
    const weeks = Array.from({ length: 20 }, (_, i): [string, number] => [new Date(Date.UTC(2026, 0, 5 + i * 7)).toISOString().slice(0, 10), i === 0 ? 1 : 100 + i]);
    expect(after(weeks, "2026-01-06")).toBeCloseTo(114 / 101 - 1);
    expect(after(weeks, "2026-04-28")).toBeNull();
  });
});

describe("a lasting change", () => {
  const years = (xs: number[]) => xs.map((total, i) => ({ year: 2019 + i, total, tanker: total / 2, container: 0 }));
  const state = (now: number, usual: number, level: 0 | 1 | 2 = 0) => ({ passage: { id: "h", name: "H", lat: 0, lon: 0, industries: [] }, through: "2026-12-20", now, usual, low: 0, high: 9, change: now / usual - 1, level, record: null }) as PassageState;
  it("still sees a blockade after a year of it", () => {
    const s = withLasting(state(4, 5), years([70, 74, 80, 94, 92, 90, 86, 16]));
    expect(s).toMatchObject({ level: 2, usual: 85, lasting: { from: 2019, to: 2024 } });
    expect(s.change).toBeCloseTo(4 / 85 - 1);
  });
  it("says since when", () => {
    const ds = Array.from({ length: 300 }, (_, i) => ({ date: new Date(Date.UTC(2026, 1, 24) + i * 864e5).toISOString().slice(0, 10), total: i < 20 ? 85 : 4, tanker: 0, container: 0 }));
    const y = years([70, 74, 80, 94, 92, 90, 86, 16]);
    expect(withLasting(state(4, 5), y, ds, weekly(ds)).lasting?.since?.slice(0, 7)).toBe("2026-03");
    expect(withLasting(state(4, 5), y, ds.slice(30), weekly(ds.slice(30))).lasting?.since).toBe("2026");
  });
  it("leaves alone a normal passage, a recovery and a small one", () => {
    expect(withLasting(state(82, 84), years([70, 74, 80, 94, 92, 90, 86, 84])).lasting).toBeUndefined();
    expect(withLasting(state(84, 40), years([70, 74, 80, 94, 92, 90, 40, 40])).lasting).toBeUndefined();
    expect(withLasting(state(1, 1), years([4, 4, 4, 4, 4, 4, 1, 1])).lasting).toBeUndefined();
  });
  it("does not hide a stronger alert of this week", () => {
    expect(withLasting(state(30, 55, 2), years([80, 80, 80, 80, 80, 80, 55, 55])).lasting).toBeUndefined();
  });
});

describe("company drivers", () => {
  const passage = { passage: { id: "x", name: "Taiwan Strait" }, now: 90, usual: 120, change: -0.25, level: 1 } as never;
  it("links an industry only to what was measured", () => {
    expect(drivers("chips", [], [passage], [], [])?.list).toMatchObject([{ id: "passage:x", value: "25% fewer", level: 1 }]);
    expect(drivers("chips", [], [], [], [])).toMatchObject({ list: [], measured: true });
    expect(drivers("software", [], [passage], [], [])).toMatchObject({ list: [], measured: false });
    expect(drivers(undefined, [], [passage], [], [])).toBeNull();
  });
  it("compares interest with a month of trading days ago", () => {
    const yields = Array.from({ length: 30 }, (_, i): [string, number, number, number, number] => [String(i), 0, 0, i === 29 ? 5 : 4.75, 0]);
    expect(drivers("banks", [], [], [], yields)?.list[0]).toMatchObject({ value: "5.00%", text: "0.25 points higher than a month ago" });
  });
});

describe("what the five test readers stumbled over", () => {
  it("never calls a smaller bet on a fall positive", () => {
    const b = (net: number, usual: number, record: string | null = null) => betTitle({ market: { name: "Oil" }, now: { net }, usual, record } as never);
    expect(b(-7, -16)).toBe("Funds' bet on Oil is less negative than usual");
    expect(b(-7, -16, "highest")).toBe("Funds' bet on Oil is the least negative in 3 years");
    expect(b(3, 12)).toBe("Funds' bet on Oil is less positive than usual");
    expect(b(20, 5)).toBe("Funds' bet on Oil is unusually positive");
    expect(b(-9, 4, "lowest")).toBe("Funds' bet on Oil is the most negative in 3 years");
  });
  it("does not round almost all to all", () => expect([signed(-0.997), percent(0.9999), signed(-1), signed(27.3)]).toEqual(["down 99.7%", "99.9%", "down 100%", "up 2730%"]));
  it("keeps the date in the address", () => {
    const hash = hashFor("passage:x", 30, "2026-12-23");
    expect(hash).toBe("#/passage:x?date=2026-11-23");
    expect(parseHash(hash, "2026-12-25")).toEqual({ selected: "passage:x", back: 32 });
    expect(parseHash("#/fund:a%20b", "2026-12-25")).toEqual({ selected: "fund:a b", back: 0 });
    expect(parseHash("#/?date=nonsense")).toEqual({ selected: null, room: "today", back: 0 });
    expect(hashFor(null, 0)).toBe("");
    expect(hashFor(null, 0, undefined, "ships")).toBe("#/ships");
    expect(parseHash("#/ships")).toEqual({ selected: null, room: "ships", back: 0 });
  });
  it("finds when an unusual spell began, across a short pause", () => {
    const levels = [1, 0, 0, 0, 1, 1, 0, 1];
    expect(spellStart(7, (i) => levels[i], 2, 50)).toBe(4);
  });
  it("shows no place when the headline names another country", () => {
    const names = ["Iraq", "Iran", "Sri Lanka", "Russia", "Germany", "United Arab Emirates"];
    expect(misplaced("Tanker attacks mount off iraq", "Dubai, United Arab Emirates", names)).toBe(true);
    expect(misplaced("Iranian tankers stopped off sri lanka", "Bushehr, Iran", names)).toBe(true);
    expect(misplaced("Iranian oil workers strike", "Bushehr, Iran", names)).toBe(false);
    expect(misplaced("Russian barrage hits power plants", "Berlin, Germany", names)).toBe(true);
    expect(misplaced("Port workers walk out", "Hamburg, Germany", names)).toBe(false);
  });
  it("filters purchases by an address that can be shared", () => {
    const id = filterId({ find: "oxy, intc", min: "1000000" });
    expect(readFilter(id.split(/:(.*)/s)[1])).toMatchObject({ find: "oxy, intc", min: "1000000", days: "90" });
    const row = (ticker: string, value: number, filed: string) => ({ ticker, value, filed, company: "", person: "", industry: null }) as Buy;
    const rows = [row("OXY", 2e6, "2026-12-01"), row("INTC", 2e5, "2026-12-01"), row("INTC", 3e6, "2026-01-01"), row("OXYZ", 5e6, "2026-12-01")];
    expect(pick(rows, readFilter(id.split(/:(.*)/s)[1]), "2026-12-23")).toEqual([rows[0]]);
    expect(filterId({})).toBe("purchases");
  });
  it("writes files that a spreadsheet will not run as formulas", () => expect(toCsv([{ a: "=1+1", b: -2, c: 'x "y"' }])).toBe("a,b,c\r\n\"'=1+1\",-2,\"x \"\"y\"\"\""));
});

describe("what the second five test readers found", () => {
  const ys = (xs: number[]) => xs.map((total, i) => ({ year: 2019 + i, total, tanker: 0, container: 0 }));
  const at = (now: number, usual: number) => ({ passage: { ...passage, name: "Strait" }, through: "2026-12-20", now, usual, low: 0, high: 99, change: now / usual - 1, level: 0, record: null }) as PassageState;
  const bab = ys([53, 54, 59, 67, 74, 32, 34, 32]);
  it("does not restart a change of years after a few better weeks", () => {
    const ds = Array.from({ length: 400 }, (_, i) => ({ date: new Date(Date.UTC(2025, 10, 16) + i * 864e5).toISOString().slice(0, 10), total: i > 80 && i < 91 ? 50 : 32, tanker: 0, container: 0 }));
    const since = withLasting(at(32, 33), bab, ds, weekly(ds)).lasting!.since;
    expect(since).toBe("2024");
    expect(lastingFor(since)).toBe("since 2024");
  });
  it("does not let an earlier short dip start a blockade", () => {
    const ds = Array.from({ length: 400 }, (_, i) => ({ date: new Date(Date.UTC(2025, 10, 16) + i * 864e5).toISOString().slice(0, 10), total: i >= 105 ? 4 : i % 25 < 8 ? 55 : 86, tanker: 0, container: 0 }));
    expect(withLasting(at(4, 5), ys([70, 74, 80, 94, 92, 90, 86, 16]), ds, weekly(ds)).lasting!.since?.slice(0, 7)).toMatch(/2026-0[23]/);
  });
  it("says when a normal year is itself lower than the years before", () => {
    expect(olderGap(withLasting(at(43, 42), ys([52, 53, 58, 67, 74, 40, 38, 41])))).toBe("23% below 2019 to 2024");
    expect(olderGap(withLasting(at(54, 55), ys([52, 53, 58, 57, 56, 55, 54, 55])))).toBeNull();
  });
  it("compares a bet with the report nearest to four weeks before", () => {
    const weeks = [["2026-11-17", -9], ["2026-11-24", -6], ["2026-12-01", -7], ["2026-12-21", -9.4]].map(([date, net]) => ({ date, net }));
    expect(betMove({ market: { weeks }, at: 3, now: weeks[3] } as never)).toBeCloseTo(-3.4);
  });
  it("does not call nature quiet when nobody answered", () => {
    const p = { ...at(20, 40), level: 1 } as PassageState;
    const ask = (known: boolean) => passageChain(p, days(40, 20), [p], [], [], known).steps.at(-1)!.answer;
    expect(ask(false)).toMatch(/could not check/);
    expect(ask(true)).toMatch(/No strong storm/);
  });
  it("shows a company as it was known on the chosen day", () => {
    const buys = [{ filed: "2026-12-21", value: 10e6 }, { filed: "2026-02-01", value: 1e6 }] as Buy[];
    expect(onFile(["Chips", "2026-12-21", 10e6], buys, "2026-03-18")).toEqual({ last: "2026-02-01", best: undefined, known: false });
    expect(onFile(["Chips", "2026-12-21", 30e6], buys, "2026-03-18").best).toBe(30e6);
    expect(onFile(["Chips", "2026-12-21", 10e6], buys, "2026-12-24")).toMatchObject({ last: "2026-12-21", best: 10e6, known: true });
  });
  it("adds up what the large investors did with one share", () => {
    const f = (id: string, held: unknown[], moves: unknown[]) => ({ id, name: id, held, moves });
    const [chip] = quarter([f("a", [["Chips Inc", 150, "more", 0.5]], []), f("b", [], [{ name: "CHIPS INC-CL A", kind: "less", value: -400, change: -0.997 }])] as never);
    expect(chip).toMatchObject({ net: -350, size: 450, bought: [{ investor: "a", usd: 50 }], sold: [{ investor: "b", usd: -400 }] });
  });
});

describe("my list", () => {
  it("survives a damaged or foreign entry", () => {
    expect(read("not json")).toEqual([]);
    expect(read('{"a":1}')).toEqual([]);
    expect(read('[{"id":"bet:1","seen":null,"at":""},{"id":"news:1"},null]')).toHaveLength(1);
  });
});

describe("ideas", () => {
  const alert = (o: object) => ({ id: "1-20260901", date: "2026-09-01", ticker: "ABC", company: "Abc Foods", place: null, headline: "h", reasons: ["r"], rules: ["record"], rare: false, total: 1, purchases: [], ...o }) as never;
  const fund = { name: "Big Fund", moves: [{ name: "ABC FOODS INC-CL A", kind: "new", value: 1, change: null }] } as never;
  it("matches company names across records", () => {
    expect(sameName("ALPHABET INC-CL A")).toBe(sameName("Alphabet"));
    expect(sameName("Delta Air Lines")).not.toBe(sameName("Delta Apparel"));
  });
  it("needs more than one sign", () => {
    expect(companyIdeas([alert({})], [])).toEqual([]);
    expect(companyIdeas([alert({})], [fund])[0].why).toContain("Big Fund bought it for the first time in its last reported quarter");
    expect(companyIdeas([alert({}), alert({ id: "1-20260801", date: "2026-08-01", rules: ["group"] })], [])[0]).toMatchObject({ id: "insider:1-20260901", score: 3 });
  });
  it("points every lesson at something that exists", () => {
    expect(Object.values(LESSON_FOR).every((id) => LESSONS.some((l) => l.id === id))).toBe(true);
  });
});

describe("natural events", () => {
  it("grades earthquakes", () => {
    expect([quakeLevel(5.9, null), quakeLevel(6, null), quakeLevel(7, null), quakeLevel(5.5, "red"), quakeLevel(5.5, "green")]).toEqual([0, 1, 2, 2, 0]);
  });
  it("grades storms and fires, and never guesses without a size", () => {
    expect([natureLevel("kts", 50), natureLevel("kts", 64), natureLevel("kts", 100), natureLevel("acres", 30_000), natureLevel(null, null)]).toEqual([0, 1, 2, 1, 0]);
  });
});

it("finds trade that moved, and leaves out small or missing flows", () => {
  const p = (iso3: string, now: number | null, before: number | null) => ({ iso3, x: [now, before] as [number | null, number | null], m: [null, null] as [null, null] });
  const world = { updated: "", countries: {}, trade: { AAA: { year: 2025, exports: [1, 1], imports: [1, 1], partners: [p("BBB", 30e9, 20e9), p("CCC", 1e9, 5e9), p("DDD", 20e9, 19e9), p("EEE", null, 20e9), p("FFF", 13e9, 10e9)] } } } as World;
  expect(tradeShifts(world).map((s) => [s.to, s.level])).toEqual([["BBB", 2], ["FFF", 1], ["DDD", 0]]);
});

describe("world events", () => {
  it("reads headlines from addresses, or gives up", () => {
    expect(headline("https://x.com/news/2026/12/port-workers-begin-strike-in-genoa-12345678.html")).toBe("Port workers begin strike in genoa");
    expect(headline("https://x.com/a/98231")).toBeNull();
  });
  const row = (o: Record<number, string>) => Array.from({ length: 61 }, (_, i) => o[i] ?? "").join("\t");
  const base = { 0: "1", 6: "ITALY", 28: "14", 33: "4", 34: "-2", 51: "4", 52: "Genoa, Liguria, Italy", 56: "44.4", 57: "8.9", 59: "20261223101500", 60: "https://x.com/port-workers-begin-strike-in-genoa" };
  it("keeps one entry per article, and only events pinned to a city", () => {
    const out = parseGdelt([row(base), row({ ...base, 0: "2", 33: "9" }), row({ ...base, 51: "1", 60: "https://x.com/something-else-happened-over-there" }), row({ ...base, 28: "17", 60: "https://x.com/man-held-after-shop-theft-in-genoa" }), row({ ...base, 28: "01", 60: "https://x.com/a-politician-said-a-few-words" }), ""].join("\n"));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: "news:2", time: "2026-12-23T10:15:00Z", lat: 44.4, metric: "9 reports", data: { kind: "Protest", actors: ["Italy"] } });
  });
});

describe("helpers", () => {
  it("measures distance and keeps lines whole over the date line", () => {
    expect(km({ lat: 40.4, lon: -3.7 }, { lat: 48.9, lon: 2.35 })).toBeGreaterThan(1040);
    const line = arc([140, 36], [-122, 37]);
    expect(line.every((p, i) => !i || Math.abs(p[0] - line[i - 1][0]) < 90)).toBe(true);
  });
  it("writes numbers for people", () => {
    expect([money(253_000), money(999_900_000), money(3.1e12), signed(-0.274)]).toEqual(["$253k", "$1.0B", "$3.1T", "down 27%"]);
    expect(ago("2026-12-23T10:00:00Z", Date.parse("2026-12-23T12:00:00Z"))).toBe("2 h ago");
  });
});

describe("then and now", () => {
  it("words large growth as a multiple", () => {
    expect([grew(27.3, "shares"), grew(1.5, "shares"), grew(0.98, "shares"), grew(-0.28, "shares")]).toEqual(["28 times as many shares", "2.5 times as many shares", "98% more shares", "28% fewer shares"]);
  });
  it("knows which links need the long timeline", () => {
    expect([spanFor(90), spanFor(91), firstDay("change:2026-03-01"), firstDay("change:x"), firstDay("passage:p1")]).toEqual([90, 365, "2026-03-01", null, null]);
  });
  it("lists what moved most between two days", () => {
    const start = Date.parse("2025-01-01");
    const days = Array.from({ length: 500 }, (_, i) => ({ date: new Date(start + i * 864e5).toISOString().slice(0, 10), total: i > 480 ? 10 : 50 + (i % 3), tanker: 1, container: 1 }));
    const p = (id: string, d: typeof days) => ({ passage: { id, name: id, lat: 0, lon: 0, industries: [] }, days: d, weeks: weekly(d), years: [] });
    const rows = shipRows([p("calm", days.map((d, i) => ({ ...d, total: 50 + (i % 3) }))), p("shut", days)], days[400].date, days[499].date);
    expect(rows.map((r) => [r.name, turned(r)])).toEqual([["shut", "became unusual"], ["calm", ""]]);
    expect(rows[0].diff).toBeCloseTo(-0.8, 1);
  });
});

describe("the quick level", () => {
  it("always agrees with the full calculation", () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const levels = new Set<number>();
    for (const [size, swing] of [[4, 2], [30, 8], [90, 60]]) {
      const days = Array.from({ length: 500 }, (_, i) => ({ date: new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10), total: Math.max(0, Math.round(size + (random() - 0.5) * swing - (i % 170 > 158 ? size * 0.6 : 0))), tanker: 0, container: 0 }));
      const weeks = weekly(days);
      for (let i = 0; i < days.length; i++) {
        const full = passageState({} as never, days, weeks, i)?.level ?? 0;
        levels.add(full);
        expect(passageLevel({} as never, days, weeks, i)).toBe(full);
      }
    }
    expect([...levels].sort()).toEqual([0, 1, 2]);
  });
});
