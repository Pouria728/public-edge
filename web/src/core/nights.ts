/** How the nightly update went, as GitHub itself reports it, so that we cannot make it look better than it was. */
import { useQuery } from "@tanstack/react-query";

const API = "https://api.github.com/repos/Pouria728/public-edge";
export const RUNS = "https://github.com/Pouria728/public-edge/actions/workflows/update.yml?query=event%3Aschedule";

type Run = { id: number; created_at: string; status: string; conclusion: string | null; html_url: string; updated_at: string };
type Issue = { number: number; title: string; html_url: string; created_at: string; user: { login: string } | null; pull_request?: unknown };
export type Night = { id: number; began: string; ended: string; state: "ok" | "failed" | "running"; url: string };

export const nightsFrom = (runs: Run[]): Night[] => runs
  .filter((r) => !["cancelled", "skipped"].includes(r.conclusion ?? ""))
  .map((r) => ({ id: r.id, began: r.created_at, ended: r.updated_at, url: r.html_url, state: r.status !== "completed" ? "running" as const : r.conclusion === "success" ? "ok" as const : "failed" as const }))
  .sort((a, b) => b.began.localeCompare(a.began));

/** Nights in a row without a failure, counted back from the newest that has ended. */
export function streak(nights: Night[]): number {
  const done = nights.filter((n) => n.state !== "running");
  const bad = done.findIndex((n) => n.state === "failed");
  return bad < 0 ? done.length : bad;
}

/** Only our own robot reports problems. Anybody may open an issue in a public repository. */
export const problemsFrom = (issues: Issue[]) => issues.filter((i) => i.user?.login === "github-actions[bot]" && !i.pull_request)
  .map((i) => ({ id: i.number, title: i.title, since: i.created_at, url: i.html_url }));

async function ask<T>(path: string, signal: AbortSignal): Promise<T> {
  const r = await fetch(API + path, { signal, headers: { accept: "application/vnd.github+json" } });
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
  return r.json() as Promise<T>;
}
/** GitHub allows 60 questions an hour from one address, so these are only asked when the page is open. */
export const useNights = () => useQuery({ queryKey: ["nights"], staleTime: 300_000, retry: 1, queryFn: async ({ signal }) => nightsFrom((await ask<{ workflow_runs: Run[] }>("/actions/workflows/update.yml/runs?event=schedule&per_page=30", signal)).workflow_runs) });
export const useProblems = () => useQuery({ queryKey: ["problems"], staleTime: 300_000, retry: 1, queryFn: async ({ signal }) => problemsFrom(await ask<Issue[]>("/issues?state=open&per_page=100", signal)) });
