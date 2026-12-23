/** Lists disappear while an item is open. This brings them back where the reader left them. */
import { useLayoutEffect, type RefObject } from "react";

const tops = new Map<string, number>();
export function useKeepScroll(ref: RefObject<HTMLElement | null>, key: string) {
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    box.scrollTop = tops.get(key) ?? 0;
    return () => void tops.set(key, box.scrollTop);
  }, [ref, key]);
}
