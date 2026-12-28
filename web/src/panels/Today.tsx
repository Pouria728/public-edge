import { useMemo } from "react";
import { Button, Chip, Popover } from "@mantine/core";
import { IconAdjustmentsHorizontal, IconArrowLeft, IconChevronRight } from "@tabler/icons-react";
import { day } from "../core/format";
import { useStore } from "../core/store";
import { useToday } from "../core/today";
import { CHOICES, matches, TOPICS, useTopics, type Topic } from "../core/topics";
import { usePicture } from "../core/useWorld";
import { Glyph } from "../map/shapes";
import { Feed } from "./FeedPanel";
import { Ideas, Lessons } from "./Guide";

function Topics() {
  const { chosen, choose } = useTopics();
  return (
    <Popover width={340} position="bottom-end" shadow="lg" trapFocus returnFocus>
      <Popover.Target><Button size="sm" variant="default" leftSection={<IconAdjustmentsHorizontal size={16} />}>{chosen.length ? `Your topics: ${chosen.length}` : "Choose your topics"}</Button></Popover.Target>
      <Popover.Dropdown>
        <h3>What matters to you?</h3>
        <p className="hint">This page then shows only that. Kept in this browser, no account needed.</p>
        <Chip.Group multiple value={chosen} onChange={(v) => choose(v as Topic[])}>
          <div className="chips">{CHOICES.map(([id, name]) => <Chip key={id} value={id} size="sm" variant="outline">{name}</Chip>)}</div>
        </Chip.Group>
        {chosen.length > 0 && <button className="link" onClick={() => choose([])}>Show everything again</button>}
      </Popover.Dropdown>
    </Popover>
  );
}

const names = (t: Topic[]) => t.map((x) => TOPICS[x]).join(", ");

function Three() {
  const { select, go, back, set } = useStore();
  const { signals, q, asOf } = usePicture();
  const { chosen } = useTopics();
  const { top, quiet } = useToday();
  const count = useMemo(() => signals.filter((s) => s.level && matches(s, chosen)).length, [signals, chosen]);
  // The order depends on every source, so nothing is shown that would jump a moment later.
  const waiting = q.passages.isPending || q.insider.isPending || q.bets.isPending;
  return (
    <div className="today scroll">
      <p className="what">Things professionals watch and most people never see. We show only what is unusual. Facts, not advice. <button className="link" onClick={() => set({ about: true })}>How it works</button></p>
      <header>
        <h2>{back ? day(asOf) : "Today"}</h2>
        <Topics />
      </header>
      <ol className="three" data-testid="three">
        {waiting ? [1, 2, 3].map((n) => <li key={n} className="wait">{n === 1 && "Reading the sources"}</li>) : top.map((e) => (
          <li key={e.key}>
            <button data-id={e.id ?? undefined} onClick={() => (e.id ? select(e.id) : go(e.to!))}>
              <Glyph layer={e.layer} level={e.level} />
              <span><b>{e.title}</b><span>{e.text}</span></span>
              <IconChevronRight size={18} />
            </button>
          </li>
        ))}
      </ol>
      {!waiting && !top.length && <p className="empty">Nothing unusual now{chosen.length ? " in your topics" : ""}.</p>}
      {!waiting && top.length > 0 && quiet.length > 0 && <p className="hint">Nothing unusual now in: {names(quiet)}.</p>}
      <Button fullWidth size="md" variant="default" onClick={() => go({ panel: "all" })}>See all {count} unusual things</Button>
      <p className="more">
        <button className="link" onClick={() => go({ panel: "ideas" })}>Ideas to look into</button>
        <button className="link" onClick={() => go({ panel: "lessons" })}>Lessons from great investors</button>
        <button className="link" data-id="privacy" onClick={() => select("privacy")}>Privacy and legal</button>
        <button className="link" data-id="status" onClick={() => select("status")}>Is everything working?</button>
      </p>
    </div>
  );
}

/** The first page: three things. Everything else is one step away. */
export default function Today() {
  const { panel, go } = useStore();
  if (panel === "now") return <div className="panel-body"><Three /></div>;
  return (
    <div className="panel-body">
      <nav className="back"><Button variant="subtle" color="gray" size="compact-md" leftSection={<IconArrowLeft size={16} />} onClick={() => go({ panel: "now" })}>Today</Button></nav>
      {panel === "all" ? <Feed /> : panel === "ideas" ? <Ideas /> : <Lessons />}
    </div>
  );
}
