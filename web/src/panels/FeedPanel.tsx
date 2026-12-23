import { useMemo, useRef, useState } from "react";
import { SegmentedControl } from "@mantine/core";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useStore, type Window } from "../core/store";
import { isNew, usePicture } from "../core/useWorld";
import { SignalRow } from "./parts";

const SPAN: Record<Window, string> = { 1: "the last day", 7: "the last 7 days", 30: "the last 30 days" };

export default function FeedPanel() {
  const { layers, window, set } = useStore();
  const { signals, q } = usePicture();
  const [tab, setTab] = useState<"unusual" | "all">("unusual");
  const box = useRef<HTMLDivElement>(null);

  const visible = useMemo(() => signals.filter((s) => layers[s.layer]), [signals, layers]);
  const unusual = useMemo(() => visible.filter((s) => s.level).sort((a, b) => b.level - a.level || b.time.localeCompare(a.time)), [visible]);
  const rows = tab === "unusual" ? unusual : visible;
  const fresh = visible.filter(isNew).length;
  const loading = q.insider.isPending || q.passages.isPending || q.quakes.isPending;

  const list = useVirtualizer({ count: rows.length, getScrollElement: () => box.current, estimateSize: () => 62, overscan: 8, getItemKey: (i) => rows[i].id });
  return (
    <div className="panel-body">
      <header className="panel-head">
        <h2>
          {unusual.length} unusual {unusual.length === 1 ? "thing" : "things"} in the world
        </h2>
        <p>
          In {SPAN[window]}{fresh > 0 && `. ${fresh} new since your last visit`}
        </p>
        <div className="head-controls">
          <SegmentedControl size="xs" value={tab} onChange={(v) => setTab(v as typeof tab)} data={[{ value: "unusual", label: "Unusual" }, { value: "all", label: "Everything" }]} />
          <SegmentedControl size="xs" value={String(window)} onChange={(v) => set({ window: Number(v) as Window })} data={[{ value: "1", label: "1d" }, { value: "7", label: "7d" }, { value: "30", label: "30d" }]} />
        </div>
      </header>
      <div className="scroll" ref={box} data-testid="feed">
        {rows.length === 0 && <p className="empty">{loading ? "Reading the sources" : tab === "unusual" ? "Nothing unusual in the chosen layers. Try a longer period." : "Nothing in the chosen layers for this period."}</p>}
        <div style={{ height: list.getTotalSize(), position: "relative" }}>
          {list.getVirtualItems().map((v) => (
            <div key={v.key} data-index={v.index} ref={list.measureElement} style={{ position: "absolute", top: 0, left: 0, right: 0, transform: `translateY(${v.start}px)` }}>
              <SignalRow s={rows[v.index]} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
