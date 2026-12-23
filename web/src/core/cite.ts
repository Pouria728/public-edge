/** Taking things out of the site: a sentence that can be checked, the numbers, and the picture. */
import type { Signal } from "./model";
import { day } from "./format";
import { hashFor } from "./address";

const SOURCE: Record<Signal["layer"], string> = {
  insider: "SEC EDGAR, Form 4", shipping: "IMF PortWatch, ship counts estimated from satellite position signals",
  money: "CFTC, Commitments of Traders, futures only", news: "GDELT", earth: "",
};
export const linkTo = (id: string, back: number) => `${location.origin}${location.pathname}${hashFor(id, back)}`;

export function cite(s: Signal, back: number, asOf: string) {
  const from = s.layer === "earth" ? s.data.source : SOURCE[s.layer];
  const data = s.layer === "insider" ? `Made public ${day(s.time)}${s.data.last > s.data.date ? `, last added to ${day(s.data.last)}` : ""}` : `Data to ${day(s.time)}`;
  // Passages can still be revised, so the link carries the day it was read.
  return `${s.title}. ${s.detail[0]?.toUpperCase() ?? ""}${s.detail.slice(1)}. ${data}. Source: ${from}. Seen as of ${day(asOf)} at Public Edge, ${linkTo(s.id, back)}`.replace(/\.\. /g, ". ");
}

export function toCsv(rows: Record<string, string | number | null>[]) {
  if (!rows.length) return "";
  const keys = Object.keys(rows[0]);
  // A leading = + - @ in a text would run as a formula in a spreadsheet.
  const cell = (v: string | number | null) => (v == null ? "" : typeof v === "number" ? String(v) : `"${(/^[=+\-@\t]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`);
  return [keys.join(","), ...rows.map((r) => keys.map((k) => cell(r[k])).join(","))].join("\r\n");
}

export function save(name: string, content: string, type = "text/csv;charset=utf-8") {
  const a = document.createElement("a");
  a.href = content.startsWith("data:") ? content : URL.createObjectURL(new Blob(["\ufeff", content], { type }));
  a.download = name;
  a.click();
  if (!content.startsWith("data:")) setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function savePicture(node: HTMLElement, name: string) {
  const { toPng } = await import("html-to-image");
  save(`${name}.png`, await toPng(node, { pixelRatio: 2, backgroundColor: "#0f1114", width: node.offsetWidth + 32, height: node.offsetHeight + 32, style: { padding: "16px", boxSizing: "border-box", border: "0" }, filter: (n) => !(n instanceof HTMLElement && n.dataset.noPicture) }));
}
