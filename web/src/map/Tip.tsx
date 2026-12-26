import { useLayoutEffect } from "react";
import { flip, offset, shift, useFloating } from "@floating-ui/react-dom";

export type TipAt = { x: number; y: number; title: string; detail: string };

/** The small window beside the pointer. It turns round at the edges and never leaves the map:
 *  if it did, the page would grow a scroll bar and jump. */
export function Tip({ tip, area }: { tip: TipAt; area: HTMLElement | null }) {
  const inside = { boundary: area ?? undefined, padding: 8 };
  const { refs, floatingStyles } = useFloating({
    placement: "bottom-start",
    transform: false,
    middleware: [offset({ mainAxis: 14, crossAxis: 14 }), flip({ ...inside, crossAxis: false }), shift(inside)],
  });
  const { setReference, setFloating } = refs;
  useLayoutEffect(() => {
    if (!area) return;
    setReference({
      contextElement: area,
      getBoundingClientRect: () => {
        const r = area.getBoundingClientRect(), x = r.x + tip.x, y = r.y + tip.y;
        return { x, y, left: x, right: x, top: y, bottom: y, width: 0, height: 0 };
      },
    });
  }, [area, tip.x, tip.y, setReference]);
  return (
    <div className="tip" ref={setFloating} style={floatingStyles}>
      <b>{tip.title}</b>
      {tip.detail && <span>{tip.detail}</span>}
    </div>
  );
}
