import { create } from "zustand";
import { firstDay, hashFor, LONG, parseHash, SHORT, spanFor, type Room, type Span } from "./address";
import { iso } from "./format";
import type { LayerId } from "./model";
import { has } from "./off";

export type View = "graphite" | "night" | "satellite";
export type Window = 1 | 7 | 30;

type Tabs = {
  panel: "now" | "all" | "ideas" | "lessons"; // what the first room shows
  supply: "straits" | "trade";
  money: "bets" | "rates" | "goods" | "spain" | "cash" | "prices";
  people: "investors" | "insiders" | null; // null: whichever has something to show
};

/** A room, and the page in it. */
export type Place = { room?: Room } & Partial<Tabs>;

type State = Tabs & {
  room: Room;
  time: boolean; // the timeline is open
  tab: "unusual" | "all"; // what the event list shows
  about: boolean; // "How it works" is open
  layers: Record<LayerId, boolean>;
  view: View;
  window: Window;
  span: Span; // how far the timeline reaches
  back: number; // days before today the clock is set to; 0 is live
  selected: string | null;
  wide: boolean; // investigation workspace open
  waves: boolean; // the slow wave around the most extreme places
  globe: boolean; // the full globe is wanted; until then a light drawing stands in
  toggle: (id: LayerId) => void;
  only: (id: LayerId) => void;
  set: (s: Partial<Pick<State, "view" | "window" | "span" | "back" | "wide" | "tab" | "about" | "time">>) => void;
  go: (to: Place) => void; // closes what is open
  select: (id: string | null) => void;
  refine: (id: string) => void; // same page, other filters: Back should not step through them
};

const ALL: Record<LayerId, boolean> = { insider: true, money: true, shipping: true, ports: false, trade: false, news: true, earth: true };
const none = Object.fromEntries(Object.keys(ALL).map((k) => [k, false])) as Record<LayerId, boolean>;
/** The globe shows what the page beside it is about. */
const layersFor = (room: Room | undefined, supply: Tabs["supply"]): Record<LayerId, boolean> =>
  room === "ships" ? (supply === "trade" ? { ...none, trade: true } : { ...none, shipping: true, earth: true }) : room === "people" ? { ...none, insider: true } : ALL;

/** Any date outside the short timeline, open or compared with, needs the long one. */
const reach = (id: string | null, back: number): Span => {
  const first = firstDay(id);
  return spanFor(Math.max(back, first ? (Date.parse(iso(Date.now())) - Date.parse(first)) / 864e5 : 0));
};
const widen = (id: string | null, back: number, span: Span) => (span === LONG ? LONG : reach(id, back));
const start = parseHash(location.hash);

const address = (id: string | null, back: number, room: Room) => hashFor(id, back, undefined, room) || location.pathname + location.search;

export const useStore = create<State>((set, get) => ({
  layers: layersFor(start.room, has("ships") ? "straits" : "trade"),
  room: start.room ?? "today",
  time: start.back > 0,
  view: "night",
  window: 7,
  span: widen(start.selected, start.back, SHORT),
  back: start.back,
  tab: "unusual",
  about: false,
  panel: "now",
  supply: has("ships") ? "straits" : "trade",
  money: "bets",
  people: null,
  selected: start.selected,
  wide: false,
  waves: true,
  globe: false,
  toggle: (id) => set((s) => ({ layers: { ...s.layers, [id]: !s.layers[id] } })),
  only: (id) =>
    set((s) => {
      const alone = Object.entries(s.layers).every(([k, on]) => on === (k === id));
      return { layers: alone ? layersFor(s.room, s.supply) : (Object.fromEntries(Object.keys(ALL).map((k) => [k, k === id])) as Record<LayerId, boolean>) };
    }),
  set: (s) => set((old) => ({ ...s, ...(s.back === undefined || s.span ? {} : { span: widen(old.selected, s.back, old.span) }) })),
  go: (to) => {
    const s = get(), room = to.room ?? s.room, supply = to.supply ?? s.supply;
    const moved = room !== s.room || !!s.selected;
    set({ ...to, room, selected: null, wide: false, ...(room !== s.room || supply !== s.supply ? { layers: layersFor(room, supply) } : {}) });
    if (moved) history.pushState(null, "", address(null, s.back, room));
  },
  select: (id) => {
    if (id === get().selected) return;
    set(id ? { selected: id, span: widen(id, get().back, get().span) } : { selected: null, wide: false });
    history.pushState(null, "", address(id, get().back, get().room));
  },
  refine: (id) => {
    set({ selected: id, span: widen(id, get().back, get().span) });
    history.replaceState(null, "", address(id, get().back, get().room));
  },
}));
const follow = () => { const { room, ...to } = parseHash(location.hash); useStore.setState((s) => ({ ...to, ...(room && room !== s.room ? { room, layers: layersFor(room, s.supply) } : {}), span: widen(to.selected, to.back, s.span) })); };
addEventListener("popstate", follow);
addEventListener("hashchange", follow);
// The date joins the address once the slider rests; a replay would otherwise rewrite it at every step.
let rest: ReturnType<typeof setTimeout>;
useStore.subscribe((s, old) => {
  if (s.back === old.back) return;
  clearTimeout(rest);
  rest = setTimeout(() => { const { selected, back, room } = useStore.getState(); history.replaceState(null, "", address(selected, back, room)); }, 400);
});
