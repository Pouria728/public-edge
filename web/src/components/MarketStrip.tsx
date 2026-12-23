import { Badge, Group, Paper, Stack, Text } from "@mantine/core";
import { Sparkline } from "@mantine/charts";
import type { Market } from "../types";
import { month, percent } from "../format";

const COLOR = { normal: "gray", unusual: "yellow", extreme: "red", "n/a": "gray" } as const;

/** One line about the whole market: are company insiders buying more than usual? */
export default function MarketStrip({ market }: { market: Market }) {
  const calm = market.status === "normal" || market.status === "n/a";
  const text = calm
    ? "Across the whole market, insiders are buying at a normal pace."
    : `Across the whole market, insiders are ${market.direction} far more than usual.`;
  return (
    <Paper withBorder p="md">
      <Group justify="space-between" wrap="nowrap" gap="lg">
        <Stack gap={4}>
          <Group gap="xs">
            <Badge color={COLOR[market.status]} variant={calm ? "light" : "filled"} tt="none">
              {calm ? "Market: normal" : `Market: ${market.status}`}
            </Badge>
            <Text size="sm" c="dimmed">
              {month(market.month)}
            </Text>
          </Group>
          <Text fw={600}>{text}</Text>
          <Text size="sm" c="dimmed">
            {percent(market.buyer_share)} of insiders who traded were buyers. The usual level is{" "}
            {percent(market.usual)}.
          </Text>
        </Stack>
        <Sparkline
          visibleFrom="sm"
          w={200}
          h={56}
          data={market.history.slice(-60).map((h) => h.share * 100)}
          color={calm ? "gray" : "orange"}
          curveType="linear"
          strokeWidth={1.5}
          fillOpacity={0.15}
          aria-label="Share of insiders buying, last 5 years"
        />
      </Group>
    </Paper>
  );
}
