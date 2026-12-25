import { useMemo } from "react";
import type { Signal } from "./model";
import { useStore } from "./store";
import { matches, topThree, useTopics } from "./topics";
import { usePicture } from "./useWorld";

export function useToday() {
  const { signals, q, shifts } = usePicture();
  const { back } = useStore();
  const { chosen } = useTopics();
  const feed = q.insider.data, world = q.world.data;
  return useMemo(() => topThree(signals, chosen, back ? undefined : feed, back ? [] : shifts, world), [signals, chosen, feed, shifts, world, back]);
}

/** Which marks the globe draws, and which of them it names. The first page is calm: only the unusual, and only the three named. */
export function useMarks() {
  const { room, panel, tab, layers, selected } = useStore();
  const { chosen } = useTopics();
  const { top } = useToday();
  return useMemo(() => {
    const calm = room === "today" && !(panel === "all" && tab === "all");
    const three = calm && panel === "now" ? new Set(top.map((e) => e.id)) : null;
    return {
      show: (s: Signal) => s.lat != null && (s.id === selected || (layers[s.layer] && (!calm || (s.level > 0 && matches(s, chosen))))),
      named: (s: Signal) => s.id === selected || !three || three.has(s.id),
    };
  }, [room, panel, tab, layers, selected, chosen, top]);
}
