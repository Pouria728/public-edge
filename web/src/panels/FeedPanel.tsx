import { useLayoutEffect, useMemo, useRef } from "react";
import { SegmentedControl, Tabs } from "@mantine/core";
import { useVirtualizer, type VirtualItem } from "@tanstack/react-virtual";
import type { Signal } from "../core/model";
import { useStore, type Window } from "../core/store";
import { useKeepScroll } from "../core/keep";
import { isFresh, isNew, usePicture } from "../core/useWorld";
import { changed, useItems } from "../core/watch";
import { Brief } from "./Brief";
import { Ideas, Lessons } from "./Guide";
import { MyList } from "./MyList";
import { SignalRow } from "./parts";

const BRIEF = "brief";
const Row = ({ r }: { r: Signal | string }) => (r === BRIEF ? <Brief /> : typeof r === "string" ? <h3 className="divider">{r}</h3> : <SignalRow s={r} />);

const SPAN: Record<Window, string> = { 1: "the last day", 7: "the last 7 days", 30: "the last 30 days" };

export default function SidePanel() {
  const { panel, back, set } = useStore();
  const items = useItems(usePicture());
  const news = back ? 0 : items.filter(changed).length;
  return (
    <div className="panel-body">
      <Tabs value={panel} onChange={(v) => set({ panel: v as typeof panel })}>
        <Tabs.List grow><Tabs.Tab value="now">Now</Tabs.Tab><Tabs.Tab value="ideas">Ideas</Tabs.Tab><Tabs.Tab value="lessons">Lessons</Tabs.Tab><Tabs.Tab value="list">My list{news > 0 && <b className="badge">{news}</b>}</Tabs.Tab></Tabs.List>
      </Tabs>
      {panel === "now" ? <Feed /> : panel === "ideas" ? <Ideas /> : panel === "lessons" ? <Lessons /> : <MyList />}
    </div>
  );
}

let sizes: VirtualItem[] = []; // row heights, so a kept scroll position lands on the same row

function Feed() {
  const { layers, window, tab, set } = useStore();
  const { signals, q } = usePicture();
  const box = useRef<HTMLDivElement>(null);

  const visible = useMemo(() => signals.filter((s) => layers[s.layer]), [signals, layers]);
  const unusual = useMemo(() => visible.filter((s) => s.level).sort((a, b) => b.level - a.level || b.time.localeCompare(a.time)), [visible]);
  const rows = useMemo((): (Signal | string)[] => {
    if (tab === "all") return visible;
    const begun = unusual.filter((s) => isFresh(s, window)), older = unusual.filter((s) => !isFresh(s, window));
    const latest = visible.filter((s) => !s.level && s.layer !== "shipping" && s.layer !== "money").slice(0, 25);
    return [BRIEF, ...(begun.length ? [`Started in ${SPAN[window]}`, ...begun] : []), ...(older.length ? ["Unusual for longer", ...older] : []), ...(latest.length ? ["Latest reports", ...latest] : [])];
  }, [tab, visible, unusual, window]);
  const started = unusual.filter((s) => isFresh(s, window)).length;
  const fresh = unusual.filter(isNew).length;
  const loading = q.insider.isPending || q.passages.isPending || q.quakes.isPending;

  const list = useVirtualizer({ count: rows.length, getScrollElement: () => box.current, estimateSize: () => 62, overscan: 8, initialMeasurementsCache: sizes, getItemKey: (i) => { const r = rows[i]; return typeof r === "string" ? r : r.id; } });
  useLayoutEffect(() => () => { sizes = list.measurementsCache; }, [list]);
  useKeepScroll(box, `feed-${tab}`);
  return (
    <>
      <header className="panel-head">
        <h2>
          {unusual.length} unusual {unusual.length === 1 ? "thing" : "things"} in the world
        </h2>
        <p>
          {started} started in {SPAN[window]}{fresh > 0 && `. ${fresh} new since your last visit`}
        </p>
        <div className="head-controls">
          <SegmentedControl size="xs" value={tab} onChange={(v) => set({ tab: v as typeof tab })} data={[{ value: "unusual", label: "Unusual" }, { value: "all", label: "Everything" }]} />
          <SegmentedControl size="xs" value={String(window)} onChange={(v) => set({ window: Number(v) as Window })} data={[{ value: "1", label: "1d" }, { value: "7", label: "7d" }, { value: "30", label: "30d" }]} />
        </div>
      </header>
      <div className="scroll" ref={box} data-testid="feed">
        {tab === "all" && rows.length === 0 && <p className="empty">{loading ? "Reading the sources" : "Nothing in the chosen layers for this period."}</p>}
        <div style={{ height: list.getTotalSize(), position: "relative" }}>
          {list.getVirtualItems().map((v) => (
            <div key={v.key} data-index={v.index} ref={list.measureElement} style={{ position: "absolute", top: 0, left: 0, right: 0, transform: `translateY(${v.start}px)` }}>
              <Row r={rows[v.index]} />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
