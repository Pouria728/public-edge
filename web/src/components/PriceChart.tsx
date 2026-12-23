import { useEffect, useRef } from "react";
import { useComputedColorScheme } from "@mantine/core";

/** TradingView's free official widget: live price of one stock, loaded only when a card opens. */
export default function PriceChart({ ticker }: { ticker: string }) {
  const box = useRef<HTMLDivElement>(null);
  const colorTheme = useComputedColorScheme("light", { getInitialValueInEffect: false });

  useEffect(() => {
    const host = box.current;
    if (!host) return;
    host.innerHTML = '<div class="tradingview-widget-container__widget"></div>';
    const script = document.createElement("script");
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-mini-symbol-overview.js";
    script.async = true;
    script.text = JSON.stringify({
      symbol: ticker,
      width: "100%",
      height: 220,
      dateRange: "12M",
      colorTheme,
      isTransparent: false, // a transparent frame turns white on dark pages
      locale: "en",
    });
    host.appendChild(script);
    return () => {
      host.innerHTML = "";
    };
  }, [ticker, colorTheme]);

  return <div ref={box} className="tradingview-widget-container" style={{ minHeight: 220 }} />;
}
