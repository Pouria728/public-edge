import { useEffect, useRef } from "react";

/** TradingView's free official widget: live price of one stock, loaded only when an alert opens. */
export default function PriceChart({ ticker }: { ticker: string }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = box.current;
    if (!host) return;
    // Wait a moment, so quickly closed alerts never start loading.
    const timer = setTimeout(() => {
      host.innerHTML = '<div class="tradingview-widget-container__widget"></div>';
      const script = document.createElement("script");
      script.src = "https://s3.tradingview.com/external-embedding/embed-widget-mini-symbol-overview.js";
      script.async = true;
      script.text = JSON.stringify({
        symbol: ticker,
        width: "100%",
        height: 200,
        dateRange: "12M",
        colorTheme: "dark",
        isTransparent: true,
        locale: "en",
        trendLineColor: "#8fd6ff",
        underLineColor: "rgba(143,214,255,0.25)",
        underLineBottomColor: "rgba(143,214,255,0)",
      });
      host.appendChild(script);
    }, 150);
    return () => {
      clearTimeout(timer);
      host.innerHTML = "";
    };
  }, [ticker]);

  // color-scheme: a frame whose scheme differs from the page's is painted on white.
  return <div ref={box} className="tradingview-widget-container" style={{ minHeight: 200, colorScheme: "light" }} />;
}
