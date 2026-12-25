/** Prices come from TradingView, which then sees the visitor. A reader may switch that off. */
import { create } from "zustand";

const KEY = "public-edge:no-prices";
const off = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
export const usePrices = create<{ on: boolean; allow: (on: boolean) => void }>((set) => ({
  on: !off(),
  allow: (on) => { try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, "1"); } catch { /* private window: lasts until it closes */ } set({ on }); },
}));

/** Everything this site keeps in the browser has this beginning. */
export function forget() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith("public-edge:")) localStorage.removeItem(k); } catch { /* nothing was kept */ }
  location.reload();
}
