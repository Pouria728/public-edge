import { Component, lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { Button, Modal, Popover, Tabs } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { Spotlight, spotlight, type SpotlightActionData } from "@mantine/spotlight";
import { IconSearch } from "@tabler/icons-react";
import { Group, Panel, Separator, usePanelRef } from "react-resizable-panels";
import { count, shortName } from "./core/format";
import { useStore } from "./core/store";
import { PictureContext, usePicture, useWorldPicture } from "./core/useWorld";
import { Glyph } from "./map/shapes";
import Dock from "./panels/Dock";
import FeedPanel from "./panels/FeedPanel";
import HowWeKnow from "./panels/HowWeKnow";
import Inspector from "./panels/Inspector";
import LayerRail, { SourceList } from "./panels/LayerRail";
import { useCompanies } from "./panels/Company";
import Timeline from "./panels/Timeline";
import { Ticker } from "./panels/TradingView";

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
  return (
    <Popover width={380} position="bottom-end" shadow="lg">
      <Popover.Target>
        <button className="source-button">
          <i className={`dot ${bad ? "bad" : wait ? "wait" : "ok"}`} />
          {bad ? `${bad} of ${all.length} sources down` : wait ? `Reading ${wait} of ${all.length} sources` : `${all.length} sources working`}
        </button>
      </Popover.Target>
      <Popover.Dropdown p={0}><SourceList /></Popover.Dropdown>
    </Popover>
  );
}

function Search() {
  const { q, all } = usePicture();
  const { select } = useStore();
  const [query, setQuery] = useState("");
  const actions = useMemo(() => {
    const out: (SpotlightActionData & { id: string })[] = [];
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
      out.push({ id: `port:${p.id}`, label: `Port of ${p.name}`, description: `${p.country}, ${count(p.ships / 365)} ships a day`, leftSection: <Glyph layer="ports" />, onClick: () => select(`port:${p.id}`) });
    return out;
  }, [all, q.world.data, q.ports.data, q.insider.data, select]);
  const text = query.trim().toLowerCase();
  const companies = useCompanies(text.length > 0).data?.companies;
  const found = useMemo(() => {
    if (!companies || !text) return [];
    const hits = Object.entries(companies).filter(([t, c]) => t.toLowerCase() === text || (text.length > 1 && c[0].toLowerCase().includes(text)));
    const rank = ([t, c]: (typeof hits)[number]) => (t.toLowerCase() === text ? 0 : c[0].toLowerCase().startsWith(text) ? 1 : 2);
    return hits.sort((x, y) => rank(x) - rank(y) || x[1][0].length - y[1][0].length).slice(0, 5)
      .map(([t, c]) => ({ id: `stock:${t}`, label: `${c[0]} (${t})`, description: "Company: insiders, large investors, price and books", leftSection: <Glyph layer="insider" />, onClick: () => select(`stock:${t}`) }));
  }, [companies, text, select]);
  return (
    <Spotlight actions={[...found, ...actions]} query={query} onQueryChange={setQuery} limit={9} shortcut="mod + K" tagsToIgnore={[]} nothingFound="Nothing by that name"
      searchProps={{ leftSection: <IconSearch size={16} />, placeholder: "Country, company, person, strait or port" }} />
  );
}

function Shell() {
  const { selected, wide, select } = useStore();
  const { q } = usePicture();
  const [about, setAbout] = useState(false);
  const phone = useMediaQuery("(max-width: 900px)");
  const right = usePanelRef();
  useEffect(() => {
    right.current?.resize(wide && selected ? "56%" : 372);
  }, [wide, selected, right]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector("[role=dialog]") && select(null);
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [select]);

  const side = selected ? <Inspector id={selected} /> : <FeedPanel />;
  const globe = (
    <div className="stage">
      <GlobeGuard><Suspense fallback={<div className="map" />}><GlobeMap /></Suspense></GlobeGuard>
      <Timeline />
    </div>
  );
  return (
    <div className="shell">
      <header className="top">
        <h1>Public Edge</h1>
        <button className="search" onClick={spotlight.open}><IconSearch size={14} /><span>Find a country, company or strait</span><kbd>Ctrl K</kbd></button>
        <div className="top-right"><Sources /><Clock /><Button size="compact-sm" variant="default" onClick={() => setAbout(true)}>How it works</Button></div>
      </header>
      <div className="ticker"><Ticker /></div>
      {phone ? (
        <main className="phone">
          {globe}
          {selected ? side : (
            <Tabs defaultValue="feed" keepMounted={false}>
              <Tabs.List grow><Tabs.Tab value="feed">Events</Tabs.Tab><Tabs.Tab value="numbers">Numbers</Tabs.Tab><Tabs.Tab value="layers">Layers</Tabs.Tab></Tabs.List>
              <Tabs.Panel value="feed">{side}</Tabs.Panel><Tabs.Panel value="numbers"><Dock /></Tabs.Panel><Tabs.Panel value="layers"><LayerRail /></Tabs.Panel>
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
          <Panel defaultSize={216} minSize={36} maxSize="60%" groupResizeBehavior="preserve-pixel-size"><Dock /></Panel>
        </Group>
      )}
      <Search />
      <Modal opened={about} onClose={() => setAbout(false)} title="How it works" size="lg">
        <p className="lead">Public Edge reads open data that professionals follow and most people never see. It compares each thing with its own past, turns orange only when something is out of the ordinary, and then follows it through the other sources: ships, goods, money and companies.</p>
        {q.insider.data && <HowWeKnow feed={q.insider.data} />}
      </Modal>
    </div>
  );
}

export default function App() {
  const picture = useWorldPicture();
  return <PictureContext.Provider value={picture}><Shell /></PictureContext.Provider>;
}
