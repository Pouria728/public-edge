/** Runs `go` once the page has loaded and the browser has nothing more urgent to do. */
export function whenQuiet(go: () => void): () => void {
  let off = false, idle = 0;
  const run = () => { if (!off) go(); };
  const wait = () => { idle = "requestIdleCallback" in globalThis ? requestIdleCallback(run, { timeout: 4000 }) : (setTimeout(run, 600) as unknown as number); };
  if (document.readyState === "complete") wait(); else addEventListener("load", wait, { once: true });
  return () => { off = true; removeEventListener("load", wait); if ("cancelIdleCallback" in globalThis) cancelIdleCallback(idle); else clearTimeout(idle); };
}
