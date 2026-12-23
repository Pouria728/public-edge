import { create } from "zustand";
import { hashFor, parseHash } from "./address";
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
  back: number; // days before today the clock is set to; 0 is live
  selected: string | null;
  wide: boolean; // investigation workspace open
  toggle: (id: LayerId) => void;
  only: (id: LayerId) => void;
  set: (s: Partial<Pick<State, "view" | "window" | "back" | "wide" | "tab" | "about" | keyof Tabs>>) => void;
  select: (id: string | null) => void;
  refine: (id: string) => void; // same page, other filters: Back should not step through them
};

const ALL: Record<LayerId, boolean> = { insider: true, money: true, shipping: true, ports: false, trade: true, news: true, earth: true };

const address = (id: string | null, back: number) => hashFor(id, back) || location.pathname + location.search;

export const useStore = create<State>((set, get) => ({
  layers: ALL,
  view: "night",
  window: 7,
  back: parseHash(location.hash).back,
  tab: "unusual",
  about: false,
  panel: "now",
  supply: "goods",
  money: "bets",
  people: null,
  selected: parseHash(location.hash).selected,
  wide: false,
  toggle: (id) => set((s) => ({ layers: { ...s.layers, [id]: !s.layers[id] } })),
  only: (id) =>
    set((s) => {
      const alone = Object.entries(s.layers).every(([k, on]) => on === (k === id));
      return { layers: alone ? ALL : (Object.fromEntries(Object.keys(ALL).map((k) => [k, k === id])) as Record<LayerId, boolean>) };
    }),
  set: (s) => set(s),
  select: (id) => {
    if (id === get().selected) return;
    set(id ? { selected: id } : { selected: null, wide: false });
    history.pushState(null, "", address(id, get().back));
  },
  refine: (id) => {
    set({ selected: id });
    history.replaceState(null, "", address(id, get().back));
  },
}));
const follow = () => useStore.setState(parseHash(location.hash));
addEventListener("popstate", follow);
addEventListener("hashchange", follow);
// The date joins the address once the slider rests; a replay would otherwise rewrite it 90 times.
let rest: ReturnType<typeof setTimeout>;
useStore.subscribe((s, old) => {
  if (s.back === old.back) return;
  clearTimeout(rest);
  rest = setTimeout(() => { const { selected, back } = useStore.getState(); history.replaceState(null, "", address(selected, back)); }, 400);
});
