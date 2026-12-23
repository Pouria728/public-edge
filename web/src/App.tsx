import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { ActionIcon, Alert as Notice, Button, Center, Group, Loader, Modal, Text, Title } from "@mantine/core";
import { Spotlight, spotlight } from "@mantine/spotlight";
import { IconSearch } from "@tabler/icons-react";
import type { Feed } from "./types";
import { addDays, money, shortDay } from "./format";
import AlertDetail from "./components/AlertDetail";
import HowWeKnow from "./components/HowWeKnow";
import Panel from "./components/Panel";
import Timeline from "./components/Timeline";

const GlobeView = lazy(() => import("./components/GlobeView"));

export const WINDOW = 30; // days of alerts lit at the same time
const SPAN = 180;

const hasWebGL = (() => {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
})();

export default function App() {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(SPAN);
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [about, setAbout] = useState(false);

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/feed.json`, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setFeed)
      .catch(() => setFailed(true));
  }, []);

  const start = feed ? addDays(feed.data_through, -SPAN) : "";
  const until = feed ? addDays(start, at) : "";
  const shown = useMemo(() => {
    const from = until && addDays(until, -WINDOW);
    return (feed?.alerts ?? []).filter((a) => a.date > from && a.date <= until);
  }, [feed, until]);

  const select = useCallback(
    (id: string) => {
      const a = feed?.alerts.find((x) => x.id === id);
      if (!a) return;
      setPlaying(false);
      // Found by search outside the lit month: move the timeline to it.
      const i = Math.round((Date.parse(a.date) - Date.parse(start)) / 864e5);
      setAt((now) => (i <= now && i > now - WINDOW ? now : Math.max(WINDOW, i)));
      setSelected(id);
    },
    [feed, start],
  );
  const move = useCallback((v: number) => {
    setSelected(null);
    setAt(v);
  }, []);

  if (failed)
    return (
      <Center h="100dvh" p="md">
        <Notice color="flare.5" title="The alerts could not be loaded">
          Reload the page in a minute.
        </Notice>
      </Center>
    );
  if (!feed)
    return (
      <Center h="100dvh">
        <Loader />
      </Center>
    );

  const alert = feed.alerts.find((a) => a.id === selected);
  const m = feed.market;
  const mood =
    m.status === "normal" || m.status === "n/a" ? "Whole market: normal" : `Whole market: ${m.status} ${m.direction}`;

  return (
    <div className="stage">
      <header className="top">
        <div>
          <Title order={1} fz={22} lh={1.1}>
            Public Edge
          </Title>
          <Text size="sm" c="dark.1" visibleFrom="xs">
            Company bosses making unusual bets with their own money
          </Text>
        </div>
        <Group gap={10} wrap="nowrap">
          <Text size="sm" c={m.status === "normal" ? "dark.1" : "flare.3"} visibleFrom="md" mr={8}>
            {mood}
          </Text>
          <Button variant="default" leftSection={<IconSearch size={16} />} onClick={spotlight.open} visibleFrom="xs">
            Find a company
          </Button>
          <ActionIcon variant="default" size={36} aria-label="Find a company" onClick={spotlight.open} hiddenFrom="xs">
            <IconSearch size={16} />
          </ActionIcon>
          <Button variant="default" onClick={() => setAbout(true)}>
            How it works
          </Button>
        </Group>
      </header>

      {hasWebGL && (
        <Suspense fallback={<div className="globe" />}>
          <GlobeView all={feed.alerts} shown={shown} selected={selected} onSelect={select} />
        </Suspense>
      )}

      <section className="panel" aria-label="Unusual purchases">
        {alert ? (
          <AlertDetail key={alert.id} alert={alert} feed={feed} onBack={() => setSelected(null)} />
        ) : (
          <Panel shown={shown} until={until} onSelect={select} />
        )}
      </section>

      <Timeline
        alerts={feed.alerts}
        start={start}
        days={SPAN}
        at={at}
        playing={playing}
        onMove={move}
        onPlay={setPlaying}
      />

      <Spotlight
        limit={8}
        nothingFound="No unusual purchase at this company in the last six months"
        searchProps={{ leftSection: <IconSearch size={18} />, placeholder: "Company, ticker, person or city" }}
        actions={feed.alerts.map((a) => ({
          id: a.id,
          label: a.company,
          description: `${money(a.total)} on ${shortDay(a.date)}${a.place ? `, ${a.place.city}` : ""}`,
          keywords: [a.ticker, ...a.purchases.map((p) => p.name)],
          onClick: () => select(a.id),
        }))}
      />
      <Modal opened={about} onClose={() => setAbout(false)} title="How it works" size="lg">
        <HowWeKnow feed={feed} />
      </Modal>
    </div>
  );
}
