import type { Heat } from "../core/heat";
import type { LayerId } from "../core/model";

/** Colour says how unusual, shape says what it is. One colour for each level, the same on the globe, in words and
 *  in charts (--l1 to --l3 in styles.css), so two shades never look like two levels. Measured to be told apart,
 *  also by people who see red and green alike: the closest pair is 18 apart where 15 is the least (OKLab distance). */
export const HEAT = ["#8a919e", "#ffe27a", "#ff9020", "#ff3352"] as const;

/** Drawn on a 20 x 20 grid; the same outline is used on the globe, in lists and in the layer panel. */
export const SHAPES: Record<LayerId, { d: string; hollow?: boolean }> = {
  insider: { d: "M10 2.5 L17.5 16 H2.5 Z" },
  money: { d: "M3 17 V11 H6.5 V17 Z M8.2 17 V7 H11.7 V17 Z M13.5 17 V3 H17 V17 Z" },
  shipping: { d: "M10 1.5 L18.5 10 L10 18.5 L1.5 10 Z" },
  ports: { d: "M4 4 H16 V16 H4 Z", hollow: true },
  trade: { d: "M2 15 Q10 1 18 15", hollow: true },
  news: { d: "M10 5.5 A4.5 4.5 0 1 1 9.99 5.5 Z" },
  earth: { d: "M10 3 A7 7 0 1 1 9.99 3 Z M10 8 A2 2 0 1 1 9.99 8 Z", hollow: true },
};

export function Glyph({ layer, level = 0, size = 14 }: { layer: LayerId; level?: Heat; size?: number }) {
  const s = SHAPES[layer];
  return (
    <svg className="glyph" viewBox="0 0 20 20" width={size} height={size} aria-hidden="true">
      <path d={s.d} fill={s.hollow ? "none" : HEAT[level]} stroke={HEAT[level]} strokeWidth={s.hollow ? 2.4 : 0} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function glyphImage(layer: LayerId, level: Heat): ImageData {
  const c = document.createElement("canvas");
  c.width = c.height = 48;
  const g = c.getContext("2d")!;
  g.scale(2, 2);
  g.translate(2, 2);
  const s = SHAPES[layer];
  const p = new Path2D(s.d);
  g.lineJoin = g.lineCap = "round";
  // A dark edge keeps marks readable over clouds and city lights.
  g.strokeStyle = "rgba(9,10,12,0.9)";
  g.lineWidth = s.hollow ? 5 : 2.6;
  g.stroke(p);
  if (s.hollow) {
    g.strokeStyle = HEAT[level];
    g.lineWidth = 2.4;
    g.stroke(p);
  } else {
    g.fillStyle = HEAT[level];
    g.fill(p);
  }
  return g.getImageData(0, 0, 48, 48);
}
