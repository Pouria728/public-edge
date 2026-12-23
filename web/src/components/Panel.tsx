import { useMemo, useState } from "react";
import { Box, Group, SegmentedControl, Text, Title, UnstyledButton } from "@mantine/core";
import type { Alert } from "../types";
import { money, shortDay } from "../format";
import { CALM, FLARE } from "./colors";

type Props = { shown: Alert[]; until: string; onSelect: (id: string) => void };

const who = (a: Alert) => {
  const n = new Set(a.purchases.map((p) => p.name)).size;
  return n > 1 ? `${n} insiders bought` : `${a.headline.split(" of ")[0]} bought`;
};

export default function Panel({ shown, until, onSelect }: Props) {
  const [tab, setTab] = useState("events");
  const people = useMemo(() => {
    const m = new Map<string, { key: string; name: string; role: string; company: string; value: number; alert: Alert }>();
    for (const a of shown)
      for (const p of a.purchases) {
        const key = `${p.name}|${a.ticker}`;
        const x = m.get(key);
        if (x) x.value += p.value;
        else m.set(key, { key, name: p.name, role: p.role, company: a.company, value: p.value, alert: a });
      }
    return [...m.values()].sort((a, b) => b.value - a.value);
  }, [shown]);

  return (
    <>
      <Box p={20} pb={14}>
        <Title order={2} fz={21} lh={1.25}>
          {shown.length === 0 ? "Nothing unusual" : `${shown.length} unusual ${shown.length === 1 ? "purchase" : "purchases"}`}
        </Title>
        <Text size="sm" c="dark.2" mb={14}>
          In the 30 days to {shortDay(until)}
        </Text>
        <SegmentedControl
          fullWidth
          value={tab}
          onChange={setTab}
          data={[
            { label: "What happened", value: "events" },
            { label: "Who bought", value: "people" },
          ]}
        />
      </Box>
      <div className="scroll">
        {tab === "events" &&
          shown.map((a) => (
            <UnstyledButton key={a.id} className="row" onClick={() => onSelect(a.id)}>
              <Group justify="space-between" wrap="nowrap" align="baseline" gap={12}>
                <Text fw={600} truncate>
                  {a.company}
                </Text>
                <Text fw={700} fz={17} style={{ color: a.rare ? FLARE : CALM }}>
                  {money(a.total)}
                </Text>
              </Group>
              <Text size="sm" c="dark.1" mt={2}>
                {who(a)}
              </Text>
              <Group justify="space-between" wrap="nowrap" gap={12} mt={2}>
                <Text size="xs" c="dark.2" truncate>
                  {a.place?.city ?? a.ticker}
                </Text>
                <Text size="xs" c={a.rare ? "flare.3" : "dark.2"} style={{ whiteSpace: "nowrap" }}>
                  {a.rare ? "Very unusual, " : ""}
                  {shortDay(a.date)}
                </Text>
              </Group>
            </UnstyledButton>
          ))}
        {tab === "people" &&
          people.map((p) => (
            <UnstyledButton key={p.key} className="row" onClick={() => onSelect(p.alert.id)}>
              <Group justify="space-between" wrap="nowrap" align="baseline" gap={12}>
                <Text fw={600} truncate>
                  {p.name}
                </Text>
                <Text fw={700} fz={17} style={{ color: p.alert.rare ? FLARE : CALM }}>
                  {money(p.value)}
                </Text>
              </Group>
              <Text size="sm" c="dark.1" mt={2} truncate>
                {p.role}, {p.company}
              </Text>
            </UnstyledButton>
          ))}
        {shown.length === 0 && (
          <Text p={20} c="dark.2" size="sm">
            Move the timeline below to look at another month.
          </Text>
        )}
      </div>
    </>
  );
}
