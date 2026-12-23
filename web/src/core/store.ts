import { create } from "zustand";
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
  layers: Record<LayerId, boolean>;
  view: View;
  window: Window;
  back: number; // days before today the clock is set to; 0 is live
  selected: string | null;
  wide: boolean; // investigation workspace open
  toggle: (id: LayerId) => void;
  only: (id: LayerId) => void;
  set: (s: Partial<Pick<State, "view" | "window" | "back" | "wide" | keyof Tabs>>) => void;
  select: (id: string | null) => void;
};

const ALL: Record<LayerId, boolean> = { insider: true, money: true, shipping: true, ports: false, trade: true, news: true, earth: true };
const fromHash = () => decodeURIComponent(location.hash.replace(/^#\/?/, "")) || null;

export const useStore = create<State>((set, get) => ({
  layers: ALL,
  view: "night",
  window: 7,
  back: 0,
  panel: "now",
  supply: "goods",
  money: "bets",
  people: null,
  selected: fromHash(),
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
    history.pushState(null, "", id ? `#/${id}` : location.pathname + location.search);
  },
}));
addEventListener("popstate", () => useStore.setState({ selected: fromHash() }));
addEventListener("hashchange", () => useStore.setState({ selected: fromHash() }));
