import type { Level, PassageState, Signal } from "./model";

/** What a colour says: the level, plus red for the few places where almost everything stopped, or came at once. */
export type Heat = Level | 3;
export const HEAT_NAME = ["Normal", "Unusual", "Very unusual", "Extreme"] as const;

/** A quarter of the usual ships or fewer, or four times as many. Only traffic is measured on one scale like this. */
export const passageHeat = (p: Pick<PassageState, "now" | "usual" | "level">): Heat =>
  p.level === 2 && p.usual > 0 && (p.now <= p.usual / 4 || p.now >= p.usual * 4) ? 3 : p.level;
export const heatOf = (s: Signal): Heat => (s.layer === "shipping" && s.level === 2 ? passageHeat({ ...s.data, level: s.level }) : s.level);

const far = (s: Signal) => (s.layer === "shipping" ? Math.abs(Math.log(Math.max(s.data.now, 0.01) / s.data.usual)) : 0);
/** The one or two that get a slow wave around them. If everything moved, nothing would stand out. */
export const loudest = (signals: Signal[]): Signal[] => signals.filter((s) => heatOf(s) === 3).sort((a, b) => far(b) - far(a)).slice(0, 2);
