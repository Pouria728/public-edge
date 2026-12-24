import { create } from "zustand";
import { firstDay, hashFor, LONG, parseHash, SHORT, spanFor, type Span } from "./address";
import { iso } from "./format";
import type { LayerId } from "./model";

export type View = "graphite" | "night" | "satellite";
export type Window = 1 | 7 | 30;

type Tabs = {
  panel: "now" | "ideas" | "lessons" | "list";
  supply: "goods" | "ships" | "trade";
  money: "bets" | "cash" | "rates";
  people: "investors" | "insiders" | null; // null: whichever has something to show
};

type State = Tabs & {
  tab: "unusual" | "all"; // what the event list shows
  about: boolean; // "How it works" is open
  layers: Record<LayerId, boolean>;
  view: View;
  window: Window;
  span: Span; // how far the timeline reaches
  back: number; // days before today the clock is set to; 0 is live
  selected: string | null;
  wide: boolean; // investigation workspace open
  globe: boolean; // the full globe is wanted; until then a light drawing stands in
  toggle: (id: LayerId) => void;
  only: (id: LayerId) => void;
  set: (s: Partial<Pick<State, "view" | "window" | "span" | "back" | "wide" | "tab" | "about" | keyof Tabs>>) => void;
  select: (id: string | null) => void;
  refine: (id: string) => void; // same page, other filters: Back should not step through them
};

const ALL: Record<LayerId, boolean> = { insider: true, money: true, shipping: true, ports: false, trade: true, news: true, earth: true };

/** Any date outside the short timeline, open or compared with, needs the long one. */
const reach = (id: string | null, back: number): Span => {
  const first = firstDay(id);
  return spanFor(Math.max(back, first ? (Date.parse(iso(Date.now())) - Date.parse(first)) / 864e5 : 0));
};
const widen = (id: string | null, back: number, span: Span) => (span === LONG ? LONG : reach(id, back));
const start = parseHash(location.hash);

const address = (id: string | null, back: number) => hashFor(id, back) || location.pathname + location.search;

export const useStore = create<State>((set, get) => ({
  layers: ALL,
  view: "night",
  window: 7,
  span: widen(start.selected, start.back, SHORT),
  back: start.back,
  tab: "unusual",
  about: false,
  panel: "now",
  supply: "goods",
  money: "bets",
  people: null,
  selected: start.selected,
  wide: false,
  globe: false,
  toggle: (id) => set((s) => ({ layers: { ...s.layers, [id]: !s.layers[id] } })),
  only: (id) =>
    set((s) => {
      const alone = Object.entries(s.layers).every(([k, on]) => on === (k === id));
      return { layers: alone ? ALL : (Object.fromEntries(Object.keys(ALL).map((k) => [k, k === id])) as Record<LayerId, boolean>) };
    }),
  set: (s) => set((old) => ({ ...s, ...(s.back === undefined || s.span ? {} : { span: widen(old.selected, s.back, old.span) }) })),
  select: (id) => {
    if (id === get().selected) return;
    set(id ? { selected: id, span: widen(id, get().back, get().span) } : { selected: null, wide: false });
    history.pushState(null, "", address(id, get().back));
  },
  refine: (id) => {
    set({ selected: id, span: widen(id, get().back, get().span) });
    history.replaceState(null, "", address(id, get().back));
  },
}));
const follow = () => { const to = parseHash(location.hash); useStore.setState((s) => ({ ...to, span: widen(to.selected, to.back, s.span) })); };
addEventListener("popstate", follow);
addEventListener("hashchange", follow);
// The date joins the address once the slider rests; a replay would otherwise rewrite it at every step.
let rest: ReturnType<typeof setTimeout>;
useStore.subscribe((s, old) => {
  if (s.back === old.back) return;
  clearTimeout(rest);
  rest = setTimeout(() => { const { selected, back } = useStore.getState(); history.replaceState(null, "", address(selected, back)); }, 400);
});
