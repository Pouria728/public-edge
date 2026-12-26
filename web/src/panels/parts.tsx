import { useRef, type ReactNode } from "react";
import { Anchor } from "@mantine/core";
import type { Signal } from "../core/model";
import { HEAT_NAME, heatOf, type Heat } from "../core/heat";
import { ago, shortDay } from "../core/format";
import { save, savePicture, toCsv } from "../core/cite";
import { useStore } from "../core/store";
import { isNew } from "../core/useWorld";
import { Glyph } from "../map/shapes";

type Take = { about: string; name: string; source: string; rows: Record<string, string | number | null>[] };
/** `take` lets the reader keep the chart as a picture, or its numbers. */
export function Section({ title, children, aside, take }: { title: string; children: ReactNode; aside?: ReactNode; take?: Take }) {
  const box = useRef<HTMLElement>(null);
  return (
    <section className="section" ref={box}>
      <header>
        <h3>{title}</h3>
        {aside}
      </header>
      {children}
      {take && take.rows.length > 0 && (
        <footer className="take">
          <span>{take.about}. Source: {take.source}</span>
          <span data-no-picture="1">
            <button className="link" onClick={() => void savePicture(box.current!, take.name)}>Save picture</button>
            <button className="link" onClick={() => save(`${take.name}.csv`, toCsv(take.rows))}>Save numbers</button>
          </span>
        </footer>
      )}
    </section>
  );
}
export const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="fact">
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);
export const LevelTag = ({ level }: { level: Heat }) => <span className={`level l${level}`}>{HEAT_NAME[level]}</span>;
export const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <Anchor href={href} target="_blank" rel="noreferrer" size="xs">
    {children}
  </Anchor>
);

export function SignalRow({ s, aside }: { s: Signal; aside?: string }) {
  const { select, selected } = useStore();
  return (
    <button data-id={s.id} className={`row${selected === s.id ? " on" : ""}`} onClick={() => select(s.id)}>
      <Glyph layer={s.layer} level={heatOf(s)} />
      <span className="row-main">
        <span className="row-title">{s.title}</span>
        <span className="row-sub">
          {isNew(s) && <i className="new">New</i>}
          {aside ?? (s.since && s.since < s.time ? `since ${shortDay(s.since)}` : ago(s.time))}
          {(s.layer !== "shipping" || !s.level) && s.detail && `, ${s.layer === "news" && s.lat != null ? "perhaps in " : ""}${s.detail}`}
        </span>
      </span>
      <span className={`metric l${heatOf(s)}`}>{s.metric}</span>
    </button>
  );
}
