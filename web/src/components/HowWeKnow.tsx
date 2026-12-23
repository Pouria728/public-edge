import { Accordion, Anchor, List, Stack, Text } from "@mantine/core";
import { BarChart } from "@mantine/charts";
import type { Feed } from "../types";
import { evidence } from "../format";

const WINDOWS = [
  ["reaction", "News day"],
  ["1w", "1 week"],
  ["1m", "1 month"],
  ["3m", "3 months"],
  ["6m", "6 months"],
  ["12m", "1 year"],
] as const;

export default function HowWeKnow({ feed }: { feed: Feed }) {
  const e = feed.evidence;
  const data = WINDOWS.map(([w, label]) => ({
    window: label,
    share: Math.round((evidence(feed, "all", w)?.beat ?? 0) * 100),
  }));
  const n = evidence(feed, "all", "reaction")?.n ?? 0;
  return (
    <Accordion variant="contained">
      <Accordion.Item value="how">
        <Accordion.Control>How do we know what is unusual?</Accordion.Control>
        <Accordion.Panel>
          <Stack gap="md">
            <Text size="sm">
              Directors and executives of US companies must report their own trades to the SEC, usually within two
              days. We read every report. Of {e.purchases.toLocaleString("en-US")} purchases since 2006, only{" "}
              {e.alerts.toLocaleString("en-US")} events were unusual enough to show here, about{" "}
              {Math.round(e.alerts_per_week)} a week. An event is shown when:
            </Text>
            <List size="sm" spacing={4}>
              <List.Item>it is the biggest insider purchase in the company's history on file, or</List.Item>
              <List.Item>three or more insiders buy within two weeks, or</List.Item>
              <List.Item>it is the first insider purchase in at least three years, or</List.Item>
              <List.Item>a CEO or CFO spends more than $1 million.</List.Item>
            </List>
            <Text size="sm">
              We leave out purchases that were scheduled in advance, company share plans, investment funds and obvious
              typing errors. We also leave out insider <b>sales</b>: when we tested them, prices barely reacted.
            </Text>
            <Text size="sm" fw={600}>
              Do these alerts move the price? Share of {n.toLocaleString("en-US")} past alerts that did better than 10
              similar stocks (red line: 50%, a coin flip)
            </Text>
            <BarChart
              h={220}
              data={data}
              dataKey="window"
              series={[{ name: "share", label: "Beat similar stocks", color: "teal.6" }]}
              yAxisProps={{ domain: [0, 100] }}
              unit="%"
              withBarValueLabel
              referenceLines={[{ y: 50, color: "red.6" }]}
            />
            <Text size="sm">
              So the news really does move prices, but mostly on the day it comes out. Whoever buys the next day has had
              no advantage. An alert is a reason to look closer at a company, not a reason to buy.
            </Text>
            <Text size="xs" c="dimmed">
              Limits: only companies that still trade today have price history, so failed companies are missing. Trading
              costs are not included.{" "}
              <Anchor size="xs" href="https://github.com/Pouria728/public-edge">
                Code, tests and full results
              </Anchor>
            </Text>
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>
    </Accordion>
  );
}
