import { describe, expect, it } from "vitest";
import type { Alert } from "../types";
import { weigh, type Case } from "./case";

const buy = (name: string, value: number, price: number, bought = "2026-04-10", filed = "2026-04-14") => ({ name, role: "Director", bought, filed, value, price, url: "" });
const alert = (purchases = [buy("Cook", 1_060_750, 42.43), buy("Swan", 500_000, 42.44)]) => ({ id: "1", company: "NIKE", ticker: "NKE", date: "2026-04-14", last: "2026-04-14", purchases }) as unknown as Alert;
const base: Case = {
  people: [{ name: "Cook", habit: false, earlier: [["2025-12-22", 58.97]], grew: 0.237 }, { name: "Swan", habit: false, earlier: [["2025-04-04", 58.46], ["2025-12-22", 57.54]], grew: 0.27 }],
  paid: 42.43, sales: [["2026-06-12", "McCartney", "EVP", 803_440, 1], ["2026-05-02", "Doe", "CFO", 100_000, 0]], later: [["2026-06-12", "2026-06-12", 46.18], ["2026-09-10", "2026-09-09", 37.59]],
};
const text = (x: { text: string }[]) => x.map((l) => l.text).join(" | ");

const fund = { name: "Tiger", move: "New", kind: "new" as const, period: "2026-09-30" };
describe("the case for and against a purchase", () => {
  it("says that earlier purchases were made higher, and what came after", () => {
    const w = weigh(alert(), base, [], "2026-12-25");
    expect(text(w.good)).toContain("Cook added 24% to their own shares");
    expect(text(w.good)).toContain("2 insiders bought, not one");
    expect(text(w.bad)).toContain("2 of them bought before at a higher price, and it fell");
    // Cook buys twice more: still two people, each named once.
    const often = weigh(alert(), { ...base, people: [...base.people, base.people[0], base.people[0]] }, [], "2026-12-25").bad.find((l) => l.text.includes("bought before"));
    expect(often?.text).toContain("2 of them");
    expect(often?.note?.split("Cook:")).toHaveLength(2);
    expect(text(w.bad)).toContain("1 insider sold $100k");
    expect(text(w.neither)).toContain("1 insider sold $803k on a plan made earlier");
    expect(w.next?.text).toBe("They paid $42.43 on average. On 9 Sept 2026 insiders traded it at $37.59: 11% less.");
  });
  it("shows nothing that was not public on the chosen day", () => {
    const w = weigh(alert(), { ...base, books: { end: "2026-05-31", filed: "2026-07-20", span: "year", sales: [110, 100] } }, [], "2026-04-20");
    expect(w.next).toBeUndefined();
    expect(text(w.bad)).not.toContain("sold");
    expect(text(w.open)).toContain("How the business itself is doing");
  });
  it("counts habit, a small stake, late news and a loss against it", () => {
    const c: Case = { people: [{ name: "Cook", habit: true, earlier: [], grew: 0.004 }], paid: 42.43, sales: [], later: [], books: { end: "2026-11-30", filed: "2026-12-20", span: "quarter", sales: [90, 100], profit: [-5e6, 7e6], cash: 9e6, debt: 5e6 } };
    const w = weigh({ ...alert([buy("Cook", 1e6, 42.43, "2026-04-01", "2026-04-14")]), last: "2026-08-14" }, c, [{ name: "Tiger", move: "Sold all", kind: "sold out", period: "2026-09-30" }], "2026-12-25");
    const bad = text(w.bad);
    for (const part of ["added under 1%", "Cook buys regularly", "13 days after", "10% less", "lost $5.0M", "Tiger sold"]) expect(bad).toContain(part);
    expect(text(w.good)).toContain("No insider chose to sell");
    expect(text(w.good)).toContain("$9.0M in cash");
  });
  it("does not call a purchase months later the same move", () => {
    expect(text(weigh(alert(), base, [fund], "2026-12-25").good)).not.toContain("Tiger");
    expect(text(weigh(alert(), base, [fund], "2026-12-25").neither)).toContain("In the quarter to 30 Sept 2026, Tiger bought");
  });
  it("does not claim that nobody sold while reports are unread", () => {
    const w = weigh(alert(), { ...base, sales: [], unread: "2026-10-01" }, [], "2026-12-25");
    expect(text(w.good)).not.toContain("chose to sell");
    expect(text(w.open)).toContain("Insider sales since 1 Oct 2026");
  });
});
