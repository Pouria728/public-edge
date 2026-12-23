import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Served from https://<user>.github.io/public-edge/ on GitHub Pages.
export default defineConfig({
  plugins: [react()],
  base: process.env.PAGES_BASE ?? "/public-edge/",
  worker: { format: "es" },
});
