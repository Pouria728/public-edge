/** The reader's list as it is stored. */
export type Watched = { id: string; seen: string | null; at: string }; // seen: the value when last looked at
export const KEY = "public-edge:list";
export const FOLLOWS = ["passage", "bet", "stock", "fund", "country", "route"];

const SEEN = "public-edge:seen";
/** Which unusual things this browser has shown before; null on the very first visit. */
export const seenBefore: Set<string> | null = (() => {
  try {
    const raw = localStorage.getItem(SEEN);
    return raw ? new Set(JSON.parse(raw) as string[]) : null;
  } catch {
    return null;
  }
})();
export function remember(keys: string[]) {
  try { localStorage.setItem(SEEN, JSON.stringify([...new Set([...keys, ...(seenBefore ?? [])])].slice(0, 1500))); } catch { /* private window */ }
}

/** Lists saved before the site wrote changes in words hold "\u221297%"; left alone they would all look changed. */
const inWords = (seen: unknown) => (typeof seen !== "string" ? null : /^[+\u2212]0%$/.test(seen) ? "no change" : seen === "even" ? "evenly split" : seen.replace(/^(\d+%) (short|long)$/, (_, n, w) => `${n} more on a ${w === "short" ? "fall" : "rise"}`).replace(/^([+\u2212])([\d.]+%)$/, (_, s, n) => `${n} ${s === "+" ? "more" : "fewer"}`));

export function read(raw: string | null): Watched[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(list) ? list.filter((w) => typeof w?.id === "string" && FOLLOWS.includes(w.id.split(":")[0])).map((w) => ({ ...w, seen: inWords(w.seen) })) : [];
  } catch {
    return [];
  }
}
