import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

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
  }],
  base: process.env.PAGES_BASE ?? "/public-edge/",
  worker: { format: "es" },
});
