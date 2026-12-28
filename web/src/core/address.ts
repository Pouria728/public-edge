/** What the page address says, so that any view can be sent to somebody else. */
import { addDays, iso } from "./format";
import { has } from "./off";

/** Days the timeline goes back. The long one reads more from the sources, so it waits until it is asked for. */
export const SHORT = 90, LONG = 365;
export type Span = typeof SHORT | typeof LONG;
export const spanFor = (back: number): Span => (back > SHORT ? LONG : SHORT);

/** The parts of the site. Each has its own address, "#/ships", and shows one thing at a time. */
export const ROOMS = ["today", "ships", "money", "people", "list"] as const;
export type Room = (typeof ROOMS)[number];

/** Ships and trade share a room, which goes when both are switched off. */
export const SHIPS_ROOM = has("ships") || has("trade");

/** "change:2026-03-01" compares that day with the day the clock is set to. */
export const firstDay = (selected: string | null) => /^change:(\d{4}-\d\d-\d\d)$/.exec(selected ?? "")?.[1] ?? null;

/** "#/passage:x?date=2026-11-23": what is open, and the day the clock is set to. */
export function parseHash(hash: string, today = iso(Date.now())) {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  const date = new URLSearchParams(query).get("date");
  const days = date ? Math.round((Date.parse(today) - Date.parse(date)) / 864e5) : 0;
  let selected = path;
  try { selected = decodeURIComponent(path); } catch { /* a cut-off link: use it as it is */ }
  const room = ROOMS.find((r) => r === selected && (r !== "ships" || SHIPS_ROOM)) ?? (selected ? undefined : "today"); // undefined: a link to one item says nothing about the room
  return { selected: room ? null : selected, room, back: Math.min(LONG, Math.max(0, days || 0)) };
}
export const hashFor = (id: string | null, back: number, today = iso(Date.now()), room: Room = "today") => (id || back || room !== "today" ? `#/${id ?? (room === "today" ? "" : room)}${back ? `?date=${addDays(today, -back)}` : ""}` : "");
