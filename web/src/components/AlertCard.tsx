import { useState } from "react";
import { Anchor, Badge, Button, Card, Collapse, Divider, Group, List, Stack, Table, Text, ThemeIcon, Title } from "@mantine/core";
import { IconArrowUpRight, IconChevronDown, IconChevronUp, IconClockHour4, IconPoint, IconTrophy, IconUserDollar, IconUsersGroup } from "@tabler/icons-react";
import type { Alert, Feed, Rule } from "../types";
import { day, evidence, money, percent } from "../format";
import PriceChart from "./PriceChart";

const LOOK: Record<Rule, { icon: typeof IconTrophy; color: string }> = {
  record: { icon: IconTrophy, color: "yellow" },
  group: { icon: IconUsersGroup, color: "teal" },
  comeback: { icon: IconClockHour4, color: "indigo" },
  top_exec: { icon: IconUserDollar, color: "grape" },
};
const ORDER: Rule[] = ["record", "group", "comeback", "top_exec"];

export default function AlertCard({ alert, feed }: { alert: Alert; feed: Feed }) {
  const [open, setOpen] = useState(false);
  const main = ORDER.find((r) => alert.rules.includes(r))!;
  const { icon: Icon, color } = LOOK[main];
  const then = evidence(feed, main, "reaction");
  const later = evidence(feed, main, "12m");

  return (
    <Card withBorder padding="lg" component="article">
      <Group wrap="nowrap" align="flex-start" gap="md">
        <ThemeIcon size={44} radius="xl" variant="light" color={color} visibleFrom="xs">
          <Icon size={24} stroke={1.7} />
        </ThemeIcon>
        <Stack gap={8} flex={1} miw={0}>
          <Group gap="xs">
            <Badge variant="light" color="gray" tt="none">
              {alert.ticker}
            </Badge>
            {alert.rare && (
              <Badge variant="filled" color="orange" tt="none">
                Very unusual
              </Badge>
            )}
            <Text size="sm" c="dimmed">
              {day(alert.date)}
            </Text>
          </Group>
          <Title order={3} fz={{ base: 18, sm: 20 }} lh={1.35}>
            {alert.headline}
          </Title>
          <List spacing={2} size="sm" c="dimmed" icon={<IconPoint size={14} style={{ display: "block" }} />}>
            {alert.reasons.map((r) => (
              <List.Item key={r}>{r}</List.Item>
            ))}
          </List>
          <Button
            variant="subtle"
            size="compact-sm"
            w="fit-content"
            ml={-8}
            aria-expanded={open}
            rightSection={open ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
            onClick={() => setOpen(!open)}
          >
            {open ? "Hide" : "Price since then, and who bought"}
          </Button>
        </Stack>
      </Group>

      <Collapse expanded={open}>
        {open && (
          <Stack gap="md" mt="md">
            <Divider />
            <div>
              <PriceChart ticker={alert.ticker} />
              <Anchor size="xs" c="dimmed" target="_blank" rel="noreferrer" href={`https://www.tradingview.com/symbols/${alert.ticker}/`}>
                {alert.ticker} chart by TradingView
              </Anchor>
            </div>
            <Table.ScrollContainer minWidth={420}>
              <Table verticalSpacing="xs">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Who</Table.Th>
                    <Table.Th>Bought</Table.Th>
                    <Table.Th>Price paid</Table.Th>
                    <Table.Th ta="right">Amount</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {alert.purchases.map((p) => (
                    <Table.Tr key={p.url}>
                      <Table.Td>
                        <Anchor href={p.url} target="_blank" rel="noreferrer" size="sm">
                          {p.name} <IconArrowUpRight size={13} aria-label="SEC filing" />
                        </Anchor>
                        <Text size="xs" c="dimmed">
                          {p.role}
                        </Text>
                      </Table.Td>
                      <Table.Td>{day(p.bought)}</Table.Td>
                      <Table.Td>${p.price.toFixed(2)}</Table.Td>
                      <Table.Td ta="right">{money(p.value)}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
            {then && later && (
              <Text size="sm" c="dimmed">
                <b>What happened after similar alerts ({then.n.toLocaleString("en-US")} since 2007):</b>{" "}
                {percent(then.beat)} rose more than similar stocks around the day the news came out. Over the
                following year {percent(later.beat)} did, {later.hi < 0.5 ? "slightly worse than" : "about the same as"} a
                coin flip.
              </Text>
            )}
          </Stack>
        )}
      </Collapse>
    </Card>
  );
}
