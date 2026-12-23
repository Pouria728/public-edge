import "@mantine/core/styles.css";
import "@mantine/charts/styles.css";
import "@mantine/spotlight/styles.css";
import "@fontsource-variable/schibsted-grotesk";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createTheme, MantineProvider } from "@mantine/core";
import App from "./App";

const theme = createTheme({
  primaryColor: "sky",
  primaryShade: 4,
  defaultRadius: 8,
  fontFamily: "'Schibsted Grotesk Variable', 'Segoe UI', system-ui, sans-serif",
  colors: {
    // The night side of the Earth: blues only. Pink is reserved for "very unusual".
    dark: ["#e9f1fb", "#c3d2e6", "#93a9c6", "#6c84a5", "#35507a", "#1f3558", "#12243f", "#0a1830", "#071226", "#040b1a"],
    sky: ["#eef9ff", "#d9f1ff", "#b9e5ff", "#a3ddff", "#8fd6ff", "#62bff5", "#3aa3e0", "#2283bd", "#176696", "#0e4a70"],
    flare: ["#fff0f4", "#ffd9e4", "#ffb3c8", "#ff8bab", "#ff6592", "#ff4a7f", "#e8336a", "#bd2453", "#921a3f", "#69102c"],
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MantineProvider theme={theme} forceColorScheme="dark">
      <App />
    </MantineProvider>
  </StrictMode>,
);
