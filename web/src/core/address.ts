/** What the page address says, so that any view can be sent to somebody else. */
import { addDays, iso } from "./format";

/** Days the timeline goes back. The long one reads more from the sources, so it waits until it is asked for. */
export const SHORT = 90, LONG = 365;
export type Span = typeof SHORT | typeof LONG;
export const spanFor = (back: number): Span => (back > SHORT ? LONG : SHORT);

/** "change:2026-03-01" compares that day with the day the clock is set to. */
export const firstDay = (selected: string | null) => /^change:(\d{4}-\d\d-\d\d)$/.exec(selected ?? "")?.[1] ?? null;

/** "#/passage:x?date=2026-11-23": what is open, and the day the clock is set to. */
export function parseHash(hash: string, today = iso(Date.now())) {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  const date = new URLSearchParams(query).get("date");
  const days = date ? Math.round((Date.parse(today) - Date.parse(date)) / 864e5) : 0;
  let selected = path;
  try { selected = decodeURIComponent(path); } catch { /* a cut-off link: use it as it is */ }
  return { selected: selected || null, back: Math.min(LONG, Math.max(0, days || 0)) };
}
export const hashFor = (id: string | null, back: number, today = iso(Date.now())) => (id || back ? `#/${id ?? ""}${back ? `?date=${addDays(today, -back)}` : ""}` : "");
