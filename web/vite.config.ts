import { readFileSync, writeFileSync } from "node:fs";
import { defineConfig, type ResolvedConfig } from "vite";
import react from "@vitejs/plugin-react";

// Data that is switched off (see src/core/off.ts) must not be published either.
const off = [...(JSON.parse(readFileSync(new URL("src/core/off.json", import.meta.url), "utf8")) as { off: string[] }).off, ...(process.env.VITE_OFF ?? "").split(",")];
let config: ResolvedConfig;

// Served from https://<user>.github.io/public-edge/ on GitHub Pages.
export default defineConfig({
  plugins: [react(), {
    // index.html carries its first words and their style. The stylesheet and the program load beside them, and
    // the program only runs once they are on screen (or after a moment in a tab that paints nothing).
    name: "first-words-first",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler: (html) => html
        .replace(/<link rel="stylesheet"/, `<link rel="stylesheet" media="print" onload="this.media='all'" id="styles"`)
        .replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/, (_, src) => `<link rel="modulepreload" crossorigin href="${src}">
    <script>(() => { let on; const go = () => { if (!on) { on = 1; import("${src}"); } }; setTimeout(go, 400); try { new PerformanceObserver(go).observe({ type: "paint", buffered: true }); } catch { go(); } })()</script>`),
    },
  }, {
    name: "leave-out-what-is-off",
    apply: "build",
    configResolved: (c) => { config = c; },
    closeBundle() {
      if (!off.includes("trade")) return;
      const file = `${config.build.outDir}/data/world.json`;
      writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), trade: {} }));
    },
  }],
  base: process.env.PAGES_BASE ?? "/public-edge/",
  worker: { format: "es" },
});
