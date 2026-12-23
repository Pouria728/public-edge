import type { Picture } from "./useWorld";

/** Coordinates of anything that can be selected. */
export function locate(selected: string | null, pic: Picture): { lat: number; lon: number } | null {
  if (!selected) return null;
  const [type, key] = selected.split(/:(.*)/s);
  if (type === "country") {
    const a = pic.anchors.get(key);
    return a ? { lat: a[1], lon: a[0] } : null;
  }
  const found = type === "port" ? pic.q.ports.data?.find((p) => p.id === key) : pic.all.find((s) => s.id === selected);
  return found && found.lat != null && found.lon != null ? { lat: found.lat, lon: found.lon } : null;
}
