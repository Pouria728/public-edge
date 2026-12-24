/** What the large investors did with the same share in the same quarter. */
import type { Investor, Move } from "../types";
import { grew } from "./format";
import { sameName } from "./ideas";

export type Deal = { id: string; investor: string; kind: Move; usd: number; change: number | null };
export type Share = { key: string; name: string; bought: Deal[]; sold: Deal[]; net: number; size: number };

const WORD = { new: "New", more: "Bought more", less: "Sold some", "sold out": "Sold all" };
export const dealWords = (d: { kind: Move; change?: number | null }) =>
  d.kind === "less" && (d.change ?? 0) <= -0.95 ? "Sold almost all" : `${WORD[d.kind]}${d.change != null ? `, ${grew(d.change, "shares")}` : ""}`;

/** Every change we know of in one portfolio, by company. Dollars are the shares moved at the quarter-end price. */
export function deals(f: Investor): Map<string, Deal & { name: string }> {
  const out = new Map<string, Deal & { name: string }>();
  const add = (name: string, kind: Move, usd: number, change: number | null) => {
    const key = sameName(name);
    if (key && !out.has(key)) out.set(key, { id: f.id, investor: f.name, name, kind, usd, change });
  };
  // The list of largest changes is exact; the others follow from the holding and its change.
  for (const m of f.moves) add(m.name, m.kind, m.value, m.change);
  for (const [name, usd, change] of f.gone ?? []) add(name, change == null ? "sold out" : "less", usd, change);
  for (const [name, value, kind, change] of f.held) if (kind) add(name, kind, change == null ? value : value - value / (1 + change), change ?? null);
  return out;
}

export function quarter(investors: Investor[]): Share[] {
  const all = new Map<string, Share>();
  for (const f of investors)
    for (const [key, d] of deals(f)) {
      const s = all.get(key) ?? { key, name: d.name, bought: [], sold: [], net: 0, size: 0 };
      (d.usd < 0 ? s.sold : s.bought).push(d);
      s.net += d.usd;
      s.size += Math.abs(d.usd);
      all.set(key, s);
    }
  for (const s of all.values()) for (const list of [s.bought, s.sold]) list.sort((a, b) => Math.abs(b.usd) - Math.abs(a.usd));
  return [...all.values()];
}
