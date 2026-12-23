/** The reader's list as it is stored. */
export type Watched = { id: string; seen: string | null; at: string }; // seen: the value when last looked at
export const KEY = "public-edge:list";
export const FOLLOWS = ["passage", "bet", "stock", "fund", "country"];

export function read(raw: string | null): Watched[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(list) ? list.filter((w) => typeof w?.id === "string" && FOLLOWS.includes(w.id.split(":")[0])) : [];
  } catch {
    return [];
  }
}
