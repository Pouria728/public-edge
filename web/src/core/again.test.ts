import { expect, test } from "vitest";
import { askAgain } from "./sources";

test("a source without an answer is asked again soon, others at their own pace", () => {
  const next = askAgain(600_000);
  const wait = next({ state: { status: "error" } }) as number;
  expect(wait).toBeGreaterThanOrEqual(20_000);
  expect(wait).toBeLessThanOrEqual(75_000);
  expect(next({ state: { status: "success", data: [1] } })).toBe(600_000);
  expect(next({ state: { status: "error", data: [1] } })).toBe(600_000);
});
