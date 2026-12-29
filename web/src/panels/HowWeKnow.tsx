import { has } from "../core/off";
import { List, Stack, Text } from "@mantine/core";
import { BarChart } from "@mantine/charts";
import type { Feed } from "../types";


const evidence = (feed: Feed, rule: string, window: string) =>
  feed.evidence.table.find((r) => r.rule === rule && r.window === window && r.period === "all");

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
  const year = e.profit?.["12m"], range = year?.difference?.by_year.gained.map((v) => v * 100);
  return (
    <Stack gap="md">
      <Text fw={600}>Should you copy the bosses? We tested 20 years</Text>
      <Text size="sm">
        We read {e.purchases.toLocaleString("en-US")} purchases that directors and executives made of their own
        company&apos;s shares, found {e.alerts.toLocaleString("en-US")} unusual events, and held{" "}
        {n.toLocaleString("en-US")} of them against 10 similar stocks each. The bars show how many did better. The
        white line is 50%, a coin flip.
      </Text>
      <BarChart
        h={220}
        data={data}
        dataKey="window"
        series={[{ name: "share", label: "Beat similar stocks", color: "gray.6" }]}
        yAxisProps={{ domain: [0, 100] }}
        unit="%"
        withBarValueLabel
        referenceLines={[{ y: 50, color: "gray.0" }]}
      />
      <Text size="sm">
        So the news really does move prices, but mostly on the day it comes out. Whoever buys the next day has had
        no advantage. An alert is a reason to look closer at a company, not a reason to buy.
      </Text>
      {year && (
        <Text size="sm">
          That does not mean these shares lose money. A year later {Math.round(year.alerts.gained * 100)} of 100 had
          gained. But so had {Math.round(year.twins.gained * 100)} of 100 similar shares without such news.
          {range && range[0] < 0 && range[1] > 0 && ` The gap between them is no larger than chance: the true one probably lies between ${Math.abs(range[0]).toFixed(1)} fewer and ${range[1].toFixed(1)} more in 100. So our test finds no extra gain from the bosses' purchases.`}
        </Text>
      )}
      <Text size="xs" c="dimmed">
        A similar share is one of the 10 that were closest that day in money traded, price swings, price and gain over
        the past three months, without an unusual purchase of their own. We compare with the middle one of them, from the
        first closing price after the report was public.
      </Text>
      <Text size="xs" c="dimmed">
        Limits: only companies that still trade today have price history. Those that failed or were bought are missing,
        so the share that gained may be too high. The comparison should suffer less, because the similar shares have the
        same hole, unless bosses buy more often in companies that later disappear. Trading costs are not included. Of all alerts, {n.toLocaleString("en-US")} could be tested: the others had no price
        history, a price under $1 or almost no trading.
      </Text>
      <Text size="sm" fw={600}>When something gets a colour</Text>
      <Text size="sm"><b className="l1">Yellow</b> is unusual, <b className="l2">orange</b> is very unusual, <b className="l3">red</b> is extreme. Grey is normal.</Text>
      <List size="sm" spacing={4}>
        {has("ships") && <List.Item><b>Ships:</b> the last week lies outside the range of 95% of the weeks of the year before, and differs by at least 10%. Or the whole past year is a quarter away from the years before, so a long blockade never starts to look normal. <b>Red</b> means extreme: a quarter of the usual ships or fewer, or four times as many. The one or two furthest from normal get a slow wave, which you can stop under Layers.</List.Item>}
        <List.Item><b>Funds' bets:</b> outside the range of 95% of the last three years. A new extreme is very unusual.</List.Item>
        <List.Item><b>Economy:</b> the change in a year lies outside the range of 95% of the last ten years.</List.Item>
        {has("trade") && <List.Item><b>Trade:</b> exports of at least $10 billion that moved by a quarter in a year.</List.Item>}
        <List.Item><b>Earth:</b> earthquakes from magnitude 6, hurricane-force storms, North American fires over 100 square kilometres.</List.Item>
        <List.Item><b>World events</b> never get a colour. A machine sorts them, and a report is not proof.</List.Item>
      </List>
      <Text size="sm">
        With 28 passages and 15 markets, a few have a colour in most weeks by chance alone. That is why each one shows
        what else moved with it and how earlier times ended.
      </Text>
      <Text size="sm" fw={600}>Insider buying</Text>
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
        We leave out purchases that were scheduled in advance, company share plans (three or more people, same day,
        same price), shares of investment funds, companies with less than a year of reports, and obvious typing
        errors. One purchase reported by two people, such as a fund and its manager, counts once. We also leave out insider <b>sales</b>: when we tested them, prices barely reacted.
      </Text>
      {has("ships") && <>
        <Text size="sm" fw={600}>Are the explanations right?</Text>
        <Text size="sm">
          An AI helps to search the news and to write why a passage is disturbed. On 28 December 2026 all 58 texts were
          compared with the documents linked beside them: 53 were fully supported (91%). Five held a detail that was
          not in the document, and were corrected. The comparison was also made by an AI, so it is not an independent
          check. <a href="https://github.com/Pouria728/public-edge/blob/main/reports/explanations.json" target="_blank" rel="noreferrer">Every text and what its document says</a>.
        </Text>
      </>}
    </Stack>
  );
}
