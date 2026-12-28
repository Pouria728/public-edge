import { useState } from "react";
import { Button, List, Switch } from "@mantine/core";
import { has } from "../core/off";
import { forget, usePrices } from "../core/prices";
import { Out, Section } from "./parts";

const ISSUES = "https://github.com/Pouria728/public-edge/issues";

/** What the site keeps, who else sees a visit, and whose data this is. Each sentence was checked against what the page really does. */
export default function Legal() {
  const { on, allow } = usePrices();
  const [sure, setSure] = useState(false);
  return (
    <div className="legal">
      <header className="subject">
        <h2>Privacy and legal</h2>
        <p className="sub">No account, no ads, no visitor counting, and no cookies of our own. Free, and staying free.</p>
      </header>
      <Section title="Facts, not advice">
        <p>Everything here is a starting point for your own research. Nothing is a suggestion to buy or sell, and we do not know your situation. Data can be late, incomplete or wrong, so open the original source before you rely on a number. You decide, and you carry the risk.</p>
      </Section>
      <Section title="What stays in your browser">
        <List size="sm" spacing={4}>
          <List.Item>the topics you chose</List.Item>
          <List.Item>your list, and the value of each thing when you last looked</List.Item>
          <List.Item>which unusual things you have already seen, to mark the new ones</List.Item>
          <List.Item>whether you switched prices off</List.Item>
        </List>
        <p className="hint">None of this is sent to us or anybody else.</p>
        {sure
          ? <p className="legal-act"><Button size="compact-md" color="red" variant="light" onClick={forget}>Yes, erase my list and topics</Button><Button size="compact-md" variant="default" onClick={() => setSure(false)}>Keep them</Button></p>
          : <p className="legal-act"><Button size="compact-md" variant="default" onClick={() => setSure(true)}>Erase all of it</Button></p>}
      </Section>
      <Section title="Who else sees your visit">
        <p>We have no server. Your browser fetches the page and the data itself, so these services receive your internet address (IP), as with any website you open:</p>
        <List size="sm" spacing={4}>
          <List.Item><b>GitHub</b> hosts this site, answers the page "Is everything working?" and <Out href="https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages">logs addresses for security</Out>.</List.Item>
          <List.Item><b>Data sources:</b> the CFTC, {has("ships") && "IMF PortWatch (on Esri's ArcGIS), "}USGS, NASA and GDELT.</List.Item>
          <List.Item><b>Map:</b> <Out href="https://openfreemap.org/privacy/">OpenFreeMap</Out> and NASA.</List.Item>
          <List.Item><b>TradingView</b> draws the prices in "Money and markets" and on company pages. It may also collect how its boxes are used, and may use Google Analytics: <Out href="https://www.tradingview.com/privacy-policy/">its privacy policy</Out>.</List.Item>
        </List>
        <Switch mt="sm" checked={on} onChange={(e) => allow(e.currentTarget.checked)} label="Show prices from TradingView" description="Off: nothing is loaded from them, and prices are missing." />
      </Section>
      <Section title="People named here">
        <p>Names of directors, executives and fund managers come from reports the law makes public, or from public sources about their funds. If something about you is wrong, tell us and we will check it against the report.</p>
      </Section>
      <Section title="Whose data this is">
        <List size="sm" spacing={4}>
          <List.Item><b>Insiders and portfolios:</b> <Out href="https://www.sec.gov/edgar">US Securities and Exchange Commission</Out></List.Item>
          <List.Item><b>Funds' bets:</b> <Out href="https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm">US Commodity Futures Trading Commission</Out></List.Item>
          {has("ships") && <List.Item><b>Ships and ports:</b> International Monetary Fund, <Out href="https://portwatch.imf.org">PortWatch</Out>. Averages and percentages are our own sums.</List.Item>}
          <List.Item><b>World prices of goods:</b> International Monetary Fund, <Out href="https://www.imf.org/en/Research/commodity-prices">Primary Commodity Prices</Out>, read through FRED</List.Item>
          {has("ships") && <List.Item><b>Why a passage is disturbed:</b> told in our own words from the news reports linked beside each sentence</List.Item>}
          {has("trade") && <List.Item><b>Trade:</b> <Out href="https://comtradeplus.un.org">UN Comtrade</Out></List.Item>}
          <List.Item><b>Countries:</b> <Out href="https://data.worldbank.org">World Bank</Out>, <Out href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Out>, rounded by us</List.Item>
          <List.Item><b>Interest and economy:</b> <Out href="https://home.treasury.gov">US Treasury</Out>, and US government statistics read through <Out href="https://fred.stlouisfed.org">FRED</Out>, Federal Reserve Bank of St. Louis</List.Item>
          <List.Item><b>Spain:</b> our own work with data taken from the website of <Out href="https://www.ine.es">INE</Out>, <Out href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Out>. INE does not take part in this site or endorse it.</List.Item>
          <List.Item><b>Earthquakes:</b> <Out href="https://earthquake.usgs.gov">US Geological Survey</Out></List.Item>
          <List.Item><b>Storms, fires, satellite pictures:</b> NASA <Out href="https://eonet.gsfc.nasa.gov">EONET</Out> and <Out href="https://earthdata.nasa.gov/gibs">GIBS</Out>. We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS). Event places are approximate and not official.</List.Item>
          <List.Item><b>World events:</b> <Out href="https://www.gdeltproject.org/">The GDELT Project</Out></List.Item>
          <List.Item><b>Map:</b> <Out href="https://openfreemap.org">OpenFreeMap</Out>, © OpenMapTiles, data from <Out href="https://www.openstreetmap.org/copyright">OpenStreetMap</Out>. Places: <Out href="https://www.geonames.org">GeoNames</Out>, CC BY 4.0</List.Item>
          {has("ships") && <List.Item><b>Sea lanes:</b> <Out href="https://github.com/eurostat/searoute">Eurostat SeaRoute</Out></List.Item>}
        </List>
        <p className="hint">None of them has checked or approved this site. Our own code is free to use under the <Out href="https://github.com/Pouria728/public-edge/blob/main/LICENSE">MIT license</Out>; the data keeps the terms of its owner.</p>
      </Section>
      <Section title="Contact">
        <p>Made by <Out href="https://github.com/Pouria728">Pouria728 on GitHub</Out>. For a mistake or a question, <Out href={ISSUES}>open an issue there</Out>. Issues are public, so leave out anything private.</p>
        <p className="hint">Last changed 28 December 2026.</p>
      </Section>
    </div>
  );
}
