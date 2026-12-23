/** The reader's list as it is stored. */
export type Watched = { id: string; seen: string | null; at: string }; // seen: the value when last looked at
export const KEY = "public-edge:list";
export const FOLLOWS = ["passage", "bet", "stock", "fund", "country"];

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

export function read(raw: string | null): Watched[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(list) ? list.filter((w) => typeof w?.id === "string" && FOLLOWS.includes(w.id.split(":")[0])) : [];
  } catch {
    return [];
  }
}
