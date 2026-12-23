import { useEffect, useMemo, useState } from "react";
import { ActionIcon, Alert as Notice, Anchor, Button, Center, Container, Group, Loader, SegmentedControl, Stack, Text, TextInput, Title, useComputedColorScheme, useMantineColorScheme } from "@mantine/core";
import { IconMoon, IconSearch, IconSun } from "@tabler/icons-react";
import type { Feed } from "./types";
import { day } from "./format";
import AlertCard from "./components/AlertCard";
import HowWeKnow from "./components/HowWeKnow";
import MarketStrip from "./components/MarketStrip";

const PAGE = 15;

export default function App() {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const { setColorScheme } = useMantineColorScheme();
  const scheme = useComputedColorScheme("light");

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/feed.json`, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setFeed)
      .catch(() => setFailed(true));
  }, []);

  const alerts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (feed?.alerts ?? []).filter(
      (a) =>
        (view === "all" || a.rare) &&
        (!q || a.company.toLowerCase().includes(q) || a.ticker.toLowerCase().startsWith(q)),
    );
  }, [feed, view, query]);

  return (
    <Container size="sm" py="xl">
      <Stack gap="lg">
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <div>
            <Title order={1} fz={{ base: 26, sm: 32 }}>
              Public Edge
            </Title>
            <Text c="dimmed">When company bosses do something unusual with their own money, you see it here.</Text>
          </div>
          <ActionIcon
            variant="default"
            size="lg"
            aria-label="Switch between light and dark"
            onClick={() => setColorScheme(scheme === "dark" ? "light" : "dark")}
          >
            {scheme === "dark" ? <IconSun size={18} /> : <IconMoon size={18} />}
          </ActionIcon>
        </Group>

        {failed && (
          <Notice color="red" title="The feed could not be loaded">
            Please reload the page in a minute.
          </Notice>
        )}
        {!feed && !failed && (
          <Center py="xl">
            <Loader />
          </Center>
        )}

        {feed && (
          <>
            <MarketStrip market={feed.market} />
            <Group justify="space-between">
              <SegmentedControl
                value={view}
                onChange={(v) => {
                  setView(v);
                  setShown(PAGE);
                }}
                data={[
                  { label: "All alerts", value: "all" },
                  { label: "Very unusual only", value: "rare" },
                ]}
              />
              <TextInput
                placeholder="Find a company"
                aria-label="Find a company"
                leftSection={<IconSearch size={16} />}
                value={query}
                onChange={(e) => {
                  setQuery(e.currentTarget.value);
                  setShown(PAGE);
                }}
              />
            </Group>

            {alerts.slice(0, shown).map((a) => (
              <AlertCard key={a.id} alert={a} feed={feed} />
            ))}
            {alerts.length === 0 && (
              <Text c="dimmed" ta="center" py="xl">
                Nothing unusual here in the last six months.
              </Text>
            )}
            {alerts.length > shown && (
              <Button variant="default" onClick={() => setShown(shown + PAGE)}>
                Show older alerts
              </Button>
            )}

            <HowWeKnow feed={feed} />
            <Text size="xs" c="dimmed" ta="center">
              Reports filed up to {day(feed.data_through)} · Source: SEC EDGAR · Not investment advice · Built by{" "}
              <Anchor size="xs" href="https://github.com/Pouria728/public-edge">
                Pouria Tarchani
              </Anchor>
            </Text>
          </>
        )}
      </Stack>
    </Container>
  );
}
