import { expect, test } from "vitest";
import { nightsFrom, problemsFrom, streak } from "./nights";

const run = (day: number, conclusion: string | null, status = "completed") => ({ id: day, created_at: `2026-12-${day}T04:23:00Z`, updated_at: `2026-12-${day}T05:00:00Z`, status, conclusion, html_url: "" });

test("nights in a row stop at the newest failure", () => {
  expect(streak(nightsFrom([run(23, "failure"), run(24, "success"), run(26, "success"), run(25, "success")]))).toBe(3);
  expect(streak(nightsFrom([run(26, "timed_out"), run(25, "success")]))).toBe(0);
  expect(streak(nightsFrom([]))).toBe(0);
});
test("a run that is still going or was called off neither helps nor harms", () => {
  const n = nightsFrom([run(27, null, "in_progress"), run(26, "cancelled"), run(25, "success")]);
  expect(n.map((x) => x.state)).toEqual(["running", "ok"]);
  expect(streak(n)).toBe(1);
});
test("only problems reported by our own robot count", () => {
  const issue = (number: number, login: string, more = {}) => ({ number, title: "t", html_url: "", created_at: "", user: { login }, ...more });
  expect(problemsFrom([issue(1, "github-actions[bot]"), issue(2, "stranger"), issue(3, "github-actions[bot]", { pull_request: {} })]).map((p) => p.id)).toEqual([1]);
});
