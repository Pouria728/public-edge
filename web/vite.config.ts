import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Served from https://<user>.github.io/public-edge/ on GitHub Pages.
export default defineConfig({
  plugins: [react(), {
    // The first words carry their own style, so they need not wait for the whole stylesheet. main.tsx does.
    name: "styles-after-first-words",
    transformIndexHtml: { order: "post", handler: (html) => html.replace(/<link rel="stylesheet"/, `<link rel="stylesheet" media="print" onload="this.media='all'" id="styles"`) },
  }],
  base: process.env.PAGES_BASE ?? "/public-edge/",
  worker: { format: "es" },
});
