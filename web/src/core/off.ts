/** Parts whose data we may have to stop showing. Write "ships" or "trade" in off.json, and it is gone everywhere:
 *  not read, not shown, not searched for and not published. `VITE_OFF=ships,trade npm run build` tries it. */
import list from "./off.json";

export type Part = "ships" | "trade";
const OFF = new Set<string>([...(list.off as string[]), ...String(import.meta.env?.VITE_OFF ?? "").split(",")]);
export const has = (part: Part) => !OFF.has(part);
