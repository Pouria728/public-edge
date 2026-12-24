import "@mantine/core/styles.css";
import "@mantine/charts/styles.css";
import "@mantine/spotlight/styles.css";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createTheme, MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "./App";

const theme = createTheme({
  primaryColor: "gray",
  primaryShade: 3,
  autoContrast: true,
  defaultRadius: 3,
  fontFamily: "'Geist Variable', 'Segoe UI', system-ui, sans-serif",
  fontSizes: { xs: "11.5px", sm: "13px", md: "14px" },
  colors: {
    dark: ["#e4e7ec", "#c3c8d1", "#969da9", "#6d7480", "#3b414b", "#2a2f37", "#1d2127", "#14161a", "#0f1114", "#0a0b0d"],
    gray: ["#f4f5f7", "#e9ebef", "#dfe2e8", "#c9ced8", "#aab1bd", "#8a919e", "#6d7480", "#4d545f", "#343a43", "#22262d"],
    orange: ["#fff1e6", "#ffd9b8", "#ffc487", "#ffb057", "#ff8d38", "#ff6a1a", "#e85a0e", "#bd480a", "#90380a", "#652808"],
  },
});
const client = new QueryClient({ defaultOptions: { queries: { retry: 2, staleTime: 5 * 60_000, refetchOnWindowFocus: false } } });

// The introduction in index.html is on screen before the long work begins. A hidden tab paints nothing, hence the limit.
let drawn = false;
const start = () => {
  const go = () => { if (!drawn) { drawn = true; draw(); } };
  if (performance.getEntriesByName("first-contentful-paint").length) return go();
  setTimeout(go, 250);
  try { new PerformanceObserver(go).observe({ type: "paint", buffered: true }); } catch { go(); }
};
const draw = () => createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <MantineProvider theme={theme} forceColorScheme="dark">
        <App />
      </MantineProvider>
    </QueryClientProvider>
  </StrictMode>,
);
// The stylesheet loads beside the first words; drawing before it is there would show a bare page.
const styles = document.querySelector<HTMLLinkElement>("#styles");
if (!styles || styles.sheet) start();
else for (const e of ["load", "error"]) styles.addEventListener(e, start, { once: true });
