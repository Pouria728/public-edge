import { defineConfig } from "@playwright/test";

const url = "http://localhost:4173/public-edge/";
export default defineConfig({
  testDir: "e2e",
  timeout: 40_000,
  workers: 3,
  fullyParallel: true,
  use: { baseURL: url, channel: "chrome", viewport: { width: 1440, height: 860 } },
  webServer: { command: "npm run preview -- --port 4173 --strictPort", url, reuseExistingServer: true },
});
