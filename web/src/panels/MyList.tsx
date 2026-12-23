import { useEffect } from "react";
import { ActionIcon, Button, Tooltip } from "@mantine/core";
import { IconStar, IconStarFilled, IconX } from "@tabler/icons-react";
import { shortDay } from "../core/format";
import { useStore } from "../core/store";
import { usePicture } from "../core/useWorld";
import { changed, followId, useItems, useWatch } from "../core/watch";
import { Glyph } from "../map/shapes";

export function Follow({ id }: { id: string }) {
  const target = followId(id, usePicture());
  const { list, toggle } = useWatch();
  if (!target) return null;
  const on = list.some((w) => w.id === target);
  return (
    <Button variant="subtle" color="gray" size="compact-sm" aria-pressed={on} leftSection={on ? <IconStarFilled size={14} /> : <IconStar size={14} />} onClick={() => toggle(target)}>
      {on ? "On my list" : "Follow"}
    </Button>
  );
}

export function MyList() {
  const items = useItems(usePicture());
  const { back, select } = useStore();
  const { toggle, look } = useWatch();
  // The first value we know becomes the one later visits are compared with.
  const first = back ? [] : items.filter((i) => !i.seen && i.value);
  const key = first.map((i) => i.id).join();
  useEffect(() => { if (key) look(first); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const moved = back ? [] : items.filter(changed);
  return (
    <div className="scroll">
      <p className="intro">
        {!items.length ? "Open a company, passage, bet, investor or country and press Follow. From then on you only read what changed here."
          : moved.length ? `${moved.length} of ${items.length} changed since you last looked.` : `Nothing changed on your list of ${items.length}.`}
        {moved.length > 0 && <> <button className="link" onClick={() => look(moved)}>Mark as read</button></>}
      </p>
      {[...items].sort((a, b) => +moved.includes(b) - +moved.includes(a) || b.level - a.level).map((i) => (
        <div key={i.id} className="watch">
          <button className="row" onClick={() => { if (!back) look([i]); select(i.id); }}>
            <Glyph layer={i.layer} level={i.level} />
            <span className="row-main">
              <span className="row-title">{i.name}</span>
              <span className="row-sub">{moved.includes(i) && <i className="new">Was {i.seen} on {shortDay(i.at)}</i>}{i.text}</span>
            </span>
            <span className={`metric l${i.level}`}>{i.value}</span>
          </button>
          <Tooltip label="Stop following"><ActionIcon variant="subtle" color="gray" size="sm" aria-label={`Stop following ${i.name}`} onClick={() => toggle(i.id)}><IconX size={13} /></ActionIcon></Tooltip>
        </div>
      ))}
      {items.length > 0 && <p className="hint pad">Your list is stored in this browser only.</p>}
      <p className="hint pad">New insider alerts also come as a <a href={`${import.meta.env.BASE_URL}data/alerts.xml`} target="_blank" rel="noreferrer">feed for news readers (RSS)</a>.</p>
    </div>
  );
}
