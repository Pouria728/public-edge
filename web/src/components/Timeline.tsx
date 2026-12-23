import { useEffect, useMemo } from "react";
import { ActionIcon, Box, Slider, Text, Tooltip } from "@mantine/core";
import { BarChart } from "@mantine/charts";
import { IconPlayerPauseFilled, IconPlayerPlayFilled } from "@tabler/icons-react";
import type { Alert } from "../types";
import { addDays, shortDay } from "../format";
import { WINDOW } from "../App";

type Props = {
  alerts: Alert[];
  start: string;
  days: number;
  at: number;
  playing: boolean;
  onMove: (at: number) => void;
  onPlay: (on: boolean) => void;
};

/** Six months of alerts, one bar a day. Drag, or press play and watch them light up the globe. */
export default function Timeline({ alerts, start, days, at, playing, onMove, onPlay }: Props) {
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => (at >= days ? onPlay(false) : onMove(at + 1)), 110);
    return () => clearTimeout(t);
  }, [playing, at, days, onMove, onPlay]);

  const counts = useMemo(() => {
    const n = new Map<string, number>();
    for (const a of alerts) n.set(a.date, (n.get(a.date) ?? 0) + 1);
    return Array.from({ length: days + 1 }, (_, i) => ({ date: addDays(start, i), n: n.get(addDays(start, i)) ?? 0 }));
  }, [alerts, start, days]);
  const bars = counts.map((c, i) => {
    const inside = i <= at && i > at - WINDOW;
    return { date: c.date, lit: inside ? c.n : 0, rest: inside ? 0 : c.n };
  });
  const marks = counts
    .map((c, i) => ({ value: i, date: c.date }))
    .filter((m) => m.date.endsWith("-01") && m.value > 6 && m.value < days - 6)
    .map((m) => ({
      value: m.value,
      label: new Date(`${m.date}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }),
    }));

  return (
    <div className="timeline">
      <Tooltip label={playing ? "Pause" : "Replay the last six months"}>
        <ActionIcon
          size={48}
          radius={48}
          variant={playing ? "light" : "filled"}
          c={playing ? undefined : "dark.9"}
          aria-label={playing ? "Pause" : "Replay the last six months"}
          onClick={() => {
            if (!playing && at >= days) onMove(WINDOW);
            onPlay(!playing);
          }}
        >
          {playing ? <IconPlayerPauseFilled size={20} /> : <IconPlayerPlayFilled size={20} />}
        </ActionIcon>
      </Tooltip>
      <Box miw={0}>
        <BarChart
          h={40}
          data={bars}
          dataKey="date"
          type="stacked"
          withXAxis={false}
          withYAxis={false}
          withTooltip={false}
          gridAxis="none"
          barProps={{ isAnimationActive: false }}
          barChartProps={{ margin: { top: 0, right: 0, bottom: 0, left: 0 }, barCategoryGap: 1 }}
          series={[
            { name: "lit", color: "sky.4" },
            { name: "rest", color: "dark.5" },
          ]}
        />
        <Slider
          value={at}
          min={WINDOW}
          max={days}
          onChange={(v) => {
            onPlay(false);
            onMove(v);
          }}
          marks={marks.filter((m) => m.value >= WINDOW)}
          label={(v) => <Text size="xs">{shortDay(addDays(start, v))}</Text>}
          thumbLabel="Date"
          size={3}
          thumbSize={16}
          ml={`${(WINDOW / days) * 100}%`}
        />
      </Box>
    </div>
  );
}
