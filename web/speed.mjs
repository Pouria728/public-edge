/** Measures the phone speed of a page several times and holds the median against the gate in ROADMAP.md.
 *  node speed.mjs [address] [runs] */
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const url = process.argv[2] ?? "https://pouria728.github.io/public-edge/", runs = Number(process.argv[3] ?? 5);
const GATE = { score: 80, text: 2.5 };
const dir = mkdtempSync(join(tmpdir(), "speed-"));
const results = [];
for (let i = 1; i <= runs; i++) {
  const file = join(dir, `${i}.json`);
  try {
    execFileSync("npx", ["-y", "lighthouse@12.8.2", url, "--only-categories=performance", "--output=json", `--output-path=${file}`, "--quiet", "--chrome-flags=--headless=new"], { stdio: ["ignore", "ignore", "inherit"], shell: process.platform === "win32", timeout: 120_000 });
    const r = JSON.parse(readFileSync(file, "utf8"));
    if (r.runtimeError || r.categories.performance.score == null) throw new Error(r.runtimeError?.message ?? "no score");
    results.push({ score: Math.round(r.categories.performance.score * 100), text: r.audits["largest-contentful-paint"].numericValue / 1000, busy: r.audits["total-blocking-time"].numericValue / 1000 });
  } catch (e) {
    console.log(`Run ${i} gave no result: ${String(e.message).split("\n")[0]}`);
  }
}
if (results.length < Math.ceil(runs / 2)) { console.log("Too few runs worked to judge the speed."); process.exit(2); }
const median = (key) => { const x = results.map((r) => r[key]).sort((a, b) => a - b), m = x.length >> 1; return x.length % 2 ? x[m] : (x[m - 1] + x[m]) / 2; };
const mid = { score: median("score"), text: median("text"), busy: median("busy") };
const ok = mid.score >= GATE.score && mid.text <= GATE.text;
const row = (name, r) => `| ${name} | ${r.score} | ${r.text.toFixed(1)} s | ${r.busy.toFixed(2)} s |`;
const report = [`### Speed on a phone: ${ok ? "passes" : "does not pass"}`, "", url, "", "| Run | Score | Main text seen | Page blocked |", "|---|---|---|---|", ...results.map((r, i) => row(i + 1, r)), row("**Median**", mid), "", `Gate: a score of at least ${GATE.score}, main text within ${GATE.text} s.`, ""].join("\n");
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
process.exit(ok ? 0 : 1);
