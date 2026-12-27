/** Did the price of a good really move while a passage was blocked? Measured, never assumed. */
export type Month = [month: string, price: number];
export type Good = { name: string; unit: string; months: Month[] };
export type Goods = Record<string, Good>;
export type Effect = { before: Month; peak: Month; now: Month; rose: number; left: number; verdict: "stayed" | "passed" | "small"; other: number | null };

const at = (g: Good | undefined, m: string) => g?.months.find((x) => x[0] === m)?.[1];

/** `start` is the day it began: the last month that was still normal is the one to compare with. */
export function effect(good: Good | undefined, start: string, asOf: string, against?: Good): Effect | null {
  if (!good) return null;
  const known = good.months.filter((m) => m[0] < asOf.slice(0, 7));
  // A block that begins in the last days of a month hardly touches that month's average.
  const base = known.filter((m) => (+start.slice(8, 10) >= 25 ? m[0] <= start.slice(0, 7) : m[0] < start.slice(0, 7))).at(-1);
  const after = base && known.filter((m) => m[0] > base[0]);
  if (!base || !after?.length) return null;
  const peak = after.reduce((a, b) => (b[1] > a[1] ? b : a)), now = after.at(-1)!;
  const rose = peak[1] / base[1] - 1, left = now[1] / base[1] - 1;
  const then = at(against, base[0]), later = at(against, peak[0]);
  return { before: base, peak, now, rose, left, verdict: rose < 0.1 ? "small" : left >= rose / 2 ? "stayed" : "passed", other: then && later ? later / then - 1 : null };
}
