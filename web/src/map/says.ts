import type { Signal } from "../core/model";

/** What stands beside a mark on the globe: whose it is, and what the number means. */
export const nameOf = (s: Signal) => (s.layer === "shipping" ? s.data.passage.name : s.layer === "insider" ? s.data.company : "");
export const says = (s: Signal) =>
  s.layer === "shipping" ? (Math.round(s.data.change * 100) === 0 ? "as many ships as usual" : `${s.metric} ships`) : s.layer === "insider" ? `insiders bought ${s.metric}` : "";
