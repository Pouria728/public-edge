/** What the page address says, so that any view can be sent to somebody else. */
import { addDays, iso } from "./format";

export const HISTORY = 90; // days the timeline goes back

/** "#/passage:x?date=2026-11-23": what is open, and the day the clock is set to. */
export function parseHash(hash: string, today = iso(Date.now())) {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  const date = new URLSearchParams(query).get("date");
  const days = date ? Math.round((Date.parse(today) - Date.parse(date)) / 864e5) : 0;
  let selected = path;
  try { selected = decodeURIComponent(path); } catch { /* a cut-off link: use it as it is */ }
  return { selected: selected || null, back: Math.min(HISTORY, Math.max(0, days || 0)) };
}
export const hashFor = (id: string | null, back: number, today = iso(Date.now())) => (id || back ? `#/${id ?? ""}${back ? `?date=${addDays(today, -back)}` : ""}` : "");
