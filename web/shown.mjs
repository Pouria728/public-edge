/** Picks 50 numbers at random and writes down how the live page shows them.
 *  tests/numbers/check.py then works each of them out again from its original source.
 *  node shown.mjs <seed> <file> [address] */
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";

const [seed, file, site = "https://pouria728.github.io/public-edge/"] = process.argv.slice(2);
if (!seed || !file) throw new Error("usage: node shown.mjs <seed> <file> [address]");
let state = [...seed].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
const random = () => { state = (state + 0x6d2b79f5) >>> 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const some = (list, n) => { const a = [...list], out = []; while (out.length < n && a.length) out.push(a.splice(Math.floor(random() * a.length), 1)[0]); return out; };
const load = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); };

const [feed, purchases, world] = await Promise.all(["feed", "purchases", "world"].map((n) => load(`${site}data/${n}.json`)));
const portwatch = async (q) => (await load(`https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/PortWatch_${q}_database/FeatureServer/0/query?where=1%3D1&outFields=portid,portname,vessel_count_total&orderByFields=vessel_count_total+DESC&resultRecordCount=300&f=json`)).features.map((f) => f.attributes);
const [passages, ports] = await Promise.all([portwatch("chokepoints"), portwatch("ports")]);
const quakes = (await load(`https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&minmagnitude=5&starttime=${new Date(Date.now() - 25 * 864e5).toISOString().slice(0, 10)}`)).features;

const rows = purchases.rows.map((r) => Object.fromEntries(purchases.columns.map((c, i) => [c, r[i]]))).filter((b) => b.filed > new Date(Date.now() - 360 * 864e5).toISOString().slice(0, 10) && !b.person.includes(","));
const BETS = { "067651": "US oil", "023651": "Natural gas", "088691": "Gold", "084691": "Silver", "085692": "Copper", "001602": "Wheat", "002602": "Corn", "005602": "Soybeans", "13874A": "S&P 500", "209742": "Nasdaq 100", "043602": "US 10-year bonds", "099741": "Euro", "097741": "Japanese yen", "1170E1": "Market fear (VIX)", "133741": "Bitcoin" };
const facts = { gdp: "Output", growth: "Growth", inflation: "Inflation", trade_share: "Trade / output", population: "People" };

const text = async (l) => (await l.innerText({ timeout: 15000 })).trim();
const tab = (name, where) => async (p) => { await p.getByRole("tab", { name, exact: true }).click(); await p.locator(".room .line, .room .rates").first().waitFor(); return where(p); };
const line = (name, n) => (p) => text(p.locator(".room .line", { has: p.locator(".name", { hasText: new RegExp(`^${name.replace(/[()&/]/g, "\\$&")}$`) }) }).locator(".num").nth(n));
const day = (d) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(d));

const mine = some(passages, 9);
const picked = [
  ...some(rows, 12).map((b, i) => ({
    kind: i < 6 ? "purchase value" : "purchase price", about: `${b.person}, ${b.ticker}, reported ${b.filed}`, key: { cik: b.cik, accession: b.accession },
    page: `purchases:${new URLSearchParams({ find: b.person, min: "10000", days: "365" })}`,
    read: async (p) => {
      const same = rows.filter((x) => x.person === b.person && x.filed === b.filed && x.ticker === b.ticker).sort((x, y) => y.value - x.value);
      const r = p.locator("tbody tr", { hasText: b.ticker }).filter({ hasText: new RegExp(`^\\s*${day(b.filed)}(\\D|$)`) }).nth(same.indexOf(b));
      return text(r.locator("td").nth(i < 6 ? 4 : 5));
    },
  })),
  ...some(feed.alerts, 3).map((a) => ({ kind: "alert total", about: a.headline, key: { cik: a.id.split("-")[0], reports: a.purchases.map((x) => x.url) }, page: `insider:${a.id}`, read: async (p) => (await text(p.locator(".subject h2"))).match(/\$[\d.,]+ ?(million|billion|k|M|B)?/)[0] })),
  ...some(feed.investors.flatMap((f) => f.held.map((h) => ({ f, name: h[0] }))), 5).map(({ f, name }) => ({
    kind: "holding", about: `${f.name}: ${name}`, key: { url: f.url, name }, page: `fund:${f.id}`,
    read: async (p) => { const all = p.getByRole("button", { name: /^All \d+/ }); if (await all.count()) await all.click(); const pairs = await p.locator(".section", { hasText: "Largest holdings" }).locator(".pair").evaluateAll((l) => l.map((x) => [x.firstChild.firstChild.textContent, x.querySelector(".num").firstChild.textContent])); return pairs.find(([n]) => n === name)[1]; },
  })),
  ...some(feed.investors, 2).map((f) => ({ kind: "portfolio total", about: f.name, key: { url: f.url }, page: `fund:${f.id}`, read: async (p) => (await text(p.locator(".subject"))).match(/\$[\d.]+[TBMk]/)[0] })),
  ...mine.map((c, i) => ({ kind: i < 5 ? "passage now" : "passage change", about: c.portname, key: { id: c.portid }, page: "ships", read: tab("Straits", line(c.portname, i < 5 ? 0 : 1)) })),
  ...some(ports, 3).map((c) => ({ kind: "port now", about: c.portname, key: { id: c.portid }, page: `port:${c.portid}`, read: async (p) => { const l = p.locator(".subject", { hasText: "in the last week" }); await l.waitFor(); return (await text(l)).match(/([\d.,]+) ships a day/)[1]; } })),
  ...some(Object.entries(BETS), 5).map(([code, name]) => ({ kind: "bet", about: name, key: { code }, page: "money", read: tab("Funds' bets", line(name, 1)) })),
  ...some(feed.economy, 4).map((g, i) => ({ kind: i < 2 ? "economy value" : "economy change", about: `${g.name}, ${g.month}`, key: { id: g.id, month: g.month }, page: "money", read: tab(g.group === "money" ? "Loans and savings" : "Supply and demand", line(g.name, i % 2 === 0 && i < 2 ? 0 : i < 2 ? 0 : 1)) })),
  ...some([["3 months", "3 Mo"], ["2 years", "2 Yr"], ["10 years", "10 Yr"], ["30 years", "30 Yr"]], 2).map(([name, column]) => ({ kind: "interest", about: name, key: { column, day: feed.yields.at(-1)[0] }, page: "money", read: tab("Interest", (p) => text(p.locator(".rates > div", { hasText: name }).locator("b"))) })),
  ...some(quakes, 2).map((q) => ({ kind: "earthquake", about: q.properties.place, key: { id: q.id }, page: `quake:${q.id}`, read: (p) => text(p.locator(".fact", { hasText: "Size" }).locator("dd")) })),
  ...some(Object.entries(world.countries).flatMap(([iso3, c]) => Object.entries(c.indicators).filter(([k]) => facts[k]).map(([k, v]) => ({ iso3, k, year: v[1], name: c.name }))), 2).map((x) => ({ kind: "country", about: `${x.name}, ${facts[x.k]}, ${x.year}`, key: { iso3: x.iso3, indicator: x.k, year: x.year }, page: `country:${x.iso3}`, read: (p) => text(p.locator(".fact").filter({ hasText: new RegExp(`^${facts[x.k]}, `) }).locator("dd").first()) })),
  ...some(Object.entries(world.trade).flatMap(([iso3, t]) => t.partners.slice(0, 10).map((x) => ({ iso3, year: t.year, to: x.iso3 }))), 1).map((x) => ({ kind: "trade", about: `Goods from ${world.countries[x.iso3].name} to ${world.countries[x.to].name}, ${x.year}`, key: { from: world.countries[x.iso3].num, iso3: x.iso3, to: x.to, year: x.year, code: world.countries[x.to].num }, page: `country:${x.iso3}`, read: async (p) => { const i = world.trade[x.iso3].partners.slice(0, 10).findIndex((y) => y.iso3 === x.to); return (await p.locator(".section", { hasText: "seen from both sides" }).innerText()).match(/\$[\d.]+[TBMk]|no data/g)[i * 2]; } })),
];

// Without the 3D globe: it holds no numbers, and a computer without a graphics card needs a minute to draw it.
const browser = await chromium.launch({ args: ["--disable-3d-apis"] });
const todo = [...picked.entries()], shown = [];
await Promise.all(Array.from({ length: 5 }, async () => {
  for (let next; (next = todo.shift()); ) {
    const [i, { read, ...x }] = next;
    const p = await browser.newPage({ viewport: { width: 1600, height: 1000 }, timezoneId: "UTC" });
    try {
      await p.goto(`${site}#/${x.page}`);
      await p.locator(x.page.includes(":") ? ".inspector .subject" : ".room").first().waitFor({ timeout: 30000 });
      shown[i] = { ...x, shown: await read(p) };
    } catch (e) { shown[i] = { ...x, shown: null, trouble: e.message.split("\n")[0] }; }
    await p.close();
  }
}));
await browser.close();
writeFileSync(file, JSON.stringify({ seed, site, read: new Date().toISOString(), numbers: shown }, null, 1));
console.log(`${shown.filter((x) => x.shown).length} of ${shown.length} numbers read from ${site}`);
