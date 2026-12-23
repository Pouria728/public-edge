import { Anchor, Badge, Box, Button, Group, Progress, Stack, Table, Text, Title } from "@mantine/core";
import { IconArrowLeft, IconMapPin } from "@tabler/icons-react";
import type { Alert, Feed } from "../types";
import { day, evidence, money, percent } from "../format";
import PriceChart from "./PriceChart";

export default function AlertDetail({ alert, feed, onBack }: { alert: Alert; feed: Feed; onBack: () => void }) {
  const rule = alert.rules[0];
  const news = evidence(feed, rule, "reaction");
  const year = evidence(feed, rule, "12m");
  return (
    <Box className="scroll" p={20}>
      <Button variant="subtle" size="compact-sm" ml={-8} leftSection={<IconArrowLeft size={16} />} onClick={onBack}>
        Everything that happened
      </Button>
      <Stack gap="lg" mt="md">
        <div>
          <Group gap={8} mb={8}>
            {alert.rare && (
              <Badge color="flare.5" variant="filled" tt="none" radius={5}>
                Very unusual
              </Badge>
            )}
            <Text size="sm" c="dark.2">
              Made public {day(alert.date)}
            </Text>
          </Group>
          <Title order={2} fz={23} lh={1.25} style={{ textWrap: "balance" }}>
            {alert.headline}
          </Title>
          {alert.place && (
            <Group gap={5} mt={8} c="dark.2">
              <IconMapPin size={15} />
              <Text size="sm">{alert.place.city}</Text>
            </Group>
          )}
        </div>

        <div>
          <Text fw={600} mb={4}>
            Why it stands out
          </Text>
          {alert.reasons.map((r) => (
            <Text key={r} size="sm" c="dark.1">
              {r}
            </Text>
          ))}
        </div>

        <div>
          <Text fw={600} mb={8}>
            Price over the last year
          </Text>
          <PriceChart ticker={alert.ticker} />
          <Anchor size="xs" c="dark.2" target="_blank" rel="noreferrer" href={`https://www.tradingview.com/symbols/${alert.ticker}/`}>
            {alert.ticker} on TradingView
          </Anchor>
        </div>

        <div>
          <Text fw={600} mb={4}>
            Who bought
          </Text>
          <Table verticalSpacing={8} horizontalSpacing={0}>
            <Table.Tbody>
              {alert.purchases.map((p) => (
                <Table.Tr key={p.url}>
                  <Table.Td>
                    <Anchor size="sm" href={p.url} target="_blank" rel="noreferrer">
                      {p.name}
                    </Anchor>
                    <Text size="xs" c="dark.2">
                      {p.role}
                    </Text>
                  </Table.Td>
                  <Table.Td ta="right" style={{ whiteSpace: "nowrap" }}>
                    <Text size="sm" fw={600}>
                      {money(p.value)}
                    </Text>
                    <Text size="xs" c="dark.2">
                      at ${p.price.toLocaleString("en-US")} on {day(p.bought)}
                    </Text>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          <Text size="xs" c="dark.2" mt={4}>
            Each name opens the official report at the SEC.
          </Text>
        </div>

        {news && year && (
          <div>
            <Text fw={600} mb={8}>
              What happened after {news.n.toLocaleString("en-US")} alerts like this
            </Text>
            {[
              { label: "Beat similar stocks when the news came out", v: news.beat },
              { label: "Beat similar stocks over the next year", v: year.beat },
            ].map((x) => (
              <Box key={x.label} mb={10}>
                <Group justify="space-between" mb={4}>
                  <Text size="sm" c="dark.1">
                    {x.label}
                  </Text>
                  <Text size="sm" fw={600}>
                    {percent(x.v)}
                  </Text>
                </Group>
                <Progress value={x.v * 100} color={x.v > 0.55 ? "sky.4" : "dark.3"} size={6} aria-label={x.label} />
              </Box>
            ))}
            <Text size="xs" c="dark.2">
              50% is a coin flip. An alert says something unusual happened, not that you should buy.
            </Text>
          </div>
        )}
      </Stack>
    </Box>
  );
}
