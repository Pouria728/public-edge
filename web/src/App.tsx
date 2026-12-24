import { Component, lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActionIcon, Anchor, Button, Modal, Popover, Tabs, Text } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { Spotlight, spotlight, type SpotlightActionData } from "@mantine/spotlight";
import { IconBrandGithub, IconSearch } from "@tabler/icons-react";
import { Group, Panel, Separator, usePanelRef } from "react-resizable-panels";
import { addDays, count, iso, portName, shortName } from "./core/format";
import { whenQuiet } from "./core/quiet";
import { useStore } from "./core/store";
import { PictureContext, usePicture, useWorldPicture } from "./core/useWorld";
import LightGlobe from "./map/LightGlobe";
import { Glyph } from "./map/shapes";
import FeedPanel from "./panels/FeedPanel";
import LayerRail, { lateOnes, SourceList, useNewest } from "./panels/LayerRail";
import { useCompanies } from "./panels/Company";
import Timeline from "./panels/Timeline";
import { filterId } from "./core/buys";
import { portFor } from "./core/route";
import { Ticker } from "./panels/TradingView";

const CODE = "https://github.com/Pouria728/public-edge";

// The charts come with these, so none of them may hold up the first screen.
const loadInspector = () => import("./panels/Inspector");
const Inspector = lazy(loadInspector);
const Dock = lazy(() => import("./panels/Dock"));
const HowWeKnow = lazy(() => import("./panels/HowWeKnow"));
const GlobeMap = lazy(() => import("./map/GlobeMap"));

/** Without WebGL the lists still work, so a failed globe must not take the page down. */
class GlobeGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render = () => (this.state.failed ? <p className="empty">The globe needs WebGL, which this browser does not offer. Everything is still in the lists.</p> : this.props.children);
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(t);
  }, []);
  return <time className="num">{now.toISOString().slice(11, 16)} UTC</time>;
}

function Sources() {
  const all = Object.values(usePicture().q);
  const bad = all.filter((x) => x.isError).length;
  const wait = all.filter((x) => x.isPending).length;
  const late = lateOnes(useNewest()).length;
  return (
    <Popover width={380} position="bottom-end" shadow="lg" trapFocus returnFocus>
      <Popover.Target>
        <button className="source-button">
          <i className={`dot ${bad ? "bad" : wait ? "wait" : late ? "bad" : "ok"}`} />
          {bad ? `${bad} of ${all.length} sources down${late ? `, ${late} late` : ""}` : wait ? `Reading ${wait} of ${all.length} sources` : late ? `${late} of ${all.length} sources late` : `${all.length} sources working`}
        </button>
      </Popover.Target>
      <Popover.Dropdown p={0}><SourceList /></Popover.Dropdown>
    </Popover>
  );
}

/** "xom" or "exxon": the exact ticker, else the shortest company name that starts so. */
function tickerFor(word: string, companies: Record<string, [name: string, ...rest: unknown[]]>): string | undefined {
  if (companies[word.toUpperCase()]) return word.toUpperCase();
  return word.length < 3 ? undefined : Object.entries(companies).filter(([, c]) => c[0].toLowerCase().startsWith(word)).sort((a, b) => a[1][0].length - b[1][0].length)[0]?.[0];
}
/** After pasting, the list can arrive later than the text, and then nothing is marked for Enter. */
const takeFirst = (e: React.KeyboardEvent) => {
  if (e.key === "Enter" && !document.querySelector("[data-action][data-selected]")) document.querySelector<HTMLElement>("[data-action]")?.click();
};

function Search() {
  const { q, all } = usePicture();
  const { select } = useStore();
  const [query, setQuery] = useState("");
  const [used, setUsed] = useState(false); // the list is only made once somebody searches
  const actions = useMemo(() => {
    const out: (SpotlightActionData & { id: string })[] = [];
    if (!used) return out;
    for (const s of all)
      if (s.layer === "insider" || s.layer === "shipping" || s.layer === "money" || s.level)
        out.push({
          id: s.id, label: s.layer === "insider" ? `${s.data.company} (${s.data.ticker})` : s.layer === "shipping" ? s.data.passage.name : s.layer === "money" ? `Funds' bet on ${s.data.market.name}` : s.title, description: s.layer === "insider" ? s.title : s.detail,
          keywords: s.layer === "insider" ? s.data.purchases.map((p) => p.name) : undefined, leftSection: <Glyph layer={s.layer} level={s.level} />, onClick: () => select(s.id),
        });
    for (const f of q.insider.data?.investors ?? [])
      out.push({ id: `fund:${f.id}`, label: f.name, description: `Investor, ${f.person}`, leftSection: <Glyph layer="money" />, onClick: () => select(`fund:${f.id}`) });
    for (const [k, c] of Object.entries(q.world.data?.countries ?? {}))
      out.push({ id: `country:${k}`, label: shortName(c.name), description: "Country", keywords: [k, c.iso2], leftSection: <Glyph layer="trade" />, onClick: () => select(`country:${k}`) });
    for (const p of q.ports.data ?? [])
      out.push({ id: `port:${p.id}`, label: portName(p.name), description: `${p.country}, ${count(p.ships / 365)} ships a day`, leftSection: <Glyph layer="ports" />, onClick: () => select(`port:${p.id}`) });
    out.push({ id: "change", label: "What changed between two dates", description: "Ships, funds' bets and interest, then and now", keywords: ["compare", "difference", "history"], leftSection: <Glyph layer="shipping" />, onClick: () => select(`change:${addDays(iso(Date.now()), -30)}`) });
    out.push({ id: "route", label: "Is my sea route disturbed?", description: "Every strait and canal between two ports", keywords: ["shipping", "voyage", "freight", "supply"], leftSection: <Glyph layer="shipping" />, onClick: () => select("route:,") });
    out.push({ id: "versus", label: "Compare companies", description: "Two or three side by side", keywords: ["versus", "vs"], leftSection: <Glyph layer="insider" />, onClick: () => select("versus:") });
    out.push({ id: "quarter", label: "What big investors bought and sold", description: "Eleven portfolios in one table", keywords: ["13F", "consensus", "quarter", "hedge funds"], leftSection: <Glyph layer="money" />, onClick: () => select("quarter") });
    out.push({ id: "purchases", label: "All insider purchases", description: "Table: sort, filter, download", keywords: ["table", "screener", "bosses"], leftSection: <Glyph layer="insider" />, onClick: () => select(filterId({})) });
    return out;
  }, [used, all, q.world.data, q.ports.data, q.insider.data, select]);
  // At the moment the page appears, not a little later, so an early Ctrl K is not lost.
  useLayoutEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      spotlight.toggle();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  const text = query.trim().toLowerCase();
  const companies = useCompanies(text.length > 0).data?.companies;
  const found = useMemo(() => {
    if (!companies || !text) return [];
    const hits = Object.entries(companies).filter(([t, c]) => t.toLowerCase() === text || (text.length > 1 && c[0].toLowerCase().includes(text)));
    const rank = ([t, c]: (typeof hits)[number]) => (t.toLowerCase() === text ? 0 : c[0].toLowerCase().startsWith(text) ? 1 : 2);
    return hits.sort((x, y) => rank(x) - rank(y) || x[1][0].length - y[1][0].length).slice(0, 5)
      .map(([t, c]) => ({ id: `stock:${t}`, label: `${c[0]} (${t})`, description: "Company: insiders, large investors, price and books", leftSection: <Glyph layer="insider" />, onClick: () => select(`stock:${t}`) }));
  }, [companies, text, select]);
  // "Germany" is the country before it is New Germany Fund, but an exact ticker always wins.
  const list = useMemo(() => {
    const exact = found.filter((f) => f.id.toLowerCase() === `stock:${text}`);
    const first = text.length > 2 ? actions.filter((a) => (/^(country|fund|passage):/.test(a.id) && a.label!.toLowerCase().startsWith(text)) || a.label!.toLowerCase() === `funds' bet on ${text}`) : [];
    const whole = text.length > 2 ? found.filter((f) => f.label.toLowerCase().startsWith(`${text} (`)) : [];
    // "OXY, XOM" or "oxy vs xom" asks for the two side by side.
    const words = text.split(/\s+/), plain = !!companies && words.length > 1 && words.every((w) => companies[w.toUpperCase()]);
    const asked = plain ? words : /,|\bvs\b/.test(text) ? text.split(/\s*(?:,|\bvs\b\.?)\s*/).filter(Boolean) : [];
    const pair = [...new Set(asked.map((w) => tickerFor(w, companies ?? {}) ?? ""))].filter(Boolean).slice(0, 3);
    const lost = asked.filter((w) => !tickerFor(w, companies ?? {}));
    const versus = companies && asked.length > 1 && pair.length
      ? [{ id: "versus", label: `Compare ${pair.join(" and ")}`, description: lost.length ? `No US company found for: ${lost.join(", ")}` : "Insiders, large investors, prices and books side by side", keywords: [query], leftSection: <Glyph layer="insider" />, onClick: () => select(`versus:${pair.join(",")}`) }] : [];
    // "Shanghai to Valencia" or "china to spain" asks for the way between them.
    const [, a, b] = /^(.+?)\s+to\s+(.+)$/.exec(text) ?? [], from = a && portFor(a, q.ports.data ?? []), to = b && portFor(b, q.ports.data ?? []);
    const route = from && to && from !== to ? [{ id: "way", label: `Sea route: ${from.name} to ${to.name}`, description: "The straits and canals on the way", keywords: [query], leftSection: <Glyph layer="shipping" />, onClick: () => select(`route:${from.id},${to.id}`) }] : [];
    return [...new Set([...route, ...versus, ...exact, ...first, ...whole, ...found, ...actions])];
  }, [found, actions, text, companies, query, select, q.ports.data]);
  return (
    <Spotlight onSpotlightOpen={() => setUsed(true)} actions={list} query={query} onQueryChange={setQuery} limit={9} shortcut={null} nothingFound="Nothing by that name"
      searchProps={{ onKeyDown: takeFirst, leftSection: <IconSearch size={16} />, placeholder: "Country, company, person, strait or port" }} />
  );
}

function Shell() {
  const { selected, wide, about, globe: full, select, set } = useStore();
  const { q } = usePicture();
  const setAbout = (on: boolean) => set({ about: on });
  const [tab, setTab] = useState<string | null>("feed");
  const [ready, setReady] = useState(false);
  const before = useRef<{ id: string | null; y: number; first: boolean }>({ id: null, y: 0, first: true });
  const phone = useMediaQuery("(max-width: 900px)", undefined, { getInitialValueInEffect: false });
  const right = usePanelRef();
  // A phone gets the full globe when it is touched or something is opened, a computer once the page is quiet.
  useEffect(() => {
    if (full) return;
    if (selected) return useStore.setState({ globe: true });
    return phone ? undefined : whenQuiet(() => useStore.setState({ globe: true }));
  }, [full, selected, phone]);
  // The panel for one item brings the charts. A computer fetches it when quiet, a phone at the first touch.
  useEffect(() => {
    if (!phone) return whenQuiet(() => void loadInspector());
    const get = () => void loadInspector();
    addEventListener("pointerdown", get, { once: true, passive: true });
    return () => removeEventListener("pointerdown", get);
  }, [phone]);
  useEffect(() => {
    right.current?.resize(wide && selected ? "56%" : 372);
  }, [wide, selected, right]);
  useLayoutEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && !(e.target as HTMLElement).closest?.(".pick") && !document.querySelector("[role=dialog]") && select(null);
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [select]);

  // Opening replaces the list, so bring the page and the keyboard along, and back again afterwards.
  useEffect(() => {
    const { id, y, first } = before.current;
    before.current.first = false;
    if (id === selected) return;
    before.current = { id: selected, y: id ? y : scrollY, first: false };
    let frame = 0, tries = 0;
    const go = () => {
      // The first item opened may still be loading its panel.
      if (selected && !document.querySelector(".inspector") && tries++ < 300) return void (frame = requestAnimationFrame(go));
      if (phone) selected ? document.querySelector(".inspector")?.scrollIntoView() : scrollTo(0, y);
      if (first && !id) return; // arrived by a link: show the item, but leave the keyboard at the top
      if (document.activeElement && document.activeElement !== document.body) return;
      const target = selected ? document.querySelector<HTMLElement>(".inspector") : id && document.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
      if (target) target.focus({ preventScroll: true });
    };
    frame = requestAnimationFrame(go);
    return () => cancelAnimationFrame(frame);
  }, [selected, phone]);

  const side = selected ? <Suspense fallback={<p className="empty">Opening</p>}><Inspector id={selected} /></Suspense> : <FeedPanel />;
  const globe = (
    <div className="stage">
      <div className="globe">
        {/* The light one stays until the full one has drawn, so the globe never goes blank in between. */}
        {!ready && <LightGlobe waiting={full} />}
        {full && <GlobeGuard><Suspense fallback={null}><GlobeMap onReady={() => setReady(true)} /></Suspense></GlobeGuard>}
      </div>
      <Timeline />
    </div>
  );
  return (
    <div className="shell">
      <button className="skip" onClick={() => document.querySelector<HTMLElement>(".panel-body button")?.focus()}>Skip to the events</button>
      <header className="top">
        <h1>Public Edge</h1>
        <button className="search" onClick={spotlight.open}><IconSearch size={14} /><span>Find a country, company or strait</span><kbd>Ctrl K</kbd></button>
        <div className="top-right"><Sources /><Clock /><Button size="compact-sm" variant="default" aria-label="How it works" onClick={() => setAbout(true)}><span className="long">How it works</span><span className="short">?</span></Button><ActionIcon component="a" href={CODE} target="_blank" rel="noreferrer" variant="subtle" color="gray" aria-label="Code on GitHub" className="code"><IconBrandGithub size={17} /></ActionIcon></div>
      </header>
      <div className="ticker"><Ticker /></div>
      {phone ? (
        <main className="phone">
          {globe}
          {selected ? side : (
            <Tabs value={tab} onChange={setTab} keepMounted={false}>
              <Tabs.List grow><Tabs.Tab value="feed">Events</Tabs.Tab><Tabs.Tab value="numbers">Numbers</Tabs.Tab><Tabs.Tab value="layers">Layers</Tabs.Tab></Tabs.List>
              <Tabs.Panel value="feed">{side}</Tabs.Panel><Tabs.Panel value="numbers"><Suspense fallback={<p className="empty">Loading the numbers</p>}><Dock /></Suspense></Tabs.Panel><Tabs.Panel value="layers"><LayerRail /></Tabs.Panel>
            </Tabs>
          )}
        </main>
      ) : (
        <Group orientation="vertical" className="work">
          <Panel minSize={260}>
            <Group orientation="horizontal">
              <Panel defaultSize={236} minSize={200} maxSize={320} groupResizeBehavior="preserve-pixel-size"><LayerRail /></Panel>
              <Separator className="split v" />
              <Panel minSize={320}>{globe}</Panel>
              <Separator className="split v" />
              <Panel panelRef={right} defaultSize={372} minSize={320} maxSize="65%" groupResizeBehavior="preserve-pixel-size">{side}</Panel>
            </Group>
          </Panel>
          <Separator className="split h" />
          <Panel defaultSize={216} minSize={36} maxSize="60%" groupResizeBehavior="preserve-pixel-size"><Suspense fallback={<div className="dock" />}><Dock /></Suspense></Panel>
        </Group>
      )}
      <Search />
      <Modal opened={about} onClose={() => setAbout(false)} title="How it works" size="lg">
        <p className="lead">Public Edge reads open data that professionals follow and most people never see. It compares each thing with its own past, turns orange only when something is out of the ordinary, and then follows it through the other sources: ships, goods, money and companies.</p>
        {q.insider.data ? <Suspense fallback={<p className="empty">Loading the test results</p>}><HowWeKnow feed={q.insider.data} /></Suspense> : <p className="empty">The rules and test results are in our nightly file, which has not loaded.</p>}
        <Text size="sm" fw={600} mt="md">How it is built</Text>
        <Text size="sm">Every night a job on GitHub reads new filings from the SEC, applies the rules that were tested on 20 years of history, and publishes small data files. There is no server: ships, bets, earthquakes and news are read by your browser straight from the public source. The globe is MapLibre, the charts are Recharts and TradingView, and the rest is React, TypeScript and Python with automated tests. <Anchor size="sm" href={CODE} target="_blank" rel="noreferrer">Code, tests and full results</Anchor></Text>
      </Modal>
    </div>
  );
}

const shell = <Shell />; // the same element every time, so only what reads the picture is redrawn

export default function App() {
  const picture = useWorldPicture();
  return <PictureContext.Provider value={picture}>{shell}</PictureContext.Provider>;
}
