import { memo, useEffect, useRef, useState } from "react";
import { usePrices } from "../core/prices";
import { whenQuiet } from "../core/quiet";
import { useStore } from "../core/store";

type Box = { script: string; config: object; height: number | string };
/** Nothing is asked of TradingView while the reader has it switched off. */
function Widget(box: Box) {
  const on = usePrices((s) => s.on), select = useStore((s) => s.select);
  if (on) return <Loaded {...box} />;
  return box.script === "ticker-tape" ? null : <p className="empty">You switched prices off. <button className="link" onClick={() => select("privacy")}>Change it</button></p>;
}

/** TradingView's free official widgets, themed to match. */
function Loaded({ script, config, height }: Box) {
  const box = useRef<HTMLDivElement>(null);
  const text = JSON.stringify({ colorTheme: "dark", isTransparent: true, locale: "en", width: "100%", ...config });
  useEffect(() => {
    const host = box.current;
    if (!host) return;
    // Wait a moment, so quickly closed panels never start loading.
    const timer = setTimeout(() => {
      host.innerHTML = '<div class="tradingview-widget-container__widget"></div>';
      const s = document.createElement("script");
      s.src = `https://s3.tradingview.com/external-embedding/embed-widget-${script}.js`;
      s.async = true;
      s.text = text;
      s.onerror = () => { host.innerHTML = '<p class="empty">Prices come from TradingView, which did not load here. An ad blocker can cause that.</p>'; };
      host.appendChild(s);
    }, 150);
    return () => {
      clearTimeout(timer);
      host.innerHTML = "";
    };
  }, [script, text]);
  // color-scheme: a frame whose scheme differs from the page's is painted on white.
  return <div ref={box} className="tradingview-widget-container" style={{ height, colorScheme: "light" }} />;
}

export const Ticker = memo(() => {
  const [ready, setReady] = useState(false); // prices of others must not delay our own first screen
  useEffect(() => whenQuiet(() => setReady(true)), []);
  return ready ? <Tape /> : null;
});
const Tape = memo(() => (
  <Widget script="ticker-tape" height={44} config={{
    displayMode: "compact", showSymbolLogo: false,
    symbols: [
      ["FOREXCOM:SPXUSD", "S&P 500"], ["FOREXCOM:NSXUSD", "Nasdaq 100"], ["OANDA:EU50EUR", "Euro Stoxx 50"], ["INDEX:NKY", "Nikkei 225"],
      ["TVC:UKOIL", "Brent oil"], ["TVC:GOLD", "Gold"], ["FX:EURUSD", "Euro"], ["FX_IDC:USDCNY", "Dollar in yuan"], ["FX:USDJPY", "Dollar in yen"], ["BITSTAMP:BTCUSD", "Bitcoin"],
    ].map(([proName, title]) => ({ proName, title })),
  }} />
));

const LINE = "#c9ced8", UNDER = "rgba(201,206,216,0.16)", CLEAR = "rgba(201,206,216,0)", GRID = "rgba(255,255,255,0.04)";

/** The price on any day is read by moving over the line; the buttons change how far back it goes. */
export const PriceChart = memo(({ ticker, height = 400 }: { ticker: string; height?: number }) => (
  <Widget script="symbol-overview" height={height} config={{
    symbols: [[ticker, `${ticker}|12M`]], height, chartOnly: false, hideDateRanges: false, hideMarketStatus: true, hideSymbolLogo: true,
    dateRanges: ["1m|1D", "3m|1D", "12m|1D", "60m|1W", "all|1M"], changeMode: "price-and-percent", valuesTracking: "1",
    scalePosition: "right", scaleMode: "Normal", noTimeScale: false, fontSize: "12", chartType: "area", lineWidth: 2, lineType: 0,
    lineColor: LINE, topColor: UNDER, bottomColor: CLEAR, gridLineColor: GRID,
  }} />
));

/** Several shares in one chart, as gains since the start. The small chart cannot draw a second line. */
export const PriceRace = memo(({ tickers }: { tickers: string }) => {
  const [symbol, ...rest] = tickers.split(",");
  return (
    <Widget script="advanced-chart" height={320} config={{
      symbol, height: 320, theme: "dark", backgroundColor: "#0f1114", gridColor: "rgba(255,255,255,0.04)", interval: "D", range: "12M", style: "2",
      hide_top_toolbar: true, hide_side_toolbar: true, hide_volume: true, allow_symbol_change: false, save_image: false,
      compareSymbols: rest.map((s) => ({ symbol: s, position: "SameScale" })),
    }} />
  );
});

/** Income, balance sheet and cash flow: what a long-term investor reads first. */
export const Books = memo(({ ticker }: { ticker: string }) => (
  <Widget script="financials" height={420} config={{ symbol: ticker, height: 420, displayMode: "adaptive", largeChartUrl: "" }} />
));

export const Markets = memo(() => (
  <Widget script="market-overview" height="100%" config={{
    height: "100%", dateRange: "12M", showChart: true, showSymbolLogo: false, showFloatingTooltip: true,
    plotLineColorGrowing: LINE, plotLineColorFalling: LINE, belowLineFillColorGrowing: UNDER, belowLineFillColorFalling: UNDER,
    belowLineFillColorGrowingBottom: CLEAR, belowLineFillColorFallingBottom: CLEAR, gridLineColor: GRID, symbolActiveColor: UNDER,
    tabs: [
      { title: "Resources", symbols: [["TVC:UKOIL", "Brent oil"], ["TVC:USOIL", "US oil"], ["CAPITALCOM:NATURALGAS", "Natural gas"], ["TVC:GOLD", "Gold"], ["CAPITALCOM:COPPER", "Copper"], ["CAPITALCOM:WHEAT", "Wheat"]] },
      { title: "Shares", symbols: [["FOREXCOM:SPXUSD", "S&P 500"], ["FOREXCOM:NSXUSD", "Nasdaq 100"], ["OANDA:EU50EUR", "Euro Stoxx 50"], ["INDEX:NKY", "Nikkei 225"], ["AMEX:FXI", "China large caps"]] },
      { title: "Shipping", symbols: [["NYSE:ZIM", "ZIM"], ["NYSE:MATX", "Matson"], ["NYSE:FRO", "Frontline"], ["NYSE:STNG", "Scorpio Tankers"], ["AMEX:BDRY", "Dry bulk freight"]] },
    ].map((t) => ({ title: t.title, symbols: t.symbols.map(([s, d]) => ({ s, d })) })),
  }} />
));
