/** What speaks for following an insider purchase, what speaks against, and what nobody can tell. Never a verdict. */
import { useQuery } from "@tanstack/react-query";
import type { Alert } from "../types";
import { day, money, nearDay, percent } from "./format";

export type Books = { end: string; filed: string; span: "quarter" | "year"; sales?: [now: number, before: number]; profit?: [now: number, before: number]; cash?: number; debt?: number };
export type Person = { name: string; habit: boolean; earlier: [day: string, price: number][]; apart?: number; grew?: number | null };
export type Case = {
  people: Person[]; paid: number;
  sales: [filed: string, name: string, role: string, value: number, planned: 0 | 1 | null][];
  later: [filed: string, traded: string, price: number][];
  unread?: string; books?: Books;
};
/** A large investor that holds or held the share. */
export type Holder = { name: string; move: string; kind?: "new" | "more" | "less" | "sold out"; period: string };
export type Line = { text: string; note?: string };
export type Weighed = { next?: Line; good: Line[]; bad: Line[]; neither: Line[]; open: Line[] };

export const useCase = (id: string) =>
  useQuery({ queryKey: ["cases"], staleTime: Infinity, select: (f: { cases: Record<string, Case> }) => f.cases[id] ?? null, queryFn: async ({ signal }) => {
    const r = await fetch(`${import.meta.env.BASE_URL}data/cases.json`, { signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()) as { cases: Record<string, Case> };
  } });

const usd = (x: number) => `$${x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const and = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
const people = (n: number) => `${n} insider${n > 1 ? "s" : ""}`;
const BIG = 0.2, SMALL = 0.05, MOVED = 0.1, FLAT = 0.02;

export function weigh(a: Alert, c: Case, holders: Holder[], asOf: string): Weighed {
  const out: Weighed = { good: [], bad: [], neither: [], open: [] };
  // The file has a row for each purchase, the largest first. Somebody who bought three times is still one person.
  const persons = c.people.filter((p, i) => c.people.findIndex((x) => x.name === p.name) === i).map((p) => ({ ...p, habit: c.people.some((x) => x.name === p.name && x.habit) }));
  const top = persons[0], main = [...a.purchases].sort((x, y) => y.value - x.value)[0];

  // How large the purchase was for the person who spent most.
  if (top?.grew === null) out.neither.push({ text: `${top.name} owned no shares before`, note: "New directors are often expected to buy some." });
  else if (top?.grew === undefined) out.open.push({ text: "How large this was for the buyer", note: "The report does not say what they owned before." });
  else {
    const line = { text: `${top.name} added ${top.grew < 0.01 ? "under 1%" : percent(top.grew)} to their own shares`, note: `For ${money(main.value)}` };
    (top.grew >= BIG ? out.good : top.grew < SMALL ? out.bad : out.neither).push(line);
  }

  const buyers = new Set(a.purchases.map((p) => p.name)).size;
  (buyers > 1 ? out.good : out.neither).push(buyers > 1 ? { text: `${people(buyers)} bought, not one`, note: "They may still have acted on the same mood." } : { text: "One person bought, nobody else joined" });

  const habit = persons.filter((p) => p.habit);
  if (habit.length) out.bad.push({ text: `${and(habit.map((p) => p.name))} ${habit.length > 1 ? "buy" : "buys"} regularly`, note: "In our test such purchases did worse than others." });
  else out.good.push({ text: "Not a habit", note: "Nobody here buys in the same month every year, or in most months." });

  // What they paid before. Somebody who keeps buying a falling share has been too early each time.
  const past = persons.map((p) => ({ p })).filter(({ p }) => p.earlier.length);
  const paid = (name: string) => a.purchases.find((x) => x.name === name)?.price ?? c.paid;
  const early = past.filter(({ p }) => p.earlier.every(([, x]) => x > paid(p.name) * (1 + MOVED)));
  const right = past.filter(({ p }) => p.earlier.every(([, x]) => x < paid(p.name) * (1 - MOVED)));
  const list = ({ p }: { p: Person }) => `${p.name}: ${p.earlier.slice(-4).map(([d, x]) => `${usd(x)} in ${day(d).split(" ").slice(1).join(" ")}`).join(", ")}, now ${usd(paid(p.name))}`;
  if (early.length) out.bad.push({ text: `${early.length > 1 ? `${early.length} of them` : early[0].p.name} bought before at a higher price, and it fell`, note: early.map(list).join(". ") });
  if (right.length) out.good.push({ text: `${right.length > 1 ? `${right.length} of them` : right[0].p.name} bought before at a lower price, and it rose`, note: right.map(list).join(". ") });
  if (!past.length) out.open.push(persons.some((p) => p.apart) ? { text: "How their earlier purchases went", note: "The prices are too far apart to compare: the shares may have been split." } : { text: "Whether they time it well", note: "No earlier purchase here in the three years before." });

  const known = c.sales.filter(([filed]) => filed <= asOf), free = known.filter((s) => s[4] !== 1);
  const who = (s: Case["sales"]) => new Set(s.map((x) => x[1])).size, sum = (s: Case["sales"]) => s.reduce((t, x) => t + x[3], 0);
  if (free.length) out.bad.push({ text: `${people(who(free))} sold ${money(sum(free))} around the same time`, note: `${free.slice(0, 3).map((s) => `${s[1]} ${money(s[3])}, ${nearDay(s[0], asOf)}`).join(". ")}. People also sell to pay taxes or a house.` });
  else if (!c.unread) out.good.push({ text: "No insider chose to sell around the same time", note: "Three months before and after, sales planned long ahead left out." });
  if (free.length < known.length) { const s = known.filter((x) => x[4] === 1); out.neither.push({ text: `${people(who(s))} sold ${money(sum(s))} on a plan made earlier` }); }
  if (c.unread) out.open.push({ text: `Insider sales since ${day(c.unread)}`, note: "We are still reading those reports." });

  const up = holders.filter((h) => h.kind === "new" || h.kind === "more"), down = holders.filter((h) => h.kind === "less" || h.kind === "sold out");
  const on = holders[0] ? `In the quarter to ${day(holders[0].period)}` : "";
  // Their portfolios show one quarter. Months away from the purchase it says little about it.
  const near = !!holders[0] && Math.abs(Date.parse(holders[0].period) - Date.parse(a.last)) / 864e5 <= 120;
  if (!near && up.length + down.length) out.neither.push({ text: `${on}, ${[up.length && `${and(up.map((h) => h.name))} bought`, down.length && `${and(down.map((h) => h.name))} sold`].filter(Boolean).join(" and ")}` });
  if (near && up.length) out.good.push({ text: `${and(up.map((h) => h.name))} bought too`, note: `${on}. ${up.map((h) => `${h.name}: ${h.move}`).join(". ")}` });
  if (near && down.length) out.bad.push({ text: `${and(down.map((h) => h.name))} sold`, note: `${on}. ${down.map((h) => `${h.name}: ${h.move}`).join(". ")}` });

  const b = c.books && c.books.filed <= asOf ? c.books : undefined;
  if (b) {
    const when = `${b.span === "year" ? "Year" : "Three months"} to ${day(b.end)}, against a year before`;
    if (b.sales) { const x = b.sales[0] / b.sales[1] - 1; (x > FLAT ? out.good : x < -FLAT ? out.bad : out.neither).push({ text: Math.abs(x) <= FLAT ? "The company sells about as much as a year ago" : `The company sells ${percent(Math.abs(x))} ${x > 0 ? "more" : "less"} than a year ago`, note: `${money(b.sales[0])}. ${when}` }); }
    if (b.profit) { const [now, then] = b.profit; (now > 0 && now > then ? out.good : out.bad).push(now <= 0 ? { text: `It lost ${money(-now)}`, note: `${then > 0 ? `A profit of ${money(then)}` : `A loss of ${money(-then)}`} a year before. ${when}` } : { text: now > then ? "Its profit grew" : "Its profit shrank", note: `${money(now)}, ${then > 0 ? money(then) : `a loss of ${money(-then)}`} a year before. ${when}` }); }
    if (b.cash !== undefined && b.debt !== undefined) (b.cash >= b.debt ? out.good : out.neither).push({ text: `It has ${money(b.cash)} in cash and owes ${money(b.debt)} in long-term debt`, note: day(b.end) });
  } else out.open.push({ text: "How the business itself is doing", note: "Its figures are not read yet, or not in a form we can read. Look at The books below." });

  const wait = Math.round((Date.parse(main.filed) - Date.parse(main.bought)) / 864e5);
  if (wait > 5) out.bad.push({ text: `The news came ${wait} days after the purchase`, note: "Insiders normally have two working days to report." });
  out.open.push({ text: "Why they bought", note: "The reports never say. It can be belief, or a wish to calm shareholders." }, { text: "Where the price goes next", note: "Nobody knows, insiders included." });

  const last = c.later.filter(([filed]) => filed <= asOf).at(-1);
  if (last) { const x = last[2] / c.paid - 1; out.next = { text: `They paid ${usd(c.paid)}${a.purchases.length > 1 ? " on average" : ""}. On ${day(last[1])} insiders traded it at ${usd(last[2])}: ${Math.abs(x) < 0.005 ? "the same" : `${percent(Math.abs(x))} ${x > 0 ? "more" : "less"}`}.` }; }
  return out;
}
